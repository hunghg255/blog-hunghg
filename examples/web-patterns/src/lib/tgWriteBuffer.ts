/**
 * Gom nhiều lần ghi nhỏ vào một giao dịch. Theo ý tưởng SqliteKeyValueAsync của TDLib: ghi khi đủ 100 lần hoặc
 * khi lần ghi đầu tiên đã chờ 10ms, và đọc thì nhìn vào bộ đệm trước. Viết lại từ đầu cho IndexedDB.
 */
export interface Store<V> {
  /** ghi cả nhóm trong một giao dịch; undefined nghĩa là xoá */
  commit(changes: Map<string, V | undefined>): Promise<void>;
  get(key: string): Promise<V | undefined>;
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((ok, fail) => ((resolve = ok), (reject = fail)));
  return { promise, resolve, reject };
}

export class WriteBuffer<V> {
  private pending = new Map<string, V | undefined>();
  /** các nhóm đã rời pending nhưng chưa xuống kho, nhóm mới nhất ở cuối */
  private writing: Map<string, V | undefined>[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private done = deferred();
  private running: Promise<void> = Promise.resolve();
  private calls = 0;
  private store: Store<V>;
  private maxDelay: number;
  private maxCalls: number;
  commits = 0;

  constructor(store: Store<V>, { maxDelay = 10, maxCalls = 100 } = {}) {
    this.store = store;
    this.maxDelay = maxDelay;
    this.maxCalls = maxCalls;
  }

  /** Promise xong khi thay đổi này đã vào kho. */
  set(key: string, value: V | undefined) {
    this.pending.set(key, value); // ghi đè trong bộ đệm: cùng khoá sửa mười lần chỉ tốn một lần ghi
    const { promise } = this.done;
    if (++this.calls >= this.maxCalls) void this.flush();
    // không đặt lại timer ở lần ghi sau, nếu không dòng ghi liên tục sẽ không bao giờ được ghi
    else this.timer ??= setTimeout(() => void this.flush(), this.maxDelay);
    return promise;
  }
  delete(key: string) {
    return this.set(key, undefined);
  }

  /** Luôn thấy giá trị vừa ghi, dù nó chưa xuống kho. */
  async get(key: string) {
    const newest = [this.pending, ...this.writing.slice().reverse()].find((changes) => changes.has(key));
    return newest ? newest.get(key) : this.store.get(key);
  }

  /** Ghi ngay, ví dụ khi trang sắp bị ẩn. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pending.size) return this.running;
    const batch = this.pending;
    const { promise, resolve, reject } = this.done;
    promise.catch(() => {}); // ai không chờ kết quả thì không bị báo lỗi vô chủ
    this.pending = new Map();
    this.done = deferred();
    this.calls = 0;
    this.writing.push(batch);
    // các nhóm nối đuôi nhau, nên giá trị mới không bao giờ bị nhóm cũ ghi đè
    this.running = this.running.then(async () => {
      try {
        await this.store.commit(batch);
        this.commits++;
        resolve();
      } catch (error) {
        reject(error);
      } finally {
        this.writing.shift();
      }
    });
    return promise;
  }
}

const settled = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });

export const openStore = (name: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export function idbStore<V>(db: IDBDatabase): Store<V> {
  return {
    commit(changes) {
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      for (const [key, value] of changes) value === undefined ? store.delete(key) : store.put(value, key);
      return settled(tx);
    },
    get: (key) =>
      new Promise((resolve, reject) => {
        const request = db.transaction('kv').objectStore('kv').get(key);
        request.onsuccess = () => resolve(request.result as V | undefined);
        request.onerror = () => reject(request.error);
      }),
  };
}
