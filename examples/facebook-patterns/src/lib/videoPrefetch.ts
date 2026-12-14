/**
 * Tải trước vài đoạn đầu của video sắp xem, giữ trong một cache dùng một lần,
 * hết hạn sau vài giây. Ý tưởng từ VideoDashPrefetchCache của Facebook; đây là
 * bản viết lại, không phải mã của Meta.
 */

export interface ByteRange {
  url: string;
  start: number;
  /** byte cuối, tính cả (như header Range). */
  end: number;
}

/**
 * Khoá cache: bỏ các tham số ký và hết hạn mà CDN đổi theo từng lần cấp URL,
 * để hai URL cùng một file trúng cùng một ô. Bản gốc bỏ `oh`, `__gda__` và mọi
 * tham số bắt đầu bằng `_nc`.
 */
export function cacheKey(url: string, drop: { names?: string[]; prefixes?: string[] } = { names: ['oh', '__gda__'], prefixes: ['_nc'] }): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  for (const k of [...u.searchParams.keys()]) {
    if (drop.names?.includes(k) || drop.prefixes?.some((p) => k.startsWith(p))) u.searchParams.delete(k);
  }
  return u.toString();
}

export function rangeKey(r: ByteRange): string {
  return `${cacheKey(r.url)}#${r.start}-${r.end}`;
}

/** Gộp các đoạn cùng URL thành một đoạn [min start, max end]; khác URL thì không gộp. */
export function consolidate(ranges: readonly ByteRange[]): ByteRange | null {
  if (ranges.length === 0) return null;
  const url = ranges[0].url;
  if (ranges.some((r) => r.url !== url)) return null;
  return { url, start: Math.min(...ranges.map((r) => r.start)), end: Math.max(...ranges.map((r) => r.end)) };
}

/** Số byte tải thừa vì gộp: các khe giữa những đoạn không liền nhau. */
export function wastedBytes(ranges: readonly ByteRange[]): number {
  const merged = consolidate(ranges);
  if (!merged) return 0;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  let covered = 0;
  let curStart = -1;
  let curEnd = -2;
  for (const r of sorted) {
    if (r.start > curEnd + 1) {
      if (curEnd >= curStart && curStart >= 0) covered += curEnd - curStart + 1;
      curStart = r.start;
      curEnd = r.end;
    } else curEnd = Math.max(curEnd, r.end);
  }
  if (curStart >= 0) covered += curEnd - curStart + 1;
  return merged.end - merged.start + 1 - covered;
}

/**
 * Cắt một đoạn ra khỏi phản hồi đã gộp. Phản hồi bắt đầu ở `merged.start`,
 * nên phải trừ đi. Bản gốc cắt theo `start` tuyệt đối, chỉ đúng khi đoạn đầu
 * tiên bắt đầu từ byte 0 (thường là init segment).
 */
export function sliceFromMerged(buf: ArrayBuffer, merged: ByteRange, r: ByteRange, absoluteLikeOriginal = false): ArrayBuffer {
  const base = absoluteLikeOriginal ? 0 : merged.start;
  return buf.slice(r.start - base, r.end - base + 1);
}

export interface Representation {
  id: string;
  bandwidth: number;
}

/**
 * Chọn chất lượng để tải trước: bắt đầu từ bản mặc định, lấy bản cao nhất
 * mà băng thông ước lượng vẫn lớn hơn. Không có ước lượng thì giữ mặc định.
 */
export function pickRepresentation<T extends Representation>(reps: readonly T[], bandwidth: number | null, isDefault: (r: T) => boolean): T | undefined {
  let chosen = reps.find(isDefault);
  if (!bandwidth) return chosen;
  for (const r of reps) {
    const cur = chosen?.bandwidth ?? 0;
    if (cur > r.bandwidth) continue;
    if (bandwidth > r.bandwidth) chosen = r;
  }
  return chosen;
}

export interface PrefetchBatch {
  videoId: string;
  ranges: ByteRange[];
}

export interface PrefetchOptions {
  fetchRange: (r: ByteRange, signal: AbortSignal) => Promise<ArrayBuffer>;
  /** Mục chưa dùng tới sau ngần này thì bỏ. Bản gốc: 5 giây. */
  ttlMs?: number;
  /** Số video tải trước cùng lúc; 0 là không giới hạn. */
  maxConcurrent?: number;
  /** Gộp các đoạn cùng URL thành một request. */
  consolidate?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  onEvent?: (e: { type: 'sent' | 'hit' | 'miss' | 'expired' | 'queued' | 'aborted'; key?: string; videoId?: string }) => void;
}

export function createPrefetchCache(o: PrefetchOptions) {
  const ttl = o.ttlMs ?? 5000;
  const max = o.maxConcurrent ?? 2;
  const setT = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = o.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const entries = new Map<string, { promise: Promise<ArrayBuffer>; timer: unknown }>();
  const controllers = new Set<AbortController>();
  const queue: PrefetchBatch[] = [];
  let running = 0;

  const put = (key: string, promise: Promise<ArrayBuffer>) => {
    promise.catch(() => {}); // lỗi chỉ hiện ra khi có người lấy
    const timer = setT(() => {
      if (entries.delete(key)) o.onEvent?.({ type: 'expired', key });
    }, ttl);
    entries.set(key, { promise, timer });
  };

  const run = (batch: PrefetchBatch) => {
    running++;
    const todo = batch.ranges.filter((r) => !entries.has(rangeKey(r)));
    const ctrl = new AbortController();
    controllers.add(ctrl);
    const merged = o.consolidate ? consolidate(todo) : null;
    let promises: Promise<ArrayBuffer>[];
    if (merged && todo.length > 1) {
      const whole = o.fetchRange(merged, ctrl.signal);
      o.onEvent?.({ type: 'sent', key: rangeKey(merged), videoId: batch.videoId });
      promises = todo.map((r) => {
        const p = whole.then((buf) => sliceFromMerged(buf, merged, r));
        put(rangeKey(r), p);
        return p;
      });
    } else {
      promises = todo.map((r) => {
        const p = o.fetchRange(r, ctrl.signal);
        o.onEvent?.({ type: 'sent', key: rangeKey(r), videoId: batch.videoId });
        put(rangeKey(r), p);
        return p;
      });
    }
    Promise.allSettled(promises).then(() => {
      controllers.delete(ctrl);
      running--;
      const next = queue.shift();
      if (next) run(next);
    });
  };

  return {
    /** Xếp một lô tải trước; vượt giới hạn thì vào hàng đợi. */
    prefetch(batch: PrefetchBatch) {
      if (max === 0 || running < max) run(batch);
      else {
        queue.push(batch);
        o.onEvent?.({ type: 'queued', videoId: batch.videoId });
      }
    },
    has: (r: ByteRange) => entries.has(rangeKey(r)),
    /** Lấy và xoá: mỗi mục chỉ dùng một lần. Trượt thì trả undefined để trình phát tự tải. */
    take(r: ByteRange): Promise<ArrayBuffer> | undefined {
      const key = rangeKey(r);
      const e = entries.get(key);
      if (!e) {
        o.onEvent?.({ type: 'miss', key });
        return undefined;
      }
      clearT(e.timer);
      entries.delete(key);
      o.onEvent?.({ type: 'hit', key });
      return e.promise;
    },
    /** Rời trang: huỷ mọi request đang chạy, xoá cache và hàng đợi. */
    abortAll() {
      for (const c of controllers) c.abort();
      controllers.clear();
      for (const e of entries.values()) clearT(e.timer);
      entries.clear();
      queue.length = 0;
      o.onEvent?.({ type: 'aborted' });
    },
    size: () => entries.size,
    pending: () => queue.length,
    running: () => running,
  };
}
