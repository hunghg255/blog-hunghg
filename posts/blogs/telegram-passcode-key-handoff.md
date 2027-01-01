---
title: 'Học từ Telegram #41: Mang khoá giải mã qua một lần tải lại trang'
description: 'App có mật mã phải tải lại trang mà không hỏi lại mật mã, và không để khoá nằm lại trên đĩa. Bàn giao qua sessionStorage: dùng một lần, có hạn, huỷ khi app bị khoá.'
date: '2027-01-01T08:32'
series: telegram
seriesOrder: 41
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-key-handoff.png
tags: ['telegram', 'security', 'webcrypto', 'storage', 'passcode']
---

App có mật mã khoá màn hình. Dữ liệu trên đĩa được mã hoá bằng một khoá suy ra từ mật mã đó, và khoá chỉ nằm trong bộ nhớ. Thiết kế đúng. Rồi tới lúc người dùng đổi sang tài khoản khác: app tải lại trang, bộ nhớ sạch trơn, khoá mất. Người dùng vừa nhập mật mã 10 giây trước, giờ phải nhập lại.

Cách sửa nhanh là ghi khoá vào `localStorage`. Nhưng như vậy thì chìa khoá nằm ngay cạnh ổ khoá, và cả việc mã hoá thành trang trí. Một comment trong mã nguồn Telegram Web K cho biết **các bản cũ đã làm đúng như vậy**, và bản mới phải đi dọn phần để lại.

Lời giải của họ là một cuộc bàn giao: khoá đi qua đúng một lần tải lại, rồi biến mất.

> [!TIP]
> **Tóm tắt**
> - Ngay trước khi tải lại, ghi khoá vào `sessionStorage` kèm thời điểm. Trang mới đọc xong thì **xoá ngay**.
> - Hạn 15 giây. Trang mở lại muộn hơn thì coi như không có.
> - Kèm một con số đếm: nếu trong lúc đó app bị khoá ở tab khác, số đã đổi và khoá bị từ chối.
> - Lấy khoá ra ở dòng đầu tiên khi trang khởi động, không chờ tới lúc cần.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-key-handoff" title="Demo tg-key-handoff" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-key-handoff" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgKeyHandoff.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgKeyHandoff.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Nhập `1234`, rồi thử bốn kiểu tải lại. Chỉ kiểu đầu giữ được trạng thái mở khoá. Ba kiểu sau đều hỏi lại mật mã, mỗi kiểu một lý do. ("Tải lại" trong demo là giả lập: demo xoá mọi biến trong bộ nhớ.)

## Telegram làm thế nào?

### Bốn lớp giới hạn

Toàn bộ nằm trong [`lib/passcode/keyHandoff.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/passcode/keyHandoff.ts#L7-L13), và phần comment dài hơn phần code. Mỗi lớp chặn một tình huống cụ thể:

| Giới hạn | Chặn tình huống |
|---|---|
| `sessionStorage`, không phải `localStorage` | Người khác đọc được hồ sơ trình duyệt trên đĩa |
| Hạn 15 giây | Tab nền, hoặc tab được trình duyệt khôi phục ngày hôm sau |
| Đếm số lần cả site khởi động lại | Người dùng bấm khoá ở tab khác đúng lúc đó |
| Đọc là xoá | Khoá nằm lại sau khi đã dùng |

### Lấy ra sớm nhất có thể

```ts
// taken out of the tab's storage as the page starts, not when its app does: a background tab starts its app only once looked at, …
let handedOffKey = IS_WORKER ? undefined : readEncryptionKeyHandoff();
```

Dòng này chạy khi **module được nạp**, không phải khi app cần khoá. Tab nền có thể nạp xong mà chưa khởi động app, và trong lúc đó khoá vẫn nằm trong kho. `sessionStorage` không hoàn toàn chỉ ở trong bộ nhớ: trình duyệt ghi nó xuống đĩa để khôi phục tab.

### Dọn nợ cũ

Hàm lấy khoá còn một dòng chạy ở mọi lần khởi động: xoá khoá mà bản cũ từng ghi vào `localStorage`. Sửa lỗi bảo mật mà không dọn dữ liệu cũ thì người dùng lâu năm vẫn nguyên lỗ hổng.

### Một lỗi của WebKit

[`keyStore.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/passcode/keyStore.ts#L4) ghi lại một lỗi khó chịu: WebKit không chép được `CryptoKey` vào `SharedWorker`. Tin nhắn bị bỏ, phía nhận có sự kiện `messageerror`, còn bên gửi chờ mãi. Người dùng Safari nhập đúng mật mã mà vẫn kẹt ở màn hình khoá. Cách vòng là gửi byte thô rồi nhập lại thành khoá ở phía kia.

## Cơ chế: khoá đến từ đâu

```mermaid
flowchart LR
  P["Mật mã"] -->|"PBKDF2, hàng trăm nghìn vòng"| K["Khoá AES"]
  S["Salt ngẫu nhiên"] --> K
  K -->|"AES-GCM"| D["Dữ liệu trên đĩa"]
  K -.->|"give() rồi take()"| K2["Khoá sau khi tải lại"]
  K2 -->|"giải mã"| D
```

PBKDF2 cố tình chậm, để kẻ trộm được đĩa phải trả giá cho mỗi lần đoán. Nhưng mật mã 4 số chỉ có 10.000 khả năng. Mỗi lần thử 100ms thì thử hết trong khoảng 17 phút. Nói thẳng ra: **mật mã 4 số chặn được người tò mò, không chặn được người có ổ đĩa và có thời gian**. Muốn chặn thật thì cho phép mật khẩu dài.

## Viết lại

```ts title=src/lib/tgKeyHandoff.ts
export function createKeyHandoff({
  tabStore = sessionStorage,
  siteStore = localStorage,
  ttlMs = 15_000,
  now = () => Date.now(),
}: HandoffOptions = {}) {
  const countLocks = () => siteStore.getItem(LOCKS_KEY) ?? '0';
  return {
    /** Gọi ngay trước location.reload(). */
    give(base64Key: string) {
      tabStore.setItem(HANDOFF_KEY, [now(), countLocks(), base64Key].join(':'));
    },

    /**
     * Gọi SỚM NHẤT có thể khi trang khởi động, kể cả khi chưa cần tới khoá. Xoá trước rồi mới xét:
     * khoá hợp lệ hay không thì cũng không được nằm lại.
     */
    take(): TakeResult {
      const raw = tabStore.getItem(HANDOFF_KEY);
      tabStore.removeItem(HANDOFF_KEY);
      if (!raw) return { key: undefined, reason: 'none' };
      const [writtenAt, locks, key] = raw.split(':');
      const age = now() - Number(writtenAt);
      // age âm: đồng hồ máy vừa bị chỉnh lùi, không tin được nữa
      if (!key || !(age >= 0 && age < ttlMs)) return { key: undefined, reason: 'expired' };
      if (locks !== countLocks()) return { key: undefined, reason: 'locked-meanwhile' };
      return { key };
    },

    /** Gọi khi người dùng khoá app, ở bất kỳ tab nào. Mọi khoá đang trên đường đi đều thành vô hiệu. */
    noteLocked() {
      tabStore.removeItem(HANDOFF_KEY);
      siteStore.setItem(LOCKS_KEY, String(Number(countLocks()) + 1));
    },
  };
}
```

Phần khoá, dùng WebCrypto có sẵn:

```ts title=src/lib/tgKeyHandoff.ts
export async function deriveKey(passcode: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    true, // phải cho xuất ra thì mới bàn giao được
    ['encrypt', 'decrypt'],
  );
}
```

::: spoiler Xem toàn bộ src/lib/tgKeyHandoff.ts

```ts title=src/lib/tgKeyHandoff.ts
/**
 * Mang khoá giải mã qua đúng một lần tải lại trang mà không để nó nằm lại trên đĩa. Ý tưởng từ Telegram Web K
 * (lib/passcode/keyHandoff.ts). Viết lại từ đầu.
 *
 * Khoá suy ra từ mật mã chỉ sống trong bộ nhớ. Đổi tài khoản thì trang tải lại và khoá mất. Hỏi lại mật mã thì
 * phiền, ghi khoá vào localStorage thì hỏng cả việc mã hoá. Lời giải: sessionStorage, dùng một lần, có hạn,
 * và vô hiệu nếu trong lúc đó app đã bị khoá.
 */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface HandoffOptions {
  /** chỉ của tab này, mất khi đóng tab */
  tabStore?: Store;
  /** chung cho mọi tab, chỉ giữ một con số đếm, không giữ khoá */
  siteStore?: Store;
  ttlMs?: number;
  now?: () => number;
}

const HANDOFF_KEY = 'demo-key-handoff';
const LOCKS_KEY = 'demo-lock-count';

export type TakeResult = { key: string } | { key: undefined; reason: 'none' | 'expired' | 'locked-meanwhile' };

export function createKeyHandoff({
  tabStore = sessionStorage,
  siteStore = localStorage,
  ttlMs = 15_000,
  now = () => Date.now(),
}: HandoffOptions = {}) {
  const countLocks = () => siteStore.getItem(LOCKS_KEY) ?? '0';
  return {
    /** Gọi ngay trước location.reload(). */
    give(base64Key: string) {
      tabStore.setItem(HANDOFF_KEY, [now(), countLocks(), base64Key].join(':'));
    },

    /**
     * Gọi SỚM NHẤT có thể khi trang khởi động, kể cả khi chưa cần tới khoá. Xoá trước rồi mới xét:
     * khoá hợp lệ hay không thì cũng không được nằm lại.
     */
    take(): TakeResult {
      const raw = tabStore.getItem(HANDOFF_KEY);
      tabStore.removeItem(HANDOFF_KEY);
      if (!raw) return { key: undefined, reason: 'none' };
      const [writtenAt, locks, key] = raw.split(':');
      const age = now() - Number(writtenAt);
      // age âm: đồng hồ máy vừa bị chỉnh lùi, không tin được nữa
      if (!key || !(age >= 0 && age < ttlMs)) return { key: undefined, reason: 'expired' };
      if (locks !== countLocks()) return { key: undefined, reason: 'locked-meanwhile' };
      return { key };
    },

    /** Gọi khi người dùng khoá app, ở bất kỳ tab nào. Mọi khoá đang trên đường đi đều thành vô hiệu. */
    noteLocked() {
      tabStore.removeItem(HANDOFF_KEY);
      siteStore.setItem(LOCKS_KEY, String(Number(countLocks()) + 1));
    },
  };
}

// ---------------------------------------------------------------- Khoá từ mật mã

const ITERATIONS = 310_000;
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export async function deriveKey(passcode: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    true, // phải cho xuất ra thì mới bàn giao được
    ['encrypt', 'decrypt'],
  );
}

export async function exportKey(key: CryptoKey) {
  return toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
}

export const importKey = (base64: string) =>
  crypto.subtle.importKey('raw', fromBase64(base64), 'AES-GCM', true, ['encrypt', 'decrypt']);

export async function encryptText(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // mỗi lần mã hoá một iv mới, không bao giờ dùng lại
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return `${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
}

/** Sai khoá thì AES-GCM ném lỗi, nên không cần lưu thêm gì để kiểm tra mật mã. */
export async function decryptText(key: CryptoKey, sealed: string) {
  const [iv, data] = sealed.split('.').map(fromBase64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data));
}
```

:::

## Đi qua code

- **Xoá trước, xét sau.** `removeItem` chạy ngay sau `getItem`, trước mọi nhánh `return`. Khoá hết hạn cũng không được nằm lại.
- **`age >= 0`**: đồng hồ bị chỉnh lùi thì tuổi thành số âm, và "âm thì nhỏ hơn 15 giây" sẽ cho qua nếu chỉ so một vế.
- **Con số đếm nằm ở `localStorage`** vì nó phải chung cho mọi tab. Nó không phải bí mật.
- **Trả về lý do** giúp log được vì sao người dùng phải nhập lại.

**Khác bản gốc:** đếm số lần khoá thay vì số lần site khởi động lại, không có phần worker, và số vòng PBKDF2 đặt cao hơn (310.000 so với 100.000).

## Edge case và cạm bẫy

- **XSS là hết.** Script lạ chạy trong trang thì đọc được `sessionStorage`, và cũng gọi được mọi hàm giải mã của bạn. Kỹ thuật này chống người cầm máy, không chống mã độc trong trang.
- **Mở link trong tab mới** có thể chép `sessionStorage` sang tab đó khi hai tab còn liên hệ với nhau. Link ra ngoài nên có `rel="noopener"`.
- **Chế độ riêng tư hoặc hết dung lượng:** `setItem` có thể ném lỗi. Bọc `try/catch` và chấp nhận hỏi lại mật mã.
- **Đừng quên đường tải lại khác:** nút F5, cập nhật phiên bản, service worker. Chỉ bàn giao ở đường bạn chủ động tải lại.

## Dùng trong dự án

Cái khung "dùng một lần, có hạn, đọc là xoá" dùng được cho cả thứ không bí mật:

- Thông báo "Đã lưu" hiện sau khi chuyển trang.
- Bản nháp form mang qua bước đăng nhập, hết hạn sau 10 phút.
- Ván game đang chơi dở, mang qua lần tải lại để cập nhật phiên bản.

Còn nếu là token đăng nhập thì đừng tự làm: dùng cookie `HttpOnly`, JavaScript không đọc được.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgKeyHandoff.test.ts
import { describe, expect, it } from 'vitest';
import { createKeyHandoff, decryptText, deriveKey, encryptText, exportKey, importKey } from './tgKeyHandoff';

function memoryStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

function setup() {
  let time = 1000;
  const tabStore = memoryStore();
  const siteStore = memoryStore();
  const handoff = createKeyHandoff({ tabStore, siteStore, now: () => time });
  return { handoff, tabStore, siteStore, advance: (ms: number) => (time += ms) };
}

describe('key handoff', () => {
  it('lấy được đúng một lần', () => {
    const { handoff, tabStore } = setup();
    handoff.give('a2hvYQ==');
    expect(handoff.take()).toEqual({ key: 'a2hvYQ==' });
    expect(handoff.take()).toEqual({ key: undefined, reason: 'none' });
    expect(tabStore.map.size).toBe(0);
  });

  it('quá hạn hoặc đồng hồ chạy lùi thì bỏ, và vẫn xoá khỏi kho', () => {
    for (const ms of [15_000, -5]) {
      const { handoff, tabStore, advance } = setup();
      handoff.give('a2hvYQ==');
      advance(ms);
      expect(handoff.take()).toEqual({ key: undefined, reason: 'expired' });
      expect(tabStore.map.size).toBe(0);
    }
  });

  it('tab khác khoá app trong lúc trang đang tải lại thì khoá vô hiệu', () => {
    const { handoff, siteStore } = setup();
    handoff.give('a2hvYQ==');
    createKeyHandoff({ tabStore: memoryStore(), siteStore }).noteLocked();
    expect(handoff.take()).toEqual({ key: undefined, reason: 'locked-meanwhile' });
    expect([...siteStore.map.values()].includes('a2hvYQ==')).toBe(false);
  });

  it('khoá xuất ra rồi nhập lại vẫn giải mã được, sai mật mã thì lỗi', async () => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey('1234', salt);
    const sealed = await encryptText(key, 'tin nhắn riêng');
    expect(await decryptText(await importKey(await exportKey(key)), sealed)).toBe('tin nhắn riêng');
    await expect(decryptText(await deriveKey('9999', salt), sealed)).rejects.toThrow();
  });
});
```

:::

## So với thư viện và chuẩn web

- **`CryptoKey` không cho xuất** (`extractable: false`) lưu được thẳng vào IndexedDB, JavaScript không đọc được nội dung khoá. Tốt hơn chuỗi base64, nhưng khoá vẫn nằm trên đĩa, nên vẫn cần hạn và bước xoá.
- **Giữ khoá trong `SharedWorker`**: tab tải lại mà worker còn sống thì khoá còn. Mất khi đó là tab cuối cùng, và vướng đúng lỗi WebKit ở trên.
- **WebAuthn với phần mở rộng PRF** sinh được khoá từ vân tay hoặc khoá bảo mật, bỏ hẳn được mật mã 4 số. Độ phủ trình duyệt còn phải kiểm tra từng nơi.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- **#41 Bàn giao khoá giải mã, dùng một lần** (bài này)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
