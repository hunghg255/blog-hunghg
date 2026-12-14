/**
 * Tải dữ liệu cho bảng lớn theo từng ô (hàng × cột) thay vì theo cả hàng:
 * - component xin đúng ô nó vẽ: getField(hàng, cột); ô chưa có thì vào hàng đợi;
 * - các ô xin trong cùng một tick gộp thành request: tập hàng × tập cột, nên có thể lấy thừa
 *   vài ô chưa ai xin, đổi lại máy chủ chỉ cần một câu truy vấn hình chữ nhật;
 * - kích thước mỗi lô tính theo số ô: (số cột trong lô) × chunkSize, để mỗi request
 *   mang khoảng chunkSize hàng dù bảng hiện 3 hay 30 cột;
 * - hàng không có trong phản hồi thì mọi ô xin cho hàng đó thành lỗi;
 * - mỗi ô có bộ đếm số lần đã nhận phản hồi, để phản hồi cũ không ghi đè trạng thái mới;
 * - getFields trả lại cùng object khi các ô bên trong không đổi, để React.memo bỏ qua render.
 * Ý tưởng từ FieldGranularLoadObjectMap của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export type Cell<V = unknown> =
  | { status: 'empty' }
  | { status: 'loading' }
  | { status: 'value'; value: V | undefined }
  | { status: 'error'; error: Error };

export type Loader<K extends string, F extends string> = (
  keys: K[],
  fields: F[],
) => Promise<Partial<Record<K, Partial<Record<F, unknown>>>>>;

export interface FieldLoaderOptions<K extends string, F extends string> {
  load: Loader<K, F>;
  /** Số hàng ước lượng mỗi request. */
  chunkSize?: number;
  /** Lên lịch gom lô. Mặc định chờ hết tick hiện tại. */
  schedule?: (fn: () => void) => void;
  /** Gọi mỗi khi có ô đổi trạng thái. */
  onChange?: () => void;
}

export interface LoaderStats {
  requests: number;
  cellsAsked: number;
  cellsReceived: number;
  /** Ô có trong phản hồi nhưng không ai xin trong lô đó (do request hình chữ nhật). */
  overFetched: number;
}

const EMPTY: Cell = Object.freeze({ status: 'empty' });
const LOADING: Cell = Object.freeze({ status: 'loading' });

export function createFieldLoader<K extends string, F extends string>(o: FieldLoaderOptions<K, F>) {
  const chunkSize = o.chunkSize ?? 25;
  const schedule = o.schedule ?? ((fn) => setTimeout(fn, 0));
  const cells = new Map<string, Cell>();
  const requested = new Set<string>();
  const responses = new Map<string, number>();
  const stable = new Map<string, Record<string, Cell>>();
  let queue: Array<{ key: K; field: F; seen: number }> = [];
  let scheduled = false;
  const stats: LoaderStats = { requests: 0, cellsAsked: 0, cellsReceived: 0, overFetched: 0 };

  const id = (key: K, field: F) => JSON.stringify([key, field]);

  function set(cellId: string, c: Cell) {
    cells.set(cellId, c);
  }

  function flush() {
    scheduled = false;
    const batch = queue;
    queue = [];
    if (batch.length === 0) return;
    const fieldCount = new Set(batch.map((p) => p.field)).size;
    const pairsPerChunk = Math.max(1, fieldCount * chunkSize);
    for (let i = 0; i < batch.length; i += pairsPerChunk) sendChunk(batch.slice(i, i + pairsPerChunk));
    o.onChange?.();
  }

  function sendChunk(chunk: Array<{ key: K; field: F; seen: number }>) {
    const keys = [...new Set(chunk.map((p) => p.key))];
    const fields = [...new Set(chunk.map((p) => p.field))];
    const askedIds = new Set(chunk.map((p) => id(p.key, p.field)));
    // chỉ đánh dấu "đang tải" nếu từ lúc xếp hàng tới giờ ô chưa nhận phản hồi nào
    // (một request cũ hơn có thể đã trả về trong lúc chờ gom lô)
    for (const p of chunk) {
      const cid = id(p.key, p.field);
      if ((responses.get(cid) ?? 0) <= p.seen) set(cid, LOADING);
    }
    stats.requests++;
    stats.cellsAsked += chunk.length;

    const apply = (key: K, field: F, c: Cell) => {
      const cid = id(key, field);
      responses.set(cid, (responses.get(cid) ?? 0) + 1);
      set(cid, c);
      requested.delete(cid);
      stats.cellsReceived++;
      if (!askedIds.has(cid)) stats.overFetched++;
    };

    o.load(keys, fields).then(
      (res) => {
        for (const k of keys) {
          const row = res[k];
          for (const f of fields) {
            if (row != null) apply(k, f, { status: 'value', value: row[f] });
            else apply(k, f, { status: 'error', error: new Error(`Không có hàng ${k}`) });
          }
        }
        o.onChange?.();
      },
      (err) => {
        const e = err instanceof Error ? err : new Error(String(err));
        for (const k of keys) for (const f of fields) apply(k, f, { status: 'error', error: e });
        o.onChange?.();
      },
    );
  }

  function getField(key: K, field: F): Cell {
    const cid = id(key, field);
    const c = cells.get(cid) ?? EMPTY;
    if (c.status === 'empty' && !requested.has(cid)) {
      requested.add(cid);
      queue.push({ key, field, seen: responses.get(cid) ?? 0 });
      if (!scheduled) {
        scheduled = true;
        schedule(flush);
      }
    }
    return c;
  }

  return {
    getField,
    /** Đọc ô từ cache, không xin tải. */
    peek: (key: K, field: F): Cell => cells.get(id(key, field)) ?? EMPTY,

    /**
     * Object {cột: ô} cho một hàng. Nếu mọi ô vẫn là object cũ (so nông)
     * thì trả lại đúng object lần trước.
     */
    getFields(key: K, fields: F[]): Record<string, Cell> {
      const memoKey = JSON.stringify([key, fields]);
      const next: Record<string, Cell> = {};
      for (const f of fields) next[f] = getField(key, f);
      const prev = stable.get(memoKey);
      if (prev && shallowEqual(prev, next)) return prev;
      stable.set(memoKey, next);
      return next;
    },

    /** Bỏ ô khỏi cache để lần đọc sau tải lại. */
    invalidate(key: K, field?: F) {
      for (const cid of [...cells.keys()]) {
        const [k, f] = JSON.parse(cid) as [K, F];
        if (k === key && (field === undefined || f === field)) cells.delete(cid);
      }
      o.onChange?.();
    },

    /** Xoá mọi ô lỗi để lần đọc sau thử lại. */
    clearErrors() {
      for (const [cid, c] of cells) if (c.status === 'error') cells.delete(cid);
      o.onChange?.();
    },

    stats: (): LoaderStats => ({ ...stats }),
    flushNow: flush,
  };
}

export function shallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is(a[k], b[k]));
}
