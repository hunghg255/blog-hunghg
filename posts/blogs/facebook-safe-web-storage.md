---
title: 'Học từ Facebook #157: Lấy localStorage cho chắc, chờ đồng ý cookie, thử ghi trước, log ai chiếm chỗ và để máy chủ quyết định dọn gì'
description: 'Ở Facebook, không module nào gọi thẳng window.localStorage. Tất cả đi qua WebStorage: chưa đồng ý cookie thì nhận null, lấy để ghi thì phải ghi thử một key tạm trước, ghi lỗi vì đầy thì log kèm toàn bộ key và kích thước, và trước khi dùng thì gỡ những key trùng tên method mà một số engine để che mất getItem. Việc dọn dẹp do máy chủ quyết định: trang gửi báo cáo key và kích thước khi người dùng ngồi yên 5 phút, máy chủ trả về danh sách cần xoá. Bài này đọc WebStorage, repairLocalStorage và WebStorageMonster, chỉ ra chỗ hai cách lấy dùng chung một bộ nhớ, và viết lại.'
date: '2026-12-14T02:50'
series: facebook
seriesOrder: 157
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-safe-web-storage.png
tags: ['facebook', 'localstorage', 'storage', 'privacy', 'resilience']
---

`localStorage.setItem('k', 'v')` trông như dòng code an toàn nhất trên đời. Thực tế nó có thể hỏng theo nhiều cách: truy cập `window.localStorage` ném `SecurityError` khi trình duyệt chặn cookie hay trang nằm trong iframe sandbox; Safari ở chế độ riêng tư (bản cũ) có object nhưng mọi lần ghi đều ném `QuotaExceededError`; bộ nhớ đầy vì một module nào đó ghi bừa; và ở một số nơi, người dùng chưa đồng ý cookie thì trang không được phép lưu gì lên máy họ.

Facebook gom mọi lần lấy `localStorage` và `sessionStorage` vào một module, `WebStorage`, mà hơn hai mươi module khác phụ thuộc (khoá giữa các tab ở [#120](/blogs/facebook-storage-mutex), hàng đợi bền ở [#123](/blogs/facebook-persisted-queue), cài đặt âm lượng video, phiên làm việc…). Đi cùng nó là hai module nhỏ: một cái sửa `localStorage` bị "nhiễm", một cái dọn dẹp theo lệnh của máy chủ.

> [!TIP]
> **Tóm tắt**
> - **Đồng ý cookie trước**: nếu cookie đang bị chặn hoặc đang chờ người dùng đồng ý, mọi hàm lấy storage trả `null`. Kiểm tra mỗi lần, không nhớ, vì người dùng có thể đồng ý sau.
> - **Hai cách lấy**: "để đọc" chỉ cần truy cập được `window[name]`; "để ghi" còn ghi thử rồi xoá một key `__test__<thời điểm>`. Kết quả được nhớ, kể cả `null`.
> - **Ghi có bảo vệ**: `setItemGuarded` bắt lỗi khi ghi, trả về một lỗi liệt kê mọi key và độ dài giá trị, và log để biết ai chiếm chỗ.
> - **Sửa key che method**: nếu đọc `localStorage.getItem` ra một chuỗi (có key tên `getItem` đang che method), xoá nó. Chạy một lần, đếm tỉ lệ bị nhiễm với mẫu 1/10000.
> - **Máy chủ quyết định dọn gì**: khi người dùng ngồi yên 5 phút, trang gửi bảng key → độ dài lên máy chủ, máy chủ trả danh sách key cần xoá. Khi đăng xuất, xoá mọi key trừ những key khớp danh sách giữ lại, và xoá sạch `sessionStorage`.
> - **Chỗ lệch**: hai cách lấy được viết để có hai bộ nhớ riêng, nhưng thực tế dùng chung một bộ nhớ, nên ai gọi trước quyết định cho người sau.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/web-storage" title="Demo web-storage" loading="lazy" style="height: 1080px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/web-storage" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/webStorage.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/webStorage.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Storage trong demo là một bản giả trong bộ nhớ, để bật được các tình huống khó tạo trên trình duyệt thật: chưa đồng ý cookie, truy cập ném lỗi, ghi luôn lỗi, hạn mức nhỏ. Thử tắt "Ghi được", bấm "Lấy để ghi" rồi "Lấy để đọc": với cách nhớ riêng, đọc vẫn được; bật "Nhớ kiểu Facebook" thì lần đọc cũng nhận `null`. Ghi vài bản nháp 250 ký tự cho tới khi đầy để xem thông báo lỗi liệt kê key lớn nhất. "Ghi nhầm key getItem" mô phỏng một engine để key che method; "Sửa storage" gỡ nó.

## Facebook làm thế nào?

### Lấy storage

`WebStorage` có bốn hàm: `getLocalStorage`, `getSessionStorage` (để ghi) và `getLocalStorageForRead`, `getSessionStorageForRead` (để đọc). Cả bốn đi qua một hàm chung:

1. Hỏi `CookieConsent`: cookie bị chặn hoặc đang hoãn (chờ đồng ý) thì trả `null` ngay. Bước này không được nhớ, nên khi người dùng bấm đồng ý, lần gọi kế lấy được storage.
2. Nếu là `localStorage` và cờ tính năng tương ứng bật, gọi `repairLocalStorage()` (xem dưới).
3. Nếu chưa có kết quả nhớ cho tên này, gọi hàm lấy và nhớ kết quả.

Hàm lấy để đọc chỉ là `try { return window[name] } catch { log; return null }`. Hàm lấy để ghi thêm một bước: nếu có object, ghi `__test__` + `Date.now()` với giá trị rỗng rồi xoá; ném lỗi ở đâu thì log và trả `null`.

Lý do có hai cách: nhiều nơi chỉ cần đọc (cài đặt đã lưu, trạng thái cũ), và chúng vẫn nên đọc được trong trình duyệt cho đọc mà không cho ghi. Nơi cần ghi thì phải biết trước là ghi được, để chọn đường khác (lưu trong RAM) thay vì ném lỗi giữa chừng.

### Ghi có bảo vệ

`setItemGuarded(storage, key, value)` trả `null` khi ghi được. Khi `setItem` ném lỗi, nó duyệt mọi key bằng `storage.key(i)`, dựng chuỗi `key(độ dài giá trị)` cho từng key, rồi tạo một lỗi có nội dung kiểu "QuotaExceededError: Storage quota exceeded while setting draft(5120). Items(length) follows: a(10),b(48213),…" và log ở mức cần sửa. Người gọi nhận lỗi đó làm giá trị trả về, không bị ném.

Danh sách key và kích thước là phần đáng học: khi bộ nhớ đầy, câu hỏi luôn là "ai chiếm chỗ?", và câu trả lời nằm sẵn trong log, không cần tái hiện trên máy người dùng.

### Sửa key che method

`Storage` là một object đặc biệt: đặt thuộc tính trên nó là ghi một mục. `localStorage.foo = 'x'` tương đương `setItem('foo', 'x')`. Theo chuẩn, nếu tên thuộc tính trùng với một method trên prototype (`getItem`, `setItem`…), method vẫn thắng khi đọc: `localStorage.getItem` vẫn là hàm, còn mục `"getItem"` nằm trong dữ liệu nhưng không đọc được bằng thuộc tính.

`repairLocalStorage` phòng trường hợp engine không làm đúng như vậy: nó đọc lần lượt `clear`, `getItem`, `removeItem`, `setItem` trên `localStorage`, và nếu giá trị đọc ra là **chuỗi** (tức một mục đang che method), nó `delete` thuộc tính đó. Mỗi bước đều trong `try/catch`, và đều được đếm: truy cập thành công hay thất bại, tỉ lệ bị nhiễm, xoá thành công hay thất bại. Các số đếm gửi về hệ thống đo với mẫu 1/10000, và được đệm trong một mảng cho tới khi module đo sẵn sàng. Hàm chỉ chạy một lần mỗi lần tải trang.

Mình thử trong Node 22 (có `localStorage` thử nghiệm): gán `localStorage.getItem = 'x'` tạo ra một mục tên `getItem`, nhưng `typeof localStorage.getItem` vẫn là `'function'`, `Object.keys(localStorage)` không liệt kê `getItem`, và `delete localStorage.getItem` không xoá được mục đó. Tức là ở engine theo chuẩn, phép sửa của Facebook không có gì để sửa, nhưng mục rác vẫn nằm đó chiếm chỗ. Mình không có cách kiểm chứng engine nào từng bị che method, nên chỉ nói được là Facebook có đo tỉ lệ này.

### Để máy chủ quyết định dọn gì

`WebStorageMonster` là phần dọn dẹp:

- **`schedule()`** chạy một lần mỗi trang: đợi tới khi người dùng không thao tác gì trong 5 phút (kiểm tra lại mỗi 5 phút, bộ hẹn giờ sống qua các lần chuyển trang trong SPA), rồi gọi `cleanNow()`.
- **`cleanNow()`** duyệt `localStorage` và `sessionStorage`, dựng bảng tên key (đã thoát ký tự Unicode) → độ dài giá trị, đo thời gian dựng bảng, rồi gửi lên một địa chỉ của máy chủ (thử lại 2 lần; đang mất mạng thì đợi có mạng mới gửi). Máy chủ trả về danh sách key, trang xoá các key đó khỏi `localStorage`. Có một cờ để chỉ gửi báo cáo mà không xoá.
- **`cleanOnLogout(danhSáchGiữ)`** chạy khi form đăng xuất được gửi: tắt việc ghi bền của các lớp cache, xoá mọi key `localStorage` không khớp mẫu nào trong danh sách giữ lại, xoá sạch `sessionStorage` và kho dữ liệu bất đồng bộ.

Ý tưởng là đẩy quyết định ra khỏi trình duyệt: máy chủ thấy báo cáo của rất nhiều người dùng, biết key nào là của tính năng đã gỡ, key nào phình bất thường, và có thể đổi quy tắc dọn mà không phải phát hành mã mới.

## Bên trong: hai cách lấy, một bộ nhớ

Đọc kỹ hàm chung thì thấy: nó nhận tham số đầu là object nhớ (bốn hàm truyền vào hai object khác nhau, một cho "để ghi", một cho "để đọc"), nhưng bên trong không dùng tham số đó mà luôn đọc và ghi vào object của "để ghi". Object của "để đọc" không bao giờ được dùng.

Hệ quả:

- Nếu ai đó gọi `getLocalStorage()` (để ghi) trước, và lần ghi thử thất bại (Safari riêng tư bản cũ, bộ nhớ đầy), kết quả `null` được nhớ. Sau đó `getLocalStorageForRead()` cũng trả `null`, dù đọc vẫn được.
- Ngược lại, nếu `getLocalStorageForRead()` được gọi trước, nó nhớ object mà không ghi thử. Sau đó `getLocalStorage()` trả object đó mà không bao giờ ghi thử, nên lời hứa "lấy để ghi thì ghi được" không còn.

Vì kết quả được nhớ cho tới khi tải lại trang, thứ tự gọi của module nào chạy trước quyết định hành vi cho cả trang. Bản viết lại giữ hai bộ nhớ riêng, và có `reset()` để quên kết quả (ví dụ sau khi dọn bộ nhớ đầy). Demo có công tắc "Nhớ kiểu Facebook" để so.

## Viết lại

::: spoiler `src/lib/webStorage.ts`: lấy storage theo đọc và ghi, ghi có bảo vệ, sửa key che method, báo cáo và dọn dẹp

```ts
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
```

:::

## Đi qua code

- **`StorageHost`** là phần phụ thuộc môi trường: `get(name)` (truy cập `window[name]`, có thể ném), `allowed()` (đồng ý cookie), `now()` tuỳ chọn. Demo và test cài nó bằng storage giả.
- **`probeWrite(storage)`** ghi rồi xoá `__test__<thời điểm>`, trả tên lỗi hoặc `null`.
- **`createStorageAccess(host)`** trả `get(name, mode)` với lý do khi không dùng được (`consent`, `access-threw`, `missing`, `probe-threw`), hai lối tắt `local(mode)` và `session(mode)`, và `reset(name?)`. Hai chế độ có hai bộ nhớ riêng; đồng ý cookie kiểm tra mỗi lần.
- **`listKeys(storage)`** trả mọi key và độ dài (key cộng giá trị), lớn trước. Nó gọi `key` và `getItem` qua prototype, để vẫn chạy khi một mục đang che method trên chính object. **`estimateBytes`** nhân đôi số ký tự, vì trình duyệt thường tính hạn mức theo đơn vị UTF-16.
- **`setItemGuarded(storage, key, value, top)`** như bản gốc, nhưng chỉ ghi `top` key lớn nhất vào thông báo để log không quá dài, và giữ đủ danh sách trong `error.keys`.
- **`repairStorage(storage, removeHidden)`** làm phần của `repairLocalStorage` (thêm `key` vào danh sách method), rồi tìm các mục trùng tên method còn trong dữ liệu và xoá bằng `removeItem` gọi qua prototype nếu được yêu cầu.
- **`sizeReport`**, **`removeListed`**, **`cleanupKeeping`** là phần của `WebStorageMonster`: báo cáo key → độ dài, xoá theo danh sách máy chủ trả về, và dọn khi đăng xuất theo danh sách mẫu giữ lại. Bản gốc dựng lại `RegExp` cho mỗi cặp key và mẫu; bản viết lại dựng một lần.

## Tại sao không làm cách khác?

- **Gọi thẳng `localStorage` và bọc `try/catch` ở từng chỗ.** Hai mươi chỗ là hai mươi cách xử lý lỗi khác nhau, và không chỗ nào biết về đồng ý cookie. Một cửa duy nhất làm cho chính sách (đồng ý, ghi thử, log) đúng ở mọi nơi.
- **Kiểm tra `'localStorage' in window`.** Có object không có nghĩa là ghi được. Ghi thử là cách duy nhất chắc chắn.
- **Trình duyệt tự dọn khi đầy.** Trình duyệt chỉ dọn theo origin, không theo key; khi `localStorage` đầy, mọi lần ghi của mọi tính năng đều hỏng cho tới khi ai đó xoá. Dọn theo key, có dữ liệu từ máy chủ, giữ được các key quan trọng.
- **Quy tắc dọn viết cứng trong mã.** Mỗi lần đổi quy tắc phải phát hành mã mới, và mã cũ đang chạy trong các tab mở lâu vẫn dùng quy tắc cũ. Để máy chủ trả danh sách thì đổi được ngay.

## Edge case và cạm bẫy

- **Nhớ cả `null`.** Ghi thử thất bại vì bộ nhớ đầy, rồi trang tự dọn bớt: storage đã ghi được, nhưng kết quả nhớ vẫn là `null` tới khi tải lại trang. Gọi `reset()` sau khi dọn.
- **Đồng ý cookie đến sau.** Đừng nhớ kết quả "chưa đồng ý". Bản gốc và bản viết lại đều kiểm tra mỗi lần.
- **Key do người dùng đặt tên.** Nếu tên key lấy từ dữ liệu (tên nhóm, id), một key có thể trùng tên method hoặc trùng key của tính năng khác. Đặt tiền tố cho mọi key.
- **Báo cáo gửi lên máy chủ.** Bảng key và độ dài không chứa giá trị, nhưng tên key có thể chứa id. Cân nhắc điều gì được gửi đi, và chỉ gửi khi đã có đồng ý.
- **Dọn khi đăng xuất phải chạy trước khi trang rời đi.** Bản gốc nghe sự kiện `submit` của form đăng xuất, chạy đồng bộ trước khi trình duyệt chuyển trang. Đăng xuất bằng `fetch` thì gọi dọn trước khi chuyển hướng.
- **`sessionStorage` trong tab nhân bản.** Nhân bản tab sao chép `sessionStorage`; xoá ở tab này không xoá ở tab kia.

## Dùng trong dự án

```ts
import { cleanupKeeping, createStorageAccess, setItemGuarded } from './webStorage';

const storage = createStorageAccess({
  allowed: () => consent.hasAccepted('functional'),
  get: (name) => window[name],
});

export function saveDraft(id: string, text: string) {
  const s = storage.local('write');
  if (!s) return memoryDrafts.set(id, text); // lùi về RAM
  const err = setItemGuarded(s, `draft:${id}`, text);
  if (err) {
    report(err); // err.keys cho biết ai chiếm chỗ
    memoryDrafts.set(id, text);
  }
}

export function readSetting(key: string) {
  return storage.local('read')?.getItem(`pref:${key}`) ?? null;
}

logoutButton.addEventListener('click', () => {
  const s = storage.local('write');
  if (s) cleanupKeeping(s, [/^pref:/]);
  storage.session('write')?.clear();
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createStorageAccess, setItemGuarded } from './webStorage';

class QuotaStorage {
  m = new Map<string, string>();
  failWrites = false;
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) {
    if (this.failWrites) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.m.set(k, v);
  }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

test('ghi thử thất bại không làm hỏng lần lấy để đọc', () => {
  const s = new QuotaStorage();
  s.failWrites = true;
  const acc = createStorageAccess({ allowed: () => true, get: () => s as unknown as Storage });
  expect(acc.local('write')).toBeNull();
  expect(acc.local('read')).toBe(s);
});

test('chưa đồng ý thì null, đồng ý rồi thì có', () => {
  let ok = false;
  const acc = createStorageAccess({ allowed: () => ok, get: () => new QuotaStorage() as unknown as Storage });
  expect(acc.get('localStorage', 'read').reason).toBe('consent');
  ok = true;
  expect(acc.local('read')).not.toBeNull();
});

test('lỗi đầy bộ nhớ liệt kê key lớn nhất', () => {
  const s = new QuotaStorage();
  s.setItem('big', 'x'.repeat(100));
  s.failWrites = true;
  const err = setItemGuarded(s as unknown as Storage, 'new', 'y')!;
  expect(err.keys[0].key).toBe('big');
  expect(err.message).toContain('big(103)');
});
```

:::

## So với thư viện và chuẩn web

- **HTML Living Standard** định nghĩa `Storage` với "named properties": đọc và ghi thuộc tính là đọc và ghi mục, nhưng thuộc tính trên prototype thắng khi đọc. Đó là lý do `localStorage.getItem = 'x'` không che method ở engine theo chuẩn.
- **Storage API** (`navigator.storage.estimate()` và `persist()`) cho biết dung lượng đã dùng và hạn mức của cả origin, không theo key; kết hợp với `listKeys` để biết key nào chiếm phần lớn.
- **localForage**, **idb-keyval** dùng IndexedDB với hạn mức lớn hơn và API bất đồng bộ; khi dữ liệu lớn hoặc nhiều, chuyển sang IndexedDB tốt hơn là cố nhồi vào `localStorage`.
- **Các nền tảng quản lý đồng ý cookie** (CMP) thường cung cấp hàm hỏi "đã đồng ý nhóm X chưa"; đặt nó vào `allowed()` của `StorageHost`.
- Trong series: [#120](/blogs/facebook-storage-mutex) (khoá giữa các tab bằng localStorage), [#123](/blogs/facebook-persisted-queue) (hàng đợi xuống localStorage khi tab ẩn), [#7](/blogs/facebook-batch-logger) (gom log theo lô, nơi các số đếm được gửi đi).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- **#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì** (bài này)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




