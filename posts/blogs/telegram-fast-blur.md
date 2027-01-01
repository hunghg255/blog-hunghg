---
title: 'Học từ Telegram #69: Làm mờ ảnh bằng số nguyên, bán kính nào cũng một giá'
description: 'Làm mờ kiểu thẳng tốn công gấp đôi khi bán kính gấp đôi. Telegram iOS cộng một điểm, bớt một điểm, cộng cả ba kênh màu trong một phép cộng 64 bit, và chọn bán kính sao cho phép chia thành phép dịch bit.'
date: '2027-01-01T14:20'
series: telegram
seriesOrder: 69
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-fast-blur.png
tags: ['telegram', 'performance', 'canvas', 'algorithm', 'images']
---

Ảnh xem trước của Telegram chỉ vài chục điểm ảnh mỗi cạnh. Kéo to ra thì vỡ hạt, nên nó được làm mờ trước khi hiện. [Bài 11](/blogs/telegram-tiny-thumbnails) nói về ảnh đó và chỉ nhắc tới việc làm mờ. Bài này nói về chính việc làm mờ, vì nó phải chạy cho **mọi** ảnh trong lúc người dùng đang cuộn.

Cách trong sách: với mỗi điểm ảnh, lấy trung bình của các điểm quanh nó trong bán kính `r`. Bán kính 24 nghĩa là cộng 49 số cho mỗi kênh của mỗi điểm. Trên ảnh 640×480 tôi đo được 278 ms, đủ để mất 16 khung hình. Cũng ảnh đó, bản viết ở cuối bài mất khoảng 6 ms, và bán kính 64 cũng chừng ấy.

> [!TIP]
> **Tóm tắt**
> - Hai điểm cạnh nhau có cửa sổ gần như trùng nhau. Giữ tổng, **cộng điểm mới vào, trừ điểm cũ ra**: chi phí không còn phụ thuộc bán kính.
> - Làm ngang rồi làm dọc, thay vì cộng cả ô vuông.
> - Một số nguyên rộng chứa được vài kênh màu. Chừa đủ bit trống giữa các kênh thì **một phép cộng làm việc của nhiều phép**.
> - Phép chia cho kích thước cửa sổ là phần đắt còn lại. Thay nó bằng dịch bit hoặc tra bảng.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-fast-blur" title="Demo tg-fast-blur" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-fast-blur" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFastBlur.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFastBlur.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo bán kính qua lại: ảnh được tính lại toàn bộ ở mỗi nấc, trên luồng chính. Bấm **Đo ba cách** để so ở bán kính 4 và 60. Thanh của cách trong sách dài ra theo bán kính, hai thanh kia đứng yên.

## Telegram làm thế nào?

### iOS: ba kênh trong một số 64 bit

[get_colors](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/FastBlur/Sources/FastBlur.m#L5-L7) mở đầu file bằng đúng ba dòng:

```objectivec
static inline uint64_t get_colors (const uint8_t *p) {
    return p[0] + (p[1] << 16) + ((uint64_t)p[2] << 32);
}
```

Ba kênh 8 bit nằm trong ba ngăn 16 bit. Từ đó trở đi, cộng hai điểm ảnh là **một** phép cộng. Tám bit trống trên đầu mỗi kênh là chỗ cho tổng lớn lên mà không tràn sang kênh bên cạnh.

Cửa sổ của nó không phải hình hộp mà là hình tam giác: điểm ở giữa nặng nhất, ra mép nhẹ dần. Với bán kính 3, trọng số là 1, 2, 3, 4, 3, 2, 1. Nghe như phải nhân, nhưng [macro update](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/FastBlur/Sources/FastBlur.m#L43-L51) chỉ cộng trừ:

```objectivec
rgballsum += get_colors (&pix[yw + (start) * 4]) -   \
2 * get_colors (&pix[yw + (middle) * 4]) +  \
get_colors (&pix[yw + (end) * 4]);      \
rgbsum += rgballsum;
```

Một tổng chạy theo một tổng khác. `rgballsum` là độ dốc, `rgbsum` là kết quả. Đó là cách làm mờ hai lần hình hộp trong một lượt đi.

### Bán kính được chọn vì phép chia

Trong file chỉ có hai bán kính, và chúng không ngẫu nhiên. Tổng trọng số của tam giác bán kính `r` là `(r + 1)²`:

| hàm | bán kính | tổng trọng số | phép chia |
| --- | --- | --- | --- |
| [imageFastBlur](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/FastBlur/Sources/FastBlur.m#L9-L44) | 3 | 16 | `>> 4` |
| [telegramFastBlurMore](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/FastBlur/Sources/FastBlur.m#L106-L141) | 7 | 64 | `>> 6` |

Chọn 3 và 7 thì phép chia biến thành dịch bit, làm một lần cho cả ba kênh: `(rgbsum >> 4) & 0x00FF00FF00FF00FF`. Phần bit rơi từ kênh trên xuống kênh dưới bị mặt nạ xoá đi. Android có [cùng mẹo đó trong image.cpp](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/jni/image.cpp#L21-L30).

### Web A: tra bảng thay cho chia

[fastBlur.js](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/fastBlur.js#L42-L46) của Web A là bản "Superfast Blur" của Mario Klingemann, giấy phép MIT, từ 2011. Nó làm mờ hình hộp và cho chọn bán kính, nên không dùng được mẹo luỹ thừa của 2. Thay vào đó là hai bảng `mul_table` và `shg_table`: chia cho 9 thành nhân với một số rồi dịch phải.

Nó chỉ là đường lui. [useCanvasBlur](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useCanvasBlur.ts#L48-L56) dùng `ctx.filter = 'blur(2px)'` khi trình duyệt có, và chỉ tự làm khi không. Vậy việc đầu tiên nên làm là hỏi trình duyệt.

## Cơ chế bên dưới

Cửa sổ trượt giải quyết bán kính. Gộp kênh giải quyết hằng số. Đây là số đo trên ảnh 640×480, Node 22, máy ảo Linux Xeon 2,1 GHz:

| bán kính | cách trong sách | cửa sổ trượt | trượt và gộp kênh |
| --- | --- | --- | --- |
| 2 | 40 ms | 7,8 ms | 3,9 ms |
| 8 | 122 ms | 7,5 ms | 3,9 ms |
| 24 | 278 ms | 6,2 ms | 6,4 ms |
| 64 | 740 ms | 8,5 ms | 5,3 ms |
| 127 | 1.183 ms | 8,2 ms | 6,2 ms |

Cột đầu tăng theo bán kính, hai cột sau thì không. Còn gộp kênh được lợi **gấp đôi ở bán kính nhỏ và gần như không gì ở bán kính lớn**. Dòng 24 còn thua một chút, trong khoảng nhiễu của phép đo. Cửa sổ trượt là phần đáng giá, gộp kênh là phần thưởng.

Lượt dọc là nơi dễ chậm: đi xuống một cột nghĩa là mỗi bước nhảy qua cả một hàng bộ nhớ, và bộ nhớ đệm của CPU không giúp được. Gộp kênh đỡ ở đúng chỗ này, vì mỗi điểm chỉ phải đọc một lần thay vì bốn.

## Viết lại

```ts title=src/lib/tgFastBlur.ts
/**
 * Hai kênh trong một số 32 bit: | 16 bit: B | 16 bit: R |. Tổng của một kênh không bao giờ tràn sang kênh kia,
 * nên một phép cộng làm việc của hai, và mỗi điểm ảnh chỉ phải đọc bộ nhớ một lần.
 */
export function packedBlur(data: Pixels, width: number, height: number, radius: number) {
  if (radius > MAX_PACKED_RADIUS) throw new RangeError(`radius tối đa ${MAX_PACKED_RADIUS}`);
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const temp = new Uint32Array(pixels.length);
  const size = radius * 2 + 1;
  // tra bảng thay cho phép chia: tổng nào ra trung bình nào
  const average = new Uint8Array(size * 255 + 1);
  for (let sum = 0; sum < average.length; sum++) average[sum] = (sum + radius) / size;

  const pass = (source: Uint32Array, target: Uint32Array, lines: number, length: number, lineStep: number, step: number) => {
    const last = (length - 1) * step;
    for (let line = 0; line < lines; line++) {
      const start = line * lineStep;
      let even = 0; // kênh 0 và 2
      let odd = 0; // kênh 1 và 3
      for (let k = -radius; k <= radius; k++) {
        const pixel = source[start + Math.min(last, Math.max(0, k * step))];
        even += pixel & 0x00ff00ff;
        odd += (pixel >>> 8) & 0x00ff00ff;
      }
      for (let i = 0; i < length; i++) {
        target[start + i * step] =
          average[even & 0xffff] | (average[odd & 0xffff] << 8) | (average[even >>> 16] << 16) | (average[odd >>> 16] << 24);
        const enter = source[start + Math.min(last, (i + radius + 1) * step)];
        const leave = source[start + Math.max(0, (i - radius) * step)];
        even = (even + (enter & 0x00ff00ff) - (leave & 0x00ff00ff)) >>> 0;
        odd = (odd + ((enter >>> 8) & 0x00ff00ff) - ((leave >>> 8) & 0x00ff00ff)) >>> 0;
      }
    }
  };
  pass(pixels, temp, height, width, width, 1);
  pass(temp, pixels, width, height, 1, width);
}
```

::: spoiler Xem toàn bộ src/lib/tgFastBlur.ts

```ts title=src/lib/tgFastBlur.ts
/**
 * Làm mờ mà chi phí không phụ thuộc bán kính. Cửa sổ trượt: thêm một điểm ảnh, bớt một điểm ảnh.
 * Bản "packed" cộng hai kênh màu bằng một phép cộng, theo mẹo trong FastBlur của Telegram iOS. Viết lại từ đầu.
 */
type Pixels = Uint8ClampedArray;

/** Cách trong sách: mỗi điểm ảnh cộng lại cả cửa sổ 2r + 1. Để so sánh. */
export function slowBlur(data: Pixels, width: number, height: number, radius: number) {
  const size = radius * 2 + 1;
  const pass = (source: Pixels, target: Pixels, lines: number, length: number, lineStep: number, step: number) => {
    for (let line = 0; line < lines; line++) {
      for (let i = 0; i < length; i++) {
        for (let channel = 0; channel < 4; channel++) {
          let sum = 0;
          for (let k = -radius; k <= radius; k++) {
            const at = Math.min(length - 1, Math.max(0, i + k));
            sum += source[line * lineStep + at * step + channel];
          }
          target[line * lineStep + i * step + channel] = sum / size;
        }
      }
    }
  };
  const temp = new Uint8ClampedArray(data.length);
  pass(data, temp, height, width, width * 4, 4);
  pass(temp, data, width, height, 4, width * 4);
}

/** Cửa sổ trượt, bốn tổng riêng cho bốn kênh. */
export function slidingBlur(data: Pixels, width: number, height: number, radius: number) {
  const scale = 1 / (radius * 2 + 1);
  const pass = (source: Pixels, target: Pixels, lines: number, length: number, lineStep: number, step: number) => {
    const last = (length - 1) * step;
    for (let line = 0; line < lines; line++) {
      const start = line * lineStep;
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = -radius; k <= radius; k++) {
        const at = start + Math.min(last, Math.max(0, k * step));
        r += source[at];
        g += source[at + 1];
        b += source[at + 2];
        a += source[at + 3];
      }
      for (let i = 0; i < length; i++) {
        const to = start + i * step;
        target[to] = r * scale;
        target[to + 1] = g * scale;
        target[to + 2] = b * scale;
        target[to + 3] = a * scale;
        const enter = start + Math.min(last, (i + radius + 1) * step);
        const leave = start + Math.max(0, (i - radius) * step);
        r += source[enter] - source[leave];
        g += source[enter + 1] - source[leave + 1];
        b += source[enter + 2] - source[leave + 2];
        a += source[enter + 3] - source[leave + 3];
      }
    }
  };
  const temp = new Uint8ClampedArray(data.length);
  pass(data, temp, height, width, width * 4, 4);
  pass(temp, data, width, height, 4, width * 4);
}

export const MAX_PACKED_RADIUS = 127; // (2 · 127 + 1) · 255 = 65.025, vừa lọt 16 bit

/**
 * Hai kênh trong một số 32 bit: | 16 bit: B | 16 bit: R |. Tổng của một kênh không bao giờ tràn sang kênh kia,
 * nên một phép cộng làm việc của hai, và mỗi điểm ảnh chỉ phải đọc bộ nhớ một lần.
 */
export function packedBlur(data: Pixels, width: number, height: number, radius: number) {
  if (radius > MAX_PACKED_RADIUS) throw new RangeError(`radius tối đa ${MAX_PACKED_RADIUS}`);
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const temp = new Uint32Array(pixels.length);
  const size = radius * 2 + 1;
  // tra bảng thay cho phép chia: tổng nào ra trung bình nào
  const average = new Uint8Array(size * 255 + 1);
  for (let sum = 0; sum < average.length; sum++) average[sum] = (sum + radius) / size;

  const pass = (source: Uint32Array, target: Uint32Array, lines: number, length: number, lineStep: number, step: number) => {
    const last = (length - 1) * step;
    for (let line = 0; line < lines; line++) {
      const start = line * lineStep;
      let even = 0; // kênh 0 và 2
      let odd = 0; // kênh 1 và 3
      for (let k = -radius; k <= radius; k++) {
        const pixel = source[start + Math.min(last, Math.max(0, k * step))];
        even += pixel & 0x00ff00ff;
        odd += (pixel >>> 8) & 0x00ff00ff;
      }
      for (let i = 0; i < length; i++) {
        target[start + i * step] =
          average[even & 0xffff] | (average[odd & 0xffff] << 8) | (average[even >>> 16] << 16) | (average[odd >>> 16] << 24);
        const enter = source[start + Math.min(last, (i + radius + 1) * step)];
        const leave = source[start + Math.max(0, (i - radius) * step)];
        even = (even + (enter & 0x00ff00ff) - (leave & 0x00ff00ff)) >>> 0;
        odd = (odd + ((enter >>> 8) & 0x00ff00ff) - ((leave >>> 8) & 0x00ff00ff)) >>> 0;
      }
    }
  };
  pass(pixels, temp, height, width, width, 1);
  pass(temp, pixels, width, height, 1, width);
}
```

:::

## Đi qua code

- **JavaScript không có số nguyên 64 bit nhanh.** `BigInt` có, nhưng mỗi phép cộng tạo một giá trị mới. Nên bản này dùng hai số 32 bit, mỗi số hai kênh: chẵn (R, B) và lẻ (G, A).
- **`>>> 0` sau mỗi phép trừ.** Phép cộng trong JavaScript ra số thực. Thiếu nó thì tổng có thể vượt 32 bit và phép `&` cho kết quả sai.
- **Vì sao tối đa 127.** Mỗi kênh có 16 bit, và `(2 × 127 + 1) × 255 = 65.025` là tổng lớn nhất còn vừa. Bán kính 128 thì tràn sang kênh bên và ảnh có vệt màu lạ. Hàm ném lỗi thay vì vẽ sai.
- **Bảng `average`.** Với bán kính nào cũng chỉ có `size × 255 + 1` tổng có thể xảy ra. Tính sẵn hết rồi tra thì không còn phép chia nào trong vòng lặp.
- **Mép ảnh lặp lại điểm cuối.** Coi ngoài ảnh là màu đen thì viền ảnh tối đi trông thấy.

**Khác bản gốc:** iOS làm mờ hình tam giác với hai bán kính cố định. Bản này làm hình hộp với bán kính tuỳ chọn. Muốn mượt gần như Gauss thì gọi nó hai hoặc ba lần.

## Edge case và cạm bẫy

- **Ảnh có vùng trong suốt.** `ImageData` không nhân sẵn alpha, nên màu của điểm trong suốt (thường là đen) sẽ lem vào mép. Nhân alpha trước khi làm mờ, hoặc chỉ dùng cho ảnh đặc.
- **`getImageData` cũng tốn.** Nếu canvas đang nằm trên GPU thì nó phải chép ngược về. Thêm `{ willReadFrequently: true }` khi tạo context để canvas nằm ở bộ nhớ thường ngay từ đầu.
- **Thứ tự byte.** `Uint32Array` đọc theo thứ tự byte của máy. Bản này đối xử với bốn kênh như nhau nên không quan tâm, nhưng nếu bạn xử lý riêng alpha thì phải để ý.
- **Ảnh xem trước 40×40 thì cách nào cũng xong tức thì.** Đừng tối ưu cái chưa chậm. Lợi chỉ thấy rõ từ vài trăm điểm mỗi cạnh.

## Dùng trong dự án

Thứ tự nên thử: `filter: blur()` của CSS nếu chỉ để nhìn, `ctx.filter` nếu cần ra ảnh, và tự làm khi cần điểm ảnh thật trong worker hoặc khi phải chạy ở nơi không có `ctx.filter`. Khi tự làm, hãy thu nhỏ ảnh trước: làm mờ ảnh bằng một phần tư với bán kính bằng một phần tư gần như không phân biệt được, và số điểm ít đi 16 lần.

Ý tưởng cửa sổ trượt dùng được xa hơn ảnh: trung bình 7 ngày của biểu đồ, số request trong 60 giây gần nhất, độ to trung bình của âm thanh.

## Kiểm thử

Cách chậm là thước đo: nó dễ đúng, nên chỉ cần bắt hai cách nhanh ra cùng kết quả.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFastBlur.test.ts
import { describe, expect, it } from 'vitest';
import { packedBlur, slidingBlur, slowBlur } from './tgFastBlur';

const noise = (width: number, height: number) => Uint8ClampedArray.from({ length: width * height * 4 }, () => Math.random() * 256);

describe('blur', () => {
  it('ba cách ra ba ảnh giống hệt nhau', () => {
    for (const radius of [1, 2, 7, 30, 127]) {
      const source = noise(61, 37);
      const [a, b, c] = [slowBlur, slidingBlur, packedBlur].map((blur) => {
        const copy = source.slice();
        blur(copy, 61, 37, radius);
        return copy;
      });
      expect(b).toEqual(a);
      expect(c).toEqual(a);
    }
  });

  it('ảnh trắng tinh không bị tràn số ở bán kính lớn nhất', () => {
    const white = new Uint8ClampedArray(300 * 4).fill(255);
    packedBlur(white, 300, 1, 127);
    expect(white.every((v) => v === 255)).toBe(true);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`ctx.filter`** chạy trên GPU khi có thể và là lựa chọn đầu. Safari chỉ có nó từ bản 18, nên code cho máy cũ vẫn cần đường lui.
- **StackBlur** cùng tác giả với bản Web A dùng, và dùng trọng số tam giác giống iOS.
- **WebGL hoặc WebGPU** đáng khi phải làm mờ từng khung video. Với một ảnh tĩnh, công dựng shader lớn hơn việc.

## Nguồn

Đọc từ [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- **#69 Làm mờ ảnh, bán kính nào cũng một giá** (bài này)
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
