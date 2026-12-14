/**
 * Dispatcher kiểu Flux mà store chỉ nhận action khi có ai "đăng ký tường minh" cho nó.
 *
 * - `Dispatcher` là phần lõi: `register(cb)` trả token, `dispatch(action)` gọi mọi callback một lần,
 *   `waitFor(tokens)` cho một store chạy sau store khác trong cùng lần dispatch, cấm dispatch lồng nhau.
 * - `ExplicitDispatcher({ strict })`: mọi store đăng ký vẫn có token, nhưng ở chế độ `strict` callback
 *   của nó chỉ chạy khi token đã qua `explicitlyRegister(store)`. Ở Facebook, component gọi việc đó trong
 *   constructor cho đúng các store nó đọc, nên store đã nạp mà chưa ai dùng không tốn công xử lý action.
 * - `strict: false` chạy như dispatcher thường, để chuyển dần.
 * - Cạm bẫy giữ nguyên như bản gốc: `waitFor` một store chưa đăng ký tường minh vẫn "xong" ngay mà store
 *   đó không cập nhật, nên store đang chờ đọc phải dữ liệu cũ. `onSkippedWait` báo những lần như vậy.
 * - `skipped` đếm số lần callback bị bỏ qua, để thấy chế độ strict tiết kiệm được bao nhiêu.
 *
 * Ý tưởng từ Dispatcher_DEPRECATED và ExplicitRegistrationDispatcher của Facebook. Đây là bản viết lại.
 */

export class Dispatcher<A> {
  private callbacks = new Map<string, (a: A) => void>();
  private pending = new Map<string, boolean>();
  private handled = new Map<string, boolean>();
  private current: A | undefined;
  private dispatching = false;
  private lastId = 1;

  register(cb: (a: A) => void, prefix?: string): string {
    const id = this.genId(prefix);
    this.callbacks.set(id, cb);
    return id;
  }

  unregister(id: string) {
    if (!this.callbacks.delete(id)) throw new Error(`unregister: không có ${id}`);
  }

  protected genId(prefix?: string) {
    const base = prefix ? prefix + '_' : 'ID_';
    let id = base + this.lastId++;
    while (this.callbacks.has(id)) id = base + this.lastId++;
    return id;
  }

  waitFor(ids: string[]) {
    if (!this.dispatching) throw new Error('waitFor chỉ gọi được trong lúc dispatch');
    for (const id of ids) {
      if (this.pending.get(id)) {
        if (!this.handled.get(id)) throw new Error(`waitFor: vòng phụ thuộc tại ${id}`);
        continue;
      }
      if (!this.callbacks.has(id)) throw new Error(`waitFor: không có ${id}`);
      this.run(id);
    }
  }

  dispatch(action: A) {
    if (this.dispatching) throw new Error('Không thể dispatch giữa lúc đang dispatch');
    for (const id of this.callbacks.keys()) {
      this.pending.set(id, false);
      this.handled.set(id, false);
    }
    this.current = action;
    this.dispatching = true;
    try {
      for (const id of this.callbacks.keys()) if (!this.pending.get(id)) this.run(id);
    } finally {
      this.current = undefined;
      this.dispatching = false;
    }
  }

  isDispatching() {
    return this.dispatching;
  }

  private run(id: string) {
    this.pending.set(id, true);
    const cb = this.callbacks.get(id);
    if (cb) this.invoke(id, cb, this.current as A);
    this.handled.set(id, true);
  }

  protected invoke(_id: string, cb: (a: A) => void, a: A) {
    cb(a);
  }
}

export interface StoreLike {
  token: string;
}

export class ExplicitDispatcher<A> extends Dispatcher<A> {
  readonly strict: boolean;
  skipped = 0;
  private explicit = new Map<string, boolean>();
  private onSkippedWait?: (id: string) => void;

  constructor(o: { strict: boolean; onSkippedWait?: (id: string) => void }) {
    super();
    this.strict = o.strict;
    this.onSkippedWait = o.onSkippedWait;
  }

  explicitlyRegister(store: StoreLike): string {
    this.explicit.set(store.token, true);
    return store.token;
  }

  explicitlyRegisterAll(stores: StoreLike[]) {
    return stores.map((s) => this.explicitlyRegister(s));
  }

  isActive(token: string) {
    return !this.strict || this.explicit.get(token) === true;
  }

  override register(cb: (a: A) => void, prefix?: string): string {
    const id = super.register(cb, prefix);
    this.explicit.set(id, false);
    return id;
  }

  override unregister(id: string) {
    super.unregister(id);
    this.explicit.delete(id);
  }

  override waitFor(ids: string[]) {
    for (const id of ids) if (!this.isActive(id)) this.onSkippedWait?.(id);
    super.waitFor(ids);
  }

  protected override invoke(id: string, cb: (a: A) => void, a: A) {
    if (this.isActive(id)) cb(a);
    else this.skipped++;
  }
}
