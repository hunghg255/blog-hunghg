/**
 * Bản tóm tắt cuộc gọi sống qua lần tải lại cửa sổ gọi, và bản "mồ côi" được gửi ở lần mở sau.
 *
 * - `CallSummary` ghi mốc của cuộc gọi (gửi offer, nhận answer, kết nối, kết thúc...). Mỗi mốc chỉ
 *   ghi lần đầu; lượt gửi lại có tên riêng (`s_o` và `s_o2`), nên nhìn log biết offer phải gửi lại.
 *   Mỗi mốc có hai giá trị: mili giây tính từ lúc bắt đầu theo đồng hồ treo tường, và "thời gian
 *   gọi" cộng dồn theo đồng hồ đơn điệu, không tính quãng cửa sổ đã đóng.
 * - Số đo chất lượng (jitter, mất gói...) lưu dạng thống kê chạy: đếm, tổng, nhỏ nhất, lớn nhất, đầu
 *   tiên, hiện tại. Không giữ mẫu nên bản tóm tắt nhỏ, ghi xuống storage được thường xuyên.
 * - `toJSON` có số phiên bản. `fromJSON` trả null khi JSON hỏng, phiên bản cũ hơn mức còn hỗ trợ, hoặc
 *   thiếu trường bắt buộc: thà mất một bản tóm tắt còn hơn gửi bản sai.
 * - `save` từ chối ghi nếu lần ghi trước đã quá `staleMs` (mặc định 5 phút): bản tóm tắt lâu không ai
 *   ghi coi như của một trang đã chết.
 * - `SummaryStore` ghi theo kiểu đọc, sửa, đọc lại rồi so: nếu tab khác đã ghi xen vào thì thử lại (3
 *   lần). Bản trong storage mới hơn bản định ghi thì bỏ qua. Mỗi mục kèm giờ ghi; mục không ai đụng
 *   tới trong 3 phút là bản mồ côi, `flushOrphans` gửi đi rồi xoá.
 *
 * Ý tưởng từ FBRTCCallSummary, FBRTCCallSummaryStore và FBRTCMediaMetricTracker của Facebook. Đây là
 * bản viết lại, gọn hơn nhiều: bản gốc có hàng chục trường thiết bị, codec, leo thang cuộc gọi nhóm.
 */

export const SUMMARY_VERSION = 3;
export const OLDEST_SUPPORTED_VERSION = 2;

export type SignalKind = 'offer' | 'answer' | 'offer_ack' | 'answer_ack';
const SIGNAL_CODE: Record<SignalKind, string> = { offer: 'o', answer: 'a', offer_ack: 'oack', answer_ack: 'aack' };

export interface RunningStat {
  count: number;
  total: number;
  min: number;
  max: number;
  first: number;
  current: number;
}

export function addSample(stat: RunningStat | undefined, v: number): RunningStat {
  if (!stat) return { count: 1, total: v, min: v, max: v, first: v, current: v };
  return {
    count: stat.count + 1,
    total: stat.total + v,
    min: Math.min(stat.min, v),
    max: Math.max(stat.max, v),
    first: stat.first,
    current: v,
  };
}

export const mean = (s: RunningStat) => s.total / s.count;

export interface Clocks {
  /** Đồng hồ treo tường, ms (Date.now). */
  wall: () => number;
  /** Đồng hồ đơn điệu của trang hiện tại, ms (performance.now): về 0 khi trang tải lại. */
  mono: () => number;
}

export interface SummaryOptions {
  peerId: string;
  callId: string;
  isCaller: boolean;
  clocks: Clocks;
  staleMs?: number;
}

export class CallSummary {
  readonly peerId: string;
  readonly callId: string;
  readonly isCaller: boolean;
  version = SUMMARY_VERSION;
  startTime: number;
  /** ms từ startTime, theo đồng hồ treo tường. */
  marks: Record<string, number> = {};
  /** thời gian gọi cộng dồn tại lúc ghi mốc. */
  callTimeMarks: Record<string, number> = {};
  stats: Record<string, RunningStat> = {};
  endReason: string | null = null;
  openCount = 0;
  lastUpdated: number;
  private accumulated = 0;
  private monoBase: number;
  private lastSave: number;
  private readonly clocks: Clocks;
  private readonly staleMs: number;

  constructor(o: SummaryOptions) {
    this.peerId = o.peerId;
    this.callId = o.callId;
    this.isCaller = o.isCaller;
    this.clocks = o.clocks;
    this.staleMs = o.staleMs ?? 5 * 60_000;
    this.startTime = o.clocks.wall();
    this.lastUpdated = this.startTime;
    this.monoBase = o.clocks.mono();
    this.lastSave = this.monoBase;
  }

  get key(): string {
    return `${this.peerId}:${this.callId}`;
  }

  /** Thời gian gọi: phần đã dồn từ các lần mở trước + phần của trang này. */
  callTime(): number {
    return Math.floor(this.accumulated + (this.clocks.mono() - this.monoBase));
  }

  /** Ghi mốc, chỉ lần đầu. Trả false nếu mốc đã có. */
  mark(name: string): boolean {
    this.touch();
    if (this.marks[name] != null) return false;
    this.marks[name] = this.clocks.wall() - this.startTime;
    this.callTimeMarks[name] = this.callTime();
    return true;
  }

  /** Tin báo hiệu: `retried` (cờ trong tin) chọn tên mốc riêng cho lượt gửi lại. */
  signal(dir: 'sent' | 'recv', kind: SignalKind, retried: boolean): boolean {
    const name = `${dir === 'sent' ? 's' : 'r'}_${SIGNAL_CODE[kind]}${retried ? '2' : ''}`;
    return this.mark(name);
  }

  sample(metric: string, value: number | null | undefined): void {
    if (value == null) return;
    this.stats[metric] = addSample(this.stats[metric], value);
    this.touch();
  }

  popupOpened(): void {
    this.openCount++;
    this.touch();
  }

  end(reason: string): void {
    this.endReason = reason;
    this.mark('ended');
  }

  get ended(): boolean {
    return this.marks.ended != null;
  }

  private touch(): void {
    this.lastUpdated = this.clocks.wall();
  }

  /** Ghi xuống store; false nếu bản tóm tắt đã quá lâu không được ghi. */
  save(store: SummaryStore): boolean {
    const now = this.clocks.mono();
    if (now - this.lastSave > this.staleMs) return false;
    store.put(this);
    this.lastSave = now;
    return true;
  }

  toJSON(): string {
    return JSON.stringify({
      version: this.version,
      peerId: this.peerId,
      callId: this.callId,
      isCaller: this.isCaller,
      startTime: this.startTime,
      marks: this.marks,
      callTimeMarks: this.callTimeMarks,
      stats: this.stats,
      endReason: this.endReason,
      openCount: this.openCount,
      lastUpdated: this.lastUpdated,
      accumulated: this.callTime(),
    });
  }

  static fromJSON(text: string, clocks: Clocks, staleMs?: number): CallSummary | null {
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(text);
    } catch {
      return null;
    }
    if (typeof o !== 'object' || o === null) return null;
    if (typeof o.version !== 'number' || o.version < OLDEST_SUPPORTED_VERSION) return null;
    for (const k of ['peerId', 'callId', 'isCaller', 'startTime', 'marks', 'lastUpdated'])
      if (!Object.prototype.hasOwnProperty.call(o, k)) return null;
    const s = new CallSummary({
      peerId: String(o.peerId),
      callId: String(o.callId),
      isCaller: !!o.isCaller,
      clocks,
      staleMs,
    });
    s.version = o.version;
    s.startTime = o.startTime as number;
    s.marks = { ...(o.marks as Record<string, number>) };
    s.callTimeMarks = { ...((o.callTimeMarks as Record<string, number>) ?? {}) };
    s.stats = { ...((o.stats as Record<string, RunningStat>) ?? {}) };
    s.endReason = (o.endReason as string | null) ?? null;
    s.openCount = (o.openCount as number) ?? 0;
    s.lastUpdated = o.lastUpdated as number;
    // Dồn từ bản đã lưu; monoBase là "bây giờ" của trang mới, nên quãng cửa sổ đóng không được tính.
    s.accumulated = (o.accumulated as number) ?? 0;
    return s;
  }
}

/** Kho chuỗi tối thiểu, như localStorage. */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface Entry {
  t: number;
  d: string;
}
type Table = Record<string, Entry>;

export interface StoreOptions {
  kv: KV;
  clocks: Clocks;
  key?: string;
  orphanMs?: number;
  retries?: number;
  /** Hẹn thử lại; mặc định setTimeout 2 giây. Lượt thử lại đầu tiên chạy ngay. */
  schedule?: (fn: () => void) => void;
  onError?: (msg: string) => void;
}

export class SummaryStore {
  private readonly kv: KV;
  private readonly clocks: Clocks;
  private readonly key: string;
  private readonly orphanMs: number;
  private readonly retries: number;
  private readonly schedule: (fn: () => void) => void;
  private readonly onError: (msg: string) => void;

  constructor(o: StoreOptions) {
    this.kv = o.kv;
    this.clocks = o.clocks;
    this.key = o.key ?? 'call_summaries';
    this.orphanMs = o.orphanMs ?? 3 * 60_000;
    this.retries = o.retries ?? 3;
    this.schedule = o.schedule ?? ((fn) => setTimeout(fn, 2000));
    this.onError = o.onError ?? (() => {});
  }

  private read(): Table {
    try {
      return JSON.parse(this.kv.getItem(this.key) ?? '{}') as Table;
    } catch {
      return {};
    }
  }

  /**
   * Đọc, sửa, rồi đọc lại và so chuỗi: khác thì có tab khác vừa ghi, làm lại. Lưu ý: giữa lần đọc
   * lại và lần ghi vẫn còn một khe nhỏ, nên đây là giảm va chạm chứ không phải khoá thật.
   */
  update(mutate: (t: Table) => Table | null, left = this.retries, delayed = false): void {
    const before = this.kv.getItem(this.key);
    const next = mutate(this.read());
    if (next === null) return;
    if (this.kv.getItem(this.key) === before) {
      this.kv.setItem(this.key, JSON.stringify(next));
      return;
    }
    if (left <= 0) {
      this.onError('không ghi được sau khi thử lại');
      return;
    }
    this.onError('có tab khác vừa ghi, thử lại');
    const again = () => this.update(mutate, left - 1, true);
    if (delayed) this.schedule(again);
    else again();
  }

  put(s: CallSummary): void {
    this.update((t) => {
      const old = t[s.key] && CallSummary.fromJSON(t[s.key].d, this.clocks);
      if (old && old.lastUpdated > s.lastUpdated) return null; // bản trong kho mới hơn
      t[s.key] = { t: this.clocks.wall(), d: s.toJSON() };
      return t;
    });
  }

  get(peerId: string, callId: string): CallSummary | null {
    const e = this.read()[`${peerId}:${callId}`];
    return e ? CallSummary.fromJSON(e.d, this.clocks) : null;
  }

  remove(keys: string[]): void {
    this.update((t) => {
      for (const k of keys) delete t[k];
      return t;
    });
  }

  /** Mục không được ghi trong `orphanMs`: trang của nó đã đóng hoặc treo. */
  orphans(): CallSummary[] {
    const now = this.clocks.wall();
    const out: CallSummary[] = [];
    for (const e of Object.values(this.read())) {
      if (now - e.t < this.orphanMs) continue;
      const s = CallSummary.fromJSON(e.d, this.clocks);
      if (s) out.push(s);
    }
    return out;
  }

  /** Gửi các bản mồ côi rồi xoá chúng; trả số bản đã gửi. */
  flushOrphans(send: (s: CallSummary) => void): number {
    const list = this.orphans();
    list.forEach(send);
    if (list.length) this.remove(list.map((s) => s.key));
    return list.length;
  }

  raw(): Table {
    return this.read();
  }
}

/** Mở cửa sổ gọi: lấy bản đã lưu nếu có, không thì tạo mới (và báo là thiếu). */
export function restoreOrCreate(
  store: SummaryStore,
  o: SummaryOptions,
): { summary: CallSummary; restored: boolean } {
  const old = store.get(o.peerId, o.callId);
  if (old) return { summary: old, restored: true };
  const s = new CallSummary(o);
  s.mark('started');
  return { summary: s, restored: false };
}
