/**
 * Hàng đợi tải ảnh lên với số luồng song song có giới hạn:
 * - bước chuẩn bị (thu nhỏ JPEG) chạy ngay trong lượt của hàng đợi, nên cũng chịu giới hạn song song:
 *   không có chuyện 50 ảnh cùng giải mã một lúc;
 * - chỉ thu nhỏ JPEG; file sau khi thu nhỏ giữ lại id, tên và lastModified của file gốc,
 *   kèm kích thước gốc để máy chủ biết ảnh đã qua xử lý;
 * - lần thử lại chen lên đầu hàng thay vì xếp cuối, và chờ base × 2^(số lần đã thử) trước khi vào lại;
 * - huỷ một ảnh đang gửi không chắc ảnh chưa tới máy chủ: nếu phản hồi thành công vẫn về sau khi huỷ,
 *   phát sự kiện riêng kèm id phía máy chủ để ứng dụng xoá ảnh đó (tuỳ chọn abortInFlight).
 * Ý tưởng từ HTML5UploadAdapter, AsyncUploadQueue của Facebook (lớp cơ sở AsyncUploadBase không có
 * trong bundle đã đọc). Đây là bản viết lại, không phải mã của Meta.
 */

export interface UploadFile {
  id: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
  /** Dữ liệu thật (Blob trong trình duyệt). Hàng đợi không đọc tới. */
  data?: unknown;
}

export interface PreparedExtra {
  resized: boolean;
  originalWidth?: number;
  originalHeight?: number;
}

export type Prepare = (f: UploadFile) => Promise<{ file: UploadFile; width?: number; height?: number } | null>;

export interface SendResult {
  serverId: string;
}

export type Send = (
  f: UploadFile,
  params: { retry: number; extra: PreparedExtra },
  signal: AbortSignal,
  onProgress: (loaded: number) => void,
) => Promise<SendResult>;

export type UploadEvent =
  | { type: 'start'; id: string; retry: number; size: number }
  | { type: 'prepare-start'; id: string }
  | { type: 'prepare-done'; id: string; skipped: boolean; originalSize: number; preparedSize: number; ms: number }
  | { type: 'progress'; id: string; loaded: number }
  | { type: 'retry'; id: string; retry: number; delayMs: number; error: string }
  | { type: 'failed'; id: string; error: string }
  | { type: 'done'; id: string; serverId: string; retriesNeeded: number }
  | { type: 'canceled'; id: string }
  | { type: 'canceled-but-uploaded'; id: string; serverId: string };

export interface UploadQueueOptions {
  maxParallel: number;
  maxRetries?: number;
  retryBaseMs?: number;
  prepare?: Prepare;
  send: Send;
  onEvent?: (e: UploadEvent) => void;
  /**
   * true (mặc định): huỷ thì cắt request đang gửi. Nhanh, nhưng nếu máy chủ đã lưu ảnh
   * thì phía trình duyệt không bao giờ biết. false: để request chạy nốt, nếu thành công
   * thì phát canceled-but-uploaded để ứng dụng xoá.
   */
  abortInFlight?: boolean;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

interface Item {
  file: UploadFile;
  retry: number;
  extra: PreparedExtra;
  controller: AbortController | null;
  canceled: boolean;
}

export const isJpeg = (type: string) => /^image\/p?jpe?g$/i.test(type);

export function createUploadQueue(o: UploadQueueOptions) {
  const maxRetries = o.maxRetries ?? 0;
  const base = o.retryBaseMs ?? 250;
  const now = o.now ?? (() => performance.now());
  const setTimer = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const abortInFlight = o.abortInFlight ?? true;
  const emit = (e: UploadEvent) => o.onEvent?.(e);

  const waiting: Item[] = [];
  const running = new Set<Item>();
  const byId = new Map<string, Item>();

  function pump() {
    while (running.size < o.maxParallel && waiting.length > 0) {
      const item = waiting.shift()!;
      running.add(item);
      void run(item);
    }
  }

  async function run(item: Item) {
    const id = item.file.id;
    emit({ type: 'start', id, retry: item.retry, size: item.file.size });
    try {
      // chỉ chuẩn bị ở lần đầu; lần thử lại dùng lại file đã thu nhỏ
      if (item.retry === 0 && o.prepare && isJpeg(item.file.type)) {
        emit({ type: 'prepare-start', id });
        const t0 = now();
        const originalSize = item.file.size;
        let skipped = true;
        try {
          const out = await o.prepare(item.file);
          if (out && !item.canceled) {
            skipped = false;
            item.file = { ...out.file, id, name: item.file.name, lastModified: item.file.lastModified };
            item.extra = { resized: true, originalWidth: out.width, originalHeight: out.height };
          }
        } catch {
          // thu nhỏ lỗi thì gửi bản gốc, không bỏ ảnh
        }
        emit({ type: 'prepare-done', id, skipped, originalSize, preparedSize: item.file.size, ms: now() - t0 });
      }
      if (item.canceled) return;
      item.controller = new AbortController();
      const res = await o.send(item.file, { retry: item.retry, extra: item.extra }, item.controller.signal, (loaded) =>
        emit({ type: 'progress', id, loaded }),
      );
      if (item.canceled) emit({ type: 'canceled-but-uploaded', id, serverId: res.serverId });
      else {
        byId.delete(id);
        emit({ type: 'done', id, serverId: res.serverId, retriesNeeded: item.retry });
      }
    } catch (err) {
      if (item.canceled) return;
      const msg = err instanceof Error ? err.message : String(err);
      const delayMs = base * 2 ** item.retry;
      if (item.retry < maxRetries) {
        item.retry++;
        emit({ type: 'retry', id, retry: item.retry, delayMs, error: msg });
        setTimer(() => {
          if (item.canceled) return;
          waiting.unshift(item);
          pump();
        }, delayMs);
      } else {
        byId.delete(id);
        emit({ type: 'failed', id, error: msg });
      }
    } finally {
      running.delete(item);
      pump();
    }
  }

  return {
    enqueue(file: UploadFile) {
      if (byId.has(file.id)) throw new Error('Trùng id ' + file.id);
      const item: Item = { file, retry: 0, extra: { resized: false }, controller: null, canceled: false };
      byId.set(file.id, item);
      waiting.push(item);
      pump();
    },
    cancel(id: string): boolean {
      const item = byId.get(id);
      if (!item) return false;
      item.canceled = true;
      byId.delete(id);
      const i = waiting.indexOf(item);
      if (i >= 0) waiting.splice(i, 1);
      if (abortInFlight) item.controller?.abort();
      emit({ type: 'canceled', id });
      return true;
    },
    cancelAll() {
      for (const id of [...byId.keys()]) this.cancel(id);
    },
    counts: () => ({ waiting: waiting.length, running: running.size, tracked: byId.size }),
  };
}

/** Kích thước sau khi co ảnh vào khung tối đa, giữ tỉ lệ, không phóng to. */
export function fitWithin(w: number, h: number, maxW: number, maxH: number): { width: number; height: number } {
  const scale = Math.min(1, maxW / w, maxH / h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}
