/**
 * Viết lại ý tưởng của `PresencePrivacy` (facebook.com, cài đặt "ai thấy tôi đang online"):
 * - giữ HAI bản: bản hiển thị (đổi ngay khi người dùng bấm) và bản máy chủ đã xác nhận;
 * - request gửi lần lượt từng cái một;
 * - request lỗi: mọi thứ quay về bản đã xác nhận và các thay đổi còn xếp hàng bị bỏ;
 * - thay đổi đến từ kênh realtime mà do chính cửa sổ này gửi thì bỏ qua (đã áp rồi).
 * Khác bản gốc: bản xác nhận chỉ đổi khi máy chủ trả lời thành công (bản gốc chụp giá trị
 * hiển thị trước đó làm "bản xác nhận", nên hai thay đổi liên tiếp cùng khoá có thể quay về một giá trị chưa từng được xác nhận).
 */

export type Patch<T> = Partial<T>;

export interface RemoteChange<T> {
  windowId: string;
  patch: Patch<T>;
}

export interface ConfirmedStore<T extends object> {
  get(): T;
  getConfirmed(): T;
  set(patch: Patch<T>): void;
  applyRemote(change: RemoteChange<T>): void;
  pending(): number;
  subscribe(fn: (state: T, reason: 'local' | 'confirmed' | 'rollback' | 'remote') => void): () => void;
}

export interface ConfirmedOptions<T extends object> {
  initial: T;
  windowId: string;
  send(patch: Patch<T>, windowId: string): Promise<void>;
  validate?(patch: Patch<T>): void;
  onError?(err: unknown, patch: Patch<T>): void;
}

export function createConfirmedStore<T extends object>(opts: ConfirmedOptions<T>): ConfirmedStore<T> {
  let shown: T = { ...opts.initial };
  let confirmed: T = { ...opts.initial };
  const queue: Patch<T>[] = [];
  let inFlight = false;
  const subs = new Set<(s: T, r: 'local' | 'confirmed' | 'rollback' | 'remote') => void>();
  const emit = (r: 'local' | 'confirmed' | 'rollback' | 'remote') => subs.forEach((f) => f(shown, r));

  function pump() {
    if (inFlight || queue.length === 0) return;
    const patch = queue.shift()!;
    inFlight = true;
    opts.send(patch, opts.windowId).then(
      () => {
        confirmed = { ...confirmed, ...patch };
        emit('confirmed');
      },
      (err) => {
        shown = { ...confirmed };
        queue.length = 0; // các thay đổi sau được xây trên thay đổi vừa lỗi
        opts.onError?.(err, patch);
        emit('rollback');
      },
    ).finally(() => {
      inFlight = false;
      pump();
    });
  }

  return {
    get: () => shown,
    getConfirmed: () => confirmed,
    set(patch) {
      opts.validate?.(patch);
      shown = { ...shown, ...patch };
      queue.push(patch);
      emit('local');
      pump();
    },
    applyRemote(change) {
      if (change.windowId === opts.windowId) return;
      shown = { ...shown, ...change.patch };
      confirmed = { ...confirmed, ...change.patch };
      emit('remote');
    },
    pending: () => queue.length + (inFlight ? 1 : 0),
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

// --- Danh sách cho phép / chặn, theo cách PresencePrivacy dùng ---

export const ALLOWED = 1;
export const UNLISTED = 0;
export const BLOCKED = -1;
export type ListState = typeof ALLOWED | typeof UNLISTED | typeof BLOCKED;

/** `allowlist`: chỉ người trong danh sách cho phép thấy. `blocklist`: mọi người trừ danh sách chặn. */
export type OnlinePolicy = 'allowlist' | 'blocklist';

export function allows(policy: OnlinePolicy, online: boolean, state: ListState | undefined): boolean {
  if (!online) return false;
  return policy === 'allowlist' ? state === ALLOWED : state !== BLOCKED;
}

/** Giá trị cần ghi để cho phép một người: vào danh sách cho phép, hoặc ra khỏi danh sách chặn. */
export function allowValue(policy: OnlinePolicy): ListState {
  return policy === 'allowlist' ? ALLOWED : UNLISTED;
}

/** Giá trị cần ghi để không cho phép: vào danh sách chặn, hoặc ra khỏi danh sách cho phép. */
export function disallowValue(policy: OnlinePolicy): ListState {
  return policy === 'blocklist' ? BLOCKED : UNLISTED;
}
