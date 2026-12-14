/**
 * Phát sự kiện sang các tab khác cùng origin qua localStorage và sự kiện
 * "storage", kèm bản dùng BroadcastChannel khi trình duyệt có.
 *
 * Viết lại từ ý tưởng của CrossWindowEventEmitter và
 * CacheStorage.addValueChangeCallback trong code Facebook.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StorageChange {
  key: string | null;
  oldValue: string | null;
  newValue: string | null;
}

type Listener = (...args: unknown[]) => void;

/** Event emitter nhỏ trong một tab. */
class LocalEmitter {
  private map = new Map<string, Set<Listener>>();
  on(event: string, fn: Listener) {
    let set = this.map.get(event);
    if (!set) this.map.set(event, (set = new Set()));
    set.add(fn);
    return () => {
      // Bản gốc gỡ callback bằng `arr.slice(i, 1)`: slice trả về mảng mới và
      // không đụng mảng cũ, nên remove() không gỡ được gì. Ở đây xoá thật.
      set!.delete(fn);
    };
  }
  emitLocal(event: string, args: unknown[]) {
    for (const fn of [...(this.map.get(event) ?? [])]) fn(...args);
  }
}

export interface CrossTabOptions {
  storage: StorageLike;
  /** Đăng ký nghe thay đổi từ tab khác; trả về hàm huỷ. Trình duyệt: window 'storage'. */
  subscribe: (cb: (c: StorageChange) => void) => () => void;
  now?: () => number;
  /** Mã của tab này, để gói tin luôn khác nhau giữa các tab. */
  tabId?: string;
  /**
   * Bản gốc ghi đè rồi để nguyên giá trị trong localStorage. Bật để xoá
   * ngay sau khi ghi: tab khác vẫn nhận được (sự kiện có newValue), còn
   * localStorage không giữ lại "sự kiện cuối cùng" cho tab mở sau.
   */
  clearAfterWrite?: boolean;
  /**
   * Chạy như bản gốc, để so sánh:
   * - gói tin chỉ có {__t, __v}: hai lần emit cùng tham số trong cùng một
   *   mili giây ra cùng một chuỗi, setItem giá trị không đổi thì không phát
   *   sự kiện, nên tab khác chỉ thấy một lần;
   * - tên sự kiện lấy bằng key.split(':')[1].
   */
  legacy?: boolean;
}

export function createCrossTabEmitter(name: string, opts: CrossTabOptions) {
  const prefix = name + ':';
  const now = opts.now ?? Date.now;
  const tabId = opts.tabId ?? Math.random().toString(36).slice(2, 8);
  const local = new LocalEmitter();
  let seq = 0;
  const stats = { sent: 0, received: 0 };

  const unsubscribe = opts.subscribe((c) => {
    if (c.key == null || !c.key.startsWith(prefix) || c.newValue == null) return;
    // Bản gốc lấy tên sự kiện bằng key.split(':')[1], nên "chat:typing:start"
    // thành "typing". Cắt theo độ dài tiền tố thì giữ nguyên tên.
    const event = opts.legacy ? c.key.split(':')[1] : c.key.slice(prefix.length);
    let payload: { __v?: unknown[] } | null = null;
    try {
      payload = JSON.parse(c.newValue);
    } catch {
      payload = null;
    }
    if (!payload || !Array.isArray(payload.__v)) return;
    stats.received++;
    local.emitLocal(event, payload.__v);
  });

  function emitRemote(event: string, ...args: unknown[]) {
    const body = opts.legacy ? { __t: now(), __v: args } : { __t: now(), __s: `${tabId}.${seq++}`, __v: args };
    const key = prefix + event;
    opts.storage.setItem(key, JSON.stringify(body));
    stats.sent++;
    if (opts.clearAfterWrite) opts.storage.removeItem(key);
  }

  /** Sự kiện storage không bắn trong chính tab ghi, nên phải tự phát cục bộ. */
  function emit(event: string, ...args: unknown[]) {
    emitRemote(event, ...args);
    local.emitLocal(event, args);
  }

  return {
    on: (event: string, fn: Listener) => local.on(event, fn),
    emit,
    emitRemote,
    stats: () => ({ ...stats }),
    destroy: unsubscribe,
  };
}

/**
 * Bản dùng BroadcastChannel: không đụng localStorage, không bị luật "giá trị
 * không đổi thì không phát", truyền được cả object có cấu trúc.
 * Không có BroadcastChannel thì trả về null để chọn bản localStorage.
 */
export function createBroadcastEmitter(name: string) {
  if (typeof BroadcastChannel === 'undefined') return null;
  const ch = new BroadcastChannel(name);
  const local = new LocalEmitter();
  ch.onmessage = (e: MessageEvent<{ event: string; args: unknown[] }>) => local.emitLocal(e.data.event, e.data.args);
  return {
    on: (event: string, fn: Listener) => local.on(event, fn),
    emit(event: string, ...args: unknown[]) {
      ch.postMessage({ event, args });
      local.emitLocal(event, args);
    },
    destroy: () => ch.close(),
  };
}

/** Gắn vào trình duyệt thật. */
export function browserCrossTab(name: string, extra: Partial<CrossTabOptions> = {}) {
  return createCrossTabEmitter(name, {
    storage: window.localStorage,
    subscribe(cb) {
      const fn = (e: StorageEvent) => {
        if (e.storageArea === window.localStorage) cb({ key: e.key, oldValue: e.oldValue, newValue: e.newValue });
      };
      window.addEventListener('storage', fn);
      return () => window.removeEventListener('storage', fn);
    },
    ...extra,
  });
}

/**
 * localStorage giả cho nhiều "tab" trong một tiến trình, theo đúng luật của
 * trình duyệt: tab ghi không nhận sự kiện, ghi giá trị y hệt thì không ai nhận,
 * xoá key không tồn tại cũng không ai nhận. Dùng cho test và demo.
 */
export function createStorageHub() {
  const data = new Map<string, string>();
  const tabs = new Map<number, (c: StorageChange) => void>();
  let nextId = 0;
  function tab() {
    const id = nextId++;
    const fire = (c: StorageChange) => {
      for (const [other, cb] of tabs) if (other !== id) cb(c);
    };
    const storage: StorageLike = {
      getItem: (k) => data.get(k) ?? null,
      setItem(k, v) {
        const old = data.get(k) ?? null;
        if (old === v) return;
        data.set(k, v);
        fire({ key: k, oldValue: old, newValue: v });
      },
      removeItem(k) {
        if (!data.has(k)) return;
        const old = data.get(k)!;
        data.delete(k);
        fire({ key: k, oldValue: old, newValue: null });
      },
    };
    const subscribe = (cb: (c: StorageChange) => void) => {
      tabs.set(id, cb);
      return () => tabs.delete(id);
    };
    return { storage, subscribe, id };
  }
  return { tab, keys: () => [...data.keys()] };
}
