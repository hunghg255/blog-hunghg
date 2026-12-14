/**
 * Dựng URL từ một mẫu đường dẫn và một bảng khai báo kiểu cho từng tham số:
 * - mẫu như `/groups/{id}/posts/{?tab}/`: `{id}` bắt buộc có giá trị (hoặc giá trị mặc định),
 *   `{?tab}` là đoạn tuỳ chọn, thiếu thì bỏ cả đoạn; một đoạn có thể có chữ trước và sau, như `{id}.json`;
 * - đoạn tuỳ chọn đầu tiên bị thiếu làm các đoạn tuỳ chọn sau nó không được đặt vào đường dẫn
 *   (giá trị của chúng chuyển xuống query), để server không đọc lệch vị trí;
 * - tham số không nằm trong đường dẫn thì thành query; kiểu "exists" chỉ ghi khoá, không ghi giá trị;
 * - tham số lạ, sai kiểu, thiếu tham số bắt buộc đều báo lỗi ngay ở client.
 * Ý tưởng từ XControllerURIBuilder của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export type ParamType = 'int' | 'float' | 'string' | 'bool' | 'enum' | 'exists' | 'intList' | 'stringList';

export interface ParamSpec {
  type: ParamType;
  required?: boolean;
  defaultValue?: string | number;
  /** Chỉ dùng cho `enum`. */
  values?: readonly string[];
}

export type Schema = Record<string, ParamSpec>;

type ValueOf<S extends ParamSpec> = S['type'] extends 'int' | 'float'
  ? number
  : S['type'] extends 'bool' | 'exists'
    ? boolean
    : S['type'] extends 'intList'
      ? number[]
      : S['type'] extends 'stringList'
        ? string[]
        : S['type'] extends 'enum'
          ? S['values'] extends readonly (infer V)[]
            ? V
            : string
          : string;

export type Params<S extends Schema> = { [K in keyof S]?: ValueOf<S[K]> };

export class RouteError extends Error {}

const SEGMENT = /^(.*?)\{(\?)?(.+?)\}(.*)$/;

function check(name: string, spec: ParamSpec, v: unknown): void {
  const bad = (want: string) => {
    throw new RouteError(`Tham số "${name}" phải là ${want}, nhận ${JSON.stringify(v)}`);
  };
  switch (spec.type) {
    case 'int':
      if (!Number.isInteger(v)) bad('số nguyên');
      break;
    case 'float':
      if (typeof v !== 'number' || !Number.isFinite(v)) bad('số hữu hạn');
      break;
    case 'string':
      if (typeof v !== 'string') bad('chuỗi');
      break;
    case 'bool':
    case 'exists':
      if (typeof v !== 'boolean') bad('true/false');
      break;
    case 'enum':
      if (typeof v !== 'string' || !spec.values?.includes(v)) bad(`một trong ${spec.values?.join(', ')}`);
      break;
    case 'intList':
      if (!Array.isArray(v) || !v.every(Number.isInteger)) bad('mảng số nguyên');
      break;
    case 'stringList':
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) bad('mảng chuỗi');
      break;
  }
}

function serialize(spec: ParamSpec, v: unknown): string {
  if (spec.type === 'bool') return v ? '1' : '0';
  if (Array.isArray(v)) return v.join(',');
  return String(v);
}

export interface RouteBuilder<S extends Schema> {
  set<K extends keyof S & string>(name: K, value: ValueOf<S[K]> | undefined | null): RouteBuilder<S>;
  setParams(p: Params<S>): RouteBuilder<S>;
  /** Trả về path + query, chưa có origin. */
  toString(): string;
  toURL(base: string): URL;
}

export function defineRoute<const S extends Schema>(template: string, schema: S): () => RouteBuilder<S> {
  // Kiểm tra mẫu một lần khi khai báo, không đợi tới lúc dựng URL.
  for (const seg of template.split('/')) {
    const m = SEGMENT.exec(seg);
    if (m && !(m[3] in schema)) throw new RouteError(`Mẫu "${template}" dùng {${m[3]}} nhưng schema không khai báo`);
  }
  return () => {
    const values: Record<string, unknown> = {};
    const b: RouteBuilder<S> = {
      set(name, value) {
        const spec = schema[name];
        if (!spec) throw new RouteError(`Tham số lạ: "${name}"`);
        if (value === undefined || value === null || (spec.type === 'exists' && value === false)) {
          delete values[name];
          return b;
        }
        check(name, spec, value);
        values[name] = value;
        return b;
      },
      setParams(p) {
        for (const k of Object.keys(p)) b.set(k, p[k] as never);
        return b;
      },
      toString() {
        for (const [k, spec] of Object.entries(schema))
          if (spec.required && !(k in values)) throw new RouteError(`Thiếu tham số bắt buộc "${k}"`);
        const used = new Set<string>();
        let path = '';
        let optionalMissing = false;
        for (const seg of template.split('/')) {
          if (seg === '') continue;
          const m = SEGMENT.exec(seg);
          if (!m) {
            path += '/' + seg;
            continue;
          }
          const [, before, optional, name, after] = m;
          const spec = schema[name];
          if (optional && optionalMissing) continue;
          if (optional && !(name in values)) {
            optionalMissing = true;
            continue;
          }
          const v = name in values ? values[name] : spec.defaultValue;
          if (v === undefined) throw new RouteError(`Đoạn {${name}} không có giá trị và không có mặc định`);
          path += '/' + before + encodeURIComponent(serialize(spec, v)) + after;
          used.add(name);
        }
        if (template.endsWith('/') && path !== '') path += '/';
        if (path === '') path = '/';
        const q: string[] = [];
        for (const [k, v] of Object.entries(values)) {
          if (used.has(k)) continue;
          const spec = schema[k];
          q.push(spec.type === 'exists' ? encodeURIComponent(k) : `${encodeURIComponent(k)}=${encodeURIComponent(serialize(spec, v))}`);
        }
        return q.length ? `${path}?${q.join('&')}` : path;
      },
      toURL(base) {
        return new URL(b.toString(), base);
      },
    };
    return b;
  };
}
