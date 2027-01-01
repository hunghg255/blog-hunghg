---
title: 'Học từ Telegram #30: Hiện giao diện trước khi JavaScript kịp tải'
description: 'Telegram Web dán lại bản chụp của lần mở trước trong lúc chờ bundle. Phần khó là biết khi nào không được dán: khác tài khoản, khác cỡ cửa sổ, có mật mã.'
date: '2027-01-01T08:10'
series: telegram
seriesOrder: 30
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-boot-snapshot.png
tags: ['telegram', 'performance', 'startup', 'security', 'ux']
---

Mở lại một app nặng: màn trắng, rồi spinner, rồi danh sách hiện ra. Giữa lúc bấm và lúc thấy nội dung là thời gian tải và chạy JavaScript. Mà nội dung đó, nhiều khả năng, **y hệt lần trước**.

[Bài #3](/blogs/telegram-persist-global-state) kể cách Telegram lưu state để vẽ nhanh, nhưng vẫn phải chờ JavaScript chạy xong mới vẽ được. Bản 2026 đi xa hơn: cả hai client web đều hiện thứ gì đó **trước khi bundle kịp tải**. Web K dán lại HTML của danh sách chat. Web A dán lại khung của các cột bằng CSS.

Phần dán lại thì dễ. Phần khó, và là nội dung chính của bài, là biết **khi nào không được dán**.

> [!TIP]
> **Tóm tắt**
> - Web K lưu HTML đã làm sạch vào `localStorage`. Một script nhúng thẳng trong `index.html` hiện nó ra, trước mọi module.
> - Web A đo vị trí các cột, xuất thành một file CSS, để service worker trả về ở lần mở sau.
> - Bản chụp chỉ dùng được khi **khớp mọi thứ**: phiên bản app, tài khoản, bề rộng, mật độ điểm ảnh, giao diện sáng tối.
> - App có mật mã khoá thì **không bao giờ** hiện bản chụp, vì nó là nội dung riêng tư nằm ở dạng đọc được.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-boot-snapshot" title="Demo tg-boot-snapshot" loading="lazy" style="height: 800px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-boot-snapshot" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgBootSnapshot.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgBootSnapshot.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Mở lại app** khi chưa chụp: màn trắng 1,4 giây. Bấm **Chụp** rồi mở lại: nội dung hiện sau một hai mili giây, app thật thế chỗ sau đó. Giờ đánh dấu "App lên v2", "Tài khoản khác" hoặc "Có mật mã" và mở lại: bản chụp bị từ chối, log nói rõ lý do.

## Telegram làm thế nào?

### Web K: chụp nội dung

Danh sách điều kiện nằm gọn trong một hàm, [`common.ts, checkBootSnapshot`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/bootSnapshot/common.ts#L67-L79). Mỗi dòng trả về một từ nói lý do loại: `version`, `account`, `layout`, `direction`, `theme`, `chat`.

Một dòng đáng dừng lại:

```ts
  // * a taller window would show a blank list below the last row (a lower one shows less of the same)
  if(!(env.height <= record.height)) return 'layout';
```

Chiều rộng phải bằng đúng, còn chiều cao chỉ cần **không lớn hơn**. Cửa sổ thấp đi thì thấy ít dòng hơn, vẫn đúng. Cao lên thì lòi khoảng trống bên dưới.

Phần đọc nằm trong [`reader.inline.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/bootSnapshot/reader.inline.ts#L2-L5), được nhúng thẳng vào `index.html` như một script thường. Nó đặt bản sao vào một shadow tree, `inert` và `aria-hidden`, rồi cứ mỗi khung hình kiểm tra xem danh sách thật đã sẵn sàng chưa để gỡ bản sao. Có sẵn hạn an toàn 10 giây, và lỗi tải script nào cũng làm nó tự gỡ.

### Mật mã khoá app

Đầu file `common.ts` là một lời hứa viết thành văn: bản chụp không được hiện khi mật mã đang bật hay **đang được bật**, và không được sống lâu hơn lần khởi động kế tiếp sau khi đổi mật mã. Để giữ lời hứa đó khi nhiều tab cùng mở, họ dùng tới hai Web Lock. Nếu bạn nghĩ tính năng này chỉ là vài dòng `localStorage`, hãy đọc file đó trước.

### Web A: chỉ chụp khung

[`util/skeletonSnapshot.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/skeletonSnapshot.ts#L28-L68) đo các cột thật bằng `getBoundingClientRect()` rồi viết ra một đoạn CSS. Điều kiện về cỡ cửa sổ không kiểm bằng JavaScript mà nằm luôn trong media query:

```ts
const conditions = [
  `(min-width: ${width - WIDTH_TOLERANCE}px)`,
  `(max-width: ${width + WIDTH_TOLERANCE}px)`,
```

`WIDTH_TOLERANCE` là 0,5, vì `innerWidth` được làm tròn còn media query so giá trị chính xác. CSS này được cất vào Cache Storage, `index.html` có sẵn thẻ `<link>` trỏ tới nó, và service worker trả ra. Không có nội dung riêng nào trong đó.

| | Web K: nội dung | Web A: khung |
|---|---|---|
| Người dùng thấy | tên, tin nhắn cũ | các cột trống đúng chỗ |
| Dữ liệu riêng trên đĩa | có | không |
| Điều kiện phải khớp | rất nhiều | cỡ cửa sổ, sáng tối |
| Công sức | lớn | vừa |

## Viết lại

```ts title=src/lib/tgBootSnapshot.ts
export function checkSnapshot(record: SnapshotRecord | undefined, env: SnapshotEnv): SnapshotReject | 'ok' {
  if (!record) return 'none';
  if (record.format !== SNAPSHOT_FORMAT || typeof record.html !== 'string') return 'format';
  if (record.html.length > MAX_SNAPSHOT_HTML) return 'format';
  if (env.locked) return 'locked';
  if (record.version !== env.version) return 'version';
  if (!env.userId || record.userId !== env.userId) return 'account';
  if (record.width !== env.width || record.dpr !== env.dpr) return 'layout';
  // cửa sổ thấp hơn lúc chụp thì chỉ thấy ít dòng hơn; cao hơn thì lòi khoảng trống ở dưới
  if (env.height > record.height) return 'layout';
  if (record.theme !== env.theme) return 'theme';
  return 'ok';
}
```

Và phần làm sạch, chạy ở cả hai đầu:

```ts title=src/lib/tgBootSnapshot.ts
/**
 * Dựng lại cây DOM chỉ từ những gì nằm trong danh sách cho phép. Chạy ở CẢ hai đầu: lúc lưu, và lúc đọc ra,
 * vì thứ nằm trong localStorage có thể đã bị sửa.
 */
export function sanitizeSnapshot(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html; // nội dung template không chạy script, không tải ảnh
  const out = document.createDocumentFragment();

  const copy = (from: Node, to: Node, depth: number) => {
    if (depth > 32) return;
    for (const child of from.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(child.textContent ?? ''));
      } else if (child instanceof HTMLElement && ALLOWED_TAGS.has(child.tagName)) {
        const clean = document.createElement(child.tagName);
        if (/^[\w\s-]{1,200}$/.test(child.className)) clean.className = child.className;
        for (const property of ALLOWED_STYLES) {
          const value = child.style.getPropertyValue(property);
          if (value && !/url\(/i.test(value)) clean.style.setProperty(property, value);
        }
        to.appendChild(clean);
        copy(child, clean, depth + 1);
      }
    }
  };
  copy(template.content, out, 0);
  return out;
}
```

::: spoiler Xem toàn bộ src/lib/tgBootSnapshot.ts

```ts title=src/lib/tgBootSnapshot.ts
/**
 * Chụp lại một phần giao diện để lần mở sau hiện ngay, theo ý tưởng của Telegram Web K (lib/bootSnapshot).
 * Viết lại từ đầu, rút gọn. Phần quan trọng nhất là checkSnapshot: khi nào KHÔNG được dùng bản chụp.
 */
export const SNAPSHOT_FORMAT = 1;
export const MAX_SNAPSHOT_HTML = 400_000;

/** Những thứ bản chụp phụ thuộc vào. Khác một món là bản chụp sai. */
export interface SnapshotEnv {
  version: string;
  userId: string;
  width: number;
  height: number;
  dpr: number;
  theme: string;
  /** app đang đặt mật khẩu khoá: không hiện nội dung trước khi mở khoá */
  locked: boolean;
}

export interface SnapshotRecord extends Omit<SnapshotEnv, 'locked'> {
  format: number;
  html: string;
}

export type SnapshotReject = 'none' | 'format' | 'locked' | 'version' | 'account' | 'layout' | 'theme';

export function checkSnapshot(record: SnapshotRecord | undefined, env: SnapshotEnv): SnapshotReject | 'ok' {
  if (!record) return 'none';
  if (record.format !== SNAPSHOT_FORMAT || typeof record.html !== 'string') return 'format';
  if (record.html.length > MAX_SNAPSHOT_HTML) return 'format';
  if (env.locked) return 'locked';
  if (record.version !== env.version) return 'version';
  if (!env.userId || record.userId !== env.userId) return 'account';
  if (record.width !== env.width || record.dpr !== env.dpr) return 'layout';
  // cửa sổ thấp hơn lúc chụp thì chỉ thấy ít dòng hơn; cao hơn thì lòi khoảng trống ở dưới
  if (env.height > record.height) return 'layout';
  if (record.theme !== env.theme) return 'theme';
  return 'ok';
}

/** Lý do nào nghĩa là bản chụp không bao giờ dùng lại được, nên xoá luôn. */
export const shouldDelete = (reason: SnapshotReject | 'ok') =>
  reason === 'format' || reason === 'version' || reason === 'account' || reason === 'locked';

const ALLOWED_TAGS = new Set(['DIV', 'SPAN', 'B', 'SMALL', 'UL', 'LI', 'P']);
const ALLOWED_STYLES = ['background-color', 'width', 'height', 'color'];

/**
 * Dựng lại cây DOM chỉ từ những gì nằm trong danh sách cho phép. Chạy ở CẢ hai đầu: lúc lưu, và lúc đọc ra,
 * vì thứ nằm trong localStorage có thể đã bị sửa.
 */
export function sanitizeSnapshot(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html; // nội dung template không chạy script, không tải ảnh
  const out = document.createDocumentFragment();

  const copy = (from: Node, to: Node, depth: number) => {
    if (depth > 32) return;
    for (const child of from.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(child.textContent ?? ''));
      } else if (child instanceof HTMLElement && ALLOWED_TAGS.has(child.tagName)) {
        const clean = document.createElement(child.tagName);
        if (/^[\w\s-]{1,200}$/.test(child.className)) clean.className = child.className;
        for (const property of ALLOWED_STYLES) {
          const value = child.style.getPropertyValue(property);
          if (value && !/url\(/i.test(value)) clean.style.setProperty(property, value);
        }
        to.appendChild(clean);
        copy(child, clean, depth + 1);
      }
    }
  };
  copy(template.content, out, 0);
  return out;
}

export function serializeSnapshot(element: HTMLElement) {
  const holder = document.createElement('div');
  holder.appendChild(sanitizeSnapshot(element.innerHTML));
  return holder.innerHTML;
}
```

:::

## Đi qua code

- **Trả về lý do thay vì `true/false`.** Ghi log được tỉ lệ từng lý do, từ đó biết bản chụp có đáng công không. Nếu 60% bị loại vì `layout`, có lẽ bạn đang lưu quá nhiều thứ phụ thuộc bề rộng.
- **`shouldDelete` tách riêng.** Sai cỡ cửa sổ thì giữ lại, vì lần sau có thể đúng. Sai phiên bản hay tài khoản thì xoá ngay.
- **Dựng DOM mới từ danh sách cho phép**, không phải lọc bỏ thứ xấu. `<template>` không chạy script và không tải ảnh, nên đọc HTML lạ ở đó là an toàn.
- **Làm sạch lúc đọc ra**, dù đã làm sạch lúc ghi. Một lỗ hổng nhỏ cho phép ghi vào `localStorage` sẽ thành script chạy ở mọi lần mở nếu bạn tin thứ nằm trong đó.

**Khác bản gốc:** không có shadow tree, không chờ font và ảnh, không xử lý nhiều tab. Đủ để hiểu ý, chưa đủ cho app có dữ liệu riêng tư.

## Edge case và cạm bẫy

- **Người dùng bấm vào bản chụp.** Nó là hình giả. Đặt `inert` để bấm không có tác dụng, hoặc ghi lại cú bấm và chạy khi app sẵn sàng.
- **Lúc đổi sang app thật bị nháy.** Web K chờ tới khi ảnh đại diện thật đã hiện đủ mới gỡ, tối đa 1 giây.
- **Bản chụp cho thấy thứ đã bị xoá.** Người dùng xoá một cuộc trò chuyện rồi mở lại app mà vẫn thấy nó thì mất lòng tin. Các sự kiện xoá phải xoá luôn bản chụp.
- **Đăng xuất phải xoá**, kể cả khi đăng xuất ở tab khác.

## Dùng trong dự án

- **Blog, trang giới thiệu:** không cần. HTML dựng sẵn từ server tốt hơn mọi mặt.
- **Game:** chụp màn hình menu chính và bảng điểm, không chụp ván đang chơi. Lần mở sau thấy menu ngay trong lúc three.js đang tải.
- **App quản trị có đăng nhập:** bắt đầu bằng kiểu của Web A, chỉ chụp khung. Được phần lớn cảm giác nhanh mà không để dữ liệu trên đĩa.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgBootSnapshot.test.ts
import { describe, expect, it } from 'vitest';
import { checkSnapshot, shouldDelete, SNAPSHOT_FORMAT, type SnapshotEnv, type SnapshotRecord } from './tgBootSnapshot';

const env: SnapshotEnv = { version: 'a1', userId: '7', width: 1200, height: 800, dpr: 2, theme: 'dark', locked: false };
const { locked: _locked, ...fit } = env;
const record: SnapshotRecord = { ...fit, format: SNAPSHOT_FORMAT, html: '<div>Lan</div>' };

describe('boot snapshot', () => {
  it('khớp hết thì dùng', () => {
    expect(checkSnapshot(record, env)).toBe('ok');
    expect(checkSnapshot(undefined, env)).toBe('none');
  });

  it('khác một món là bỏ, và nói rõ vì sao', () => {
    expect(checkSnapshot(record, { ...env, locked: true })).toBe('locked');
    expect(checkSnapshot(record, { ...env, version: 'b2' })).toBe('version');
    expect(checkSnapshot(record, { ...env, userId: '8' })).toBe('account');
    expect(checkSnapshot(record, { ...env, userId: '' })).toBe('account');
    expect(checkSnapshot(record, { ...env, width: 1199 })).toBe('layout');
    expect(checkSnapshot(record, { ...env, theme: 'light' })).toBe('theme');
    expect(checkSnapshot({ ...record, format: 99 }, env)).toBe('format');
  });

  it('cửa sổ thấp hơn thì dùng được, cao hơn thì không', () => {
    expect(checkSnapshot(record, { ...env, height: 600 })).toBe('ok');
    expect(checkSnapshot(record, { ...env, height: 801 })).toBe('layout');
  });

  it('chỉ xoá khi bản chụp không bao giờ dùng lại được', () => {
    expect(shouldDelete('version')).toBe(true);
    expect(shouldDelete('layout')).toBe(false); // lần sau mở đúng cỡ cửa sổ cũ vẫn dùng được
  });
});
```

:::

Phần làm sạch HTML cần DOM thật nên không nằm trong test này.

## So với thư viện và chuẩn web

- **Skeleton viết tay** hiện ngay được, nhưng lệch với app thật mỗi khi ai đó đổi layout. Chụp tự động thì không lệch.
- **Service worker cache toàn bộ app** (app shell) bỏ được thời gian tải, không bỏ được thời gian chạy JavaScript. Hai cách bổ sung cho nhau.
- **bfcache** của trình duyệt khôi phục nguyên trang khi bấm Back, miễn phí, chỉ không giúp khi người dùng mở tab mới.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) và [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#30 Bản chụp giao diện hiện trước khi JS tải xong** (bài này)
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
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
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
