/**
 * Lấy localStorage/sessionStorage "cho chắc":
 * - người dùng chưa đồng ý cookie thì không đụng tới;
 * - hai cách lấy: để đọc (chỉ cần truy cập được) và để ghi (thử ghi rồi xoá một key);
 * - nhớ kết quả theo từng cách lấy, không dùng chung;
 * - ghi lỗi đầy bộ nhớ kèm danh sách key và kích thước để biết ai chiếm chỗ;
 * - gỡ những key trùng tên method (getItem, setItem...) mà một số engine để che method;
 * - dọn theo danh sách máy chủ trả về, và dọn khi đăng xuất theo danh sách key được giữ.
 * Ý tưởng từ WebStorage, repairLocalStorage và WebStorageMonster của Facebook. Đây là bản viết lại,
 * không phải mã của Meta.
 */

export type StorageName = 'localStorage' | 'sessionStorage';
export type Mode = 'read' | 'write';

export interface StorageHost {
  /** Truy cập window[name]; có thể ném SecurityError (iframe sandbox, chặn cookie). */
  get(name: StorageName): Storage | null | undefined;
  /** Người dùng đã cho phép lưu trên máy chưa. */
  allowed(): boolean;
  now?: () => number;
}

export interface AccessResult {
  storage: Storage | null;
  /** Vì sao không dùng được, để demo và log. */
  reason?: 'consent' | 'access-threw' | 'missing' | 'probe-threw';
  error?: string;
}

/** Thử ghi rồi xoá một key tạm. Bắt được trường hợp có object mà ghi là lỗi (Safari riêng tư bản cũ, bộ nhớ đầy). */
export function probeWrite(storage: Storage, now = Date.now()): string | null {
  const key = `__test__${now}`;
  try {
    storage.setItem(key, '');
    storage.removeItem(key);
    return null;
  } catch (e) {
    return (e as Error).name || String(e);
  }
}

/**
 * Bộ lấy storage có nhớ kết quả. Khác Facebook ở một chỗ: hai cách lấy có hai bộ nhớ riêng.
 * Bản gốc truyền vào hai object nhớ khác nhau, nhưng hàm bên trong bỏ qua tham số đó và
 * luôn dùng object của cách lấy để ghi, nên cả hai dùng chung một chỗ: ai gọi trước quyết
 * định cho người sau. Ghi thử thất bại mà gọi trước thì cách lấy để đọc cũng nhận null,
 * dù đọc vẫn được. Kết quả null cũng được nhớ mãi, nên ở đây có thêm reset().
 */
export function createStorageAccess(host: StorageHost) {
  const cache: Record<Mode, Partial<Record<StorageName, AccessResult>>> = { read: {}, write: {} };
  const open = (name: StorageName, mode: Mode): AccessResult => {
    let s: Storage | null | undefined;
    try {
      s = host.get(name);
    } catch (e) {
      return { storage: null, reason: 'access-threw', error: (e as Error).name || String(e) };
    }
    if (!s) return { storage: null, reason: 'missing' };
    if (mode === 'write') {
      const err = probeWrite(s, host.now?.());
      if (err) return { storage: null, reason: 'probe-threw', error: err };
    }
    return { storage: s };
  };
  const get = (name: StorageName, mode: Mode): AccessResult => {
    // Kiểm tra đồng ý mỗi lần, không nhớ: người dùng có thể đồng ý sau.
    if (!host.allowed()) return { storage: null, reason: 'consent' };
    return (cache[mode][name] ??= open(name, mode));
  };
  return {
    get,
    local: (mode: Mode = 'write') => get('localStorage', mode).storage,
    session: (mode: Mode = 'write') => get('sessionStorage', mode).storage,
    /** Quên kết quả đã nhớ (ví dụ sau khi dọn bộ nhớ đầy). */
    reset(name?: StorageName) {
      for (const m of ['read', 'write'] as const) {
        if (name) delete cache[m][name];
        else cache[m] = {};
      }
    },
  };
}

export interface KeySize {
  key: string;
  chars: number;
}

/** Mọi key và độ dài giá trị, lớn trước. Đi theo storage.key(i), không theo Object.keys (xem bên dưới). */
export function listKeys(storage: Storage): KeySize[] {
  // Gọi method qua prototype: nếu một key đang che getItem thì storage.getItem(...) sẽ ném lỗi.
  const proto = Object.getPrototypeOf(storage) as Storage;
  const out: KeySize[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = proto.key.call(storage, i) ?? '';
    out.push({ key, chars: key.length + (proto.getItem.call(storage, key) ?? '').length });
  }
  return out.sort((a, b) => b.chars - a.chars);
}

/** Ước lượng byte: trình duyệt thường tính hạn mức theo đơn vị UTF-16, mỗi đơn vị 2 byte. */
export function estimateBytes(storage: Storage): number {
  return listKeys(storage).reduce((n, k) => n + k.chars * 2, 0);
}

export class StorageWriteError extends Error {
  readonly keys: KeySize[];
  readonly cause: unknown;
  constructor(message: string, keys: KeySize[], cause: unknown) {
    super(message);
    this.name = 'StorageWriteError';
    this.keys = keys;
    this.cause = cause;
  }
}

/**
 * setItem không ném lỗi: trả null nếu ghi được, hoặc một lỗi mô tả kèm các key lớn nhất.
 * Facebook ghi cả danh sách key(độ dài) vào log; ở đây giữ `top` key lớn nhất để log không quá dài.
 */
export function setItemGuarded(storage: Storage | null, key: string, value: string, top = 10): StorageWriteError | null {
  if (!storage) return new StorageWriteError('Không có storage để ghi', [], null);
  try {
    storage.setItem(key, value);
    return null;
  } catch (e) {
    const keys = listKeys(storage);
    const name = (e as Error).name ? `${(e as Error).name}: ` : '';
    const shown = keys.slice(0, top).map((k) => `${k.key}(${k.chars})`).join(', ');
    const more = keys.length > top ? `, … và ${keys.length - top} key khác` : '';
    return new StorageWriteError(`${name}hết chỗ khi ghi ${key}(${value.length}). Key lớn nhất: ${shown}${more}`, keys, e);
  }
}

/**
 * Báo cáo key → độ dài giá trị, như WebStorageMonster gửi lên máy chủ để máy chủ quyết định
 * xoá key nào. Facebook còn thoát ký tự Unicode trong tên key trước khi gửi.
 */
export function sizeReport(storage: Storage): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { key } of listKeys(storage)) out[key] = (Object.getPrototypeOf(storage) as Storage).getItem.call(storage, key)?.length ?? 0;
  return out;
}

/** Xoá những key máy chủ trả về. Trả các key đã xoá thật. */
export function removeListed(storage: Storage, keys: readonly string[]): string[] {
  const wanted = new Set(keys);
  const removed = listKeys(storage)
    .map((k) => k.key)
    .filter((k) => wanted.has(k));
  for (const k of removed) storage.removeItem(k);
  return removed;
}

/**
 * Dọn khi đăng xuất: xoá mọi key không khớp mẫu nào trong danh sách giữ lại
 * (ví dụ cài đặt âm lượng không gắn với tài khoản). Facebook dựng lại RegExp cho
 * mỗi cặp key và mẫu; ở đây dựng một lần.
 */
export function cleanupKeeping(storage: Storage, keep: readonly (string | RegExp)[]): string[] {
  const patterns = keep.map((p) => (typeof p === 'string' ? new RegExp(p) : p));
  const removed = listKeys(storage)
    .map((k) => k.key)
    .filter((k) => !patterns.some((re) => re.test(k)));
  for (const k of removed) storage.removeItem(k);
  return removed;
}

export const STORAGE_METHODS = ['clear', 'getItem', 'removeItem', 'setItem', 'key'] as const;

export interface RepairReport {
  /** Method bị che (đọc ra chuỗi thay vì hàm) và đã gỡ được. */
  repaired: string[];
  /** Key trùng tên method vẫn còn trong dữ liệu sau bước trên. Theo chuẩn chúng không che method, chỉ nằm đó chiếm chỗ. */
  hiddenKeys: string[];
}

/**
 * Như repairLocalStorage: nếu đọc storage.getItem ra chuỗi (một key "getItem" đang che method)
 * thì delete để method hiện lại. Thêm một bước bản gốc không có: tìm các key trùng tên method
 * mà theo chuẩn bị method che (đọc bằng thuộc tính không thấy, Object.keys không liệt kê,
 * delete không xoá được), và xoá bằng removeItem nếu được yêu cầu.
 */
export function repairStorage(storage: Storage, removeHidden = false): RepairReport {
  const repaired: string[] = [];
  const hiddenKeys: string[] = [];
  const bag = storage as unknown as Record<string, unknown>;
  for (const m of STORAGE_METHODS) {
    let v: unknown;
    try {
      v = bag[m];
    } catch {
      continue;
    }
    if (typeof v === 'string') {
      try {
        delete bag[m];
        repaired.push(m);
      } catch {
        /* để nguyên */
      }
    }
  }
  const proto = Object.getPrototypeOf(storage) as Storage;
  const keyAt = (i: number) => proto.key.call(storage, i);
  for (let i = storage.length - 1; i >= 0; i--) {
    const k = keyAt(i);
    if (k && (STORAGE_METHODS as readonly string[]).includes(k)) {
      hiddenKeys.push(k);
      if (removeHidden) proto.removeItem.call(storage, k);
    }
  }
  return { repaired, hiddenKeys };
}
