/**
 * Gộp sâu `source` vào `target` tại chỗ, với chiến lược cho mảng và giới hạn độ sâu.
 *
 * - Giá trị "cuối" (không phải object, hoặc là `null`, hoặc `Date`) luôn ghi đè.
 * - Object vào object: gộp từng khoá. Object hay mảng vào chỗ đang là giá trị cuối hoặc khác loại: dựng
 *   bản sao mới (không bao giờ giữ tham chiếu tới object của `source`, trừ chiến lược `Concat`).
 * - Mảng vào mảng: phải chọn chiến lược, không chọn thì ném lỗi.
 *   - `IndexByIndex`: gộp theo chỉ số, phần tử thừa của `target` giữ nguyên.
 *   - `Clobber`: xoá rỗng mảng đích rồi chép `source` vào (vẫn là mảng cũ, tham chiếu không đổi).
 *   - `Concat`: nối thêm, nông: phần tử object của `source` được dùng chung, không sao chép.
 * - Khoá có trong `source` với giá trị `undefined` vẫn ghi đè thành `undefined`.
 * - Sâu quá `maxDepth` (mặc định 36 như bản gốc) thì ném lỗi, để chặn object vòng.
 * - Bản gốc duyệt `Object.keys(source)`, nên JSON có khoá `"__proto__"` làm nó gán `target.__proto__ = {}`:
 *   đổi prototype của chính `target` và giấu dữ liệu vào đó (không làm bẩn Object.prototype, nhưng
 *   `target.x` đọc được mà `Object.keys(target)` không thấy). Ở đây bỏ qua `__proto__`, `constructor`,
 *   `prototype`; `legacyProtoKeys: true` giữ cách gốc.
 *
 * Ý tưởng từ mergeDeepInto và mergeHelpers của Facebook. Đây là bản viết lại.
 */

export type ArrayStrategy = 'Clobber' | 'Concat' | 'IndexByIndex';

export interface MergeOptions {
  maxDepth?: number;
  legacyProtoKeys?: boolean;
  isTerminal?: (v: unknown) => boolean;
}

type Bag = Record<string | number, unknown>;
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const defaultTerminal = (v: unknown) => typeof v !== 'object' || v === null || v instanceof Date;
const has = (o: object, k: string | number) => Object.prototype.hasOwnProperty.call(o, k);

export function mergeDeepInto(target: object, source: object | null | undefined, strategy?: ArrayStrategy, o: MergeOptions = {}) {
  const maxDepth = o.maxDepth ?? 36;
  const terminal = o.isTerminal ?? defaultTerminal;
  if (terminal(target) || Array.isArray(target)) throw new TypeError('mergeDeepInto: target phải là object thường');
  if (source != null && (terminal(source) || Array.isArray(source))) throw new TypeError('mergeDeepInto: source phải là object thường');

  const level = (d: number) => {
    if (d >= maxDepth) throw new RangeError(`mergeDeepInto: sâu quá ${maxDepth} tầng`);
  };
  const copyInto = (src: unknown, d: number): unknown => {
    if (Array.isArray(src)) {
      const a: unknown[] = [];
      mergeArray(a, src, d + 1);
      return a;
    }
    const b: Bag = {};
    mergeObject(b, src as Bag, d + 1);
    return b;
  };
  const mergeObject = (t: Bag, s: Bag, d: number) => {
    level(d);
    for (const k of Object.keys(s)) {
      if (!o.legacyProtoKeys && UNSAFE.has(k)) continue;
      mergeKey(t, s, k, d);
    }
  };
  const mergeArray = (t: unknown[], s: unknown[], d: number) => {
    level(d);
    if (strategy === 'Concat') t.push(...s);
    else for (let i = 0, n = Math.max(t.length, s.length); i < n; i++) mergeKey(t as unknown as Bag, s as unknown as Bag, i, d);
  };
  const mergeKey = (t: Bag, s: Bag, k: string | number, d: number) => {
    if (!has(s, k)) return;
    const sv = s[k];
    if (terminal(sv)) {
      t[k] = sv;
      return;
    }
    const tv = has(t, k) ? t[k] : undefined;
    const tIsArray = has(t, k) && Array.isArray(tv);
    const tIsObject = has(t, k) && !tIsArray && !terminal(tv);
    if (Array.isArray(sv) && tIsArray) {
      if (!strategy) throw new TypeError(`mergeDeepInto: khoá "${k}" là mảng ở cả hai bên, cần chọn chiến lược mảng`);
      if (strategy === 'Clobber') (tv as unknown[]).length = 0;
      mergeArray(tv as unknown[], sv, d + 1);
    } else if (!Array.isArray(sv) && tIsObject) mergeObject(tv as Bag, sv as Bag, d + 1);
    else t[k] = copyInto(sv, d);
  };

  mergeObject(target as Bag, (source ?? {}) as Bag, 0);
  return target;
}

/** Bản không sửa đối số: gộp `a` rồi `b` vào một object mới. */
export function mergeDeep<T extends object>(a: T, b: object, strategy?: ArrayStrategy, o?: MergeOptions): T {
  const out = {};
  mergeDeepInto(out, a, strategy, o);
  mergeDeepInto(out, b, strategy, o);
  return out as T;
}
