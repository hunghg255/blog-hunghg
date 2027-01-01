/**
 * Cache khung hình của sticker động: lưu phần khác so với khung trước, đã làm tròn, rồi nén cả dãy.
 * Theo ý tưởng DCTAnimationCacheImpl của Telegram iOS, bỏ phần DCT. Viết lại từ đầu, định dạng riêng.
 */
export interface Options {
  /** làm tròn phần chênh lệch về bội số của step (từ 2 trở lên, để vừa int8): lớn thì nhỏ file, sai tối đa step / 2 */
  step: number;
  /** true: so với khung mà máy đọc sẽ dựng được. false: so với khung gốc, sai số dồn dần. */
  closedLoop: boolean;
}

/** Trả một mảng int8 cho cả dãy khung, chưa nén. */
export function encodeDeltas(frames: Uint8ClampedArray[], { step, closedLoop }: Options) {
  const size = frames[0].length;
  const out = new Int8Array(size * frames.length);
  const previous = new Int16Array(size); // bắt đầu từ khung đen trong suốt
  frames.forEach((frame, f) => {
    for (let i = 0; i < size; i++) {
      const level = Math.max(-128, Math.min(127, Math.round((frame[i] - previous[i]) / step)));
      out[f * size + i] = level;
      previous[i] = closedLoop ? clamp(previous[i] + level * step) : frame[i];
    }
  });
  return out;
}

const clamp = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : value);

/** Dựng lại lần lượt từng khung trên cùng một vùng nhớ. */
export class DeltaPlayer {
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  private levels: Int8Array;
  private step: number;
  private index = 0;
  readonly count: number;

  constructor(levels: Int8Array, frameSize: number, step: number) {
    this.levels = levels;
    this.step = step;
    this.count = levels.length / frameSize;
    this.pixels = new Uint8ClampedArray(frameSize);
  }

  rewind() {
    this.index = 0;
  }

  /** Tiến một khung. Hết dãy thì quay về đầu. */
  next() {
    const { pixels, levels, step } = this;
    if (this.index === this.count) this.index = 0;
    if (this.index === 0) pixels.fill(0);
    const base = this.index++ * pixels.length;
    // phần lớn là 0 (không đổi): bỏ qua cho nhanh
    for (let i = 0; i < pixels.length; i++) {
      const level = levels[base + i];
      if (level !== 0) pixels[i] += level * step;
    }
    return pixels;
  }
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
export const deflate = (bytes: Uint8Array<ArrayBuffer>) => pipe(bytes, new CompressionStream('deflate-raw'));
export const inflate = (bytes: Uint8Array<ArrayBuffer>) => pipe(bytes, new DecompressionStream('deflate-raw'));

/** Sai lệch lớn nhất trên một kênh giữa hai khung. */
export function maxError(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  return worst;
}
