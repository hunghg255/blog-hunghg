/**
 * Gửi video theo từng phần (chunk) với timeout tính theo tốc độ đo được, và chia đôi phần khi bị
 * timeout.
 *
 * - Tốc độ (byte/ms) chỉ đo khi server báo offset kế tiếp đúng bằng điểm cuối phần vừa gửi, tức là
 *   nhận đủ. Nhận thiếu, lỗi, timeout thì xoá tốc độ: lượt sau dùng tốc độ giả định thấp.
 * - Timeout của một phần = số byte / tốc độ × `timeoutPercent` / 100, không dưới 30 giây. Chưa có tốc
 *   độ thì giả định 10 byte/ms (khoảng 10 KB/s), nên phần đầu tiên được chờ rất lâu.
 * - Timeout thì huỷ request, cắt phần còn một nửa (không dưới `minChunk`) rồi gửi lại từ cùng offset.
 *   Hết lượt thử thì báo lỗi "mất mạng", loại lỗi tạm thời.
 * - Ba bộ đếm thử lại tách riêng: lỗi đường truyền, lỗi server, timeout. Thành công thì về 0 cả ba;
 *   lỗi đường truyền xoá bộ đếm timeout; có mạng lại thì xoá bộ đếm đường truyền và timeout.
 * - Server có thể trả offset khác điều client nghĩ (đã nhận nhiều hơn, hoặc ít hơn): client tin server,
 *   đặt lại khoảng rồi gửi tiếp.
 * - Chờ giữa hai lượt thử: base^n giây, chế độ resumable thì trần 8 giây.
 *
 * Ý tưởng từ VideoUploadReceiveRequestManager của Facebook. Đây là bản viết lại. Ở bản gốc, mức sàn
 * khi chia đôi là cỡ phần của request đầu tiên, nên chia đôi chỉ thu nhỏ được phần mà server đã nới
 * rộng; bản này cho chọn sàn riêng.
 */

export const MIN_TIMEOUT_MS = 30_000;
export const ASSUMED_SPEED = 10; // byte/ms khi chưa đo được

export function chunkTimeout(bytes: number, speed: number | null, timeoutPercent: number): number {
  const s = speed != null && speed > 0 ? speed : ASSUMED_SPEED;
  return Math.max(Math.floor(((bytes / s) * timeoutPercent) / 100), MIN_TIMEOUT_MS);
}

/** Tốc độ của phần vừa gửi, hoặc null nếu server không nhận đủ phần đó. */
export function measureSpeed(start: number, end: number, elapsedMs: number, serverNextStart: number): number | null {
  if (serverNextStart !== end) return null;
  return Math.floor((end - start) / Math.max(1, elapsedMs));
}

/** Cắt phần còn một nửa, không dưới minChunk và không vượt điểm cuối cũ. */
export function shrinkOnTimeout(start: number, end: number, minChunk: number): number {
  const size = Math.max(Math.floor((end - start) / 2), minChunk);
  return Math.min(end, start + size);
}

/** Khoảng kế tiếp theo phản hồi của server; client tự đặt cỡ phần thì không vượt cỡ đó. */
export function nextRange(
  serverStart: number,
  serverEnd: number,
  clientChunk: number | null,
  partitionEnd: number,
): { start: number; end: number } {
  const end = clientChunk ? serverStart + Math.min(partitionEnd - serverStart, clientChunk) : serverEnd;
  return { start: serverStart, end };
}

export function backoffMs(base: number, attempt: number, resumable: boolean, capMs = 0): number {
  let d = resumable ? Math.min(base ** attempt, 8) * 1000 : base ** attempt * 1000;
  if (capMs > 0) d = Math.min(d, capMs);
  return d;
}

export interface RetryCounters {
  transport: number;
  server: number;
  timeout: number;
}

export type Outcome = 'success' | 'transport' | 'server' | 'timeout' | 'online';

/** Cập nhật ba bộ đếm theo kết quả một lượt, như bản gốc. */
export function updateCounters(c: RetryCounters, o: Outcome): RetryCounters {
  switch (o) {
    case 'success':
      return { transport: 0, server: 0, timeout: 0 };
    case 'transport':
      return { ...c, transport: c.transport + 1, timeout: 0 };
    case 'server':
      return { transport: 0, server: c.server + 1, timeout: 0 };
    case 'timeout':
      return { ...c, timeout: c.timeout + 1 };
    case 'online':
      return { ...c, transport: 0, timeout: 0 };
  }
}

export interface UploaderOptions {
  fileSize: number;
  chunk: number;
  minChunk: number;
  timeoutPercent?: number;
  maxTimeoutRetries?: number;
}

export interface StepLog {
  kind: 'sent' | 'timeout' | 'failed' | 'done';
  start: number;
  end: number;
  timeoutMs: number;
  tookMs: number;
  speed: number | null;
}

/**
 * Bộ mô phỏng dùng đồng hồ ảo: mỗi `step(networkSpeed)` gửi một phần với tốc độ mạng cho trước (byte/ms)
 * và trả điều đã xảy ra. Server luôn nhận đủ nếu không timeout.
 */
export class ChunkUploader {
  start = 0;
  end: number;
  speed: number | null = null;
  counters: RetryCounters = { transport: 0, server: 0, timeout: 0 };
  clock = 0;
  finished = false;
  failed = false;
  private readonly o: Required<UploaderOptions>;

  constructor(o: UploaderOptions) {
    this.o = { timeoutPercent: 200, maxTimeoutRetries: 4, ...o };
    this.end = Math.min(o.chunk, o.fileSize);
  }

  get progress(): number {
    return this.start / this.o.fileSize;
  }

  step(networkSpeed: number): StepLog {
    const { start, end } = this;
    if (this.finished || this.failed) return { kind: 'done', start, end, timeoutMs: 0, tookMs: 0, speed: this.speed };
    const timeoutMs = chunkTimeout(end - start, this.speed, this.o.timeoutPercent);
    const need = (end - start) / Math.max(networkSpeed, 1e-9);
    if (need > timeoutMs) {
      this.clock += timeoutMs;
      this.speed = null;
      this.counters = updateCounters(this.counters, 'timeout');
      if (this.counters.timeout > this.o.maxTimeoutRetries) {
        this.failed = true;
        return { kind: 'failed', start, end, timeoutMs, tookMs: timeoutMs, speed: null };
      }
      this.end = shrinkOnTimeout(start, end, this.o.minChunk);
      return { kind: 'timeout', start, end, timeoutMs, tookMs: timeoutMs, speed: null };
    }
    const took = Math.ceil(need);
    this.clock += took;
    this.speed = measureSpeed(start, end, took, end);
    this.counters = updateCounters(this.counters, 'success');
    const next = nextRange(end, end, this.o.chunk, this.o.fileSize);
    this.start = next.start;
    this.end = next.end;
    if (this.start >= this.o.fileSize) this.finished = true;
    return { kind: 'sent', start, end, timeoutMs, tookMs: took, speed: this.speed };
  }

  /** Mạng trở lại: xoá bộ đếm đường truyền và timeout. */
  online(): void {
    this.counters = updateCounters(this.counters, 'online');
  }
}
