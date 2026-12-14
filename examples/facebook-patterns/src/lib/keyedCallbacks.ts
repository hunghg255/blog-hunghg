/**
 * Viết lại ý tưởng của `CallbackManagerController` + `KeyedCallbackManager` + `BaseAsyncLoader`
 * (facebook.com): một kho dữ liệu theo khoá (id người dùng, id luồng chat...), nơi ai cần dữ liệu thì
 * đăng ký "chạy hàm này khi có đủ các khoá này". Nếu đã đủ thì chạy ngay.
 * - id đăng ký là chỉ số trong một mảng; ô 0 để trống, nên id 0 nghĩa là "đã chạy ngay, không cần huỷ";
 * - mỗi khi kho có thêm dữ liệu, chỉ duyệt các đăng ký đang chờ. Danh sách chờ được thay bằng mảng
 *   mới TRƯỚC khi duyệt, và các hàm chỉ được gọi sau khi đã duyệt xong, nên một hàm đăng ký thêm hay
 *   huỷ đăng ký khác giữa chừng không làm hỏng vòng lặp;
 * - `undefined` nghĩa là chưa có; `null` là một giá trị hợp lệ (ví dụ "không tìm thấy");
 * - bộ tải gom: mọi khoá còn thiếu của mọi đăng ký trong cùng một lượt được gom vào MỘT yêu cầu.
 * Khác bản gốc: `reset` giữ ô 0; bộ tải báo lỗi cho người đăng ký nếu muốn (bản gốc lặng lẽ bỏ);
 * không dùng biến cấp module.
 */

type Values<V> = Record<string, V>;

interface Pending<V> {
  keys: string[];
  fn: (values: Values<V>) => void;
  onError?: (err: unknown) => void;
}

export class KeyedStore<V> {
  private resources: Record<string, V> = {};
  private requests: (Pending<V> | undefined)[] = [undefined];
  private waiting: number[] = [];
  /** lỗi trong một callback không chặn các callback khác */
  onCallbackError: (err: unknown) => void = (e) => console.error(e);

  private collect(keys: string[]): Values<V> | null {
    const out: Values<V> = {};
    for (const k of keys) {
      const v = this.resources[k];
      if (typeof v === 'undefined') return null;
      out[k] = v;
    }
    return out;
  }

  private call(fn: (v: Values<V>) => void, values: Values<V>) {
    try {
      fn(values);
    } catch (e) {
      this.onCallbackError(e);
    }
  }

  /**
   * Chạy `fn` khi có đủ `keys`. Trả 0 nếu đã chạy ngay, ngược lại trả id để huỷ.
   * Khoá null/undefined bị bỏ qua (bản gốc ghi log lỗi).
   */
  executeOrEnqueue(keys: readonly (string | null | undefined)[], fn: (values: Values<V>) => void, onError?: (err: unknown) => void): number {
    const clean = keys.filter((k): k is string => k != null);
    const ready = this.collect(clean);
    if (ready) {
      this.call(fn, ready);
      return 0;
    }
    this.requests.push({ keys: clean, fn, onError });
    const id = this.requests.length - 1;
    this.waiting.push(id);
    return id;
  }

  /** Dạng một khoá: hàm nhận thẳng giá trị. */
  whenReady(key: string, fn: (value: V) => void, onError?: (err: unknown) => void): number {
    return this.executeOrEnqueue([key], (vals) => fn(vals[key]), onError);
  }

  unsubscribe(id: number): void {
    if (id > 0) this.requests[id] = undefined;
  }

  /** Khoá còn thiếu của một đăng ký. id 0 (đã chạy) hoặc đã huỷ thì rỗng. */
  missingFor(id: number): string[] {
    const r = this.requests[id];
    return r ? r.keys.filter((k) => typeof this.resources[k] === 'undefined') : [];
  }

  isWaiting(id: number): boolean {
    return this.requests[id] != null;
  }

  failFor(id: number, err: unknown): void {
    const r = this.requests[id];
    this.requests[id] = undefined;
    r?.onError?.(err);
  }

  get(key: string): V | undefined {
    return this.resources[key];
  }

  keys(): string[] {
    return Object.keys(this.resources);
  }

  set(key: string, value: V): void {
    this.resources[key] = value;
    this.runPossible();
  }

  addMany(values: Values<V>): void {
    Object.assign(this.resources, values);
    this.runPossible();
  }

  reset(): void {
    this.resources = {};
    this.requests = [undefined];
    this.waiting = [];
  }

  pendingCount(): number {
    return this.waiting.filter((id) => this.requests[id]).length;
  }

  private runPossible(): void {
    const list = this.waiting;
    this.waiting = [];
    const ready: { id: number; values: Values<V> }[] = [];
    for (const id of list) {
      const r = this.requests[id];
      if (!r) continue;
      const values = this.collect(r.keys);
      if (values) ready.push({ id, values });
      else this.waiting.push(id);
    }
    for (const { id, values } of ready) {
      const r = this.requests[id];
      if (!r) continue; // một callback trước đó đã huỷ đăng ký này
      this.requests[id] = undefined;
      this.call(r.fn, values);
    }
  }
}

export type FetchMany<V> = (keys: string[]) => Promise<Values<V>>;

export interface BatchLoaderOptions {
  /** hoãn tới lượt sau; mặc định setTimeout 0 */
  schedule?: (fn: () => void) => void;
}

/**
 * Bộ tải gom như `BaseAsyncLoader`: `get` đăng ký vào kho, khoá thiếu được gom lại và tải trong một
 * yêu cầu ở lượt sau. Chỉ một yêu cầu bay cùng lúc; đăng ký tới trong lúc chờ sẽ đi ở yêu cầu kế tiếp.
 */
export function createBatchLoader<V>(fetchMany: FetchMany<V>, options: BatchLoaderOptions = {}) {
  const store = new KeyedStore<V>();
  const schedule = options.schedule ?? ((fn: () => void) => void setTimeout(fn, 0));
  let busy = false;
  let queue: number[] = [];
  const requests: string[][] = [];

  function kick() {
    if (!queue.length || busy) return;
    busy = true;
    schedule(flush);
  }

  function flush() {
    const want = new Set<string>();
    const batch: number[] = [];
    queue = queue.filter((id) => {
      const missing = store.missingFor(id);
      if (!missing.length) return false;
      missing.forEach((k) => want.add(k));
      batch.push(id);
      return true;
    });
    if (!want.size) {
      busy = false;
      return;
    }
    const keys = [...want];
    requests.push(keys);
    fetchMany(keys).then(
      (values) => {
        // khoá không có trong kết quả thì ghi null, để đăng ký không chờ mãi
        const filled: Values<V> = {};
        for (const k of keys) filled[k] = (k in values ? values[k] : null) as V;
        store.addMany(filled);
        done(batch);
      },
      (err) => {
        batch.forEach((id) => store.failFor(id, err));
        done(batch);
      },
    );
  }

  function done(batch: number[]) {
    busy = false;
    queue = queue.filter((id) => !batch.includes(id));
    kick();
  }

  return {
    store,
    /** lịch sử các lần tải, để demo và test xem gom có đúng không */
    requests,
    get(keys: string[], fn: (values: Values<V>) => void, onError?: (err: unknown) => void): number {
      const id = store.executeOrEnqueue(keys, fn, onError);
      if (store.missingFor(id).length) {
        queue.push(id);
        kick();
      }
      return id;
    },
    getNow: (key: string) => store.get(key) ?? null,
    set: (values: Values<V>) => store.addMany(values),
  };
}
