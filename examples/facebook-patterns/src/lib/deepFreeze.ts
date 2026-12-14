/**
 * Đóng băng sâu và cập nhật sâu cho dữ liệu chỉ đọc (state, cấu hình, kết quả API dùng chung).
 *
 * Viết lại từ ImmutableValue/ImmutableObject của Facebook. `legacyDeepFreeze` giữ cách cũ:
 * duyệt bằng for...in, không nhớ nút đã thăm (object vòng là tràn stack), gọi Object.freeze lên
 * mọi object kể cả TypedArray (ném TypeError khi mảng có phần tử), Map, Set, Date (đóng băng
 * nhưng vẫn sửa được bằng .set/.add/.setTime).
 */

export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends Map<infer K, infer V>
    ? ReadonlyMap<K, DeepReadonly<V>>
    : T extends Set<infer U>
      ? ReadonlySet<DeepReadonly<U>>
      : T extends object
        ? { readonly [P in keyof T]: DeepReadonly<T[P]> }
        : T;

export interface FreezeReport {
  /** Số object đã gọi Object.freeze. */
  frozen: number;
  /** Đường dẫn bị bỏ qua và lý do (không đóng băng được hoặc không nên đóng băng). */
  skipped: { path: string; reason: string }[];
  /** Đường dẫn trỏ lại một object đã thăm (vòng hoặc dùng chung). */
  revisited: string[];
}

const isDomNode = (v: object): boolean =>
  typeof Node !== 'undefined' && v instanceof Node;

/** Loại object mà Object.freeze không làm chúng thành chỉ đọc, hoặc làm hỏng. */
function skipReason(v: object): string | null {
  if (isDomNode(v)) return 'nút DOM';
  if (ArrayBuffer.isView(v)) return 'TypedArray/DataView: freeze ném lỗi khi có phần tử';
  if (v instanceof ArrayBuffer) return 'ArrayBuffer: nội dung vẫn ghi được qua view';
  if (v instanceof Map || v instanceof Set) return 'Map/Set: .set/.add vẫn chạy sau freeze';
  if (v instanceof WeakMap || v instanceof WeakSet) return 'WeakMap/WeakSet';
  if (v instanceof Date) return 'Date: setTime vẫn chạy sau freeze';
  if (v instanceof Promise) return 'Promise';
  return null;
}

const keyLabel = (k: string | symbol) => (typeof k === 'symbol' ? `[${k.toString()}]` : k);

/**
 * Đóng băng sâu an toàn: nhớ object đã thăm (WeakSet), đi cả khoá symbol, không gọi getter,
 * bỏ qua các loại mà freeze vô dụng hoặc ném lỗi và ghi vào báo cáo.
 */
export function deepFreeze<T>(value: T, report?: FreezeReport): DeepReadonly<T> {
  const seen = new WeakSet<object>();
  const visit = (v: unknown, path: string) => {
    if (typeof v !== 'object' || v === null) return;
    const obj = v as object;
    if (seen.has(obj)) {
      report?.revisited.push(path);
      return;
    }
    seen.add(obj);
    const reason = skipReason(obj);
    if (reason) {
      report?.skipped.push({ path, reason });
      return;
    }
    // Đóng băng trước khi đi xuống: nếu một getter hay proxy ném lỗi giữa chừng,
    // phần trên vẫn đã khoá.
    Object.freeze(obj);
    if (report) report.frozen++;
    const descriptors = Object.getOwnPropertyDescriptors(obj);
    for (const key of Reflect.ownKeys(descriptors)) {
      const d = descriptors[key as keyof typeof descriptors] as PropertyDescriptor;
      if ('value' in d) visit(d.value, path + '.' + keyLabel(key));
    }
  };
  visit(value, '$');
  return value as DeepReadonly<T>;
}

export const emptyReport = (): FreezeReport => ({ frozen: 0, skipped: [], revisited: [] });

/**
 * Cách cũ (rút gọn từ ImmutableValue.recurseDeepFreeze): freeze, đi for...in khoá riêng, seal.
 * Không chống vòng và không lọc loại object. Đếm số lần freeze qua `counter`.
 */
export function legacyDeepFreeze(value: unknown, counter = { frozen: 0 }): void {
  if (typeof value !== 'object' || value === null || isDomNode(value)) return;
  Object.freeze(value);
  counter.frozen++;
  for (const key in value) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      legacyDeepFreeze((value as Record<string, unknown>)[key], counter);
    }
  }
  Object.seal(value);
}

export interface SetDeepResult<T> {
  value: T;
  /** Đường dẫn của các object được tạo mới; phần còn lại dùng chung với bản cũ. */
  created: string[];
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * Áp bản vá sâu lên object chỉ đọc, trả object mới, dùng chung mọi nhánh không đổi.
 * Chỉ object thuần mới được trộn; mảng, Date, Map, instance của class là giá trị và bị thay cả.
 * Không có gì đổi thì trả lại đúng object cũ (so bằng ===), nên React.memo hay selector
 * không chạy lại vô ích. Object mới tạo được đóng băng nông; nhánh dùng chung vốn đã đóng băng.
 */
export function setDeep<T extends Record<string, unknown>>(target: T, patch: Record<string, unknown>): SetDeepResult<T> {
  const created: string[] = [];
  const merge = (a: Record<string, unknown>, b: Record<string, unknown>, path: string): Record<string, unknown> => {
    let out: Record<string, unknown> | null = null;
    for (const key of Object.keys(b)) {
      const next = b[key];
      const prev = a[key];
      const merged =
        isPlainObject(prev) && isPlainObject(next) ? merge(prev, next, path + '.' + key) : next;
      if (Object.is(merged, prev) && Object.prototype.hasOwnProperty.call(a, key)) continue;
      if (!out) out = { ...a };
      out[key] = merged;
    }
    if (!out) return a;
    created.push(path);
    return Object.freeze(out);
  };
  const value = merge(target, patch, '$') as T;
  return { value, created };
}

/**
 * Cách cũ của setDeep (rút gọn): đệ quy khi cả hai bên không phải "giá trị cuối";
 * mảng không phải giá trị cuối nên mảng gặp mảng là ném lỗi. Luôn tạo object mới ở mọi tầng
 * có khoá trong bản vá, kể cả khi giá trị không đổi.
 */
export function legacySetDeep(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const isTerminal = (v: unknown) => typeof v !== 'object' || v === null || v instanceof Date;
  const check = (v: unknown) => {
    if (isTerminal(v) || Array.isArray(v)) throw new TypeError('setDeep: chỉ trộn được object, gặp ' + JSON.stringify(v));
  };
  check(a);
  check(b);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(a)) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) out[key] = a[key];
    else if (isTerminal(a[key]) || isTerminal(b[key])) out[key] = b[key];
    else out[key] = legacySetDeep(a[key] as Record<string, unknown>, b[key] as Record<string, unknown>);
  }
  for (const key of Object.keys(b)) if (!Object.prototype.hasOwnProperty.call(a, key)) out[key] = b[key];
  return out;
}
