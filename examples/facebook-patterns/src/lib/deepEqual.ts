/**
 * Hai cách so sâu hai giá trị, giống hai hàm cùng tồn tại trong codebase Facebook.
 *
 * - `deepEquals`: mảng so theo thứ tự; Set so theo phần tử, tìm phần tử bằng nhau sâu khi không trùng danh tính;
 *   object so theo `Object.keys` và nhãn `Object.prototype.toString` phải giống nhau.
 * - `deepCompare`: mảng được coi là túi (không quan tâm thứ tự, đếm số lần), ghép từng phần tử với một phần tử
 *   chưa dùng của bên kia, O(n²); object phải cùng `constructor` và cùng tập khoá riêng.
 *
 * Bản gốc có vài chỗ hở, `legacy: true` giữ lại để so sánh:
 * - `deepEquals` coi mọi Map là bằng nhau và mọi Date là bằng nhau (cả hai không có khoá riêng), và dùng `in` nên
 *   khoá kế thừa như `constructor` được tính là có mặt.
 * - Cả hai coi `NaN` khác `NaN`; `deepCompare` coi mọi Date bằng nhau và không đi vào Map, Set.
 * - `deepEquals` so mảng bằng `every`, mà `every` bỏ qua ô trống, nên `[ , 1]` bằng `[5, 1]`.
 * Bản sửa: so Map theo cặp khoá giá trị, Date theo thời điểm, RegExp theo chuỗi, `NaN` bằng `NaN`, khoá riêng,
 * mảng duyệt theo chỉ số.
 *
 * Không có bản nào xử lý vòng tham chiếu: hai object trỏ vòng sẽ làm tràn stack.
 *
 * Ý tưởng từ deepEquals và deepCompare của Facebook. Đây là bản viết lại.
 */

export interface EqualOptions {
  legacy?: boolean;
}

type Obj = Record<string, unknown>;

const isPrimitive = (v: unknown) => v === null || (typeof v !== 'object' && typeof v !== 'function');
const tagOf = (v: unknown) => Object.prototype.toString.call(v);
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const bothNaN = (a: unknown, b: unknown) => typeof a === 'number' && typeof b === 'number' && a !== a && b !== b;

/** Tìm trong `pool` một phần tử bằng `x` theo `eq`, xoá nó khỏi `pool`. */
function takeMatch<T>(pool: T[], x: T, eq: (a: T, b: T) => boolean): boolean {
  for (let i = 0; i < pool.length; i++) {
    if (eq(pool[i], x)) {
      pool.splice(i, 1);
      return true;
    }
  }
  return false;
}

function setEquals(a: Set<unknown>, b: Set<unknown>, o: EqualOptions): boolean {
  if (a.size !== b.size) return false;
  const rest = new Set(b);
  for (const x of a) {
    if (rest.has(x)) {
      rest.delete(x);
      continue;
    }
    if (isPrimitive(x) && (o.legacy || !Number.isNaN(x))) return false;
    let found: unknown;
    let ok = false;
    for (const y of rest) {
      if (deepEquals(y, x, o)) {
        found = y;
        ok = true;
        break;
      }
    }
    if (!ok) return false;
    rest.delete(found);
  }
  return rest.size === 0;
}

function mapEquals(a: Map<unknown, unknown>, b: Map<unknown, unknown>, o: EqualOptions): boolean {
  if (a.size !== b.size) return false;
  const rest = [...b];
  for (const [k, v] of a) {
    const ok = takeMatch(rest, [k, v], ([k2, v2], [k1, v1]) => (Object.is(k1, k2) || (!isPrimitive(k1) && deepEquals(k1, k2, o))) && deepEquals(v1, v2, o));
    if (!ok) return false;
  }
  return true;
}

export function deepEquals(a: unknown, b: unknown, o: EqualOptions = {}): boolean {
  if (a === b) return true;
  if (!o.legacy && bothNaN(a, b)) return true;
  if (isPrimitive(a) || isPrimitive(b)) return false;
  if (tagOf(a) !== tagOf(b)) return false;
  if (Array.isArray(a)) {
    const y = b as unknown[];
    if (a.length !== y.length) return false;
    // every() bỏ qua ô trống của mảng thưa, nên bản gốc thấy [ , 1] bằng [5, 1]. Bản sửa duyệt theo chỉ số.
    if (o.legacy) return a.every((x, i) => deepEquals(x, y[i], o));
    for (let i = 0; i < a.length; i++) if (!deepEquals(a[i], y[i], o)) return false;
    return true;
  }
  if (a instanceof Set) return setEquals(a, b as Set<unknown>, o);
  if (!o.legacy) {
    if (a instanceof Map) return mapEquals(a, b as Map<unknown, unknown>, o);
    if (a instanceof Date) return Object.is(a.getTime(), (b as Date).getTime());
    if (a instanceof RegExp) return String(a) === String(b);
  }
  const x = a as Obj;
  const y = b as Obj;
  const keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  return keys.every((k) => (o.legacy ? k in x && k in y : hasOwn(y, k)) && deepEquals(x[k], y[k], o));
}

export function deepCompare(a: unknown, b: unknown, o: EqualOptions = {}): boolean {
  if (a === b) return true;
  if (!o.legacy && bothNaN(a, b)) return true;
  if (!(a instanceof Object) || !(b instanceof Object)) return false;
  if (a.constructor !== b.constructor) return false;
  if (!o.legacy) {
    if (a instanceof Date) return Object.is(a.getTime(), (b as Date).getTime());
    if (a instanceof Map || a instanceof Set) return deepCompare([...a], [...(b as Set<unknown>)], o);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    const used: boolean[] = [];
    let matched = 0;
    for (const x of a) {
      for (let i = 0; i < b.length; i++) {
        if (used[i]) continue;
        if (deepCompare(x, b[i], o)) {
          used[i] = true;
          matched++;
          break;
        }
      }
    }
    return matched === a.length;
  }
  const x = a as Obj;
  const y = b as Obj;
  for (const k in x) {
    if (!hasOwn(x, k)) continue;
    if (!hasOwn(y, k)) return false;
    if (x[k] === y[k]) continue;
    if (o.legacy && typeof x[k] !== 'object') return false;
    if (!deepCompare(x[k], y[k], o)) return false;
  }
  for (const k in y) if (hasOwn(y, k) && !hasOwn(x, k)) return false;
  return true;
}
