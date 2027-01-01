---
title: 'Học từ Telegram #61: Nền chữ nhiều dòng bo cả góc lõm'
description: 'box-decoration-break bo từng dòng riêng, chỗ hai dòng gặp nhau bị khấc. Telegram vẽ một đường duy nhất ôm cả khối chữ, góc lồi bo ra và góc lõm bo vào.'
date: '2027-01-01T09:12'
series: telegram
seriesOrder: 61
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-text-background.png
tags: ['telegram', 'svg', 'css', 'typography', 'ui']
---

Viết chữ lên ảnh, chọn kiểu có nền. Instagram và Telegram vẽ một mảng màu ôm theo từng dòng, chỗ dòng dài gặp dòng ngắn cong mềm vào trong. CSS có `box-decoration-break: clone` với `border-radius`, nhưng nó bo **từng dòng riêng**: hai dòng gặp nhau để lại khe và khấc, nền mờ thì chỗ chồng lên nhau đậm hơn.

Telegram Web K dùng đúng một hàm 42 dòng cho hai việc khác hẳn nhau: chữ trên ảnh trong trình sửa ảnh, và nền phụ đề trong trình phát video.

> [!TIP]
> **Tóm tắt**
> - Hỏi trình duyệt mép trái, mép phải của từng dòng. Nối thành một danh sách đỉnh đi vòng quanh khối.
> - Mỗi đỉnh bo bằng một cung tròn. Rẽ phải là góc lồi, rẽ trái là góc lõm: chỉ khác một cờ.
> - Hai góc ở hai đầu một bậc thang chia nhau chiều dài của bậc, nên bán kính tối đa là **một nửa** bậc.
> - Hai dòng lệch nhau vài pixel thì ép cho bằng, không thì trông như lỗi.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-text-background" title="Demo tg-text-background" loading="lazy" style="height: 600px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-text-background" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgTextBackground.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgTextBackground.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Sửa chữ, kéo bề rộng và độ bo. Bên trên là một đường duy nhất, bên dưới là mỗi dòng một hình chữ nhật. Tắt **Gộp mép lệch ít** rồi kéo bề rộng từ từ để thấy những bậc thang nhỏ xíu hiện ra.

## Telegram làm thế nào?

[createTextBackgroundPath](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/createTextBackgroundPath.ts#L9-L19) đi xuống theo mép phải rồi đi lên theo mép trái. Mỗi lần sang dòng là một "bậc" gồm hai cung:

```ts
const radius = Math.min(Math.abs(to - from) / 2, rounding);
const dx = Math.sign(to - from) * radius;
const inset = (to > from) === (direction > 0);
```

Comment phía trên giải thích con số `/ 2`: hai cung ở một bậc **chia nhau** bề rộng của nó, kể cả khi hai dòng lệch nhau ít hơn một bán kính. Không có giới hạn này, hai cung sẽ đè lên nhau và đường vẽ tự xoắn.

Một mẹo đáng nhớ ở phần phụ đề. Dòng chữ dài dần ra khi người ta nói, và nền phải nở theo. Cách dễ nghĩ nhất là cho CSS chuyển tiếp giữa hai `path()`. [subtitles.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/mediaPlayer/subtitles.ts#L72-L77) giải thích vì sao không:

```ts
// Interpolating SVG arcs flips their sweep halfway, not when the
// growing line actually overtakes its neighbour.
```

Dòng dưới đang ngắn hơn, nở ra dài hơn dòng trên thì góc lõm phải thành góc lồi. Nội suy `path()` đổi cờ đó ở **giữa chừng thời gian**, không phải lúc hai dòng bằng nhau. Nên họ nội suy **hai con số mép trái, mép phải** rồi tính lại đường mỗi khung.

Android đi lối khác: `LinkPath` gom các hình chữ nhật rồi vẽ với [CornerPathEffect](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/LinkPath.java#L39-L43), hiệu ứng có sẵn tự bo mọi góc của đường.

## Cơ chế bên dưới

```mermaid
flowchart LR
  A[getClientRects] --> B[gộp mảnh cùng dòng]
  B --> C[ép mép lệch ít]
  C --> D[danh sách đỉnh]
  D --> E[bỏ đỉnh thẳng hàng]
  E --> F[bo từng đỉnh bằng cung tròn]
```

Làm sao biết một góc là lồi hay lõm? Đi theo chiều kim đồng hồ, tại mỗi đỉnh lấy **tích có hướng** của đoạn vào và đoạn ra. Dương là rẽ phải, góc lồi. Âm là rẽ trái, góc lõm. Trong lệnh `A` của SVG, đó đúng là cờ *sweep*.

Nhờ vậy hàm bo góc không biết gì về "dòng" hay "bậc thang". Nó nhận một đa giác bất kỳ và bo.

## Viết lại

Dựng danh sách đỉnh:

```ts title=src/lib/tgTextBackground.ts
export function textBackgroundPath(lines: readonly Line[], radius: number) {
  if (!lines.length) return '';
  // đi xuôi kim đồng hồ: xuống theo mép phải, rồi lên theo mép trái. Chỉ cần danh sách đỉnh, bo góc là việc của hàm dưới
  const corners: [number, number][] = [];
  const add = (x: number, y: number) => {
    const last = corners.at(-1);
    if (last && last[0] === x && last[1] === y) return;
    corners.push([x, y]);
  };
  lines.forEach((line, i) => {
    add(line.right, i ? lines[i - 1].bottom : line.top);
    add(line.right, line.bottom);
  });
  [...lines].reverse().forEach((line, i, reversed) => {
    add(line.left, line.bottom);
    add(line.left, i < reversed.length - 1 ? reversed[i + 1].bottom : line.top);
  });
  return roundCorners(dropStraight(corners), radius);
}
```

Bo góc cho đa giác bất kỳ:

```ts title=src/lib/tgTextBackground.ts
function roundCorners(points: [number, number][], radius: number) {
  const parts: string[] = [];
  points.forEach(([x, y], i) => {
    const [px, py] = points.at(i - 1)!;
    const [nx, ny] = points[(i + 1) % points.length];
    const before = Math.hypot(x - px, y - py);
    const after = Math.hypot(nx - x, ny - y);
    // hai góc ở hai đầu một bậc thang chia nhau chiều dài của nó, nên mỗi góc chỉ được lấy tối đa một nửa
    const r = Math.min(radius, before / 2, after / 2);
    const from = `${x - ((x - px) / before) * r} ${y - ((y - py) / before) * r}`;
    const to = `${x + ((nx - x) / after) * r} ${y + ((ny - y) / after) * r}`;
    // dấu của tích có hướng cho biết rẽ phải (góc lồi) hay rẽ trái (góc lõm)
    const sweep = (x - px) * (ny - y) - (y - py) * (nx - x) > 0 ? 1 : 0;
    parts.push(`${i ? 'L' : 'M'}${from}A${r} ${r} 0 0 ${sweep} ${to}`);
  });
  return `${parts.join('')}Z`;
}
```

Ép các mép lệch ít:

```ts title=src/lib/tgTextBackground.ts
/** Hai mép lệch nhau ít hơn `snap` thì cho bằng nhau: bậc thang 1px trông như lỗi chứ không như thiết kế. */
export function snapEdges(lines: readonly Line[], snap: number) {
  const out = lines.map((line) => ({ ...line }));
  for (const [edge, pick] of [
    ['left', Math.min],
    ['right', Math.max],
  ] as const) {
    for (let start = 0; start < out.length; ) {
      let end = start + 1;
      let value = out[start][edge];
      while (end < out.length && Math.abs(out[end][edge] - value) < snap) value = pick(value, out[end++][edge]);
      for (let i = start; i < end; i++) out[i][edge] = value;
      start = end;
    }
  }
  return out;
}
```

::: spoiler Xem toàn bộ src/lib/tgTextBackground.ts

```ts title=src/lib/tgTextBackground.ts
/**
 * Nền bo góc ôm theo từng dòng chữ, cả góc lồi lẫn góc lõm. Theo ý tưởng createTextBackgroundPath.ts của
 * Telegram Web K. Viết lại từ đầu.
 */
export interface Line {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Hai mép lệch nhau ít hơn `snap` thì cho bằng nhau: bậc thang 1px trông như lỗi chứ không như thiết kế. */
export function snapEdges(lines: readonly Line[], snap: number) {
  const out = lines.map((line) => ({ ...line }));
  for (const [edge, pick] of [
    ['left', Math.min],
    ['right', Math.max],
  ] as const) {
    for (let start = 0; start < out.length; ) {
      let end = start + 1;
      let value = out[start][edge];
      while (end < out.length && Math.abs(out[end][edge] - value) < snap) value = pick(value, out[end++][edge]);
      for (let i = start; i < end; i++) out[i][edge] = value;
      start = end;
    }
  }
  return out;
}

export function textBackgroundPath(lines: readonly Line[], radius: number) {
  if (!lines.length) return '';
  // đi xuôi kim đồng hồ: xuống theo mép phải, rồi lên theo mép trái. Chỉ cần danh sách đỉnh, bo góc là việc của hàm dưới
  const corners: [number, number][] = [];
  const add = (x: number, y: number) => {
    const last = corners.at(-1);
    if (last && last[0] === x && last[1] === y) return;
    corners.push([x, y]);
  };
  lines.forEach((line, i) => {
    add(line.right, i ? lines[i - 1].bottom : line.top);
    add(line.right, line.bottom);
  });
  [...lines].reverse().forEach((line, i, reversed) => {
    add(line.left, line.bottom);
    add(line.left, i < reversed.length - 1 ? reversed[i + 1].bottom : line.top);
  });
  return roundCorners(dropStraight(corners), radius);
}

/** Bỏ đỉnh nằm giữa một đoạn thẳng: bo góc ở đó chỉ sinh ra cung tròn thừa. */
function dropStraight(points: [number, number][]) {
  return points.filter(([x, y], i) => {
    const [px, py] = points.at(i - 1)!;
    const [nx, ny] = points[(i + 1) % points.length];
    return (x - px) * (ny - y) !== (y - py) * (nx - x);
  });
}

function roundCorners(points: [number, number][], radius: number) {
  const parts: string[] = [];
  points.forEach(([x, y], i) => {
    const [px, py] = points.at(i - 1)!;
    const [nx, ny] = points[(i + 1) % points.length];
    const before = Math.hypot(x - px, y - py);
    const after = Math.hypot(nx - x, ny - y);
    // hai góc ở hai đầu một bậc thang chia nhau chiều dài của nó, nên mỗi góc chỉ được lấy tối đa một nửa
    const r = Math.min(radius, before / 2, after / 2);
    const from = `${x - ((x - px) / before) * r} ${y - ((y - py) / before) * r}`;
    const to = `${x + ((nx - x) / after) * r} ${y + ((ny - y) / after) * r}`;
    // dấu của tích có hướng cho biết rẽ phải (góc lồi) hay rẽ trái (góc lõm)
    const sweep = (x - px) * (ny - y) - (y - py) * (nx - x) > 0 ? 1 : 0;
    parts.push(`${i ? 'L' : 'M'}${from}A${r} ${r} 0 0 ${sweep} ${to}`);
  });
  return `${parts.join('')}Z`;
}

/** Đo từng dòng thật của một đoạn chữ, tính theo góc trên trái của `container`. */
export function measureLines(element: Element, container: Element, paddingX = 0): Line[] {
  const range = document.createRange();
  range.selectNodeContents(element);
  const origin = container.getBoundingClientRect();
  const lines: Line[] = [];
  for (const rect of range.getClientRects()) {
    if (!rect.width) continue;
    const left = rect.left - origin.left - paddingX;
    const right = rect.right - origin.left + paddingX;
    const top = rect.top - origin.top;
    const last = lines.at(-1);
    // một dòng có thể gồm nhiều hình chữ nhật (chữ đậm, link): gộp lại theo toạ độ dọc
    if (last && top < last.bottom - rect.height / 2) {
      last.left = Math.min(last.left, left);
      last.right = Math.max(last.right, right);
      last.bottom = Math.max(last.bottom, rect.bottom - origin.top);
    } else lines.push({ left, right, top, bottom: rect.bottom - origin.top });
  }
  return lines;
}
```

:::

## Đi qua code

- **`measureLines` dùng `Range.getClientRects()`**: hỏi trình duyệt nó đã xuống dòng ở đâu, không tự tính. Dòng có chữ đậm hay link ở giữa trả nhiều hình chữ nhật, phải gộp lại.
- **`dropStraight` bỏ đỉnh nằm trên đoạn thẳng.** Hai dòng bằng nhau thì ranh giới giữa chúng không phải góc.
- **Ép mép chọn số rộng hơn** (`min` cho trái, `max` cho phải), nên nền không bao giờ cắt vào chữ.
- **Đo lại khi khung đổi cỡ** bằng `ResizeObserver`. Font tải xong muộn làm chữ đổi bề rộng cũng kích hoạt nó.

**Khác bản gốc:** tách thành "đa giác" và "bo góc", nên dài hơn nhưng bo được mọi hình. Bước ép mép là thêm vào.

## Edge case và cạm bẫy

- **Dòng trống** không có hình chữ nhật nào. Nền sẽ đứt đoạn hoặc nối liền tuỳ bạn; bản này bỏ dòng đó và nối thẳng dòng trên với dòng dưới.
- **Một chữ ngắn hơn hai lần bán kính** thì bán kính tự nhỏ lại, nhờ `before / 2` và `after / 2`.
- **Chữ viết từ phải sang trái** vẫn đúng, vì ta chỉ dùng toạ độ.
- **Khung bị `transform: scale`** làm `getClientRects` trả số đã phóng. Chia lại cho tỉ lệ, hoặc đặt SVG bên ngoài khung đó.
- **Xuất ra ảnh** thì đưa thẳng chuỗi này vào `new Path2D(d)`.

## Dùng trong dự án

Trích dẫn nổi bật, tiêu đề trên ảnh bìa, chú thích trong video, và **vùng chọn chữ** tự vẽ: bo góc vùng chọn nhiều dòng trông khác hẳn. Hàm `roundCorners` riêng nó cũng hữu ích cho sơ đồ, đường nối và nhóm ô trong trò chơi.

Nếu nền **đục** và bạn chấp nhận không có góc lõm, `box-decoration-break: clone` là một dòng CSS và không cần JavaScript.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgTextBackground.test.ts
import { describe, expect, it } from 'vitest';
import { snapEdges, textBackgroundPath } from './tgTextBackground';

const arcs = (path: string) => [...path.matchAll(/A([\d.]+) [\d.]+ 0 0 ([01])/g)].map(([, r, sweep]) => ({ r: Number(r), sweep: Number(sweep) }));

describe('text background', () => {
  it('một dòng: bốn góc lồi', () => {
    expect(arcs(textBackgroundPath([{ left: 0, right: 100, top: 0, bottom: 30 }], 8))).toEqual(Array(4).fill({ r: 8, sweep: 1 }));
  });

  it('dòng hai hẹp hơn: sáu góc lồi, hai góc lõm', () => {
    const path = textBackgroundPath(
      [
        { left: 0, right: 100, top: 0, bottom: 30 },
        { left: 20, right: 80, top: 30, bottom: 60 },
      ],
      8,
    );
    expect(arcs(path).filter((arc) => !arc.sweep).length).toBe(2);
    expect(arcs(path).length).toBe(8);
  });

  it('bậc thang hẹp thì bán kính tự nhỏ lại, không tự cắt nhau', () => {
    const path = textBackgroundPath(
      [
        { left: 0, right: 100, top: 0, bottom: 30 },
        { left: 0, right: 94, top: 30, bottom: 60 },
      ],
      8,
    );
    expect(arcs(path).filter((arc) => arc.r === 3).length).toBe(2);
  });

  it('mép gần bằng nhau thì kéo cho bằng', () => {
    const lines = snapEdges(
      [
        { left: 0, right: 100, top: 0, bottom: 30 },
        { left: 2, right: 97, top: 30, bottom: 60 },
      ],
      6,
    );
    expect(lines.map((line) => [line.left, line.right])).toEqual([[0, 100], [0, 100]]);
    expect(arcs(textBackgroundPath(lines, 8)).length).toBe(4);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`box-decoration-break: clone`** đã có ở mọi trình duyệt lớn (Safari cần tiền tố `-webkit-`), nhưng không biết về góc lõm.
- **SVG filter "gooey"** (`feGaussianBlur` + `feColorMatrix`) tạo góc lõm mềm từ các hình chữ nhật rời, rất ngắn, nhưng làm nhoè cả cạnh và khó chỉnh bán kính chính xác.
- **CSS `shape()`** trong `clip-path` viết được đường cong bằng đơn vị CSS, nhưng vẫn cần ai đó đo dòng.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#61 Nền chữ nhiều dòng bo cả góc lõm** (bài này)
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
