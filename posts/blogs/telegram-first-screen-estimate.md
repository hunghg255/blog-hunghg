---
title: 'Học từ Telegram #38: Render đúng một màn hình trước, bằng cách đoán thấp'
description: 'Mở chat thì cần dựng bao nhiêu tin? Telegram Web K ước lượng chiều cao từ dữ liệu, luôn đoán thấp để không hở khoảng trống, rồi thêm phần còn lại sau.'
date: '2027-01-01T08:26'
series: telegram
seriesOrder: 38
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-first-screen.png
tags: ['telegram', 'performance', 'rendering', 'list', 'react']
---

Mở một cuộc trò chuyện. App đã có sẵn 50 tin trong bộ nhớ, và dựng hết 50 bong bóng rồi mới hiện. Nhưng màn hình chỉ chứa được 12. Ba phần tư công sức làm trước khi người dùng thấy chữ đầu tiên là cho những thứ họ chưa nhìn tới.

"Vậy chỉ render 12 tin đầu" nghe thì dễ, cho tới khi hỏi: làm sao biết là 12? Chiều cao của tin chỉ có **sau khi** render. Telegram Web K trả lời bằng một con số ước lượng, và một nguyên tắc rất đáng mang theo: **chỉ được đoán thấp, không được đoán cao**.

> [!TIP]
> **Tóm tắt**
> - Ước lượng chiều cao từng tin từ dữ liệu, không chạm vào DOM. Cộng dồn tới khi đủ một màn hình cộng phần dư.
> - Render đúng khoảng đó trước. Phần còn lại thêm ở các khung sau.
> - Ước lượng phải là **chặn dưới**. Đoán thấp thì render dư vài tin. Đoán cao thì hở một khoảng trống.
> - Mở ở cuối, ở tin chưa đọc hay giữa chừng đều dùng chung một hàm, chỉ khác tin neo.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-first-screen" title="Demo tg-first-screen" loading="lazy" style="height: 740px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-first-screen" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFirstScreen.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFirstScreen.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Mở, render hết** rồi **Mở, render một màn hình** và so hai con số. Mỗi bong bóng trong demo bị cộng thêm 0,6ms công giả lập, vì bong bóng của app chat thật nặng hơn demo nhiều. Ô cuối cùng kiểm tra xem màn đầu có bị hở không.

## Telegram làm thế nào?

### Hai mức ước lượng

[`getBubbleHeightAtLeast`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/firstScreenHistory.ts#L200-L221) là mức thô, không cần biết gì về màn hình: mỗi dòng cao 16px, mỗi dòng chứa tới 200 ký tự. Cả hai con số cố ý sai về phía an toàn: dòng thật cao hơn, và chẳng màn hình nào xếp được 200 ký tự trên một dòng của bong bóng.

[`estimateBubbleHeight`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/firstScreenHistory.ts#L236-L276) là mức tốt hơn: đo bề rộng chữ thật bằng `measureText` của canvas. Nó cần biết font và bề rộng dòng, mà hai thứ này chỉ có sau khi một bong bóng thật đã được vẽ. Nên lần mở chat đầu tiên dùng mức thô, từ lần sau dùng mức tốt.

### Đi ra hai phía từ tin neo

[`countFirstScreen`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/firstScreenHistory.ts#L316-L353) nhận ba kiểu vị trí: ở cuối, tin nằm giữa màn hình, hoặc tin cách mép trên một đoạn. Từ tin neo, nó đi lên và đi xuống tới khi mỗi phía đủ.

Có một trường hợp dễ quên. Nhảy tới tin **gần cuối**: phía dưới chỉ còn hai tin, không đủ lấp. Trình duyệt không cuộn quá đáy được, nên tin neo bị đẩy xuống thấp hơn dự tính, và phía trên phải lấp thêm đúng phần thiếu. Hai lần gọi `fill` lồng nhau ở cuối hàm là để lo việc đó.

### Ba vòng

[`cutToFirstScreen`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/bubbles.ts#L2962-L2977) chia phần việc thành ba: `first` là màn hình cộng một đoạn đệm để cuộn, render ngay; `beyond` là thêm hai màn hình nữa mỗi phía, render sau đó; phần xa hơn thì bỏ, chờ người dùng cuộn tới mới nạp.

## Cơ chế: vì sao đoán thấp thì an toàn

Gọi `h` là chiều cao thật và `e` là ước lượng, luôn có `e ≤ h`. Ta dừng khi tổng `e` vượt chiều cao màn hình, nên tổng `h` chắc chắn cũng vượt. **Không thể hở.**

Ngược lại, nếu có tin nào `e > h`, tổng `e` có thể đủ trong khi tổng thật chưa đủ, và người dùng thấy một dải trống ở trên cùng.

Cái giá của đoán thấp là render dư. Đoán bằng nửa chiều cao thật thì render gấp đôi cần thiết, vẫn rẻ hơn nhiều so với render hết.

### Một chỗ "chặn dưới" chưa hẳn là chặn dưới

Comment trong code viết rằng ngắt dòng theo từ chỉ làm **tăng** số dòng, nên lấy tổng bề rộng chia cho bề rộng dòng là an toàn. Gần đúng, trừ một chi tiết: dấu cách ở chỗ ngắt dòng được tràn ra ngoài, không chiếm chỗ. Hai từ, mỗi từ vừa khít một dòng, thì thật ra là 2 dòng. Nhưng tổng bề rộng là hai dòng **cộng một dấu cách**, chia ra rồi làm tròn lên thành 3.

Trường hợp này hiếm, và phần đệm của Telegram dư sức che. Bản viết lại vẫn sửa, vì chỉ tốn một phép cộng: mỗi dòng được tính thêm bề rộng một dấu cách.

## Viết lại

```ts title=src/lib/tgFirstScreen.ts
export function estimateHeight(message: ChatMessage, metrics: TextMetrics) {
  let height = 0;
  if (message.text) {
    for (const paragraph of message.text.split('\n')) {
      // Ngắt dòng thật theo từ chỉ có thể nhiều dòng hơn. Cộng bề rộng một dấu cách vào mỗi dòng, vì dấu cách
      // ở cuối dòng được tràn ra ngoài: "aaaa bbbb" vừa khít hai dòng dù tổng bề rộng lớn hơn hai dòng.
      const lines = Math.max(1, Math.ceil(metrics.measure(paragraph) / (metrics.lineWidth + metrics.measure(' '))));
      height += lines * metrics.lineHeight;
    }
  }
  if (message.photo) {
    const { width, height: photoHeight } = message.photo;
    const scaled = Math.min(photoHeight, (photoHeight * PHOTO_MAX) / width, PHOTO_MAX);
    height += message.albumId === undefined ? scaled : Math.min(scaled, ALBUM_TILE);
  }
  return height;
}
```

```ts title=src/lib/tgFirstScreen.ts
/**
 * `messages` xếp từ cũ tới mới. Trả về khoảng [from, to] (gồm cả hai đầu) cần render trước.
 */
export function pickFirstScreen(
  messages: readonly ChatMessage[],
  heightOf: (message: ChatMessage) => number,
  { viewport, margin = 300, target }: FirstScreenOptions,
): { from: number; to: number } {
  if (!messages.length) return { from: 0, to: -1 };
  const anchor = target?.index ?? messages.length - 1;
  const anchorHeight = heightOf(messages[anchor]);
  const needAbove = target ? target.offsetTop : viewport - anchorHeight;
  const needBelow = target ? viewport - target.offsetTop - anchorHeight : 0;

  const walk = (step: 1 | -1, need: number) => {
    let index = anchor;
    let filled = 0;
    while (filled < need + margin && messages[index + step]) {
      index += step;
      filled += heightOf(messages[index]);
    }
    // không cắt đôi album
    const { albumId } = messages[index];
    while (albumId !== undefined && messages[index + step]?.albumId === albumId) index += step;
    return { index, missing: Math.max(0, need - filled) };
  };

  let below = walk(1, needBelow);
  // hết tin ở một phía thì danh sách bị đẩy về phía đó, phía kia phải lấp thêm
  const above = walk(-1, needAbove + below.missing);
  if (above.missing > 0) below = walk(1, needBelow + above.missing);
  return { from: above.index, to: below.index };
}
```

::: spoiler Xem toàn bộ src/lib/tgFirstScreen.ts

```ts title=src/lib/tgFirstScreen.ts
/**
 * Ước lượng xem cần render bao nhiêu tin để lấp đầy màn hình đầu, rồi render đúng chừng đó trước. Theo ý tưởng
 * của Telegram Web K (components/chat/firstScreenHistory.ts). Viết lại từ đầu, rút gọn.
 *
 * Nguyên tắc: chỉ được ước lượng THẤP hơn chiều cao thật. Đoán thấp thì render dư vài tin, không sao.
 * Đoán cao thì hở một khoảng trống, người dùng thấy ngay.
 */
export interface ChatMessage {
  id: number;
  text: string;
  photo?: { width: number; height: number };
  /** các ảnh cùng album chung một số, vẽ thành một khối, không được cắt đôi */
  albumId?: number;
}

export interface TextMetrics {
  lineHeight: number;
  lineWidth: number;
  /** đo bề rộng một đoạn chữ, thường bằng canvas measureText */
  measure: (text: string) => number;
}

const PHOTO_MAX = 240;
const ALBUM_TILE = 120;

export function estimateHeight(message: ChatMessage, metrics: TextMetrics) {
  let height = 0;
  if (message.text) {
    for (const paragraph of message.text.split('\n')) {
      // Ngắt dòng thật theo từ chỉ có thể nhiều dòng hơn. Cộng bề rộng một dấu cách vào mỗi dòng, vì dấu cách
      // ở cuối dòng được tràn ra ngoài: "aaaa bbbb" vừa khít hai dòng dù tổng bề rộng lớn hơn hai dòng.
      const lines = Math.max(1, Math.ceil(metrics.measure(paragraph) / (metrics.lineWidth + metrics.measure(' '))));
      height += lines * metrics.lineHeight;
    }
  }
  if (message.photo) {
    const { width, height: photoHeight } = message.photo;
    const scaled = Math.min(photoHeight, (photoHeight * PHOTO_MAX) / width, PHOTO_MAX);
    height += message.albumId === undefined ? scaled : Math.min(scaled, ALBUM_TILE);
  }
  return height;
}

export interface FirstScreenOptions {
  /** chiều cao khung nhìn */
  viewport: number;
  /** render dư chừng này mỗi phía để cuộn nhẹ không thấy trống */
  margin?: number;
  /** tin cần thấy, và nó nằm ở đâu trong khung nhìn. Bỏ trống: tin mới nhất nằm sát đáy */
  target?: { index: number; offsetTop: number };
}

/**
 * `messages` xếp từ cũ tới mới. Trả về khoảng [from, to] (gồm cả hai đầu) cần render trước.
 */
export function pickFirstScreen(
  messages: readonly ChatMessage[],
  heightOf: (message: ChatMessage) => number,
  { viewport, margin = 300, target }: FirstScreenOptions,
): { from: number; to: number } {
  if (!messages.length) return { from: 0, to: -1 };
  const anchor = target?.index ?? messages.length - 1;
  const anchorHeight = heightOf(messages[anchor]);
  const needAbove = target ? target.offsetTop : viewport - anchorHeight;
  const needBelow = target ? viewport - target.offsetTop - anchorHeight : 0;

  const walk = (step: 1 | -1, need: number) => {
    let index = anchor;
    let filled = 0;
    while (filled < need + margin && messages[index + step]) {
      index += step;
      filled += heightOf(messages[index]);
    }
    // không cắt đôi album
    const { albumId } = messages[index];
    while (albumId !== undefined && messages[index + step]?.albumId === albumId) index += step;
    return { index, missing: Math.max(0, need - filled) };
  };

  let below = walk(1, needBelow);
  // hết tin ở một phía thì danh sách bị đẩy về phía đó, phía kia phải lấp thêm
  const above = walk(-1, needAbove + below.missing);
  if (above.missing > 0) below = walk(1, needBelow + above.missing);
  return { from: above.index, to: below.index };
}
```

:::

## Đi qua code

- **`walk` dùng chung cho hai hướng**, nhận `step` là 1 hoặc -1.
- **`missing`** là phần không lấp được vì hết tin, và được cộng sang phía kia.
- **Không cắt đôi album.** Các ảnh cùng album vẽ thành một khối, cắt ra thì layout của khối thay đổi khi phần sau tới.

**Khác bản gốc:** chỉ có một mức ước lượng, ít loại nội dung, và chia theo từng dòng có tính dấu cách.

## Edge case và cạm bẫy

- **Thêm tin ở phía trên làm nội dung nhảy.** Phải giữ vị trí cuộn: đo khoảng cách tới đáy trước khi thêm, đặt lại sau khi thêm, trong `useLayoutEffect`. Trình duyệt có `overflow-anchor` tự lo việc này, nhưng chỉ khi vị trí cuộn lớn hơn 0, và không phải trình duyệt nào cũng có.
- **Chiều cao tối thiểu, lề, tên người gửi** không được tính, nên ước lượng thấp hơn nữa. Vẫn an toàn.
- **Font chưa tải xong** thì `measureText` đo bằng font dự phòng. Font thật hẹp hơn là phá vỡ chặn dưới. Hãy chờ `document.fonts.ready`, hoặc nới phần dư.
- **Phóng to chữ trong cài đặt** làm dòng cao hơn: an toàn. Thu nhỏ thì phải đo lại.

## Dùng trong dự án

Mẫu này không thay danh sách ảo mà lo phần danh sách ảo hay làm dở: **lần hiện đầu tiên**. Hợp với trang có nhiều khối nặng: dashboard nhiều biểu đồ, bảng dài, trang kết quả tìm kiếm. Mỗi loại khối chỉ cần một con số chiều cao tối thiểu:

```ts
const MIN_HEIGHT = { chart: 240, table: 180, note: 48 } as const;
const { to } = pickFirstScreen(blocks, (block) => MIN_HEIGHT[block.type], {
  viewport: innerHeight, target: { index: 0, offsetTop: 0 },
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFirstScreen.test.ts
import { describe, expect, it } from 'vitest';
import { estimateHeight, pickFirstScreen, type ChatMessage, type TextMetrics } from './tgFirstScreen';

const metrics: TextMetrics = { lineHeight: 20, lineWidth: 100, measure: (text) => text.length * 10 };
const many = (count: number): ChatMessage[] => Array.from({ length: count }, (_, id) => ({ id, text: 'x' }));
const fixed = () => 50;

describe('first screen', () => {
  it('ước lượng chữ và ảnh', () => {
    expect(estimateHeight({ id: 1, text: 'x'.repeat(25) }, metrics)).toBe(60);
    expect(estimateHeight({ id: 1, text: 'a\n\nb' }, metrics)).toBe(60); // dòng trống vẫn là một dòng
    // hai từ vừa khít hai dòng: dấu cách ở cuối dòng không được tính thành dòng thứ ba
    expect(estimateHeight({ id: 1, text: `${'x'.repeat(10)} ${'x'.repeat(10)}` }, metrics)).toBe(40);
    expect(estimateHeight({ id: 1, text: '', photo: { width: 480, height: 320 } }, metrics)).toBe(160);
  });

  it('mở ở cuối: lấy vừa đủ một màn hình cộng phần dư', () => {
    const range = pickFirstScreen(many(1000), fixed, { viewport: 500, margin: 100 });
    expect(range).toEqual({ from: 988, to: 999 }); // 1 tin neo + 11 tin phía trên
  });

  it('mở ở giữa: lấy cả hai phía', () => {
    const range = pickFirstScreen(many(1000), fixed, { viewport: 500, margin: 0, target: { index: 500, offsetTop: 200 } });
    expect(range).toEqual({ from: 496, to: 505 });
  });

  it('nhảy tới tin gần cuối: thiếu bên dưới thì bù bên trên', () => {
    const range = pickFirstScreen(many(1000), fixed, { viewport: 500, margin: 0, target: { index: 998, offsetTop: 0 } });
    // dưới chỉ có 50px trong khi cần 450, nên phía trên phải lấp 400
    expect(range).toEqual({ from: 990, to: 999 });
  });

  it('không cắt đôi album', () => {
    const messages = many(40).map((message) => (message.id >= 20 && message.id < 30 ? { ...message, albumId: 7 } : message));
    const range = pickFirstScreen(messages, fixed, { viewport: 600, margin: 0 });
    expect(range.from).toBe(20);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`content-visibility: auto`** bảo trình duyệt bỏ qua layout và vẽ của phần ngoài màn hình. Một dòng CSS, rất nên thử trước. Nhưng JavaScript vẫn phải tạo đủ DOM, mà với React đó thường là phần đắt.
- **TanStack Virtual** cũng dùng `estimateSize` rồi đo lại. Ở đó đoán sai thì thanh cuộn nhảy, nên người ta đoán **trung bình**. Ở đây đoán sai thì hở, nên đoán **thấp nhất**. Cùng là ước lượng mà mục đích khác nhau.
- **Suspense và streaming SSR** chia màn hình theo nguồn dữ liệu. Cách này chia theo những gì mắt thấy được.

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
- **#38 Ước lượng thấp để render đúng một màn hình** (bài này)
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
