/**
 * Ghép hàm so sánh cho `Array.prototype.sort` từ vài mảnh nhỏ, thay cho một đống hàm viết sẵn kiểu
 * "chuỗi tăng", "chuỗi giảm", "số tăng", "số giảm", "chuỗi có null"...
 *
 * - `byKey(get, cmp)`: so sánh theo một trường.
 * - `textCompare` dùng một `Intl.Collator` tạo một lần (không phân biệt hoa thường, so số trong chữ theo giá trị).
 * - `numberCompare`: `NaN` xếp sau mọi số. `dateCompare`: ngày không đọc được xếp sau.
 * - `nullsLast(cmp, dir)`: `null`, `undefined` và số `NaN` luôn ở cuối, kể cả khi đảo chiều; hai giá trị rỗng bằng
 *   nhau.
 * - `reverse(cmp)`: đảo chiều, trả `0` (không phải `-0`) khi bằng.
 * - `thenBy(...cmps)`: hoà thì so tiếp bằng hàm sau.
 * - `checkComparator(cmp, items)`: kiểm ba điều mà `sort` cần: `cmp(a, a) = 0`, đổi chỗ thì đổi dấu, và bắc cầu.
 *
 * Các hàm `legacy*` tái hiện hành vi của bản gốc: so chuỗi bằng `toLowerCase().localeCompare`, chuỗi có null trả
 * `1` cả khi hai bên đều null, số thiếu bị coi là `0` (`a || 0`), đảo chiều bằng cách đổi dấu.
 *
 * Ý tưởng từ ObjectSort của Facebook. Đây là bản viết lại.
 */

export type Compare<T> = (a: T, b: T) => number;

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export const textCompare: Compare<string> = (a, b) => collator.compare(a, b);

export const numberCompare: Compare<number> = (a, b) => {
  const na = Number.isNaN(a);
  const nb = Number.isNaN(b);
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  return a === b ? 0 : a < b ? -1 : 1;
};

export function parseDate(v: string | number | Date | null | undefined): number {
  if (v == null) return NaN;
  if (v instanceof Date) return v.getTime();
  return typeof v === 'number' ? v : Date.parse(v);
}

export const dateCompare: Compare<string | number | Date> = (a, b) => numberCompare(parseDate(a), parseDate(b));

export function byKey<T, V>(get: (item: T) => V, cmp: Compare<V>): Compare<T> {
  return (a, b) => cmp(get(a), get(b));
}

export function reverse<T>(cmp: Compare<T>): Compare<T> {
  return (a, b) => {
    const r = cmp(b, a);
    return r === 0 ? 0 : r;
  };
}

const isEmpty = (v: unknown) => v == null || (typeof v === 'number' && Number.isNaN(v));

/** Giá trị rỗng luôn ở cuối. `dir = 'desc'` đảo phần còn lại mà không kéo giá trị rỗng lên đầu. */
export function nullsLast<V>(cmp: Compare<V>, dir: 'asc' | 'desc' = 'asc'): Compare<V | null | undefined> {
  const inner = dir === 'desc' ? reverse(cmp) : cmp;
  return (a, b) => {
    const ea = isEmpty(a);
    const eb = isEmpty(b);
    if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
    return inner(a as V, b as V);
  };
}

export function thenBy<T>(...cmps: Compare<T>[]): Compare<T> {
  return (a, b) => {
    for (const cmp of cmps) {
      const r = cmp(a, b);
      if (r !== 0) return r;
    }
    return 0;
  };
}

// ---- Hành vi bản gốc ----

export function legacyString<T>(get: (item: T) => string): Compare<T> {
  return (a, b) => get(a).toLowerCase().localeCompare(get(b).toLowerCase());
}

export function legacyNullableString<T>(get: (item: T) => string | null | undefined): Compare<T> {
  return (a, b) => {
    const x = get(a);
    const y = get(b);
    if (x == null) return 1;
    return y == null ? -1 : x.toLowerCase().localeCompare(y.toLowerCase());
  };
}

export function legacyNumeric<T>(get: (item: T) => number | null | undefined): Compare<T> {
  return (a, b) => (get(a) || 0) - (get(b) || 0);
}

export function legacyReverse<T>(cmp: Compare<T>): Compare<T> {
  return (a, b) => -cmp(a, b);
}

// ---- Kiểm hàm so sánh ----

export interface ComparatorIssue {
  rule: 'reflexive' | 'antisymmetric' | 'transitive';
  detail: string;
}

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

export function checkComparator<T>(
  cmp: Compare<T>,
  items: readonly T[],
  label: (item: T) => string = (x) => String(x),
  limit = 5,
): ComparatorIssue[] {
  const issues: ComparatorIssue[] = [];
  const push = (i: ComparatorIssue) => {
    if (issues.length < limit) issues.push(i);
  };
  for (const a of items) {
    const r = cmp(a, a);
    if (r !== 0 && !Number.isNaN(r)) push({ rule: 'reflexive', detail: `so ${label(a)} với chính nó ra ${r}` });
    else if (Number.isNaN(r)) push({ rule: 'reflexive', detail: `so ${label(a)} với chính nó ra NaN` });
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const ab = sign(cmp(items[i], items[j]));
      const ba = sign(cmp(items[j], items[i]));
      if (ab !== -ba) {
        push({ rule: 'antisymmetric', detail: `${label(items[i])} và ${label(items[j])}: hai chiều đều ra ${ab}` });
      }
    }
  }
  for (const a of items) {
    for (const b of items) {
      for (const c of items) {
        if (sign(cmp(a, b)) < 0 && sign(cmp(b, c)) < 0 && sign(cmp(a, c)) >= 0) {
          push({ rule: 'transitive', detail: `${label(a)} < ${label(b)} < ${label(c)} nhưng ${label(a)} không < ${label(c)}` });
        }
      }
    }
  }
  return issues;
}
