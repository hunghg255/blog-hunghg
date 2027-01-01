/**
 * Một việc, nhiều người chờ: ai cũng rút lui được, và chỉ khi người cuối cùng rút thì việc mới bị huỷ thật.
 * Theo ý tưởng helpers/sharedOperation.ts của Telegram Web K. Viết lại từ đầu.
 */
const abortError = () => new DOMException('Đã huỷ', 'AbortError');

interface Operation<T> {
  promise: Promise<T>;
  controller: AbortController;
  waiters: Set<object>;
  /** có người chờ mà không đưa signal: người đó không bao giờ rút, nên không được huỷ */
  pinned: boolean;
}

export class SharedOperations<K, T> {
  private running = new Map<K, Operation<T>>();

  /** `run` chỉ nhận signal CHUNG. Signal riêng của từng người không bao giờ tới được đây. */
  join(key: K, run: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError());
    const operation = this.running.get(key) ?? this.start(key, run);
    if (!signal) {
      operation.pinned = true;
      return operation.promise;
    }

    const waiter = {};
    operation.waiters.add(waiter);
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        operation.waiters.delete(waiter);
        reject(abortError()); // trả lời người này ngay, dù việc chung còn chạy
        if (operation.waiters.size || operation.pinned) return;
        this.forget(key, operation); // quên trước khi huỷ: người tới sau phải bắt đầu một việc mới
        operation.controller.abort();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      operation.promise.then(resolve, reject).finally(() => {
        operation.waiters.delete(waiter);
        signal.removeEventListener('abort', onAbort);
      });
    });
  }

  waiting(key: K) {
    return this.running.get(key)?.waiters.size ?? 0;
  }

  private start(key: K, run: (signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    const operation: Operation<T> = { promise: run(controller.signal), controller, waiters: new Set(), pinned: false };
    this.running.set(key, operation);
    const done = () => this.forget(key, operation);
    operation.promise.then(done, done);
    return operation;
  }

  private forget(key: K, operation: Operation<T>) {
    // chỉ xoá đúng việc của mình, không xoá nhầm việc mới mang cùng khoá
    if (this.running.get(key) === operation) this.running.delete(key);
  }
}
