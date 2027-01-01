/**
 * Lớn nhất và nhỏ nhất trong một khoảng bất kỳ của mảng, O(log n) mỗi lần hỏi. Theo ý tưởng SegmentTree mà
 * Telegram Android dùng cho biểu đồ thống kê kênh. Viết lại từ đầu: không đệ quy, không object cho từng nút.
 *
 * Mảng dài 2n: lá i nằm ở n + i, nút k là cha của 2k và 2k + 1.
 */
export class RangeTree {
  private max: Float64Array;
  private min: Float64Array;
  private n: number;

  constructor(values: ArrayLike<number>) {
    const n = (this.n = values.length);
    this.max = new Float64Array(2 * n);
    this.min = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) this.max[n + i] = this.min[n + i] = values[i];
    for (let k = n - 1; k > 0; k--) this.pull(k);
  }

  private pull(k: number) {
    this.max[k] = Math.max(this.max[2 * k], this.max[2 * k + 1]);
    this.min[k] = Math.min(this.min[2 * k], this.min[2 * k + 1]);
  }

  /** Khoảng [from, to), đóng đầu mở cuối. Khoảng rỗng trả [Infinity, -Infinity]. */
  range(from: number, to: number): [min: number, max: number] {
    let low = Infinity;
    let high = -Infinity;
    let left = Math.max(0, from) + this.n;
    let right = Math.min(this.n, to) + this.n;
    for (; left < right; left >>= 1, right >>= 1) {
      // mép trái là con phải: cha của nó thò ra ngoài khoảng, nên lấy riêng nó rồi bước sang
      if (left & 1) {
        low = Math.min(low, this.min[left]);
        high = Math.max(high, this.max[left++]);
      }
      if (right & 1) {
        low = Math.min(low, this.min[--right]);
        high = Math.max(high, this.max[right]);
      }
    }
    return [low, high];
  }

  /** Thêm điểm mới vào chỗ có sẵn (biểu đồ realtime): chỉ sửa các nút cha. */
  update(index: number, value: number) {
    let k = index + this.n;
    this.max[k] = this.min[k] = value;
    for (k >>= 1; k > 0; k >>= 1) this.pull(k);
  }

  /** Gộp mọi điểm rơi vào cùng một cột điểm ảnh thành một vạch min..max. */
  columns(from: number, to: number, width: number) {
    const out = new Float64Array(width * 2);
    for (let x = 0; x < width; x++) {
      const start = from + Math.floor(((to - from) * x) / width);
      const end = Math.max(start + 1, from + Math.floor(((to - from) * (x + 1)) / width));
      const [low, high] = this.range(start, end);
      out[x * 2] = low;
      out[x * 2 + 1] = high;
    }
    return out;
  }
}

export function scanRange(values: ArrayLike<number>, from: number, to: number): [min: number, max: number] {
  let low = Infinity;
  let high = -Infinity;
  for (let i = from; i < to; i++) {
    const v = values[i];
    if (v < low) low = v;
    if (v > high) high = v;
  }
  return [low, high];
}
