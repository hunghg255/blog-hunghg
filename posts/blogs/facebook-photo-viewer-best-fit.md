---
title: 'Học từ Facebook #211: Khung xem ảnh vừa màn hình và chọn bản ảnh vừa đủ nét theo devicePixelRatio'
description: 'Mở một ảnh trong trình xem ảnh của Messenger: khung ảnh phải vừa màn hình trừ lề, ảnh lớn được thu vừa khít, ảnh nhỏ không bị phóng to cho mờ, và trong năm sáu bản ảnh máy chủ có sẵn phải chọn bản nhỏ nhất vẫn đủ nét trên màn hình mật độ cao. PhotoViewerDimensions làm cả bốn việc bằng vài phép chia tỉ lệ. Bài này đọc nó và lớp dùng nó, chỉ ra hai chỗ dễ sai (chọn bản theo "đủ rộng hoặc đủ cao" và hai hàm dùng chung một bộ nhớ), rồi viết lại thành hàm thuần.'
date: '2026-12-15T10:50'
series: facebook
seriesOrder: 211
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-photo-viewer-best-fit.png
tags: ['facebook', 'images', 'layout', 'responsive', 'javascript']
---

Trình xem ảnh (bấm vào một ảnh trong cuộc trò chuyện, ảnh mở to trên nền tối) có một bài toán hình học nhỏ: ảnh gốc có thể là 4000×3000 hay 400×300, cửa sổ có thể là 1280×800 hay 2560×1440, màn hình có thể có mật độ điểm ảnh 1 hay 3. Phải tính khung hiển thị bao nhiêu, ảnh vẽ to bao nhiêu trong khung, và tải bản ảnh nào. Tải bản 2048 cho một khung 600 điểm ảnh là phí; tải bản 960 cho một khung 1000 điểm ảnh trên màn hình mật độ 2 là mờ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), phần này nằm ở `PhotoViewerDimensions`, được `SpotlightViewerStageResizer` và `SpotlightViewerDimensionMixin` (trình xem ảnh của Messenger, tên nội bộ "Spotlight") dùng. Module lấy danh sách các bản ảnh (`PhotoUtils`) không có trong dump, nên bài này coi danh sách đó là đầu vào: mỗi bản có rộng, cao và địa chỉ.

> [!TIP]
> **Tóm tắt**
> - Sân khấu lớn nhất = khung nhìn trừ lề (mặc định 60 ngang, 40 dọc), được nhớ lại, xoá khi cửa sổ đổi cỡ.
> - Khung cho một ảnh: lấy min từng chiều giữa ảnh và sân khấu lớn nhất, rồi co một chiều cho đúng tỉ lệ ảnh.
> - Ảnh trong khung: lớn hơn khung thì thu vừa khít theo chiều chật hơn; nhỏ hơn thì giữ nguyên. Bản "sân khấu tối đa" trừ thêm 88 điểm ảnh cho dải ảnh nhỏ.
> - Chọn bản ảnh: nhân khung cần hiển thị với `devicePixelRatio`, xếp các bản từ lớn đến nhỏ, lấy bản nhỏ nhất vẫn **đủ rộng hoặc đủ cao**; không bản nào đủ thì lấy bản lớn nhất.
> - Lớp dùng nó giữ khung chỉ lớn lên khi lật qua các ảnh, để khung không co giãn theo từng ảnh.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/photo-fit" title="Demo photo-fit" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/photo-fit" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/photoFit.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/photoFit.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Với ảnh ngang 4000×3000 trong cửa sổ 1280×800, khung hiển thị là 1013×760 và bản được chọn là... bản vuông 960×960 đã cắt, vì nó "đủ cao" (960 ≥ 760). Bản này thiếu chiều rộng, phải phóng to khoảng 1,06 lần, và dòng cảnh báo hiện màu vàng. Bật "Đòi đủ cả hai chiều": bản 2048 được chọn. Bản vuông là giả định của demo để thấy hệ quả của điều kiện "hoặc"; khi mọi bản cùng tỉ lệ với ảnh gốc thì "đủ rộng" và "đủ cao" gần như là một. Đổi DPR lên 2 để thấy bản được chọn lớn lên, chọn "Ảnh nhỏ 400×300" để thấy ảnh không bị phóng to.

## Facebook làm thế nào?

### Sân khấu và khung cho một ảnh

```js
// PhotoViewerDimensions (rút gọn, đổi tên)
class PhotoViewerDimensions {
  constructor(extra) {
    this.vPad = 40; this.hPad = 60; this.stripHeight = 88;
    // chỉ nhận các khoá đã khai báo, sai kiểu thì bỏ qua, khoá lạ thì ném lỗi
    ...
    this.listener = Event.listen(window, 'resize', () => { this.maxStage = null; });
  }

  getMaxStageDimensions() {
    if (!this.maxStage)
      this.maxStage = new Vector(viewport().x - this.hPad, viewport().y - this.vPad);
    return this.maxStage;
  }
  getMaxStageDimensionsWithoutPadding() {
    if (!this.maxStage) this.maxStage = new Vector(viewport().x, viewport().y);
    return this.maxStage;
  }

  getStageDimensions(image) {
    const max = this.getMaxStageDimensions();
    const stage = new Vector(Math.min(image.x, max.x), Math.min(image.y, max.y));
    const stageRatio = stage.x / stage.y, imageRatio = image.x / image.y;
    if (stageRatio < imageRatio) stage.y = Math.round(stage.x / imageRatio);
    else stage.x = Math.round(stage.y * imageRatio);
    return stage;
  }
}
```

### Ảnh trong khung

```js
// (rút gọn)
getImageDimensionsForStage(image, stage) {
  let { x, y } = image;
  if (x >= stage.x || y >= stage.y) {
    const imageRatio = x / y, stageRatio = stage.x / stage.y;
    if (stageRatio < imageRatio) { x = stage.x; y = Math.round(stage.x / imageRatio); }
    else if (stageRatio > imageRatio) { x = Math.round(stage.y * imageRatio); y = stage.y; }
    else { x = stage.x; y = stage.y; }
  }
  return new Vector(x, y);
}
// getImageDimensionsForMaxStage: cùng phép tính, trừ thêm 88 cho dải ảnh nhỏ,
// và cả khi ảnh nhỏ hơn khung cũng tính lại một chiều cho đúng tỉ lệ
```

### Chọn bản ảnh

```js
// (rút gọn)
getBestFitImageFromPhoto(photo, display) {
  let best = null;
  const images = PhotoUtils.getImagesFromData(photo).sort((a, b) => b.width - a.width);
  if (window.devicePixelRatio && window.devicePixelRatio > 1)
    display = new Vector(display.x * window.devicePixelRatio, display.y * window.devicePixelRatio);
  for (const img of images)
    if (!best || img.width >= display.x || img.height >= display.y) best = img;
  return best;
}
```

### Lớp dùng nó

```js
// SpotlightViewerStageResizer (rút gọn)
getImageAndStageDimensions(photo) {
  const image = this.dims.getBestFitDimensionsFromPhoto(photo, this.dims.getMaxStageDimensions());
  const stage = messengerui ? this.dims.getMaxStageDimensionsWithoutPadding(image) : this.dims.getStageDimensions(image);
  this.current = new Vector(
    Math.max(stage.x, this.minWidth, this.current.x),
    Math.max(stage.y, this.minHeight, this.current.y),
  );
  const shown = messengerui
    ? this.dims.getImageDimensionsForMaxStage(image, this.current)
    : this.dims.getImageDimensionsForStage(image, this.current);
  return { stageDimensions: this.current, imageDimensions: shown };
}
```

`this.current` chỉ lớn lên (lấy max với giá trị cũ) và được đặt lại về kích thước tối thiểu khi cửa sổ đổi cỡ.

## Bên trong: ba quyết định nhỏ

**Không phóng to ảnh nhỏ.** Điều kiện `x >= stage.x || y >= stage.y` chỉ cho thu nhỏ. Một ảnh 400×300 trong khung 1200×700 được vẽ đúng 400×300 ở giữa, thay vì kéo thành 933×700 và mờ. Bản "sân khấu tối đa" (dùng trên messenger.com) thì khác: khung là cả khung nhìn, và ảnh nhỏ vẫn được tính lại một chiều theo tỉ lệ khung (thực chất giữ nguyên kích thước khi tỉ lệ đã khớp).

**Bản nhỏ nhất vẫn đủ.** Xếp từ lớn đến nhỏ, đi hết danh sách, gặp bản nào đủ thì thay. Kết quả là bản đủ cuối cùng, tức bản nhỏ nhất vẫn đủ, và nếu không bản nào đủ thì giữ bản đầu tiên (lớn nhất). Nhân với `devicePixelRatio` trước khi so là phần quan trọng: trên màn hình mật độ 2, khung 1000 điểm ảnh CSS cần ảnh 2000 điểm ảnh thật để nét.

**Khung chỉ lớn lên khi lật ảnh.** Lật từ một ảnh ngang sang một ảnh dọc, nếu khung co theo từng ảnh thì nút "trước", "sau" và phần thông tin bên cạnh sẽ nhảy chỗ. `SpotlightViewerStageResizer` giữ khung bằng max của mọi ảnh đã xem, nên khung chỉ có thể lớn lên. Cùng ý với "nút chỉ được lớn lên" ở [#206](/blogs/facebook-dock-tabs-width-split): chấp nhận lãng phí chỗ để đổi lấy bố cục đứng yên.

## Viết lại

::: spoiler `src/lib/photoFit.ts`: khung xem ảnh, thu vừa khít và chọn bản ảnh

```ts /**
 * Viết lại ý tưởng của `PhotoViewerDimensions` (facebook.com, trình xem ảnh): tính khung "sân khấu"
 * cho một ảnh và chọn bản ảnh nào trong nhiều cỡ máy chủ có sẵn để tải.
 * - sân khấu lớn nhất = khung nhìn trừ lề (mặc định 60 ngang, 40 dọc), được nhớ lại và chỉ xoá khi
 *   cửa sổ đổi kích thước;
 * - sân khấu cho một ảnh = lấy min từng chiều với sân khấu lớn nhất, rồi co một chiều để giữ đúng tỉ lệ ảnh;
 * - ảnh lớn hơn khung thì thu nhỏ vừa khít theo chiều chật hơn; ảnh nhỏ hơn thì giữ nguyên (không phóng
 *   to ảnh mờ); bản "sân khấu tối đa" trừ thêm 88 điểm ảnh cho dải ảnh nhỏ ở đáy và luôn khớp đúng tỉ lệ;
 * - chọn bản ảnh: nhân khung cần hiển thị với devicePixelRatio, xếp các bản từ lớn tới nhỏ, rồi lấy
 *   bản NHỎ NHẤT vẫn đủ rộng HOẶC đủ cao; không bản nào đủ thì lấy bản lớn nhất.
 * Khác bản gốc: hàm thuần, không đọc window; hai loại sân khấu (có lề, không lề) có bộ nhớ riêng
 * (bản gốc dùng chung một biến, nên gọi loại nào trước thì loại kia trả về kết quả của nó);
 * có thêm tuỳ chọn đòi đủ cả hai chiều.
 */

export interface Size {
  x: number;
  y: number;
}

export interface ImageVariant {
  width: number;
  height: number;
  src: string;
}

export const DEFAULT_PADDING = { horizontal: 60, vertical: 40 };
export const PHOTO_STRIP_HEIGHT = 88;

/** khung cho một ảnh: không vượt sân khấu lớn nhất, đúng tỉ lệ của ảnh */
export function stageForImage(image: Size, maxStage: Size): Size {
  const stage = { x: Math.min(image.x, maxStage.x), y: Math.min(image.y, maxStage.y) };
  const stageRatio = stage.x / stage.y;
  const imageRatio = image.x / image.y;
  if (stageRatio < imageRatio) stage.y = Math.round(stage.x / imageRatio);
  else stage.x = Math.round(stage.y * imageRatio);
  return stage;
}

/** ảnh to hơn khung thì thu vừa khít; nhỏ hơn thì giữ nguyên */
export function fitImage(image: Size, stage: Size): Size {
  let { x, y } = image;
  if (x >= stage.x || y >= stage.y) {
    const imageRatio = x / y;
    const stageRatio = stage.x / stage.y;
    if (stageRatio < imageRatio) {
      x = stage.x;
      y = Math.round(stage.x / imageRatio);
    } else if (stageRatio > imageRatio) {
      x = Math.round(stage.y * imageRatio);
      y = stage.y;
    } else {
      x = stage.x;
      y = stage.y;
    }
  }
  return { x, y };
}

/**
 * Bản "sân khấu tối đa": trừ chỗ cho dải ảnh nhỏ, và luôn khớp tỉ lệ ảnh (kể cả ảnh nhỏ: khi đó
 * giữ chiều chật hơn của ảnh và tính lại chiều kia).
 */
export function fitImageForMaxStage(image: Size, maxStage: Size, stripHeight = PHOTO_STRIP_HEIGHT): Size {
  let { x, y } = image;
  const sx = maxStage.x;
  const sy = maxStage.y - stripHeight;
  const imageRatio = x / y;
  const stageRatio = sx / sy;
  if (x >= sx || y >= sy) {
    if (stageRatio < imageRatio) {
      x = sx;
      y = Math.round(sx / imageRatio);
    } else if (stageRatio > imageRatio) {
      x = Math.round(sy * imageRatio);
      y = sy;
    } else {
      x = sx;
      y = sy;
    }
  } else if (imageRatio < stageRatio) {
    x = Math.round(y * imageRatio);
  } else {
    y = Math.round(x / imageRatio);
  }
  return { x, y };
}

export function pickVariant(variants: ImageVariant[], display: Size, dpr = 1, needBoth = false): ImageVariant | null {
  const need = dpr > 1 ? { x: display.x * dpr, y: display.y * dpr } : display;
  const sorted = [...variants].sort((a, b) => b.width - a.width);
  let best: ImageVariant | null = null;
  for (const v of sorted) {
    const enough = needBoth ? v.width >= need.x && v.height >= need.y : v.width >= need.x || v.height >= need.y;
    if (!best || enough) best = v;
  }
  return best;
}

/** sân khấu lớn nhất, nhớ theo từng loại, xoá khi cửa sổ đổi kích thước */
export class StageCache {
  private padded: Size | null = null;
  private bare: Size | null = null;
  private readonly viewport: () => Size;
  private readonly padding: { horizontal: number; vertical: number };

  constructor(viewport: () => Size, padding = DEFAULT_PADDING) {
    this.viewport = viewport;
    this.padding = padding;
  }

  maxStage(): Size {
    if (!this.padded) {
      const v = this.viewport();
      this.padded = { x: v.x - this.padding.horizontal, y: v.y - this.padding.vertical };
    }
    return this.padded;
  }

  maxStageWithoutPadding(): Size {
    if (!this.bare) this.bare = { ...this.viewport() };
    return this.bare;
  }

  /** gọi khi cửa sổ đổi kích thước */
  reset(): void {
    this.padded = null;
    this.bare = null;
  }
}
```

:::

## Đi qua code

- **`stageForImage`, `fitImage`, `fitImageForMaxStage`** là ba phép tính của bản gốc thành hàm thuần, nhận `Size` thay cho `Vector`.
- **`pickVariant(variants, display, dpr, needBoth)`** nhận `dpr` làm tham số (mặc định 1) thay vì đọc `window`. `needBoth = true` đòi bản ảnh đủ cả hai chiều; mặc định `false` giữ hành vi gốc.
- **`StageCache`** giữ hai bộ nhớ riêng cho sân khấu có lề và không lề. `reset()` thay cho bộ nghe `resize` của bản gốc; người dùng tự gắn vào sự kiện.
- **Kiểm tra tham số khởi tạo** (khoá lạ thì ném lỗi, sai kiểu thì bỏ qua) không được viết lại; TypeScript làm việc đó lúc biên dịch.

## Tại sao không làm cách khác?

**`<img srcset sizes>`.** Trình duyệt tự chọn bản ảnh theo bề rộng hiển thị và mật độ điểm ảnh, kể cả khi người dùng phóng to trang. Đây là cách nên dùng ngày nay. Có hai điều nó không làm thay: `srcset` với mô tả `w` chọn theo **bề rộng**, nên khung bị giới hạn bởi chiều cao (ảnh dọc trên màn hình ngang) phải tự tính `sizes` cho đúng; và code vẫn cần biết kích thước ảnh sẽ vẽ để đặt khung trước khi ảnh tải xong, tránh nhảy bố cục. Hai việc đó chính là phần còn lại của module này.

**CSS `object-fit: contain` trong một khung cố định.** Thu vừa khít không cần JavaScript, nhưng phóng to ảnh nhỏ (muốn không phóng to thì thêm `max-width`, `max-height` theo kích thước gốc), và khung luôn bằng cả sân khấu thay vì ôm sát ảnh, nên nút điều hướng không đặt sát mép ảnh được.

**Chọn theo diện tích.** So `width × height` với diện tích cần. Một bản rất rộng mà thấp có thể đủ diện tích nhưng thiếu chiều cao; so từng chiều (`&&`) là điều kiện đúng cho "đủ nét".

## Edge case và cạm bẫy

- **"Đủ rộng hoặc đủ cao".** Điều kiện của bản gốc dùng `||`. Khi mọi bản cùng tỉ lệ với ảnh gốc (thường là vậy với bản thu nhỏ từ cùng một ảnh), một chiều đủ thì chiều kia cũng đủ, sai khác chỉ là làm tròn. Khi danh sách có bản khác tỉ lệ (bản cắt vuông làm ảnh đại diện, bản cắt theo khuôn mặt như [#34](/blogs/facebook-face-aware-crop)), `||` có thể chọn một bản thiếu một chiều. Tôi không biết danh sách thật của Facebook có bản khác tỉ lệ hay không, vì module tạo danh sách không có trong dump. Bản viết lại giữ `||` làm mặc định và thêm tuỳ chọn `&&`.
- **Hai hàm dùng chung một bộ nhớ.** `getMaxStageDimensions` và `getMaxStageDimensionsWithoutPadding` cùng ghi vào `this.maxStage`. Hàm nào được gọi trước sau mỗi lần xoá sẽ quyết định giá trị cho cả hai. Trên messenger.com, mixin gọi bản không lề trước, rồi `SpotlightViewerStageResizer` gọi bản có lề để chọn ảnh, và nhận về kích thước không lề. Có thể đó là điều tác giả muốn (messenger.com không có lề), có thể không; mã nguồn không ghi chú. Bản viết lại tách hai bộ nhớ để mỗi hàm luôn trả đúng thứ tên nó nói.
- **Tham số bị bỏ qua.** Resizer gọi `getMaxStageDimensionsWithoutPadding(image)` với một tham số, nhưng hàm không nhận tham số nào: trên messenger.com khung luôn là cả khung nhìn, không phụ thuộc ảnh.
- **`devicePixelRatio` lẻ.** Màn hình 1,5 hay 1,25 cho kích thước cần không nguyên; so `>=` vẫn đúng. `devicePixelRatio` cũng đổi khi người dùng phóng to trang, nhưng module chỉ đọc lúc chọn ảnh, không nghe thay đổi.
- **Bản 2048 cho màn hình mật độ 3.** Khung 1000 trên màn hình mật độ 3 cần 3000 điểm ảnh; không có bản nào đủ, nên lấy bản lớn nhất. Đó là giới hạn của danh sách, không phải của thuật toán.

## Dùng trong dự án

```ts
import { StageCache, fitImage, pickVariant, stageForImage } from './photoFit';

const stages = new StageCache(() => ({ x: window.innerWidth, y: window.innerHeight }));
window.addEventListener('resize', () => stages.reset());

function openViewer(photo: { width: number; height: number; variants: ImageVariant[] }) {
  const original = { x: photo.width, y: photo.height };
  const stage = stageForImage(original, stages.maxStage());
  const shown = fitImage(original, stage);
  const variant = pickVariant(photo.variants, shown, window.devicePixelRatio, true);
  frame.style.width = stage.x + 'px';
  frame.style.height = stage.y + 'px';
  img.width = shown.x;
  img.height = shown.y;
  img.src = variant!.src;
}
```

Đặt `width`, `height` cho thẻ ảnh trước khi đổi `src` để khung không nhảy khi ảnh tải xong. Hợp với mọi trình xem ảnh, lightbox, trang chi tiết sản phẩm có ảnh phóng to.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { StageCache, fitImage, fitImageForMaxStage, pickVariant, stageForImage } from './photoFit';

const variants = [
  { width: 2048, height: 1536, src: 'a' },
  { width: 960, height: 720, src: 'b' },
  { width: 480, height: 360, src: 'c' },
];

describe('photoFit', () => {
  it('khung cho một ảnh giữ đúng tỉ lệ', () => {
    expect(stageForImage({ x: 2000, y: 1000 }, { x: 1000, y: 800 })).toEqual({ x: 1000, y: 500 });
    expect(stageForImage({ x: 400, y: 300 }, { x: 1000, y: 800 })).toEqual({ x: 400, y: 300 });
  });

  it('thu ảnh lớn, không phóng ảnh nhỏ', () => {
    expect(fitImage({ x: 3000, y: 1000 }, { x: 1000, y: 800 })).toEqual({ x: 1000, y: 333 });
    expect(fitImage({ x: 400, y: 300 }, { x: 1000, y: 800 })).toEqual({ x: 400, y: 300 });
    expect(fitImageForMaxStage({ x: 4000, y: 3000 }, { x: 1280, y: 888 })).toEqual({ x: 1067, y: 800 });
  });

  it('bản nhỏ nhất vẫn đủ, nhân theo DPR', () => {
    expect(pickVariant(variants, { x: 900, y: 675 })!.src).toBe('b');
    expect(pickVariant(variants, { x: 900, y: 675 }, 2)!.src).toBe('a');
    expect(pickVariant(variants, { x: 3000, y: 2000 })!.src).toBe('a');
  });

  it('"hoặc" chọn nhầm bản thiếu một chiều, "và" thì không', () => {
    const odd = [
      { width: 1200, height: 900, src: 'ngang' },
      { width: 800, height: 800, src: 'vuông' },
    ];
    expect(pickVariant(odd, { x: 1000, y: 700 })!.src).toBe('vuông');
    expect(pickVariant(odd, { x: 1000, y: 700 }, 1, true)!.src).toBe('ngang');
  });

  it('hai loại sân khấu có bộ nhớ riêng', () => {
    const c = new StageCache(() => ({ x: 1280, y: 800 }));
    expect(c.maxStageWithoutPadding()).toEqual({ x: 1280, y: 800 });
    expect(c.maxStage()).toEqual({ x: 1220, y: 760 });
  });
});
```

:::

## So với thư viện và chuẩn web

- **`srcset` và `sizes`.** Chuẩn của HTML cho việc chọn bản ảnh theo bề rộng và mật độ điểm ảnh; nên dùng trước khi tự viết.
- **`<picture>` với `media`.** Chọn bản ảnh khác hẳn nhau theo điều kiện (ví dụ bản cắt khác cho màn hình dọc), thứ mà điều kiện "đủ rộng hoặc đủ cao" không phân biệt.
- **PhotoSwipe, lightGallery.** Các thư viện lightbox tự tính khung vừa màn hình và có tuỳ chọn không phóng to ảnh nhỏ; PhotoSwipe nhận sẵn kích thước ảnh để dựng khung trước khi ảnh tải.
- **CDN ảnh (Cloudinary, imgix).** Sinh bản ảnh theo kích thước yêu cầu, nên "chọn trong danh sách" thành "xin đúng cỡ cần"; vẫn phải tính cỡ cần như ở đây.
- Trong series: [#80 DPR vào cookie cho ảnh @2x](/blogs/facebook-dpr-cookie-secret-redaction), [#34 crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop), [#17 chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout), [#206 chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split).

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
- **#211 Khung xem ảnh vừa màn hình** (bài này)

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




