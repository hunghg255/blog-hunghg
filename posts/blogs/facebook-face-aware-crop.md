---
title: 'Học từ Facebook #34: Crop ảnh theo nhiều khuôn mặt'
description: 'PixelzFocus của Facebook chọn vùng cắt giữ nhiều khuôn mặt nhất bằng binary search trên toạ độ. Phân tích thuật toán, bug quên đổi tâm sang CSS và bản viết lại.'
date: '2026-10-27T16:28'
series: facebook
seriesOrder: 34
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-face-crop.png
tags: ['facebook', 'image', 'algorithm', 'css', 'object-position']
---

Ảnh nhóm 3:2 đặt vào ô vuông trong khung chat, hoặc ô dọc 9:16 trong story. `object-fit: cover` lấp đầy khung bằng cách cắt bớt hai bên, và mặc định nó cắt **đều hai bên**, giữ phần giữa ảnh. Nếu cả nhóm đứng lệch sang phải, người xem chỉ thấy nửa khuôn mặt của ai đó và một mảng tường.

Facebook biết vị trí khuôn mặt trong ảnh (từ hệ thống nhận diện phía server). Câu hỏi còn lại: **đặt vùng cắt ở đâu để giữ được nhiều mặt nhất?** Module `PixelzFocus` trả lời bằng một thuật toán gọn, dùng binary search. Đọc kỹ thì còn thấy một bug nhỏ ở chỗ nối thuật toán với CSS.

> [!TIP]
> **Tóm tắt**
> - Khi khung khác tỉ lệ ảnh, chỉ một trục bị cắt; trên trục đó ta thấy một "cửa sổ" dài `visible` (0..1).
> - `PixelzFocus` sắp toạ độ các khuôn mặt, dùng binary search tìm mọi cửa sổ chứa nhiều mặt nhất, hoà thì chọn cửa sổ cân lề nhất.
> - Bug của bản gốc: nhánh nhiều khuôn mặt trả về **tâm** cửa sổ mà quên đổi sang giá trị `object-position` như nhánh một khuôn mặt, nên vùng cắt bị lệch.
> - Khi ảnh đã xoay 90/180/270°, đổi toạ độ về ảnh gốc chỉ cần hoán vị trục và trừ cạnh (`rotationCoordinateTransform`).

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/face-crop" title="Demo face-crop" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/face-crop" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/faceCrop.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/faceCrop.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn preset "Hai nhóm" rồi khung 1:1: cắt giữa thấy 4/5 mặt, bản gốc (có bug) 4/5, bản sửa 5/5. Với "Nhóm lệch phải" ở khung 9:16, bản gốc chỉ giữ 3/5 mặt, bản sửa giữ 4/5 (5 mặt không thể cùng lọt vào 37,5% bề ngang ảnh).

## Facebook làm thế nào?

`PixelzFocus` nằm trong bundle `85.js` của [facebook-codebase](https://github.com/hunghg255/facebook-codebase) (và một bản nữa trong `messenger/MessengerPhotosGroup.react.js`). Nó được component ảnh `Pixelz.react` gọi trong `getFocus()`.

### Trục nào bị cắt, thấy được bao nhiêu?

```js
getVisible(containerRatio, cropRatio) {
  return containerRatio < cropRatio ? containerRatio / cropRatio : cropRatio / containerRatio;
},
focusHorizontally(containerRatio, cropRatio) {
  return containerRatio < cropRatio;   // khung "gầy" hơn ảnh -> cắt trái/phải
},
```

Ảnh 3:2 (1,5) vào khung vuông (1): khung gầy hơn, cắt theo chiều ngang, thấy `1 / 1,5 = 0,667` bề ngang ảnh. Bài toán thu về **một chiều**: trên đoạn [0, 1] có các điểm (toạ độ x của khuôn mặt), đặt một đoạn dài 0,667 sao cho phủ được nhiều điểm nhất.

### Tìm mọi cửa sổ phủ nhiều điểm nhất

```js
search(sorted, value) {            // binary search: chỉ số phần tử cuối <= value (gần đúng)
  let low = 0, high = sorted.length - 1;
  while (low <= high) {
    const mid = low + Math.floor((high - low) / 2);
    if (sorted[mid] > value) high = mid - 1;
    else if (sorted[mid] < value) low = mid + 1;
    else return mid;
  }
  return Math.min(low, high);
},
findBiggestSets(sorted, visible) {
  let sets = [], best = -1;
  for (let i = 0; i < sorted.length; ++i) {
    const high = this.search(sorted, sorted[i] + visible);
    const size = high - i;
    if (size > best) sets = [];
    if (size >= best) { best = size; sets.push({ low: i, high }); }
  }
  return sets;
},
```

Ý tưởng: cửa sổ tốt nhất luôn có thể dời sao cho **mép trái chạm đúng một điểm**. Nên chỉ cần thử n cửa sổ bắt đầu tại từng điểm, mỗi lần dùng binary search tìm điểm cuối cùng còn nằm trong cửa sổ. Tổng chi phí O(n log n) thay vì thử mọi vị trí liên tục. Hàm giữ lại **mọi** cửa sổ hoà nhau về số điểm.

### Hoà thì chọn cửa sổ cân lề nhất

```js
getBestSet(sorted, sets, visible) {
  let bestMargin = -1, best = null;
  for (const set of sets) {
    const first = sorted[set.low], last = sorted[set.high];
    const center = first + (last - first) / 2;
    const margin = Math.min(first - (center - visible), center + visible - last);
    if (margin > bestMargin) { bestMargin = margin; best = set; }
  }
  return best;
},
getFocusFromSet(sorted, set) {
  return sorted[set.low] + (sorted[set.high] - sorted[set.low]) / 2;   // tâm nhóm điểm
},
```

Đặt cửa sổ ở giữa nhóm điểm, đo khoảng trống từ điểm ngoài cùng tới mép cửa sổ, chọn nhóm có khoảng trống nhỏ hơn lớn nhất. Khuôn mặt ít bị sát mép.

Để ý `center - visible` và `center + visible`: lề được tính với **nửa cửa sổ bằng cả `visible`** chứ không phải `visible / 2`. Vì mọi nhóm đều bị cộng cùng một lượng `visible / 2`, thứ tự so sánh không đổi, kết quả chọn vẫn đúng. Chỉ là con số `margin` không mang nghĩa "khoảng trống thật".

### Từ tâm sang `object-position`

Tâm cửa sổ là toạ độ **trên ảnh**. CSS lại cần một giá trị khác: `object-position: 30%` nghĩa là "điểm 30% của phần dư nằm bên trái". Công thức đổi:

```js
convertFromCenterToCSS(center, visible) {
  return Math.abs(1 - visible) < 1e-5 ? 0 : (center - visible / 2) / (1 - visible);
},
```

Mép trái cửa sổ là `center - visible / 2`; phần ảnh có thể trượt là `1 - visible`; chia ra được tỉ lệ 0..1 mà CSS (và hàm `getCropPosition` của component) dùng.

### Bug: nhánh nhiều khuôn mặt quên đổi

Đây là `getFocus()` trong `Pixelz.react` (đã đổi tên biến):

```js
getFocus() {
  const focus = this.props.focus;
  if (!Array.isArray(focus) && focus.type === 'css') return { x: focus.x, y: focus.y };
  const visible = PixelzFocus.getVisible(containerRatio, cropRatio);
  const horizontal = PixelzFocus.focusHorizontally(containerRatio, cropRatio);
  let value;
  if (!Array.isArray(focus)) {
    value = PixelzFocus.convertFromCenterToCSS(horizontal ? focus.x : focus.y, visible);   // một điểm: có đổi
  } else {
    const coords = focus.map((p) => (horizontal ? p.x : p.y));
    coords.sort();
    const sets = PixelzFocus.findBiggestSets(coords, visible);
    const set = PixelzFocus.getBestSet(coords, sets, visible);
    value = PixelzFocus.getFocusFromSet(coords, set);                                       // nhiều điểm: KHÔNG đổi
  }
  return { x: horizontal ? value : 0.5, y: horizontal ? 0.5 : value };
}
```

Nhánh một điểm gọi `convertFromCenterToCSS`, nhánh nhiều điểm thì trả thẳng tâm cửa sổ. Hai đại lượng chỉ trùng nhau khi tâm đúng bằng 0,5. Tâm càng xa giữa ảnh, vùng cắt càng bị kéo ngược về giữa:

| Nhóm lệch phải, khung 9:16 (thấy 37,5%) | Giá trị dùng | Cửa sổ thật | Mặt trong khung |
|---|---|---|---|
| Đúng: `(0,76 − 0,1875) / 0,625` | 0,916 | 0,57 → 0,95 | 4/5 |
| Bản gốc: dùng thẳng tâm | 0,76 | 0,475 → 0,85 | 3/5 |

(Các con số kiểm bằng code viết lại với 5 điểm x = 0,12; 0,62; 0,72; 0,80; 0,90.)

Hai chi tiết nhỏ khác:

- `coords.sort()` không có hàm so sánh nên JavaScript so **như chuỗi**. Với số thập phân trong [0, 1) viết thường (`0.25`, `0.5`), thứ tự chuỗi trùng thứ tự số, nên thực tế gần như vô hại. Chỉ sai khi gặp số dạng mũ (`1e-7`) hoặc số âm.
- Nhánh một điểm không kẹp kết quả vào [0, 1] (`clampFocus` có định nghĩa nhưng không được gọi ở đây). Khuôn mặt sát mép cho ra giá trị lớn hơn 1, có lẽ làm vùng cắt trượt ra ngoài ảnh một chút.

```mermaid
flowchart LR
  A["Toạ độ khuôn mặt trên trục bị cắt"] --> B["Sắp xếp"]
  B --> C["Với mỗi điểm i: binary search điểm cuối trong cửa sổ"]
  C --> D["Giữ mọi cửa sổ có nhiều điểm nhất"]
  D --> E["Hoà: chọn cửa sổ cân lề nhất"]
  E --> F["Tâm cửa sổ"]
  F --> G["Đổi sang object-position: (tâm - v/2) / (1 - v)"]
  G --> H["Kẹp vào 0..1"]
```

## Bên trong trình duyệt: `object-position` tính phần trăm thế nào?

Với `object-fit: cover`, ảnh được phóng to tới khi phủ kín khung, phần thừa ở trục bị cắt có độ dài `ảnh − khung`. `object-position: p%` đặt điểm p% của ảnh trùng với điểm p% của khung, tương đương dịch ảnh sang trái `p% × phần thừa`. Vì thế:

- `0%` → thấy mép trái ảnh, `100%` → thấy mép phải, `50%` → giữa.
- Muốn cửa sổ bắt đầu tại toạ độ `s` của ảnh (tính theo 0..1), cần `p = s / (1 − visible)`. Thay `s = center − visible / 2` là ra công thức của Facebook.

Đây cũng là lý do giá trị CSS và tâm cửa sổ khác nhau: một cái đo trên **phần thừa**, một cái đo trên **cả ảnh**.

## Viết lại

Các hàm `lastIndexAtMost`, `biggestWindows`, `bestWindow`, `centerToCss` đi theo đúng các bước ở trên (xem file đầy đủ trong spoiler). Hàm chính ghép chúng lại, kèm cờ để lặp lại bug của bản gốc cho demo:

```ts title=src/lib/faceCrop.ts
export function computeCropFocus(
  points: FocusPoint[],
  containerRatio: number,
  imageRatio: number,
  { legacyMultiPoint = false }: FocusOptions = {},
): CropFocus {
  const horizontal = cropsHorizontally(containerRatio, imageRatio);
  const axis = horizontal ? 'x' : 'y';
  const visible = visibleFraction(containerRatio, imageRatio);
  // sort số đúng cách; bản gốc gọi .sort() không comparator (so như chuỗi)
  const coords = points.map((p) => p[axis]).sort((a, b) => a - b);

  let center = 0.5;
  if (coords.length > 0) {
    const window = bestWindow(coords, biggestWindows(coords, visible), visible)!;
    center = (coords[window.low] + coords[window.high]) / 2;
  }
  const value = legacyMultiPoint && coords.length > 1 ? center : centerToCss(center, visible);
  const start = value * (1 - visible);
  const inView = coords.filter((c) => c >= start - 1e-9 && c <= start + visible + 1e-9).length;
  return {
    css: horizontal ? { x: value, y: 0.5 } : { x: 0.5, y: value },
    axis,
    visible,
    center,
    inView,
  };
}
```

::: spoiler Xem toàn bộ src/lib/faceCrop.ts

```ts title=src/lib/faceCrop.ts
/**
 * Chọn vùng crop sao cho giữ được nhiều khuôn mặt nhất (ý tưởng từ PixelzFocus của Facebook).
 *
 * Khi khung hiển thị khác tỉ lệ ảnh, chỉ một trục bị cắt. Trên trục đó ta chỉ thấy được một
 * "cửa sổ" dài `visible` (tính theo tỉ lệ 0..1 của ảnh). Bài toán: đặt cửa sổ ở đâu để chứa
 * nhiều điểm quan tâm (khuôn mặt) nhất, hoà thì chọn chỗ cân lề nhất.
 */

export interface FocusPoint {
  /** 0..1 theo chiều ngang ảnh */
  x: number;
  /** 0..1 theo chiều dọc ảnh */
  y: number;
}

/** Phần nhìn thấy được trên trục bị cắt, 0..1. */
export function visibleFraction(containerRatio: number, imageRatio: number) {
  return containerRatio < imageRatio ? containerRatio / imageRatio : imageRatio / containerRatio;
}

/** Khung "gầy" hơn ảnh -> cắt hai bên trái phải -> focus theo trục x. */
export function cropsHorizontally(containerRatio: number, imageRatio: number) {
  return containerRatio < imageRatio;
}

/** Chỉ số phần tử lớn nhất <= value trong mảng đã sắp xếp (-1 nếu không có). */
export function lastIndexAtMost(sorted: number[], value: number) {
  let low = 0;
  let high = sorted.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (sorted[mid] <= value) low = mid + 1;
    else high = mid - 1;
  }
  return high;
}

export interface Window1D {
  low: number;
  high: number;
}

/** Mọi cửa sổ [sorted[i], sorted[i] + visible] chứa nhiều điểm nhất. O(n log n). */
export function biggestWindows(sorted: number[], visible: number): Window1D[] {
  let best: Window1D[] = [];
  let bestCount = 0;
  for (let i = 0; i < sorted.length; i++) {
    const high = lastIndexAtMost(sorted, sorted[i] + visible);
    const count = high - i + 1;
    if (count > bestCount) {
      best = [];
      bestCount = count;
    }
    if (count === bestCount) best.push({ low: i, high });
  }
  return best;
}

/** Hoà số điểm thì chọn cửa sổ mà các điểm cách mép xa nhất (lề nhỏ hơn lớn nhất). */
export function bestWindow(sorted: number[], windows: Window1D[], visible: number): Window1D | null {
  let best: Window1D | null = null;
  let bestMargin = -Infinity;
  for (const w of windows) {
    const first = sorted[w.low];
    const last = sorted[w.high];
    const center = (first + last) / 2;
    const margin = Math.min(first - (center - visible / 2), center + visible / 2 - last);
    if (margin > bestMargin) {
      bestMargin = margin;
      best = w;
    }
  }
  return best;
}

/** Tâm (0..1 theo ảnh) -> giá trị object-position (0..1). */
export function centerToCss(center: number, visible: number) {
  if (Math.abs(1 - visible) < 1e-5) return 0;
  return Math.min(1, Math.max(0, (center - visible / 2) / (1 - visible)));
}

export interface CropFocus {
  /** giá trị object-position, 0..1 mỗi trục */
  css: { x: number; y: number };
  axis: 'x' | 'y';
  visible: number;
  /** tâm cửa sổ theo toạ độ ảnh */
  center: number;
  /** số điểm nằm trong vùng nhìn thấy */
  inView: number;
}

export interface FocusOptions {
  /** true = lặp lại bug của bản gốc: nhánh nhiều điểm trả tâm thay vì giá trị CSS */
  legacyMultiPoint?: boolean;
}

export function computeCropFocus(
  points: FocusPoint[],
  containerRatio: number,
  imageRatio: number,
  { legacyMultiPoint = false }: FocusOptions = {},
): CropFocus {
  const horizontal = cropsHorizontally(containerRatio, imageRatio);
  const axis = horizontal ? 'x' : 'y';
  const visible = visibleFraction(containerRatio, imageRatio);
  // sort số đúng cách; bản gốc gọi .sort() không comparator (so như chuỗi)
  const coords = points.map((p) => p[axis]).sort((a, b) => a - b);

  let center = 0.5;
  if (coords.length > 0) {
    const window = bestWindow(coords, biggestWindows(coords, visible), visible)!;
    center = (coords[window.low] + coords[window.high]) / 2;
  }
  const value = legacyMultiPoint && coords.length > 1 ? center : centerToCss(center, visible);
  const start = value * (1 - visible);
  const inView = coords.filter((c) => c >= start - 1e-9 && c <= start + visible + 1e-9).length;
  return {
    css: horizontal ? { x: value, y: 0.5 } : { x: 0.5, y: value },
    axis,
    visible,
    center,
    inView,
  };
}

export type Rotation = 0 | 90 | 180 | 270;

/**
 * Đổi toạ độ trên ảnh ĐÃ XOAY (theo chiều kim đồng hồ) về toạ độ ảnh gốc.
 * width/height là kích thước ảnh gốc. Chỉ hoán vị và trừ cạnh, không sin/cos.
 * (rotationCoordinateTransform của Facebook dùng đúng bảng này.)
 */
export function toOriginalCoordinates(x: number, y: number, angle: Rotation, width: number, height: number) {
  switch (angle) {
    case 90:
      return { x: y, y: height - x };
    case 180:
      return { x: width - x, y: height - y };
    case 270:
      return { x: width - y, y: x };
    default:
      return { x, y };
  }
}
```

:::

## Đi qua code

- **`lastIndexAtMost`** là binary search "upper bound − 1" chuẩn: trả chỉ số phần tử cuối cùng `≤ value`. Bản gốc dùng một biến thể trả `Math.min(low, high)`, cho kết quả tương đương trên mảng đã sắp xếp nhưng khó đọc hơn.
- **Đếm điểm bằng `high - i + 1`.** Bản gốc dùng `high - i` (thiếu 1). Vì mọi cửa sổ bị trừ cùng 1, việc so sánh không đổi.
- **`margin` dùng `visible / 2`** nên mang đúng nghĩa khoảng trống thật tới mép cửa sổ.
- **`centerToCss` cho cả hai nhánh, và kẹp vào [0, 1].**
- **`inView`** đếm số điểm thật sự nằm trong cửa sổ cuối cùng, chỉ để demo hiển thị.

**Khác bản gốc:** sửa bug nhánh nhiều điểm; sort bằng comparator số; kẹp giá trị CSS; trả về cả trục, độ rộng cửa sổ và số điểm trong khung để tiện debug.

## Toạ độ trên ảnh đã xoay

Ở trình chỉnh ảnh, người dùng có thể xoay ảnh rồi kéo khung crop. Toạ độ kéo là toạ độ **trên ảnh đã xoay**, còn crop phải áp vào **ảnh gốc**. Module `rotationCoordinateTransform` (thư mục `PhotoEditor/toolbar/`) làm việc đó không cần sin/cos:

```js
switch (angle) {
  case 270: return { intermediateX: W - y, intermediateY: x };
  case 180: return { intermediateX: W - x, intermediateY: H - y };
  case 90:  return { intermediateX: y,     intermediateY: H - x };
  default:  return { intermediateX: x,     intermediateY: y };
}
```

Lý do: xoay 90° theo chiều kim đồng hồ biến điểm `(ox, oy)` của ảnh gốc thành `(H − oy, ox)` trên ảnh xoay. Giải ngược ra `ox = y`, `oy = H − x`. Chỉ có 4 góc vuông nên không cần ma trận tổng quát, không có sai số dấu phẩy động. Trong demo, bấm lên ảnh đã xoay để thấy điểm tương ứng trên ảnh gốc. Mình đã kiểm bằng vòng xuôi-ngược: xoay điểm (120, 50) theo cả 4 góc rồi đổi ngược đều ra đúng (120, 50).

Một điểm cần để ý: trong code gốc, `W` và `H` là `clientImageWidth`/`clientImageHeight` của `mediaViewState`. Công thức chỉ đúng nếu đó là kích thước **ảnh gốc chưa xoay**; mình không thấy chỗ khai báo trường này trong bundle nên không xác nhận được.

## Tại sao không làm cách khác?

**Sao không lấy trung bình toạ độ các khuôn mặt?** Một người đứng xa nhóm sẽ kéo trung bình lệch đi, có khi khung không chứa trọn ai. Thuật toán cửa sổ ưu tiên "nhiều mặt nhất trong khung", đúng với điều người xem quan tâm.

**Sao không thử mọi vị trí cửa sổ?** Vị trí là số thực; rời rạc hoá thì hoặc thô, hoặc tốn. Nhận xét "mép trái chạm một điểm" thu bài toán về n ứng viên.

**Sao không để CSS tự lo?** `object-position` chỉ nhận một vị trí; không có thuộc tính CSS nào "giữ các vùng quan trọng". Phải tính ở JS (hoặc server, khi tạo thumbnail).

## Edge case và cạm bẫy

- **Không có khuôn mặt:** trả về giữa (0,5).
- **Một khuôn mặt sát mép:** tâm nằm gần 0 hoặc 1, giá trị CSS vượt [0, 1] nếu không kẹp.
- **Khung cùng tỉ lệ ảnh:** `visible = 1`, không có phần thừa, công thức chia cho 0. Cả bản gốc lẫn bản viết lại đều trả 0 trong trường hợp này.
- **Khuôn mặt to:** toạ độ chỉ là tâm khuôn mặt. Mặt chiếm 20% bề ngang mà tâm nằm sát mép cửa sổ thì vẫn bị cắt nửa. Có thể mở rộng mỗi điểm thành khoảng `[x − r, x + r]` rồi giải bài toán phủ khoảng.
- **Ảnh có EXIF xoay:** toạ độ khuôn mặt phải cùng hệ với ảnh sau khi áp EXIF.

## Dùng trong dự án

```tsx
function SmartCover({ src, faces, ratio, imageRatio }: { src: string; faces: FocusPoint[]; ratio: number; imageRatio: number }) {
  const { css } = computeCropFocus(faces, ratio, imageRatio);
  return (
    <div style={{ aspectRatio: String(ratio), overflow: 'hidden' }}>
      <img src={src} alt='' style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${css.x * 100}% ${css.y * 100}%` }} />
    </div>
  );
}
```

Toạ độ khuôn mặt có thể lấy từ server, từ API [Shape Detection](https://developer.mozilla.org/en-US/docs/Web/API/FaceDetector) (`FaceDetector`, tính tới 10/2026 vẫn là API thử nghiệm, chưa có trên Firefox và Safari) hoặc từ một model chạy trong trình duyệt.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { biggestWindows, centerToCss, computeCropFocus, toOriginalCoordinates } from './faceCrop';

const right = [0.12, 0.62, 0.72, 0.8, 0.9].map((x) => ({ x, y: 0.5 }));

describe('faceCrop', () => {
  it('tìm cửa sổ chứa nhiều điểm nhất', () => {
    expect(biggestWindows([0.12, 0.62, 0.72, 0.8, 0.9], 0.375)).toEqual([{ low: 1, high: 4 }]);
  });

  it('đổi tâm sang object-position và kẹp vào 0..1', () => {
    expect(centerToCss(0.5, 0.4)).toBeCloseTo(0.5);
    expect(centerToCss(0.95, 0.5)).toBe(1);
    expect(centerToCss(0.5, 1)).toBe(0);
  });

  it('bản sửa giữ nhiều mặt hơn bản có bug', () => {
    const fixed = computeCropFocus(right, 9 / 16, 1.5);
    const legacy = computeCropFocus(right, 9 / 16, 1.5, { legacyMultiPoint: true });
    expect(fixed.inView).toBe(4);
    expect(legacy.inView).toBe(3);
    expect(fixed.css.x).toBeCloseTo(0.916, 2);
  });

  it('đổi toạ độ xoay về ảnh gốc', () => {
    const W = 600, H = 400;
    const rotate = { 90: (x: number, y: number) => [H - y, x], 180: (x: number, y: number) => [W - x, H - y], 270: (x: number, y: number) => [y, W - x] } as const;
    for (const angle of [90, 180, 270] as const) {
      const [rx, ry] = rotate[angle](120, 50);
      expect(toOriginalCoordinates(rx, ry, angle, W, H)).toEqual({ x: 120, y: 50 });
    }
  });
});
```

:::

## So với cách khác

- **Smart crop phía server** (Cloudinary `g_faces`, imgix `crop=faces`, thumbor) cắt sẵn ảnh theo khuôn mặt, client chỉ việc hiển thị. Đổi lại phải lưu nhiều phiên bản ảnh theo từng tỉ lệ.
- **[smartcrop.js](https://github.com/jwagner/smartcrop.js)** chấm điểm vùng ảnh theo cạnh, màu da, độ bão hoà, chạy được trên client, không cần biết trước vị trí mặt.
- Bài [#17 bố cục collage ảnh](/blogs/facebook-photo-collage-layout) xử lý bài toán cạnh bên: xếp nhiều ảnh vào một khung. Hai bài ghép lại là gần đủ cho một lưới ảnh kiểu Facebook.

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
- **#34 Crop ảnh theo nhiều khuôn mặt** (bài này)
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
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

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




