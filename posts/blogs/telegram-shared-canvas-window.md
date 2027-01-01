---
title: 'Học từ Telegram #42: Một canvas ba màn hình cho danh sách vô tận'
description: 'Nghìn emoji động chung một canvas nằm trong vùng cuộn, cao ba màn hình và tự dời khi gần tới mép. Cách chép hình để mắt không thấy cú nhảy.'
date: '2027-01-01T08:34'
series: telegram
seriesOrder: 42
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-canvas-window.png
tags: ['telegram', 'canvas', 'performance', 'scroll', 'list']
---

Bảng emoji có vài nghìn emoji động. Mỗi emoji một `<canvas>` thì trang có vài nghìn layer, và điện thoại đầu hàng. Vẽ tất cả lên **một** canvas thì hết chuyện đó, nhưng danh sách cao 80.000px, mà canvas cao thế thì trình duyệt không cho: mỗi chiều chỉ được vài chục nghìn điểm ảnh, và bộ nhớ tính theo diện tích.

Còn cách quen thuộc là đặt canvas cố định bằng khung nhìn rồi vẽ lại theo `scrollTop`. Cách đó có một tật: cuộn do luồng compositor làm, còn vẽ do JavaScript làm, nên chữ trôi trước, emoji trôi sau. Trông như emoji bị trượt khỏi nền.

Telegram Web A có cách đứng giữa: canvas nằm **trong** vùng cuộn, cao bằng **ba màn hình**, và thỉnh thoảng nhảy tới chỗ mới.

> [!TIP]
> **Tóm tắt**
> - Canvas nằm trong nội dung nên khi cuộn nó trôi cùng mọi thứ, không lệch một điểm ảnh nào, không cần JavaScript.
> - Cao bằng 3 lần khung nhìn. Còn cách mép dưới nửa màn hình thì dời canvas về giữa.
> - Lúc dời, **chép hình đã vẽ** sang vị trí mới trong cùng một khung, nên mắt không thấy cú nhảy.
> - Cách đo rất gọn: dời `s` điểm ảnh thì hình phải dời `-s`.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-canvas-window" title="Demo tg-canvas-window" loading="lazy" style="height: 710px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-canvas-window" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgCanvasWindow.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgCanvasWindow.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Cuộn từ từ và nhìn đường viền đứt: canvas trôi theo nội dung, rồi bất ngờ nhảy, mà emoji không hề nhúc nhích. Danh sách có 9.000 emoji nhưng mỗi khung chỉ vẽ khoảng 21 hàng.

## Telegram làm thế nào?

### Khi nào thì dời

[`useCoordsInSharedCanvas.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useCoordsInSharedCanvas.ts#L204-L222) giữ một điều kiện duy nhất, `isCovered`:

```ts
const isCovered = renderedHeight === height && currentTop <= maxTop
  && (!currentTop || scrollTop - currentTop >= threshold)
  && (currentTop === maxTop || currentTop + height - scrollTop - viewportHeight >= threshold);
```

Đọc thành lời: vẫn còn ít nhất nửa màn hình đệm ở phía trên, **hoặc** canvas đã ở đầu danh sách; và tương tự ở phía dưới. Hai vế "hoặc" rất dễ quên. Thiếu chúng, ở đầu danh sách phần đệm phía trên luôn bằng 0, nên canvas đòi dời ở mọi sự kiện cuộn.

Canvas ba màn hình, khung nhìn một, nên ngay sau khi dời có một màn hình đệm mỗi phía. Ngưỡng là nửa màn hình, tức là phải cuộn thêm nửa màn hình nữa mới dời lần kế. Cuộn qua lại quanh một chỗ không làm nó dời liên tục.

### Chép hình cũ sang chỗ mới

Dời canvas xuống 700px bằng CSS thì mọi hình trên đó cũng nhảy xuống 700px, cho tới khi được vẽ lại. Với emoji do worker vẽ thì "được vẽ lại" có thể là vài khung sau. [`redrawShiftedImage`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useCoordsInSharedCanvas.ts#L262-L281) chép cả canvas sang một canvas tạm, xoá, rồi vẽ lại lệch đi đúng phần vừa dời, tất cả trong cùng một lượt ghi DOM.

Cuối hàm, canvas tạm được đặt về cỡ 0 × 0. Đó là cách trả bộ nhớ của canvas ngay lập tức thay vì chờ bộ dọn rác. Ba màn hình điện thoại ở mật độ điểm ảnh 3 là cỡ 36MB, không phải thứ nên để quên.

### Một cái bẫy nữa

Comment trong code nhắc: gán `canvas.width` **dù bằng giá trị cũ** cũng xoá sạch canvas. Nên trước khi gán phải so.

## Bên trong trình duyệt: hai luồng, hai nhịp

```mermaid
flowchart TD
  U["Ngón tay cuộn"] --> C["Luồng compositor:<br/>dời mọi layer ngay"]
  U -.->|"sự kiện scroll tới sau"| M["Luồng chính:<br/>JavaScript vẽ lại"]
  C --> S["Màn hình"]
  M -.->|"trễ một vài khung"| S
```

Canvas cố định ngoài vùng cuộn phụ thuộc vào đường nét đứt. Canvas nằm trong vùng cuộn đi đường nét liền. JavaScript chỉ còn một việc hiếm hoi là dời, và nó có nửa màn hình dự phòng để làm việc đó cho kịp.

## Viết lại

Quyết định, là hàm thuần:

```ts title=src/lib/tgCanvasWindow.ts
export function placeCanvas({
  contentHeight,
  viewportHeight,
  scrollTop,
  currentTop,
  screens = 3,
  edge = 0.5,
}: WindowInput): CanvasWindow {
  const height = Math.min(contentHeight, Math.ceil(viewportHeight * screens));
  const maxTop = contentHeight - height;
  const threshold = viewportHeight * edge;
  const roomAbove = scrollTop - currentTop;
  const roomBelow = currentTop + height - (scrollTop + viewportHeight);
  const covered =
    currentTop <= maxTop &&
    // chạm đầu hoặc cuối nội dung thì hết chỗ dời, không tính là thiếu
    (currentTop === 0 || roomAbove >= threshold) &&
    (currentTop === maxTop || roomBelow >= threshold);
  if (covered) return { top: currentTop, height, moved: false };

  const centered = Math.round(scrollTop - (height - viewportHeight) / 2);
  const top = Math.max(0, Math.min(centered, maxTop));
  return { top, height, moved: top !== currentTop };
}
```

Và chép hình:

```ts title=src/lib/tgCanvasWindow.ts
/**
 * Dời hình đã vẽ theo khi canvas đổi chỗ. Thiếu bước này, mọi hình nhảy đi một đoạn trong đúng một khung
 * hình, cho tới lần vẽ kế tiếp.
 */
export function shiftPixels(context: CanvasRenderingContext2D, shiftPx: number, scratch: HTMLCanvasElement) {
  const { canvas } = context;
  scratch.width = canvas.width;
  scratch.height = canvas.height;
  scratch.getContext('2d')?.drawImage(canvas, 0, 0);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(scratch, 0, shiftPx);
  context.restore();
  scratch.width = 0; // trả bộ nhớ của bản chép ngay
  scratch.height = 0;
}
```

::: spoiler Xem toàn bộ src/lib/tgCanvasWindow.ts

```ts title=src/lib/tgCanvasWindow.ts
/**
 * Một canvas cho cả danh sách dài: canvas chỉ cao bằng ba màn hình và tự dời theo khi cuộn gần tới mép. Ý tưởng
 * từ Telegram Web A (hooks/useCoordsInSharedCanvas.ts). Viết lại từ đầu.
 *
 * Canvas nằm TRONG khung cuộn, nên lúc cuộn bình thường trình duyệt tự trượt nó, không phải vẽ lại.
 */
export interface WindowInput {
  contentHeight: number;
  viewportHeight: number;
  scrollTop: number;
  /** vị trí hiện tại của canvas trong nội dung */
  currentTop: number;
  /** canvas cao bằng mấy màn hình */
  screens?: number;
  /** còn cách mép canvas ít hơn chừng này màn hình thì dời */
  edge?: number;
}

export interface CanvasWindow {
  top: number;
  height: number;
  moved: boolean;
}

export function placeCanvas({
  contentHeight,
  viewportHeight,
  scrollTop,
  currentTop,
  screens = 3,
  edge = 0.5,
}: WindowInput): CanvasWindow {
  const height = Math.min(contentHeight, Math.ceil(viewportHeight * screens));
  const maxTop = contentHeight - height;
  const threshold = viewportHeight * edge;
  const roomAbove = scrollTop - currentTop;
  const roomBelow = currentTop + height - (scrollTop + viewportHeight);
  const covered =
    currentTop <= maxTop &&
    // chạm đầu hoặc cuối nội dung thì hết chỗ dời, không tính là thiếu
    (currentTop === 0 || roomAbove >= threshold) &&
    (currentTop === maxTop || roomBelow >= threshold);
  if (covered) return { top: currentTop, height, moved: false };

  const centered = Math.round(scrollTop - (height - viewportHeight) / 2);
  const top = Math.max(0, Math.min(centered, maxTop));
  return { top, height, moved: top !== currentTop };
}

/** Hàng nào nằm trong canvas, để chỉ vẽ những hàng đó. */
export function rowsInside({ top, height }: Pick<CanvasWindow, 'top' | 'height'>, rowHeight: number, rowCount: number) {
  return {
    first: Math.max(0, Math.floor(top / rowHeight)),
    last: Math.min(rowCount - 1, Math.ceil((top + height) / rowHeight) - 1),
  };
}

/**
 * Dời hình đã vẽ theo khi canvas đổi chỗ. Thiếu bước này, mọi hình nhảy đi một đoạn trong đúng một khung
 * hình, cho tới lần vẽ kế tiếp.
 */
export function shiftPixels(context: CanvasRenderingContext2D, shiftPx: number, scratch: HTMLCanvasElement) {
  const { canvas } = context;
  scratch.width = canvas.width;
  scratch.height = canvas.height;
  scratch.getContext('2d')?.drawImage(canvas, 0, 0);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(scratch, 0, shiftPx);
  context.restore();
  scratch.width = 0; // trả bộ nhớ của bản chép ngay
  scratch.height = 0;
}
```

:::

## Đi qua code

- **`placeCanvas` nhận và trả về số**, không đụng DOM. Mọi trường hợp đầu, cuối, danh sách ngắn hơn canvas đều test được.
- **`setTransform(1, 0, 0, 1, 0, 0)`** trước khi chép: bối cảnh vẽ đang phóng theo `devicePixelRatio`, mà phép chép tính bằng điểm ảnh thật.
- **Làm tròn `shift` theo điểm ảnh thật.** Dời lẻ nửa điểm thì hình nhoè đi một chút sau mỗi lần dời.
- **`rowsInside`** cho biết cần vẽ hàng nào, và chỉ những hàng đó.

**Khác bản gốc:** một mảng hàng đều nhau thay vì từng emoji tự tìm toạ độ; vẽ ở luồng chính; không có nhánh WebGPU.

## Edge case và cạm bẫy

- **Nhảy xa** (bấm "xuống cuối", kéo thanh cuộn): vùng mới không trùng vùng cũ, chép hình chẳng được gì. Khung đầu sẽ trống cho tới khi vẽ xong. Nên vẽ ngay trong khung đó, hoặc để sẵn hình mờ bên dưới.
- **Cuộn nhanh hơn nửa màn hình mỗi khung** cũng lộ khoảng trống. Tăng số màn hình thì đỡ, đổi lại tốn bộ nhớ.
- **Giới hạn kích thước canvas** khác nhau theo trình duyệt. iOS chặt nhất, tính theo tổng diện tích. Cửa sổ rộng với mật độ 3 dễ chạm trần, nên demo chặn mật độ ở 2.
- **Bấm và trợ năng.** Canvas không biết emoji nào ở đâu. Telegram vẫn giữ một phần tử HTML cho mỗi emoji, canvas chỉ lo phần hình.

## Dùng trong dự án

- Bảng xếp hạng dài có huy hiệu động, bảng chọn skin trong game: HTML cho chữ và nút, một canvas cho mọi hình động.
- Biểu đồ dòng thời gian cuộn ngang: đổi trục, dùng lại nguyên `placeCanvas`.
- Nhiều khung xem trước three.js trong một danh sách: một renderer, một canvas, vẽ từng ô bằng `setScissor`. Nhờ vậy không chạm giới hạn số WebGL context.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgCanvasWindow.test.ts
import { describe, expect, it } from 'vitest';
import { placeCanvas, rowsInside } from './tgCanvasWindow';

const base = { contentHeight: 10_000, viewportHeight: 400 };

describe('canvas window', () => {
  it('cuộn ít thì đứng yên, gần mép mới dời', () => {
    expect(placeCanvas({ ...base, scrollTop: 300, currentTop: 0 })).toEqual({ top: 0, height: 1200, moved: false });
    expect(placeCanvas({ ...base, scrollTop: 700, currentTop: 0 })).toEqual({ top: 300, height: 1200, moved: true });
  });

  it('chạm đáy thì dừng ở đáy, không dời mãi', () => {
    const end = placeCanvas({ ...base, scrollTop: 9600, currentTop: 8000 });
    expect(end.top).toBe(8800);
    expect(placeCanvas({ ...base, scrollTop: 9600, currentTop: 8800 }).moved).toBe(false);
  });

  it('nội dung ngắn thì canvas bằng nội dung', () => {
    expect(placeCanvas({ contentHeight: 500, viewportHeight: 400, scrollTop: 50, currentTop: 0 })).toEqual({
      top: 0,
      height: 500,
      moved: false,
    });
  });

  it('cuộn từ đầu tới cuối: luôn che kín khung nhìn, số lần dời rất ít', () => {
    let top = 0;
    let moves = 0;
    for (let scrollTop = 0; scrollTop <= 9600; scrollTop += 20) {
      const next = placeCanvas({ ...base, scrollTop, currentTop: top });
      if (next.moved) moves++;
      top = next.top;
      expect(top).toBeLessThanOrEqual(scrollTop);
      expect(top + next.height).toBeGreaterThanOrEqual(scrollTop + 400);
    }
    expect(moves).toBeLessThan(50);
  });

  it('chỉ vẽ hàng nằm trong canvas', () => {
    expect(rowsInside({ top: 300, height: 1200 }, 40, 250)).toEqual({ first: 7, last: 37 });
  });
});
```

:::

## So với thư viện và chuẩn web

- **Danh sách ảo** ([bài #17](/blogs/telegram-emoji-picker-virtualization)) giảm số phần tử HTML. Nó đi cùng cách này chứ không thay: HTML thì ảo hoá, hình động thì gom vào canvas.
- **Google Docs, Figma, xterm.js** tự cuộn bằng JavaScript, nên chữ và hình luôn cùng nhịp. Đổi lại phải tự làm lại quán tính và độ nảy của từng hệ điều hành.
- **Chia ô kiểu bản đồ**: nhiều canvas 256×256, tái sử dụng khi trôi ra ngoài. Hợp khi cuộn cả hai chiều và nội dung ít đổi.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- **#42 Canvas ba màn hình tự dời theo cuộn** (bài này)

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
