/**
 * Sắp xếp tự nhiên ("Ad 2" đứng trước "Ad 10"), viết lại từ naturalComparator của Facebook
 * (Ads Manager dùng để sắp tên chiến dịch, nhóm quảng cáo).
 *
 * Cách làm của bản gốc:
 *   - Cắt chuỗi thành các đoạn liền nhau toàn chữ số hoặc toàn không phải chữ số.
 *     "Ad 10 v2" → ["Ad ", "10", " v", "2"]
 *   - So từng cặp đoạn: cả hai là số thì so parseInt, còn lại so localeCompare.
 *   - Bọc trong memoizeWithArgs với khoá '"a"."b"'.
 *
 * Vấn đề của bản gốc, đã sửa ở đây:
 *   - Bộ nhớ đệm không bao giờ xoá: sắp n tên tạo khoảng n·log n cặp mới, phiên dài thì phình mãi.
 *   - Khoá ghép bằng chuỗi có thể trùng: a='x"."y', b='z' và a='x', b='y"."z' cùng khoá.
 *   - parseInt mất chính xác với dãy số dài hơn 15–16 chữ số (mã đơn hàng, ID).
 *   - "007" và "7" bằng nhau, "" bị coi như "không có" và luôn xuống cuối.
 */

export type Chunk = { digits: boolean; text: string };

const isDigit = (c: number) => c >= 48 && c <= 57;

export function chunkify(s: string): Chunk[] {
  const out: Chunk[] = [];
  let start = 0;
  for (let i = 1; i <= s.length; i++) {
    if (i === s.length || isDigit(s.charCodeAt(i)) !== isDigit(s.charCodeAt(start))) {
      out.push({ digits: isDigit(s.charCodeAt(start)), text: s.slice(start, i) });
      start = i;
    }
  }
  return out;
}

/** So hai dãy chữ số không qua Number: bỏ số 0 đầu, so độ dài, rồi so từng chữ. */
export function compareDigitRuns(a: string, b: string): number {
  const x = a.replace(/^0+(?=\d)/, '');
  const y = b.replace(/^0+(?=\d)/, '');
  if (x.length !== y.length) return x.length - y.length;
  return x < y ? -1 : x > y ? 1 : 0;
}

export interface NaturalOptions {
  /**
   * So phần chữ. Mặc định bỏ qua hoa thường và dấu ở bước này (sensitivity 'base'),
   * nếu không "ad 3" sẽ đứng trước "Ad 1" chỉ vì chữ a thường, trước khi kịp so số.
   */
  compareText?: (a: string, b: string) => number;
}

let baseCollator: Intl.Collator | null = null;
const baseCompare = (x: string, y: string) => (baseCollator ??= new Intl.Collator(undefined, { sensitivity: 'base' })).compare(x, y);

export function naturalCompare(a: string, b: string, opts: NaturalOptions = {}): number {
  const cmpText = opts.compareText ?? baseCompare;
  const ca = chunkify(a);
  const cb = chunkify(b);
  const n = Math.min(ca.length, cb.length);
  for (let i = 0; i < n; i++) {
    const p = ca[i];
    const q = cb[i];
    const r = p.digits && q.digits ? compareDigitRuns(p.text, q.text) : cmpText(p.text, q.text);
    if (r !== 0) return r;
  }
  if (ca.length !== cb.length) return ca.length - cb.length;
  // bằng nhau theo nghĩa tự nhiên ("007" và "7", "Ad" và "ad"): phân định để thứ tự luôn ổn định
  const full = a.localeCompare(b);
  if (full !== 0) return full;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Bản có sẵn của trình duyệt. Nhanh, đúng Unicode, hiểu cả chữ số Ả Rập-Ấn. */
export function collatorCompare(locale?: string) {
  const c = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return (a: string, b: string) => c.compare(a, b);
}

/* ---------- mô phỏng bản gốc để so sánh trong demo ---------- */

/** Giống bản gốc: parseInt, localeCompare, "" coi như thiếu. Không có cache. */
export function legacyCompare(a: string, b: string): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const ca = chunkify(a);
  const cb = chunkify(b);
  let i = 0;
  while (i < ca.length && i < cb.length) {
    const p = ca[i];
    const q = cb[i];
    const r = p.digits && q.digits ? parseInt(p.text, 10) - parseInt(q.text, 10) : p.text.localeCompare(q.text);
    if (r !== 0) return r;
    i++;
  }
  if (i === ca.length && i === cb.length) return 0;
  return i === ca.length ? -1 : 1;
}

/** Bộ nhớ đệm kiểu memoizeWithArgs: khoá ghép chuỗi, không giới hạn. */
export function memoizeLikeLegacy(fn: (a: string, b: string) => number) {
  const cache = new Map<string, number>();
  const wrapped = (a: string, b: string) => {
    const key = `"${a || ''}"."${b || ''}"`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const v = fn(a, b);
    cache.set(key, v);
    return v;
  };
  wrapped.size = () => cache.size;
  return wrapped;
}
