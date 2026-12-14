/**
 * Đọc từng trường của một object JSON theo đường dẫn, có kiểu, với hai chế độ:
 * `nullable` (thiếu hoặc sai kiểu thì null) và `required` (thì ném lỗi kèm đường dẫn).
 *
 * Viết lại từ recollectParser (Facebook dùng để đọc tham số điều hướng trong công cụ
 * cho Trang và nhà sáng tạo). `legacy: true` giữ hai chỗ sai của bản cũ:
 * - đường dẫn đi vào một giá trị không phải object thì nhận `false` thay vì "không có",
 *   nên `boolean` trả `false` như thể dữ liệu nói vậy;
 * - mảng lọc bằng `filter(Boolean)`, nên 0, "" và false hợp lệ cũng bị bỏ;
 * - đi qua giá trị `true` thì toán tử `in` ném TypeError, kể cả ở chế độ nullable.
 */

export type Path = readonly (string | number)[];

export interface Issue {
  path: string;
  message: string;
}

export class FieldError extends Error {
  readonly path: string;
  readonly reason: string;
  constructor(path: string, reason: string) {
    super(`${reason} tại ${path || '(gốc)'}`);
    this.name = 'FieldError';
    this.path = path;
    this.reason = reason;
  }
}

export interface ParserOptions {
  legacy?: boolean;
  /** Bản mới báo mọi chỗ bị bỏ qua (phần tử mảng hỏng, sai kiểu) ở đây. */
  onIssue?: (issue: Issue) => void;
}

export interface FieldOptions<T> {
  defaultValue?: T;
}

type Item<T> = (value: unknown) => T;

export interface NullableReaders {
  string(data: unknown, path: Path, o?: FieldOptions<string>): string | null;
  number(data: unknown, path: Path, o?: FieldOptions<number>): number | null;
  boolean(data: unknown, path: Path, o?: FieldOptions<boolean>): boolean | null;
  id(data: unknown, path: Path): string | null;
  enumOf<E extends Record<string, string | number>>(data: unknown, path: Path, values: E, o?: FieldOptions<E[keyof E]>): E[keyof E] | null;
  array<T>(data: unknown, path: Path, item: Item<T>, o?: FieldOptions<T[]>): T[] | null;
  /** Số giây kể từ 1970 → Date. */
  date(data: unknown, path: Path, o?: FieldOptions<number>): Date | null;
}

export type RequiredReaders = {
  [K in keyof NullableReaders]: NullableReaders[K] extends (...a: infer A) => infer R ? (...a: A) => Exclude<R, null> : never;
};

export interface FieldParser {
  nullable: NullableReaders;
  required: RequiredReaders;
}

export function pathToString(path: Path): string {
  let s = '';
  for (const p of path) s += typeof p === 'number' ? `[${p}]` : s ? `.${p}` : p;
  return s;
}

const MISSING = Symbol('missing');

/** Bản cũ: chỉ loại chuỗi và số, nên `key in true` ném TypeError. */
function legacyGetByPath(data: unknown, path: Path): unknown {
  let cur: any = data;
  for (const key of path) {
    if (cur && typeof cur !== 'string' && typeof cur !== 'number' && key in cur) cur = cur[key];
    else return MISSING;
  }
  return cur;
}

function getByPath(data: unknown, path: Path): unknown {
  let cur: unknown = data;
  for (const key of path) {
    if (cur !== null && typeof cur === 'object' && key in (cur as object)) cur = (cur as Record<string | number, unknown>)[key];
    else return MISSING;
  }
  return cur;
}

function describe(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'mảng';
  return typeof v;
}

export function createFieldParser(options: ParserOptions = {}): FieldParser {
  const legacy = !!options.legacy;
  // Bản cũ im lặng bỏ qua mọi thứ.
  const report = (path: Path, message: string) => {
    if (!legacy) options.onIssue?.({ path: pathToString(path), message });
  };

  /** Lấy giá trị thô. Không có thì trả defaultValue hoặc undefined. */
  const read = (data: unknown, path: Path, o?: FieldOptions<unknown>): unknown => {
    let v: unknown;
    if (legacy) {
      // Bản cũ: a != null && typeof a === 'object' && getByPath(a, path)
      v = path.length > 0 ? data != null && typeof data === 'object' && legacyGetByPath(data, path) : data;
      if (v === MISSING) v = undefined;
    } else {
      v = path.length > 0 ? getByPath(data, path) : data;
      if (v === MISSING) v = undefined;
    }
    return v == null ? (o && 'defaultValue' in o ? o.defaultValue : undefined) : v;
  };

  const makeReaders = (rep: (path: Path, message: string) => void): NullableReaders => {
    const wrong = (path: Path, expected: string, v: unknown) => {
      if (v !== undefined) rep(path, `cần ${expected}, nhận ${describe(v)}`);
      return null;
    };

    return {
      string(data, path, o) {
        const v = read(data, path, o);
        return typeof v === 'string' ? v : wrong(path, 'chuỗi', v);
      },
      number(data, path, o) {
        const v = read(data, path, o);
        if (typeof v === 'number' && (legacy || Number.isFinite(v))) return v;
        return wrong(path, 'số hữu hạn', v);
      },
      boolean(data, path, o) {
        const v = read(data, path, o);
        return typeof v === 'boolean' ? v : wrong(path, 'true/false', v);
      },
      id(data, path) {
        const v = read(data, path);
        if (typeof v === 'string' && (legacy || /^\d+$/.test(v))) return v;
        return wrong(path, 'id dạng chuỗi số', v);
      },
      enumOf(data, path, values, o) {
        const v = read(data, path, o);
        for (const k of Object.keys(values)) if (values[k] === v) return values[k] as never;
        return wrong(path, `một trong ${Object.values(values).join(', ')}`, v);
      },
      array(data, path, item, o) {
        const v = read(data, path, o);
        if (!Array.isArray(v)) return wrong(path, 'mảng', v);
        if (legacy) {
          return v
            .map((x) => {
              try {
                return item(x);
              } catch {
                return null;
              }
            })
            .filter(Boolean) as never;
        }
        const out: unknown[] = [];
        v.forEach((x, i) => {
          try {
            out.push(item(x));
          } catch (e) {
            rep([...path, i], e instanceof FieldError ? e.reason : e instanceof Error ? e.message : String(e));
          }
        });
        return out as never;
      },
      date(data, path, o) {
        const v = read(data, path, o);
        if (typeof v !== 'number' || (!legacy && !Number.isFinite(v))) return wrong(path, 'số giây', v);
        return new Date(v * 1000);
      },
    };
  };

  const nullable = makeReaders(report);
  // required tự ném lỗi, không báo thêm một lần qua onIssue.
  const silent = makeReaders(() => {});

  const must =
    <A extends unknown[], R>(name: string, fn: (...a: A) => R | null) =>
    (...a: A): R => {
      const r = fn(...a);
      if (r === null) {
        const path = a[1] as Path;
        if (legacy) {
          let json = '';
          try {
            json = ' when parsing ' + JSON.stringify(a[0]);
          } catch {
            /* bỏ qua */
          }
          throw new FieldError(pathToString(path), `Unexpected type of value${json}`);
        }
        const v = path.length ? getByPath(a[0], path) : a[0];
        throw new FieldError(pathToString(path), v === MISSING || v == null ? `thiếu ${name}` : `sai kiểu ${name} (${describe(v)})`);
      }
      return r;
    };

  const required = {
    string: must('chuỗi', silent.string),
    number: must('số', silent.number),
    boolean: must('true/false', silent.boolean),
    id: must('id', silent.id),
    enumOf: must('giá trị liệt kê', silent.enumOf),
    array: must('mảng', silent.array),
    date: must('ngày', silent.date),
  } as RequiredReaders;

  return { nullable, required };
}
