/**
 * Hàng đợi ghi có áp lực ngược (backpressure), theo đúng mô hình của WritableStream:
 * - mỗi chunk có "kích thước" (mặc định 1), hàng đợi cộng dồn kích thước;
 * - desiredSize = highWaterMark - tổng kích thước đang chờ; <= 0 nghĩa là "chậm lại";
 * - ready là promise treo khi đang phải chậm lại, xong khi hàng đợi vơi;
 * - mỗi lúc chỉ có một lần ghi đang chạy, ghi xong mới lấy chunk tiếp;
 * - close xếp hàng như một chunk kích thước 0, chạy sau mọi chunk trước nó;
 * - hàm size ném lỗi hay sink ghi lỗi thì cả hàng đợi chuyển sang lỗi, mọi lần ghi đang chờ bị từ chối.
 * Ý tưởng từ WritableStreamPolyfill (bản cài đặt tham chiếu của chuẩn Streams) trong bundle Facebook.
 * Đây là bản viết lại thu gọn, không phải mã của Meta hay của WHATWG.
 */

export interface Sink<T> {
  start?(): void | Promise<void>;
  write(chunk: T): void | Promise<void>;
  close?(): void | Promise<void>;
  abort?(reason: unknown): void | Promise<void>;
}

export interface Strategy<T> {
  highWaterMark?: number;
  size?(chunk: T): number;
}

export type QueueState = 'starting' | 'writable' | 'closing' | 'closed' | 'errored';

export interface QueueEvent {
  type: 'enqueue' | 'write-start' | 'write-end' | 'backpressure' | 'relief' | 'closed' | 'errored';
  desiredSize: number | null;
  detail?: string;
}

interface Pending<T> {
  close: boolean;
  chunk?: T;
  size: number;
  resolve(): void;
  reject(e: unknown): void;
}

export function createWritableQueue<T>(sink: Sink<T>, strategy: Strategy<T> = {}, onEvent?: (e: QueueEvent) => void) {
  const hwm = strategy.highWaterMark ?? 1;
  if (!(hwm >= 0) || Number.isNaN(hwm)) throw new RangeError('highWaterMark phải là số không âm');
  const queue: Pending<T>[] = [];
  let total = 0;
  let state: QueueState = 'starting';
  let started = false;
  let inFlight = false;
  let storedError: unknown;
  let backpressure = false;
  let readyResolve: (() => void) | null = null;
  let readyReject: ((e: unknown) => void) | null = null;
  let ready: Promise<void> = Promise.resolve();

  const desiredSize = (): number | null => {
    if (state === 'errored') return null;
    if (state === 'closed') return 0;
    return hwm - total;
  };
  const emit = (type: QueueEvent['type'], detail?: string) => onEvent?.({ type, desiredSize: desiredSize(), detail });

  const setBackpressure = (on: boolean) => {
    if (on === backpressure) return;
    backpressure = on;
    if (on) {
      ready = new Promise<void>((res, rej) => {
        readyResolve = res;
        readyReject = rej;
      });
      // Không ai chờ ready thì đừng để promise bị từ chối thành lỗi không ai bắt.
      ready.catch(() => {});
      emit('backpressure');
    } else {
      readyResolve?.();
      readyResolve = readyReject = null;
      emit('relief');
    }
  };

  const updateBackpressure = () => {
    if (state === 'writable' || state === 'starting') setBackpressure(total >= hwm);
  };

  function fail(error: unknown) {
    if (state === 'errored' || state === 'closed') return;
    state = 'errored';
    storedError = error;
    for (const p of queue.splice(0)) p.reject(error);
    total = 0;
    readyReject?.(error);
    if (!backpressure) {
      ready = Promise.reject(error);
      ready.catch(() => {});
    }
    readyResolve = readyReject = null;
    emit('errored', String(error));
  }

  function pump() {
    if (!started || inFlight || state === 'errored' || state === 'closed') return;
    const next = queue[0];
    if (!next) return;
    inFlight = true;
    if (next.close) {
      queue.shift();
      Promise.resolve()
        .then(() => sink.close?.())
        .then(
          () => {
            inFlight = false;
            state = 'closed';
            next.resolve();
            emit('closed');
          },
          (e: unknown) => {
            inFlight = false;
            next.reject(e);
            fail(e);
          },
        );
      return;
    }
    emit('write-start');
    Promise.resolve()
      .then(() => sink.write(next.chunk as T))
      .then(
        () => {
          inFlight = false;
          queue.shift();
          total = Math.max(0, total - next.size);
          next.resolve();
          emit('write-end');
          updateBackpressure();
          pump();
        },
        (e: unknown) => {
          inFlight = false;
          queue.shift();
          next.reject(e);
          fail(e);
        },
      );
  }

  // Tính backpressure ngay lúc tạo: highWaterMark 0 nghĩa là chưa ghi gì đã phải chờ.
  updateBackpressure();
  Promise.resolve()
    .then(() => sink.start?.())
    .then(
      () => {
        started = true;
        if (state === 'starting') state = 'writable';
        pump();
      },
      (e: unknown) => {
        started = true;
        fail(e);
      },
    );

  function write(chunk: T): Promise<void> {
    if (state === 'errored') return Promise.reject(storedError);
    if (state === 'closing' || state === 'closed') return Promise.reject(new TypeError('Hàng đợi đang đóng hoặc đã đóng'));
    let size = 1;
    if (strategy.size) {
      try {
        size = strategy.size(chunk);
      } catch (e) {
        fail(e);
        return Promise.reject(e);
      }
    }
    if (!Number.isFinite(size) || size < 0) {
      const e = new RangeError('Kích thước chunk phải là số hữu hạn, không âm');
      fail(e);
      return Promise.reject(e);
    }
    const p = new Promise<void>((resolve, reject) => queue.push({ close: false, chunk, size, resolve, reject }));
    total += size;
    emit('enqueue');
    updateBackpressure();
    pump();
    return p;
  }

  function close(): Promise<void> {
    if (state === 'errored') return Promise.reject(storedError);
    if (state === 'closing' || state === 'closed') return Promise.reject(new TypeError('Đã gọi close rồi'));
    state = 'closing';
    // Đang phải chậm lại thì vẫn mở ready: sau close không còn gì để chờ.
    if (backpressure) {
      readyResolve?.();
      readyResolve = readyReject = null;
      backpressure = false;
    }
    const p = new Promise<void>((resolve, reject) => queue.push({ close: true, size: 0, resolve, reject }));
    pump();
    return p;
  }

  async function abort(reason?: unknown): Promise<void> {
    if (state === 'closed' || state === 'errored') return;
    fail(reason ?? new Error('Đã huỷ'));
    await sink.abort?.(reason);
  }

  return {
    write,
    close,
    abort,
    get ready() {
      return ready;
    },
    get desiredSize() {
      return desiredSize();
    },
    get state() {
      return state;
    },
    get queued() {
      return queue.filter((p) => !p.close).length;
    },
  };
}

export type WritableQueue<T> = ReturnType<typeof createWritableQueue<T>>;

/** Ghi lần lượt, chờ ready trước mỗi chunk: cách dùng đúng để không làm phình hàng đợi. */
export async function writeAll<T>(q: WritableQueue<T>, chunks: Iterable<T>): Promise<void> {
  for (const c of chunks) {
    await q.ready;
    void q.write(c).catch(() => {});
  }
}
