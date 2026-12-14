/**
 * Biến một giá trị bất kỳ (thường là props) thành chuỗi để làm khoá cache.
 *
 * - `undefined`, `null`, `NaN`, `Infinity`, `-Infinity` có chuỗi canh gác riêng, có tiền tố khó trùng.
 * - Chuỗi, số, boolean dùng `toString()`. Bản gốc để `"1"` và `1`, `"true"` và `true` cho cùng khoá; ở đây thêm
 *   tiền tố kiểu (`legacy: true` giữ cách gốc).
 * - Mảng (tới độ sâu `arrayDepth`, mặc định 1) thành JSON của khoá từng phần tử, nên `[1, 'a']` tạo hai lần vẫn
 *   cùng khoá. Object khác và mảng sâu hơn nhận một số thứ tự theo danh tính: cùng object thì cùng khoá, hai
 *   object giống hệt nhau vẫn khác khoá.
 * - Khoá của object và mảng được nhớ theo danh tính trong một LRU (mặc định 1000, như bản gốc), nên sửa mảng tại
 *   chỗ sau lần đầu không đổi khoá. `store: 'weak'` dùng WeakMap: không giữ object sống, không cần giới hạn.
 * - Symbol được đánh số theo danh tính như object, vì hai symbol cùng mô tả có cùng `String(v)`.
 * - `case NaN` trong `switch` của bản gốc không bao giờ khớp (`NaN !== NaN`), nên NaN thành chuỗi "NaN". Ở đây
 *   dùng `Number.isNaN`.
 *
 * Ý tưởng từ makeStringifier của Facebook. Đây là bản viết lại.
 */

const PREFIX = '⁣k7Qp';

export interface StringifierOptions {
  capacity?: number;
  arrayDepth?: number;
  store?: 'lru' | 'weak';
  legacy?: boolean;
}

class Lru<K, V> {
  private m = new Map<K, V>();
  private cap: number;
  constructor(cap: number) {
    this.cap = cap;
  }
  get(k: K) {
    const v = this.m.get(k);
    if (v !== undefined) {
      this.m.delete(k);
      this.m.set(k, v);
    }
    return v;
  }
  set(k: K, v: V) {
    this.m.delete(k);
    this.m.set(k, v);
    if (this.m.size > this.cap) this.m.delete(this.m.keys().next().value as K);
  }
  get size() {
    return this.m.size;
  }
}

export function makeStringifier<P>(hash: (p: P) => unknown = (p) => p, o: StringifierOptions = {}) {
  let next = 6;
  const cap = o.capacity ?? 1000;
  const cache: { get(k: object): string | undefined; set(k: object, v: string): void } =
    o.store === 'weak' ? new WeakMap<object, string>() : new Lru<object, string>(cap);

  // Symbol không làm khoá WeakMap được trong mọi trường hợp, nên giữ riêng theo danh tính
  const symbols = new Map<symbol, string>();

  function key(v: unknown, depth: number): string {
    if (v === undefined) return PREFIX + '-1';
    if (v === null) return PREFIX + '-2';
    if (typeof v === 'number') {
      if (!o.legacy && Number.isNaN(v)) return PREFIX + '-3';
      if (v === Infinity) return PREFIX + '-4';
      if (v === -Infinity) return PREFIX + '-5';
    }
    switch (typeof v) {
      case 'boolean':
      case 'string':
      case 'number':
        return o.legacy ? String(v) : (typeof v).charAt(0) + ':' + String(v);
      case 'object':
      case 'function': {
        const obj = v as object;
        let k = cache.get(obj);
        if (k == null) {
          if (depth > 0 && Array.isArray(obj)) k = JSON.stringify(obj.map((x) => key(x, depth - 1)));
          if (k == null) k = PREFIX + '-' + next++;
          cache.set(obj, k);
        }
        return k;
      }
      case 'symbol': {
        let k = symbols.get(v as symbol);
        if (k == null) symbols.set(v as symbol, (k = PREFIX + '-' + next++));
        return k;
      }
      default:
        return PREFIX + '-' + typeof v + ':' + String(v);
    }
  }

  return (props: P) => key(hash(props), o.arrayDepth ?? 1);
}
