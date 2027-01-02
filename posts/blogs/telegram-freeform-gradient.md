---
title: 'Học từ Telegram #39: Nền loang màu chỉ với 2.500 điểm ảnh'
description: 'Nền chat bốn màu trôi theo mỗi tin gửi là một canvas 50×50 phóng to bằng CSS. Công thức, vì sao cỡ nhỏ là đủ, và chuyện GPU làm mất canvas.'
date: '2027-01-01T08:28'
series: telegram
seriesOrder: 39
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-freeform-gradient.png
tags: ['telegram', 'canvas', 'animation', 'color', 'performance']
---

Nền chat mặc định của Telegram là bốn màu loang vào nhau, và mỗi lần bạn gửi tin, các mảng màu trôi đi một đoạn. Trông như shader. Thực ra là một canvas **50×50 điểm ảnh** tính bằng JavaScript thuần, rồi để CSS kéo giãn cho đầy màn hình.

Trên màn hình 1440×900, tính 2.500 điểm thay vì 1,3 triệu là bớt hơn 500 lần việc, mà mắt không phân biệt được. Bài này nói vì sao trò đó hợp lệ, và ba chi tiết quanh nó mà bản chép vội sẽ thiếu.

> [!TIP]
> **Tóm tắt**
> - Màu mỗi điểm là trung bình có trọng số của bốn điểm màu, gần điểm nào thì ngả theo điểm đó.
> - Ảnh không có chi tiết nhỏ thì tính ở cỡ nhỏ rồi phóng lên không mất gì. Trình duyệt tự nội suy.
> - Chuyển động là dời bốn điểm màu dọc theo một vòng tám chỗ đứng.
> - Nhớ vẽ lại khi GPU bị mất, và đừng đọc ngược canvas để lấy màu trung bình: tính lại nhanh hơn.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-freeform-gradient" title="Demo tg-freeform-gradient" loading="lazy" style="height: 680px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-freeform-gradient" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFreeformGradient.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFreeformGradient.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Gửi tin** vài lần, bấm dồn cũng được. Đổi bốn màu để tự phối. Nút **Đo chi phí một khung** so thời gian tính ở 50×50 và 800×800 ngay trên máy bạn.

## Telegram làm thế nào?

### Công thức

[`helpers/freeformGradient.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/freeformGradient.ts#L26-L94) làm ba bước cho mỗi điểm ảnh:

1. **Vặn** toạ độ quanh tâm, càng xa tâm vặn càng nhiều. Nhờ vậy ranh giới giữa các màu cong tự nhiên, không thẳng đuột.
2. Với từng điểm màu, lấy một con số giảm theo khoảng cách, rồi **nhân với chính nó bốn lần**. Mũ càng cao thì mỗi màu giữ lãnh địa càng rõ.
3. Cộng bốn màu theo trọng số, chia cho tổng trọng số.

Dòng đầu file ghi công thức lấy từ một script trên trang useless.altervista.org và từ tác giả bản web cũ. Bản viết lại trong bài này dùng công thức và toạ độ riêng, giữ lại ý tưởng.

### Tám chỗ đứng

Có tám vị trí đặt sẵn, bốn màu chiếm cách nhau hai chỗ. Gửi tin thì mỗi màu dời sang chỗ kế tiếp. Đi hết tám lần là về như cũ.

### Ba chi tiết quanh nó

Trong [`gradientRenderer.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/chat/gradientRenderer.ts#L176-L183):

- **Màu trung bình tính lại từ công thức** chứ không đọc từ canvas. Canvas thường nằm trên GPU, `getImageData` bắt CPU đứng chờ GPU làm xong.
- **Nhiều chỗ cùng một nền** thì vẽ một lần rồi chép sang các canvas phụ (`attachMirror`), không tính lại.
- **`contextrestored`**: máy ngủ dậy hay driver cập nhật thì trình duyệt có thể mất nội dung canvas. Không vẽ lại thì nền thành đen hoặc trong suốt cho tới lần gửi tin tiếp theo.

## Cơ chế: vì sao 50×50 là đủ

Một tấm ảnh có bao nhiêu chi tiết thì cần bấy nhiêu điểm để ghi lại. Chữ có cạnh sắc, từ đen sang trắng trong một điểm ảnh, nên cần đủ độ phân giải. Dải màu này thay đổi chậm: từ màu này sang màu kia phải đi cả trăm điểm ảnh. Ghi lại mỗi 20 điểm một lần rồi nối bằng đường thẳng, sai số nhỏ hơn mức mắt thấy.

```mermaid
flowchart LR
  F["Công thức<br/>2.500 điểm"] --> C["Canvas 50×50"] -->|"CSS width: 100%"| G["GPU nội suy"] --> S["Màn hình đầy đủ"]
```

Bước phóng lên do GPU làm bằng phần cứng, gần như miễn phí.

Nguyên tắc dùng lại được ở nhiều chỗ: bóng đổ mềm, ảnh mờ, sương mù, ánh sáng nền đều "chậm" theo nghĩa này, nên đều tính được ở cỡ nhỏ. Còn `image-rendering: pixelated` thì phá hỏng nó, vì nó tắt nội suy.

## Viết lại

```ts title=src/lib/tgFreeformGradient.ts
/**
 * Tô từng điểm ảnh. `phase` là số thực, nên đi từ pha này sang pha kia chỉ là tăng dần con số.
 */
export function renderGradient(
  colors: readonly Rgb[],
  phase: number,
  size = GRADIENT_SIZE,
  out = new Uint8ClampedArray(size * size * 4),
) {
  const points = pointsAt(phase, colors.length);
  let offset = 0;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      // vặn nhẹ quanh tâm, càng ra rìa vặn càng nhiều, cho ranh giới màu cong tự nhiên
      const dx = (column + 0.5) / size - 0.5;
      const dy = (row + 0.5) / size - 0.5;
      const twist = (dx * dx + dy * dy) * 1.6;
      const x = 0.5 + dx * Math.cos(twist) - dy * Math.sin(twist);
      const y = 0.5 + dx * Math.sin(twist) + dy * Math.cos(twist);

      let total = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < colors.length; i++) {
        const weight = weightAt(Math.hypot(x - points[i].x, y - points[i].y)) + 1e-6; // không bao giờ chia cho 0
        total += weight;
        r += colors[i][0] * weight;
        g += colors[i][1] * weight;
        b += colors[i][2] * weight;
      }
      out[offset++] = r / total;
      out[offset++] = g / total;
      out[offset++] = b / total;
      out[offset++] = 255;
    }
  }
  return out;
}
```

Và phần chuyển động:

```ts title=src/lib/tgFreeformGradient.ts
/** Giữ pha hiện tại và trượt sang pha kế tiếp mỗi khi được gọi, ví dụ khi gửi tin. */
export function createGradientPlayer(canvas: HTMLCanvasElement, colors: readonly Rgb[], durationMs = 600) {
  canvas.width = canvas.height = GRADIENT_SIZE;
  const context = canvas.getContext('2d', { alpha: false });
  const image = new ImageData(GRADIENT_SIZE, GRADIENT_SIZE);
  let phase = 0;
  let target = 0;
  let raf = 0;
  const draw = () => {
    renderGradient(colors, phase, GRADIENT_SIZE, image.data);
    context?.putImageData(image, 0, 0);
  };
  // GPU bị mất (máy ngủ dậy, cập nhật driver) thì canvas thành đen: vẽ lại khi có lại
  canvas.addEventListener('contextrestored', draw);
  draw();
  return {
    next() {
      cancelAnimationFrame(raf);
      const from = phase;
      target += 1; // bấm dồn thì đích xa dần, chuyển động nối tiếp chứ không giật lại
      const startedAt = performance.now();
      const step = () => {
        const progress = Math.min(1, (performance.now() - startedAt) / durationMs);
        phase = from + (target - from) * easeOut(progress);
        draw();
        if (progress < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
    dispose() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('contextrestored', draw);
    },
  };
}
```

::: spoiler Xem toàn bộ src/lib/tgFreeformGradient.ts

```ts title=src/lib/tgFreeformGradient.ts
/**
 * Nền chuyển màu "loang" nhiều điểm như nền chat Telegram, tính trên ảnh 50×50 rồi để CSS kéo giãn.
 * Ý tưởng từ Telegram Web K (helpers/freeformGradient.ts, components/chat/gradientRenderer.ts).
 * Công thức ở đây tự viết: trung bình có trọng số theo khoảng cách, không dùng hằng số hay toạ độ của bản gốc.
 */
export type Rgb = readonly [number, number, number];
export interface Point {
  x: number;
  y: number;
}

export const GRADIENT_SIZE = 50;
export const PHASES = 8;

export const parseHex = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

/** Các điểm màu đứng cách đều nhau trên một hình bầu dục nghiêng; mỗi pha là xoay đi một phần tám vòng. */
export function pointsAt(phase: number, count: number): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = ((phase / PHASES + i / count) % 1) * Math.PI * 2;
    const x = Math.cos(angle) * 0.38;
    const y = Math.sin(angle) * 0.34;
    return { x: 0.5 + x * 0.9 - y * 0.25, y: 0.5 + y * 0.9 + x * 0.25 };
  });
}

/** Trọng số của một điểm màu với một điểm ảnh: gần thì lớn, xa quá tầm thì bằng 0. */
export function weightAt(distance: number, reach = 1) {
  const near = Math.max(0, 1 - distance / reach);
  return near * near * near;
}

/**
 * Tô từng điểm ảnh. `phase` là số thực, nên đi từ pha này sang pha kia chỉ là tăng dần con số.
 */
export function renderGradient(
  colors: readonly Rgb[],
  phase: number,
  size = GRADIENT_SIZE,
  out = new Uint8ClampedArray(size * size * 4),
) {
  const points = pointsAt(phase, colors.length);
  let offset = 0;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      // vặn nhẹ quanh tâm, càng ra rìa vặn càng nhiều, cho ranh giới màu cong tự nhiên
      const dx = (column + 0.5) / size - 0.5;
      const dy = (row + 0.5) / size - 0.5;
      const twist = (dx * dx + dy * dy) * 1.6;
      const x = 0.5 + dx * Math.cos(twist) - dy * Math.sin(twist);
      const y = 0.5 + dx * Math.sin(twist) + dy * Math.cos(twist);

      let total = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < colors.length; i++) {
        const weight = weightAt(Math.hypot(x - points[i].x, y - points[i].y)) + 1e-6; // không bao giờ chia cho 0
        total += weight;
        r += colors[i][0] * weight;
        g += colors[i][1] * weight;
        b += colors[i][2] * weight;
      }
      out[offset++] = r / total;
      out[offset++] = g / total;
      out[offset++] = b / total;
      out[offset++] = 255;
    }
  }
  return out;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Giữ pha hiện tại và trượt sang pha kế tiếp mỗi khi được gọi, ví dụ khi gửi tin. */
export function createGradientPlayer(canvas: HTMLCanvasElement, colors: readonly Rgb[], durationMs = 600) {
  canvas.width = canvas.height = GRADIENT_SIZE;
  const context = canvas.getContext('2d', { alpha: false });
  const image = new ImageData(GRADIENT_SIZE, GRADIENT_SIZE);
  let phase = 0;
  let target = 0;
  let raf = 0;
  const draw = () => {
    renderGradient(colors, phase, GRADIENT_SIZE, image.data);
    context?.putImageData(image, 0, 0);
  };
  // GPU bị mất (máy ngủ dậy, cập nhật driver) thì canvas thành đen: vẽ lại khi có lại
  canvas.addEventListener('contextrestored', draw);
  draw();
  return {
    next() {
      cancelAnimationFrame(raf);
      const from = phase;
      target += 1; // bấm dồn thì đích xa dần, chuyển động nối tiếp chứ không giật lại
      const startedAt = performance.now();
      const step = () => {
        const progress = Math.min(1, (performance.now() - startedAt) / durationMs);
        phase = from + (target - from) * easeOut(progress);
        draw();
        if (progress < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
    dispose() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('contextrestored', draw);
    },
  };
}
```

:::

## Đi qua code

- **`phase` là số thực.** Từ 2 sang 3 đi qua 2,4 là bình thường, nên không cần nhớ "pha trước" và "pha sau".
- **`target += 1`, không phải `phase + 1`.** Gửi năm tin liền thì đích ở xa năm bước, chuyển động nhanh lên rồi chậm lại. Nếu tính từ `phase` thì các lần bấm dồn sẽ nuốt mất nhau.
- **`+ 1e-6`** để không bao giờ chia cho 0 ở góc xa mọi điểm màu.
- **Dùng lại `ImageData`** giữa các khung, không cấp phát 10KB mỗi lần.

**Khác bản gốc:** các điểm màu chạy theo hình bầu dục thay vì tám toạ độ đặt tay; trọng số khác; không có bản sao sang canvas phụ.

## Edge case và cạm bẫy

- **Dải màu bị phân bậc** (banding) trên nền tối, vì mỗi kênh chỉ có 256 mức. Telegram phủ thêm hoạ tiết lên trên nên không lộ. Nền trơn thì cộng một chút nhiễu ngẫu nhiên.
- **Trộn màu trong sRGB** cho ra vùng giữa hơi xỉn khi hai màu đối nhau. Trộn trong không gian tuyến tính hoặc OKLab đẹp hơn, tốn thêm vài phép tính.
- **Chữ trên nền động** phải đọc được ở mọi pha. Lấy màu trung bình chưa đủ, hãy đặt chữ trong bong bóng có nền riêng như Telegram.
- **`prefers-reduced-motion`**: nhảy thẳng tới pha mới, hoặc đứng yên.

## Dùng trong dự án

- Nền menu của game: đổi pha mỗi khi người chơi ghi điểm. Rẻ hơn hẳn một shader toàn màn hình, và không tranh GPU với three.js.
- Ảnh bìa cho bài blog chưa có ảnh: bốn màu lấy từ hash của tiêu đề, xuất một ảnh 50×50 rồi phóng lên.
- three.js: đưa canvas 50×50 này làm `CanvasTexture` cho bầu trời, đặt `minFilter` và `magFilter` là `LinearFilter`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFreeformGradient.test.ts
import { describe, expect, it } from 'vitest';
import { parseHex, PHASES, pointsAt, renderGradient, weightAt } from './tgFreeformGradient';

const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].map(parseHex);

describe('freeform gradient', () => {
  it('đi hết một vòng pha thì về đúng hình ban đầu', () => {
    expect([...renderGradient(colors, PHASES, 10)]).toEqual([...renderGradient(colors, 0, 10)]);
  });

  it('một màu thì cả ảnh một màu, và luôn đục hoàn toàn', () => {
    const pixels = renderGradient([[10, 20, 30]], 0, 8);
    for (let i = 0; i < pixels.length; i += 4) expect([...pixels.slice(i, i + 4)]).toEqual([10, 20, 30, 255]);
  });

  it('chỗ gần điểm màu nào thì nghiêng về màu đó', () => {
    const size = 50;
    const pixels = renderGradient(colors, 0, size);
    const red = pointsAt(0, 4)[0];
    const offset = (Math.round(red.y * size) * size + Math.round(red.x * size)) * 4;
    expect(pixels[offset]).toBeGreaterThan(pixels[offset + 2] * 2);
  });

  it('trọng số giảm dần và hết hẳn ngoài tầm', () => {
    expect(weightAt(0)).toBe(1);
    expect(weightAt(0.2)).toBeGreaterThan(weightAt(0.4));
    expect(weightAt(1.5)).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Chồng nhiều `radial-gradient`** trong CSS cho kết quả gần giống, không cần JavaScript. Muốn chuyển động thì phải khai báo biến bằng `@property`, và mỗi khung trình duyệt vẽ lại ở độ phân giải đầy đủ.
- **Fragment shader** tính từng điểm ảnh trên GPU, đẹp nhất và chạy liên tục được. Đổi lại là thêm một WebGL context, mà trình duyệt giới hạn số context mỗi trang.
- **Paint Worklet** hợp về ý tưởng nhưng chưa có ở mọi trình duyệt.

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
- **#39 Nền loang màu trên canvas 50×50** (bài này)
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
