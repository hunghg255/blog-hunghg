/**
 * Viết lại ý tưởng của `TypeaheadMetricReporter` + `WebAsyncSearchSourceWithMetrics` (facebook.com):
 * một "phiên" tìm kiếm tính từ lúc ô tìm được focus tới lúc đóng hoặc chọn, gom số liệu rồi gửi một lần.
 * - query cuối "chưa bị xoá lùi": gõ "hanoi" rồi xoá còn "ha" thì vẫn giữ "hanoi";
 * - lịch sử query giới hạn theo TỔNG số ký tự, bỏ query cũ nhất khi tràn;
 * - độ trễ trung bình (cộng và đếm), độ trễ của query cuối (chỉ khi kết quả đúng là của query cuối);
 * - id phiên đi kèm mọi request; id request ghép với query, lúc chọn thì tìm theo tiền tố dài nhất;
 * - tạm dừng gửi số liệu nhưng giữ phiên, kết thúc thì gửi và tạo phiên mới.
 * Khác bản gốc: có `redact` để không gửi nguyên văn query.
 */

export type Stat = string | number | string[] | Record<string, number>;

export class StatCounter {
  private stats: Record<string, Stat> = {};
  private avg: Record<string, [number, number]> = {};
  record(k: string, v: Stat) {
    this.stats[k] = v;
  }
  count(k: string) {
    const v = this.stats[k];
    this.stats[k] = typeof v === 'number' ? v + 1 : 1;
  }
  recordAvg(k: string, v: number) {
    const a = this.avg[k];
    if (a) {
      a[0] += v;
      a[1] += 1;
    } else this.avg[k] = [v, 1];
  }
  has() {
    return Object.keys(this.stats).length > 0 || Object.keys(this.avg).length > 0;
  }
  get(): Record<string, Stat> {
    const out: Record<string, Stat> = { ...this.stats };
    for (const [k, [sum, n]] of Object.entries(this.avg)) out[k] = sum / n;
    return out;
  }
  reset() {
    this.stats = {};
    this.avg = {};
  }
}

/** Danh sách query, giới hạn theo tổng độ dài. */
export class QueryHistory {
  private list: string[] = [];
  private chars = 0;
  private readonly maxChars: number;
  constructor(maxChars: number) {
    this.maxChars = maxChars;
  }
  add(q: string) {
    this.list.push(q);
    this.chars += q.length;
    while (this.list.length && this.chars > this.maxChars) this.chars -= this.list.shift()!.length;
  }
  get() {
    return this.list.slice();
  }
  length() {
    return this.chars;
  }
  reset() {
    this.list = [];
    this.chars = 0;
  }
}

/** Query mới là tiền tố của query đang giữ (người dùng đang xoá lùi) thì giữ query cũ. */
export function nextNotBackspaced(prev: string, q: string): string {
  return prev.startsWith(q) ? prev : q;
}

export interface SessionOptions {
  send(payload: Record<string, Stat>): void;
  now?: () => number;
  random?: () => number;
  maxHistoryChars?: number;
  redact?: (q: string) => string;
  extra?: Record<string, string | number | (() => string | number)>;
  onReset?: (sid: number) => void;
}

export interface SelectInfo {
  id: string | null;
  type: string;
  position: number;
  withMouse: boolean;
  query?: string;
}

export function createSearchSession(o: SessionOptions) {
  const now = o.now ?? Date.now;
  const random = o.random ?? Math.random;
  const redact = o.redact ?? ((q: string) => q);
  const counter = new StatCounter();
  const history = new QueryHistory(o.maxHistoryChars ?? 1000);
  const requestIds = new Map<string, string>();
  let sid = 0;
  let active = false;
  let startedAt = 0;
  let lastQuery: string | null = null;
  let lastQueryAt = 0;
  let notBackspaced = '';
  let requestHistory: string[] = [];

  function reset() {
    sid = Math.floor(now() * random());
    notBackspaced = '';
    history.reset();
    requestIds.clear();
    requestHistory = [];
    counter.reset();
    o.onReset?.(sid);
  }

  function flush() {
    if (!counter.has()) return;
    counter.record('session_time', now() - startedAt);
    counter.record('sid', sid);
    if (notBackspaced) counter.record('last_not_backspaced_query', redact(notBackspaced));
    counter.record('queries_history', history.get().map(redact));
    if (requestHistory.length) counter.record('request_ids', requestHistory.slice());
    const extra: Record<string, Stat> = {};
    for (const [k, v] of Object.entries(o.extra ?? {})) extra[k] = typeof v === 'function' ? v() : v;
    o.send({ ...counter.get(), ...extra });
  }

  /** Id request của query dài nhất là tiền tố của `query` (kết quả có thể đến từ request của query ngắn hơn). */
  function requestIdFor(query: string): string | undefined {
    for (let q = query; q.length > 0; q = q.slice(0, -1)) {
      const id = requestIds.get(q);
      if (id) return id;
    }
    return requestIds.get('');
  }

  reset();

  return {
    sid: () => sid,
    isActive: () => active,
    start() {
      active = true;
      startedAt = now();
    },
    /** Gửi số liệu đang có nhưng giữ phiên (cùng sid). */
    pause(extraStats?: Record<string, Stat>) {
      if (!active) return;
      for (const [k, v] of Object.entries(extraStats ?? {})) counter.record(k, v);
      flush();
      active = false;
    },
    end() {
      if (!active) return;
      flush();
      reset();
      active = false;
    },
    queryBegin(q: string) {
      counter.record('query', redact(q));
      counter.count('num_queries');
      history.add(q);
      notBackspaced = nextNotBackspaced(notBackspaced, q);
      lastQuery = q;
      lastQueryAt = now();
    },
    queryComplete(latencyMs: number) {
      counter.recordAvg('avg_query_latency', latencyMs);
    },
    results(forQuery: string, count: number) {
      counter.record('result_count', count);
      if (forQuery === lastQuery) counter.record('last_query_latency', now() - lastQueryAt);
    },
    requestStarted(query: string, requestId: string) {
      requestIds.set(query, requestId);
      requestHistory.push(requestId);
    },
    requestIdFor,
    select(s: SelectInfo) {
      const q = s.query ?? lastQuery ?? '';
      counter.record('selected_id', s.id ?? 'SELECT_NULL');
      counter.record('selected_type', s.type);
      counter.record('selected_position', s.position);
      counter.record('selected_with_mouse', s.withMouse ? 1 : 0);
      counter.record('selected_query', redact(q));
      const rid = requestIdFor(q);
      if (rid) counter.record('request_id', rid);
    },
  };
}

export type SearchSession = ReturnType<typeof createSearchSession>;
