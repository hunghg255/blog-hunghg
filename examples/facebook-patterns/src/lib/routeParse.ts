/**
 * Đọc ngược một URL theo bảng kiểu của route: khớp mẫu đường dẫn, rồi ép từng tham số theo tên kiểu.
 *
 * - Mẫu đường dẫn như `/groups/{group_id}/posts/{?post_id}/{*rest}`: đoạn chữ phải khớp đúng, `{x}` là
 *   tham số bắt buộc, `{?x}` là tham số tuỳ chọn, `{*x}` nuốt phần đường dẫn còn lại và chỉ được đứng
 *   cuối. Mọi tham số trong mẫu phải có trong bảng kiểu, và dấu `?` phải khớp với `required`.
 * - Giá trị lấy từ query trước, đoạn đường dẫn ghi đè lên. Thiếu tham số bắt buộc thì ném lỗi ngay khi
 *   dựng, không đợi tới lúc đọc.
 * - Tên kiểu là một ngữ pháp nhỏ, ép đệ quy: `Int`, `Float`, `Bool`, `FBID`, `String`, `Enum`, rồi
 *   `NullableX`, `XVector` (chuỗi cách nhau dấu phẩy hoặc mảng), `XSet`/`XKeyset` (bỏ trùng), `XToYMap`
 *   (ép cả khoá lẫn giá trị).
 * - Set bỏ trùng bằng khoá object, nên phần tử dạng số nguyên ra theo thứ tự tăng dần, không theo thứ tự
 *   trong URL.
 * - `Int` và `FBID` trả về chuỗi số, không đổi sang number, để id 64 bit không mất chữ số.
 * - Đọc bằng `get` với kiểu phải khớp bảng; tham số không bắt buộc đọc bằng `getOptional` (trả null
 *   khi thiếu) hoặc phải có giá trị mặc định. `Bool` thiếu thì là false.
 * - Bản gốc kiểm `Int` bằng `/-?\d+/` không neo đầu cuối nên `"12abc"` lọt qua, và `FBID` rỗng cũng lọt.
 *   Bản này neo regex và chặn chuỗi rỗng; `isIntLegacy` giữ phép kiểm gốc để so.
 *
 * Ý tưởng từ XRequest của Facebook (phía đọc của XController). Đây là bản viết lại.
 */

export interface ParamSpec {
  type: string;
  required?: boolean;
  defaultValue?: unknown;
  /** Cho Enum: 0 là enum số, 1 là enum chuỗi, 2 giữ nguyên. */
  enumType?: 0 | 1 | 2;
}
export type RouteSpec = Record<string, ParamSpec>;

export class RouteError extends Error {}

const fail = (msg: string): never => {
  throw new RouteError(msg);
};

export const isIntLegacy = (s: string) => /-?\d+/.test(s);
export const isInt = (s: string) => /^-?\d+$/.test(s);
export const isFbid = (s: string) => /^\d+$/.test(s);

const splitList = (raw: unknown): unknown[] => {
  if (Array.isArray(raw)) return raw;
  const s = String(raw);
  return s === '' ? [] : s.split(',');
};

export function coerce(type: string, raw: unknown, enumType?: 0 | 1 | 2): unknown {
  switch (type) {
    case 'Bool':
      return !!raw && raw !== 'false' && raw !== '0';
    case 'Int': {
      const s = String(raw);
      return isInt(s) ? s : fail(`"${s}" không phải Int`);
    }
    case 'Float': {
      const n = parseFloat(String(raw));
      return Number.isNaN(n) ? fail(`"${raw}" không phải Float`) : n;
    }
    case 'FBID': {
      const s = String(raw);
      return isFbid(s) ? s : fail(`"${s}" không phải FBID`);
    }
    case 'String':
      return String(raw);
    case 'Enum':
      if (enumType === 0) return coerce('Int', raw);
      if (enumType === 1) return coerce('String', raw);
      if (enumType === 2) return raw;
      return fail('Enum thiếu enumType');
  }
  let m: RegExpExecArray | null;
  if ((m = /^Nullable(\w+)$/.exec(type))) return raw === null ? null : coerce(m[1], raw, enumType);
  if ((m = /^(\w+)Vector$/.exec(type))) {
    const inner = m[1];
    return splitList(raw).map((x) => coerce(inner, x, enumType));
  }
  if ((m = /^(\w+)(Set|Keyset)$/.exec(type))) {
    const inner = m[1];
    // Bỏ trùng bằng khoá object như bản gốc: khoá dạng số nguyên bị JS xếp tăng dần, nên "3,1,2" ra [1,2,3].
    const seen: Record<string, string> = {};
    for (const x of splitList(raw)) seen[String(x)] = String(x);
    return Object.keys(seen).map((x) => coerce(inner, x, enumType));
  }
  if ((m = /^(\w+)To(\w+)Map$/.exec(type))) {
    const [, k, v] = m;
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries((raw ?? {}) as Record<string, unknown>))
      out[String(coerce(k, key, enumType))] = coerce(v, val, enumType);
    return out;
  }
  return fail(`kiểu lạ: ${type}`);
}

export class TypedRequest {
  readonly data: Record<string, unknown>;
  private readonly spec: RouteSpec;

  constructor(template: string, spec: RouteSpec, path: string, query: Record<string, unknown> = {}) {
    this.spec = spec;
    this.data = { ...query };
    const tpl = template.split('/').filter(Boolean);
    const parts = path.split('/').filter(Boolean);
    tpl.forEach((seg, i) => {
      const m = /^\{(\?)?(\*)?(\w+)\}$/.exec(seg);
      if (!m) {
        if (seg !== parts[i]) fail(`đường dẫn ${path} không khớp mẫu ở "${seg}"`);
        return;
      }
      const [, optional, rest, name] = m;
      if (rest && i !== tpl.length - 1) fail(`{*${name}} phải đứng cuối`);
      const p = spec[name] ?? fail(`tham số ${name} không có trong bảng kiểu`);
      if (p.required && optional) fail(`${name} bắt buộc nhưng mẫu ghi {?${name}}`);
      if (!p.required && !optional) fail(`${name} tuỳ chọn nhưng mẫu thiếu dấu ?`);
      if (parts[i]) this.data[name] = rest ? parts.slice(i).join('/') : parts[i];
    });
    for (const [name, p] of Object.entries(spec))
      if (p.required && !Object.prototype.hasOwnProperty.call(this.data, name)) fail(`thiếu tham số bắt buộc ${name}`);
  }

  private check(name: string, type: string): ParamSpec {
    const p = this.spec[name] ?? fail(`không có tham số ${name}`);
    if (p.type !== type) fail(`${name} có kiểu ${p.type}, không phải ${type}`);
    return p;
  }

  has(name: string): boolean {
    return this.data[name] !== undefined;
  }

  get(name: string, type: string): unknown {
    const p = this.check(name, type);
    if (!Object.prototype.hasOwnProperty.call(this.data, name) && p.defaultValue != null)
      return coerce(type, p.defaultValue, p.enumType);
    if (!p.required && type !== 'Bool' && p.defaultValue == null)
      fail(`${name} không bắt buộc, hãy đọc bằng getOptional`);
    return coerce(type, this.data[name], p.enumType);
  }

  getOptional(name: string, type: string): unknown {
    const p = this.check(name, type);
    if (p.required) fail(`${name} bắt buộc, hãy đọc bằng get`);
    return Object.prototype.hasOwnProperty.call(this.data, name) ? coerce(type, this.data[name], p.enumType) : null;
  }
}
