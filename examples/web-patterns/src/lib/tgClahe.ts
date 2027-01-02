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
