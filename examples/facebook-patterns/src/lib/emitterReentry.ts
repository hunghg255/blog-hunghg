/**
 * EventEmitter an toàn khi có việc xảy ra ngay trong lúc phát sự kiện:
 * gỡ listener, xoá hết, phát lồng, và đăng ký cũ bị gỡ lần hai.
 *
 * Viết lại từ BaseEventEmitter / EventSubscriptionVendor trong bundle Facebook.
 * Bộ này giống EventEmitter cũ của React Native (MIT, © Meta Platforms, Inc.).
 * `legacy: true` giữ đúng cách cũ: mảng có lỗ, một biến "listener hiện tại",
 * gỡ theo vị trí trong mảng.
 */

export type Listener = (...args: unknown[]) => void;

export interface EmitterSubscription {
  readonly eventType: string;
  /** Vị trí (bản cũ) hoặc số thứ tự tăng dần (bản mới). */
  readonly key: number;
  readonly listener: Listener;
  remove(): void;
}

export interface Emitter {
  addListener(type: string, listener: Listener): EmitterSubscription;
  once(type: string, listener: Listener): EmitterSubscription;
  removeListener(sub: EmitterSubscription): void;
  removeAllListeners(type?: string): void;
  /** Gỡ listener đang chạy. Gọi ngoài lúc phát thì ném lỗi. */
  removeCurrentListener(): void;
  listeners(type: string): Listener[];
  /** Trả về số listener đã được gọi. */
  emit(type: string, ...args: unknown[]): number;
  /** Số ô đang chiếm trong bộ nhớ cho một loại sự kiện (kể cả ô trống). */
  slotCount(type: string): number;
}

export interface EmitterOptions {
  legacy?: boolean;
  /** Listener ném lỗi thì báo ở đây, các listener khác vẫn chạy. */
  onError?: (error: unknown, type: string) => void;
}

export const NOT_EMITTING = 'Not in an emitting cycle; there is no current subscription';

interface Sub extends EmitterSubscription {
  active: boolean;
}

export function createEmitter(options: EmitterOptions = {}): Emitter {
  return options.legacy ? createLegacy(options) : createFixed(options);
}

function callGuarded(fn: Listener, args: unknown[], type: string, onError?: EmitterOptions['onError']) {
  try {
    fn(...args);
  } catch (error) {
    onError?.(error, type);
  }
}

function createFixed({ onError }: EmitterOptions): Emitter {
  const table = new Map<string, Sub[]>();
  const stack: Sub[] = [];
  let nextKey = 0;

  const removeListener = (sub: EmitterSubscription) => {
    const s = sub as Sub;
    if (!s.active) return;
    s.active = false;
    const list = table.get(s.eventType);
    if (!list) return;
    const i = list.indexOf(s);
    if (i !== -1) list.splice(i, 1);
    if (list.length === 0) table.delete(s.eventType);
  };

  const addListener = (type: string, listener: Listener): EmitterSubscription => {
    const sub: Sub = {
      eventType: type,
      key: nextKey++,
      listener,
      active: true,
      remove: () => removeListener(sub),
    };
    const list = table.get(type);
    if (list) list.push(sub);
    else table.set(type, [sub]);
    return sub;
  };

  return {
    addListener,
    once(type, listener) {
      const sub = addListener(type, (...args) => {
        removeListener(sub);
        listener(...args);
      });
      return sub;
    },
    removeListener,
    removeAllListeners(type) {
      const types = type === undefined ? [...table.keys()] : [type];
      for (const t of types) {
        for (const s of table.get(t) ?? []) s.active = false;
        table.delete(t);
      }
    },
    removeCurrentListener() {
      const current = stack[stack.length - 1];
      if (!current) throw new Error(NOT_EMITTING);
      removeListener(current);
    },
    listeners(type) {
      return (table.get(type) ?? []).map((s) => s.listener);
    },
    emit(type, ...args) {
      const list = table.get(type);
      if (!list) return 0;
      let called = 0;
      // Chụp danh sách lúc bắt đầu: listener thêm giữa chừng chờ lần phát sau.
      for (const sub of list.slice()) {
        // Bị gỡ (kể cả bị xoá hết) giữa chừng thì không gọi nữa.
        if (!sub.active) continue;
        stack.push(sub);
        try {
          callGuarded(sub.listener, args, type, onError);
        } finally {
          stack.pop();
        }
        called++;
      }
      return called;
    },
    slotCount(type) {
      return table.get(type)?.length ?? 0;
    },
  };
}

interface LegacySub extends Sub {
  subscriber: object | null;
}

function createLegacy({ onError }: EmitterOptions): Emitter {
  let table: Record<string, (LegacySub | undefined)[]> = {};
  let current: LegacySub | null = null;

  // Gỡ theo (loại sự kiện, vị trí): ai cầm đúng cặp này cũng gỡ được ô đó.
  const removeSubscription = (sub: EmitterSubscription) => {
    const list = table[sub.eventType];
    if (list) delete list[sub.key];
  };

  const owner = {};
  const addListener = (type: string, listener: Listener): EmitterSubscription => {
    if (!table[type]) table[type] = [];
    const list = table[type];
    const sub: LegacySub = {
      eventType: type,
      key: list.length,
      listener,
      active: true,
      subscriber: owner,
      remove: () => {
        if (sub.subscriber) {
          removeSubscription(sub);
          sub.subscriber = null;
        }
      },
    };
    list.push(sub);
    return sub;
  };

  const removeCurrentListener = () => {
    if (!current) throw new Error(NOT_EMITTING);
    removeSubscription(current);
  };

  return {
    addListener,
    once(type, listener) {
      return addListener(type, (...args) => {
        removeCurrentListener();
        listener(...args);
      });
    },
    removeListener: removeSubscription,
    removeAllListeners(type) {
      if (type === undefined) table = {};
      else delete table[type];
    },
    removeCurrentListener,
    listeners(type) {
      const list = table[type];
      return list ? list.filter(Boolean).map((s) => s!.listener) : [];
    },
    emit(type, ...args) {
      const list = table[type];
      if (!list) return 0;
      let called = 0;
      const keys = Object.keys(list);
      for (const k of keys) {
        const sub = list[Number(k)];
        if (sub) {
          current = sub;
          callGuarded(sub.listener, args, type, onError);
          called++;
        }
      }
      current = null;
      return called;
    },
    slotCount(type) {
      return table[type]?.length ?? 0;
    },
  };
}
