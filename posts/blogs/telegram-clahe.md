---
title: 'Học từ Telegram #93: Nút làm đẹp ảnh tối, và vì sao nó chia ảnh thành 16 ô'
description: 'Kéo sáng cả ảnh thì đèn đường cháy trắng. Cân bằng sáng cho cả ảnh thì bầu trời đêm nổi hạt. Telegram Android làm riêng cho từng vùng và đặt một cái trần. Viết lại bằng TypeScript, thử ngay trên ảnh của bạn.'
date: '2027-01-02T01:27'
series: telegram
seriesOrder: 93
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-clahe.png
tags: ['telegram', 'image-processing', 'canvas', 'algorithms', 'performance']
---

Ảnh chụp buổi tối: mọi thứ dồn vào khoảng sáng từ 10 tới 40 trên thang 255. Mắt người thấy một mảng đen. Dữ liệu vẫn ở đó, chỉ là chen chúc.

Cách kinh điển là **cân bằng biểu đồ sáng**: đếm xem mỗi mức sáng có bao nhiêu điểm ảnh, rồi rải chúng đều ra cả thang. Nó đúng về toán và trông rất tệ. Một bầu trời đêm gần như phẳng bị kéo giãn hết cỡ, và mỗi hạt nhiễu thành một đốm.

> [!TIP]
> **Tóm tắt**
> - Chia ảnh thành 4 × 4 ô. Mỗi ô có biểu đồ sáng và bảng tra riêng, nên góc tối và góc sáng được xử khác nhau.
> - Cột nào của biểu đồ cao quá **trần** thì cắt, phần dư chia đều. Vùng phẳng không bị kéo quá tay.
> - Mỗi điểm ảnh trộn bảng tra của bốn ô gần nhất. Không thấy đường ranh.
> - Cả ba gộp lại có tên là CLAHE.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-clahe" title="Demo tg-clahe" loading="lazy" style="height: 420px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-clahe" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgClahe.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgClahe.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn một tấm ảnh tối của bạn. Demo mở sẵn ở trần 4 cho dễ thấy. Kéo về 1,25 là mức của Telegram. Kéo **Trần** lên cao để thấy nhiễu nổi lên, đó là lúc nó trở lại thành cách kinh điển.

## Telegram làm thế nào?

Trong trình sửa ảnh của bản Android, thanh *Enhance* đi qua hai nơi.

**CPU tính bảng tra, một lần cho mỗi ảnh.** [calcCDT](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/jni/image.cpp#L522-L613) là một hàm C nhận ảnh đã đổi sang hệ HSV. Nó đếm kênh V (độ sáng) cho 16 ô, rồi cắt trần:

```c
if (hist[…] > clipLimit) {
    clipped += hist[…] - clipLimit;
    hist[…] = clipLimit;
}
```

[Trần là 1,25](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/jni/image.cpp#L525-L529) lần mức trung bình, rất thấp so với thói quen (OpenCV mặc định 40). Nó chọn nhẹ tay: thà ít hiệu quả còn hơn làm hỏng ảnh.

**GPU áp bảng tra, mỗi khung hình.** Mười sáu bảng được đóng thành một ảnh 256 × 16. [Shader](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/FilterShaders.java#L383-L423) đọc bốn ô rồi trộn:

```glsl
float c1_2 = mix(c1, c2, frac.x);
float c3_4 = mix(c3, c4, frac.x);
return mix(c1_2, c3_4, frac.y);
```

Cuối cùng, `mix(texel, hsv, intensity)` trộn với ảnh gốc theo thanh kéo. Nhờ vậy kéo thanh không phải tính lại gì: bảng tra đã xong từ [lần đầu](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/FilterShaders.java#L1590-L1612), và cờ `hsvGenerated` giữ cho nó không chạy lại.

Shader còn tăng độ đậm màu thêm 20% và độ sáng thêm 10%. Không có trong sách nào cả, chỉ là người ta thích thế.

## Cơ chế bên dưới

Bảng tra của một ô là biểu đồ cộng dồn. Mức sáng nào đông điểm ảnh thì đường cộng dồn dốc ở đó, và dốc nghĩa là **giãn ra**.

Cắt trần chính là giới hạn độ dốc. Trần 1,25 nghĩa là không mức nào được giãn quá 1,25 lần cộng thêm phần chia đều. Đó là toàn bộ sự khác nhau giữa "rõ hơn" và "nổi hạt".

Thời gian của bản JavaScript trong Node 22.24, máy ảo Xeon 2,1 GHz:

| ảnh | một bảng cho cả ảnh | 16 ô có trần |
| --- | --- | --- |
| 640 × 480 | 3,6 ms | 7,4 ms |
| 1.920 × 1.080 | 23 ms | 51 ms |

Đủ cho một nút bấm, không đủ cho thanh kéo mượt ở cỡ lớn. Đó là lý do Telegram để GPU làm nửa sau. Trên web cũng vậy: tính 16 bảng bằng JavaScript, đưa lên làm một texture, phần còn lại là shader.

## Viết lại

```ts title=src/lib/tgClahe.ts
/** Mỗi ô một bảng tra 256 mức: sáng cũ thành sáng mới. */
export function buildTables(value: Uint8Array, width: number, height: number, clip = CLIP) {
  const tables = new Float32Array(TILES * TILES * BINS);
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const [x0, x1] = [Math.floor((tx * width) / TILES), Math.floor(((tx + 1) * width) / TILES)];
      const [y0, y1] = [Math.floor((ty * height) / TILES), Math.floor(((ty + 1) * height) / TILES)];
      const area = (x1 - x0) * (y1 - y0);
      const histogram = new Uint32Array(BINS);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) histogram[value[y * width + x]]++;

      // phần vượt trần được chia đều: vùng phẳng như trời đêm không bị kéo thành nhiễu hạt
      const limit = Math.max(1, Math.floor((clip * area) / BINS));
      let spare = 0;
      for (let i = 0; i < BINS; i++) {
        if (histogram[i] <= limit) continue;
        spare += histogram[i] - limit;
        histogram[i] = limit;
      }
      const table = tables.subarray((ty * TILES + tx) * BINS);
      let sum = 0;
      for (let i = 0; i < BINS; i++) {
        sum += histogram[i] + spare / BINS;
        table[i] = (sum / area) * 255;
      }
    }
  }
  return tables;
}

/** `amount` từ 0 tới 1. Sửa thẳng vào `pixels` (RGBA). */
export function enhance(pixels: Uint8ClampedArray, width: number, height: number, amount = 1, clip = CLIP) {
  const value = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < value.length; i++, p += 4) value[i] = Math.max(pixels[p], pixels[p + 1], pixels[p + 2]);
  const tables = buildTables(value, width, height, clip);

  for (let y = 0; y < height; y++) {
    // toạ độ tính từ tâm ô: giữa hai tâm thì trộn hai bảng, nên không thấy đường ranh
    const gy = Math.max(0, Math.min(TILES - 1, ((y + 0.5) * TILES) / height - 0.5));
    const top = Math.min(TILES - 2, Math.floor(gy));
    const fy = gy - top;
    for (let x = 0; x < width; x++) {
      const gx = Math.max(0, Math.min(TILES - 1, ((x + 0.5) * TILES) / width - 0.5));
      const left = Math.min(TILES - 2, Math.floor(gx));
      const fx = gx - left;
      const old = value[y * width + x];
      if (!old) continue;
      const a = (top * TILES + left) * BINS + old;
      const b = a + TILES * BINS;
      const next = (tables[a] * (1 - fx) + tables[a + BINS] * fx) * (1 - fy) + (tables[b] * (1 - fx) + tables[b + BINS] * fx) * fy;
      // nhân cả ba kênh với cùng một số: sáng lên mà không đổi màu
      const gain = 1 + (next / old - 1) * amount;
      const p = (y * width + x) * 4;
      pixels[p] *= gain;
      pixels[p + 1] *= gain;
      pixels[p + 2] *= gain;
    }
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgClahe.ts

```ts title=src/lib/tgClahe.ts
/**
 * Làm rõ ảnh tối bằng cân bằng sáng theo từng vùng, có chặn độ tương phản (CLAHE).
 * Theo ý tưởng calcCDT và enhanceFragmentShaderCode của Telegram Android. Viết lại từ đầu, chạy trên CPU.
 */
const TILES = 4;
const BINS = 256;
const CLIP = 1.25;

/** Mỗi ô một bảng tra 256 mức: sáng cũ thành sáng mới. */
export function buildTables(value: Uint8Array, width: number, height: number, clip = CLIP) {
  const tables = new Float32Array(TILES * TILES * BINS);
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const [x0, x1] = [Math.floor((tx * width) / TILES), Math.floor(((tx + 1) * width) / TILES)];
      const [y0, y1] = [Math.floor((ty * height) / TILES), Math.floor(((ty + 1) * height) / TILES)];
      const area = (x1 - x0) * (y1 - y0);
      const histogram = new Uint32Array(BINS);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) histogram[value[y * width + x]]++;

      // phần vượt trần được chia đều: vùng phẳng như trời đêm không bị kéo thành nhiễu hạt
      const limit = Math.max(1, Math.floor((clip * area) / BINS));
      let spare = 0;
      for (let i = 0; i < BINS; i++) {
        if (histogram[i] <= limit) continue;
        spare += histogram[i] - limit;
        histogram[i] = limit;
      }
      const table = tables.subarray((ty * TILES + tx) * BINS);
      let sum = 0;
      for (let i = 0; i < BINS; i++) {
        sum += histogram[i] + spare / BINS;
        table[i] = (sum / area) * 255;
      }
    }
  }
  return tables;
}

/** `amount` từ 0 tới 1. Sửa thẳng vào `pixels` (RGBA). */
export function enhance(pixels: Uint8ClampedArray, width: number, height: number, amount = 1, clip = CLIP) {
  const value = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < value.length; i++, p += 4) value[i] = Math.max(pixels[p], pixels[p + 1], pixels[p + 2]);
  const tables = buildTables(value, width, height, clip);

  for (let y = 0; y < height; y++) {
    // toạ độ tính từ tâm ô: giữa hai tâm thì trộn hai bảng, nên không thấy đường ranh
    const gy = Math.max(0, Math.min(TILES - 1, ((y + 0.5) * TILES) / height - 0.5));
    const top = Math.min(TILES - 2, Math.floor(gy));
    const fy = gy - top;
    for (let x = 0; x < width; x++) {
      const gx = Math.max(0, Math.min(TILES - 1, ((x + 0.5) * TILES) / width - 0.5));
      const left = Math.min(TILES - 2, Math.floor(gx));
      const fx = gx - left;
      const old = value[y * width + x];
      if (!old) continue;
      const a = (top * TILES + left) * BINS + old;
      const b = a + TILES * BINS;
      const next = (tables[a] * (1 - fx) + tables[a + BINS] * fx) * (1 - fy) + (tables[b] * (1 - fx) + tables[b + BINS] * fx) * fy;
      // nhân cả ba kênh với cùng một số: sáng lên mà không đổi màu
      const gain = 1 + (next / old - 1) * amount;
      const p = (y * width + x) * 4;
      pixels[p] *= gain;
      pixels[p + 1] *= gain;
      pixels[p + 2] *= gain;
    }
  }
}

/** Cân bằng cả ảnh bằng một bảng, không chặn. Để so sánh. */
export function equalizeWhole(pixels: Uint8ClampedArray) {
  const histogram = new Uint32Array(BINS);
  for (let p = 0; p < pixels.length; p += 4) histogram[Math.max(pixels[p], pixels[p + 1], pixels[p + 2])]++;
  const table = new Float32Array(BINS);
  let sum = 0;
  for (let i = 0; i < BINS; i++) table[i] = ((sum += histogram[i]) / (pixels.length / 4)) * 255;
  for (let p = 0; p < pixels.length; p += 4) {
    const old = Math.max(pixels[p], pixels[p + 1], pixels[p + 2]);
    if (!old) continue;
    for (let c = 0; c < 3; c++) pixels[p + c] *= table[old] / old;
  }
}
```

:::

## Đi qua code

- **Độ sáng là kênh lớn nhất** trong ba kênh, đúng bằng V của HSV, và không cần đổi hệ màu.
- **Nhân cả ba kênh với cùng một số** thì sắc độ và độ đậm giữ nguyên. Áp bảng tra riêng cho từng kênh sẽ làm lệch màu, một lỗi hay gặp.
- **Toạ độ tính từ tâm ô.** Điểm nằm đúng tâm chỉ dùng một bảng. Điểm ở rìa ảnh không có ô bên kia thì kẹp lại.
- **`Uint8ClampedArray` tự kẹp** ở 255, khỏi viết `Math.min`.
- **Bỏ qua điểm đen tuyệt đối.** Không có gì để nhân, và chia cho 0 cũng không hay.

**Khác bản gốc:** Telegram co lại bảng theo giá trị đầu và cuối của mỗi ô, rồi tăng màu và sáng như đã nói. Bản này dừng ở CLAHE thuần để bạn thấy đúng phần việc của nó.

## Edge case và cạm bẫy

- **Da mặt** rất nhạy. Hai nửa khuôn mặt rơi vào hai ô khác nhau có thể sáng lệch. Trộn bốn ô làm dịu, không xoá hẳn.
- **Ảnh vốn đã đẹp** sẽ xấu đi một chút. Đừng tự áp. Để người dùng kéo.
- **Ảnh có nền trong suốt.** Điểm trong suốt vẫn bị đếm vào biểu đồ. Bỏ những điểm có alpha bằng 0.
- **Màu P3.** `getImageData` mặc định trả về sRGB, và ảnh từ iPhone mất phần màu rực. Truyền `{ colorSpace: 'display-p3' }` khi cần.

## Dùng trong dự án

Ảnh tài liệu chụp bằng điện thoại trước khi nhận chữ, ảnh sản phẩm người bán tự chụp, ảnh y khoa, khung hình camera ban đêm. Với ảnh tài liệu, tăng số ô lên 8 × 8 và trần lên 2 tới 3.

Chạy trong worker với `OffscreenCanvas` thì 51 ms kia không làm khựng trang.

## Kiểm thử

Bảng tra phải không bao giờ giảm (giảm là đảo sáng tối) và kết thúc ở 255. Mức 0 thì ảnh không đổi một byte nào.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgClahe.test.ts
import { expect, it } from 'vitest';
import { buildTables, enhance } from './tgClahe';

it('bảng tra luôn tăng và kết thúc ở 255', () => {
  const value = Uint8Array.from({ length: 64 * 64 }, (_, i) => (i * 7919) % 60);
  const tables = buildTables(value, 64, 64);
  for (let tile = 0; tile < 16; tile++) {
    const table = tables.subarray(tile * 256, tile * 256 + 256);
    for (let i = 1; i < 256; i++) expect(table[i] >= table[i - 1]).toBe(true);
    expect(Math.round(table[255])).toBe(255);
  }
});

it('ảnh tối sáng lên, amount = 0 thì không đổi gì', () => {
  const make = () => Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 10 + ((i >> 2) % 64) / 2));
  const sum = (pixels: Uint8ClampedArray) => pixels.reduce((a, b) => a + b, 0);
  const [before, same, after] = [make(), make(), make()];
  enhance(same, 64, 64, 0);
  enhance(after, 64, 64, 1);
  expect(sum(same)).toBe(sum(before));
  expect(sum(before)).toBeLessThan(sum(after));
});
```

:::

## So với thư viện và chuẩn web

- **OpenCV.js** có `createCLAHE`, kèm file WASM cỡ nhiều MB.
- **CSS `filter: brightness() contrast()`** là một phép nhân cho cả ảnh. Nhanh, và không cứu được ảnh có cả vùng tối lẫn vùng sáng.
- **[Bài 69](/blogs/telegram-fast-blur)** là một bộ lọc ảnh khác của Telegram, cũng tính trên số nguyên.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- **#93 Làm rõ ảnh tối theo 16 ô** (bài này)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
