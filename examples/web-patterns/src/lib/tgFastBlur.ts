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
