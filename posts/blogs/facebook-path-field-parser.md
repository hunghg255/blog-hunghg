---
title: 'Học từ Facebook #293: Đọc trường JSON theo đường dẫn với nullable và required: dữ liệu sai thành false, số 0 bị lọc khỏi mảng, và "in true" làm sập chế độ không bao giờ ném'
description: 'recollectParser là bộ đọc tham số điều hướng trong công cụ cho Trang của Facebook: mỗi trường có đường dẫn, kiểu, và hai chế độ nullable (sai thì null) với required (sai thì ném lỗi). Bài này đọc cách nó ghép getByPath với các bộ đọc kiểu, chỉ ra ba chỗ lệch, và viết lại với báo lỗi theo đường dẫn, mảng giữ phần tử falsy và báo phần tử bị bỏ.'
date: '2026-12-24T18:30'
series: facebook
seriesOrder: 293
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-path-field-parser.png
tags: ['facebook', 'json', 'parsing', 'validation', 'typescript']
---

Tham số điều hướng (route params) đến từ URL, từ bộ nhớ phiên, từ một liên kết ai đó dán vào. Code nhận nó luôn phải trả lời hai câu: trường này có đúng kiểu không, và nếu không thì làm gì. Thư viện như Zod trả lời bằng cả một lược đồ. Facebook có một cách nhỏ hơn: mỗi lần đọc một trường là một lời gọi `parser.nullable.boolean(data, ['page', 'pinned'])`.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), module `recollectParser` cung cấp hai bộ hàm cùng tên: `nullable` (thiếu hoặc sai kiểu thì trả `null`) và `required` (thì ném lỗi). Tôi thấy nó được dùng trong các hàm như `parseBrandedContentRoutingParam`, đọc tham số điều hướng của công cụ nội dung có thương hiệu. Thiết kế gọn và dễ đọc ở nơi gọi. Có ba chỗ nó trả lời sai câu "đúng kiểu không".

> [!TIP]
> **Tóm tắt**
> - Mỗi bộ đọc lấy giá trị bằng `getByPath`, kiểm `typeof`, sai thì `null`. Bản `required` gọi bản `nullable` rồi ném nếu nhận `null`.
> - Lệch 1: dữ liệu gốc không phải object thì bước lấy giá trị trả `false` (từ biểu thức `a && …`), nên `boolean` đọc ra `false` như thể dữ liệu nói vậy.
> - Lệch 2: `array` lọc kết quả bằng `filter(Boolean)` để bỏ phần tử hỏng, nên `0`, `""` và `false` hợp lệ cũng bị bỏ.
> - Lệch 3: `getByPath` chỉ loại chuỗi và số trước khi dùng `in`, nên đi qua giá trị `true` thì ném `TypeError`, kể cả ở chế độ `nullable`.
> - Bản viết lại: đi đường dẫn chỉ qua object, `MISSING` khác với giá trị falsy, mảng giữ mọi phần tử đọc được và báo phần tử bị bỏ qua `onIssue`, lỗi `required` ghi đường dẫn và kiểu thực tế thay vì dump cả payload.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/path-field-parser" title="Demo Đọc trường theo đường dẫn" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/path-field-parser" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fieldParser.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fieldParser.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo đọc năm trường của tham số điều hướng một trang quản lý: `page.id (bắt buộc)`, `page.pinned`, `tabs` (mỗi phần tử phải là posts, videos hoặc insights), `counts` (mảng số) và `created` (số giây). Chọn payload: "Bình thường", "page là chuỗi id", "page là true", "Có số 0 trong counts", 'Tab lạ "reels"'. Với "Có số 0 trong counts", bản mới đọc `[0,0,3]`, bản gốc (bấm "Bật lỗi gốc") đọc `[3]`. Với "page là true", bản gốc sập cả `page.pinned` bằng `TypeError: Cannot use 'in' operator…` dù đó là bộ đọc nullable. Với 'Tab lạ "reels"', cả hai bản bỏ "reels", nhưng chỉ bản mới ghi dòng "bỏ qua tabs[1]". Ô "Trường gốc và mới khác nhau" đếm số dòng khác giữa hai bản.

## Facebook làm thế nào?

Một hàm lấy giá trị dùng chung cho mọi bộ đọc. Rút gọn, tên đặt lại:

```js
// recollectParser (rút gọn, tên đặt lại)
const read = (data, path, opts) => {
  const v = path.length > 0 ? data != null && typeof data === 'object' && getByPath(data, path) : data;
  return v == null ? (opts ? opts.defaultValue : null) : v;
};

const nullable = {
  boolean: (data, path, o) => { const v = read(data, path, o); return typeof v === 'boolean' ? v : null; },
  number: (data, path, o) => { const v = read(data, path, o); return typeof v === 'number' ? v : null; },
  fbid: (data, path) => { const v = read(data, path); return typeof v === 'string' ? v : null; },
  array: (data, path, item, o) => {
    const v = read(data, path, o);
    return !Array.isArray(v) ? null : v.map((x) => { try { return item(x); } catch { return null; } }).filter(Boolean);
  },
  // enum, string, dateTime, uri: cùng khuôn
};
```

Bản `required` bọc bản `nullable`:

```js
const required = {
  boolean: (data, path, o) => orThrow(data, path, nullable.boolean(data, path, o)),
  // ...
};
function orThrow(data, path, v) {
  if (v === null) throw new Error(`Unexpected type of value at path ${path} when parsing ${JSON.stringify(data)}`);
  return v;
}
```

Và `getByPath` (module dùng chung):

```js
function getByPath(obj, path, fallback) {
  for (const key of path) {
    if (obj && typeof obj !== 'string' && typeof obj !== 'number' && key in obj) obj = obj[key];
    else return fallback;
  }
  return obj;
}
```

## Bên trong: ba giá trị falsy trộn vào nhau

Ba lỗi cùng một gốc: code dùng tính "falsy" của JavaScript để mang thông tin "không có".

`data != null && typeof data === 'object' && getByPath(...)` là cách viết tắt quen thuộc. Khi `data` là một chuỗi (ví dụ cả tham số điều hướng bị lưu nhầm thành chuỗi JSON), biểu thức dừng ở vế thứ hai và trả **`false`**, không phải `undefined`. `false == null` là sai, nên `read` trả `false`, và `boolean` thấy `typeof false === 'boolean'`: kết quả là `false` hợp lệ. Trang đọc "không ghim" trong khi thật ra dữ liệu hỏng. Các bộ đọc khác vẫn trả `null` vì `false` không phải chuỗi hay số, nên chỉ `boolean` bị ảnh hưởng.

`filter(Boolean)` bỏ phần tử mà `item` ném lỗi (đã đổi thành `null`), nhưng cũng bỏ mọi phần tử đọc ra falsy. Với mảng số, `0` biến mất; với mảng chuỗi, `""` biến mất. Không có cảnh báo nào, nên "số lượt xem: 0, 0, 3" thành "3" và chỉ số các phần tử sau đó lệch đi.

`getByPath` loại `null`/`undefined` (qua `obj &&`), chuỗi và số, nhưng quên boolean và symbol. `'id' in true` là `TypeError`. Bộ đọc `nullable` không có `try`, nên lỗi này lọt ra ngoài chế độ vốn được hứa là "không bao giờ ném".

## Viết lại

::: spoiler `src/lib/fieldParser.ts`: bộ đọc trường theo đường dẫn với nullable, required và báo lỗi theo đường dẫn
```ts /**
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
```
:::

## Đi qua code

**`getByPath` và `MISSING`.** Chỉ đi tiếp khi giá trị hiện tại là object (kể cả mảng) và có khoá đó. Không có thì trả một `Symbol` riêng, nên "không có" không bao giờ trùng với `false`, `0` hay `""`. `read` đổi `MISSING` và `null` thành `defaultValue` hoặc `undefined`.

**`makeReaders(rep)`.** Một nhà máy tạo bộ đọc từ hàm báo lỗi. `nullable` dùng hàm báo thật (`onIssue`), còn `required` dùng bộ đọc im lặng rồi bọc bằng `must`: một trường sai chỉ ném một lỗi, không vừa báo vừa ném. Bộ đọc chỉ báo khi có giá trị nhưng sai kiểu; thiếu hẳn thì là chuyện bình thường của `nullable`.

**`number` và `date`** từ chối `NaN` và `Infinity` (`Number.isFinite`). **`id`** đòi chuỗi chỉ gồm chữ số, giống cách id của Facebook được truyền dưới dạng chuỗi để không mất chính xác.

**`array`** đọc từng phần tử trong `try`, giữ mọi kết quả (kể cả `0`), và báo phần tử hỏng với đường dẫn đầy đủ `tabs[1]` cùng lý do từ `FieldError.reason`.

**`must`** tạo `FieldError` có `path` và `reason` riêng: "thiếu id tại page.id" hay "sai kiểu id (number) tại page.id". Bản gốc nhét cả payload vào thông điệp lỗi; với tham số điều hướng có thể chứa token hay dữ liệu người dùng, lỗi đó đi thẳng vào log.

**`legacy: true`** dựng lại biểu thức `&&`, `getByPath` cũ, `filter(Boolean)` và thông điệp có JSON.

## Tại sao không làm cách khác?

- **Zod, Valibot, ArkType.** Mô tả cả object một lần, nhận kiểu TypeScript miễn phí và báo mọi lỗi kèm đường dẫn. Đổi lại là một phụ thuộc và một lược đồ phải giữ đồng bộ. Cách đọc từng trường hợp với code cũ, nơi mỗi màn hình chỉ đọc vài trường từ một payload chung.
- **Optional chaining (`data?.page?.pinned`).** Không ném, nhưng cũng không kiểm kiểu: `data?.page?.pinned` của `{ page: 'abc' }` là `undefined`, của `{ page: { pinned: 'yes' } }` là `'yes'`. Vẫn cần `typeof` ở mỗi chỗ.
- **`JSON.parse` với reviver.** Chạy trên mọi cặp khoá và giá trị, không biết đường dẫn mong đợi.
- **Ném ở `nullable` khi sai kiểu.** Mất ý nghĩa của "nullable". Báo qua `onIssue` để có log mà không làm vỡ màn hình.

## Edge case và cạm bẫy

- **Khoá kế thừa.** `in` thấy cả khoá trên prototype: đường dẫn `['toString']` trên một object thường sẽ "có". Nếu đọc dữ liệu không tin cậy, đổi sang `Object.hasOwn`.
- **`defaultValue` không được kiểm kiểu** ở cả hai bản: nó đi qua cùng phép `typeof`, nên một mặc định sai kiểu sẽ thành `null`.
- **Phần tử mảng đọc bằng `required`** (như demo) là để phần tử hỏng ném và bị bỏ. Đọc bằng `nullable` thì phần tử hỏng thành `null` và nằm lại trong mảng.
- **`date` nhận số giây**, theo quy ước của server Facebook; payload dùng mili giây sẽ thành một ngày ở năm hàng chục nghìn. Một kiểm tra khoảng (năm 2000 tới 2100) đáng thêm nếu nguồn không chắc.
- **Payload là chuỗi JSON** (bị `JSON.stringify` hai lần) là trường hợp làm lệch 1 xảy ra thật; bản mới trả `null` cho mọi trường và báo không có trường nào, nên hãy kiểm `typeof data === 'object'` ở cửa vào.

## Dùng trong dự án

```ts
import { createFieldParser } from './fieldParser';

const p = createFieldParser({ onIssue: (i) => logger.warn('route-param', i) });
const TAB = { POSTS: 'posts', VIDEOS: 'videos' } as const;

function parseRoute(params: unknown) {
  return {
    pageId: p.required.id(params, ['page', 'id']),                       // ném FieldError nếu thiếu
    pinned: p.nullable.boolean(params, ['page', 'pinned'], { defaultValue: false }),
    tabs: p.nullable.array(params, ['tabs'], (x) => p.required.enumOf(x, [], TAB)) ?? [],
  };
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { createFieldParser, FieldError } from './fieldParser';

describe('fieldParser', () => {
  it('dữ liệu gốc không phải object không thành false', () => {
    expect(createFieldParser().nullable.boolean('abc', ['pinned'])).toBe(null);
    expect(createFieldParser({ legacy: true }).nullable.boolean('abc', ['pinned'])).toBe(false);
  });

  it('mảng giữ số 0', () => {
    const num = (p: ReturnType<typeof createFieldParser>) => (x: unknown) => p.required.number(x, []);
    const fixed = createFieldParser();
    const old = createFieldParser({ legacy: true });
    expect(fixed.nullable.array({ c: [0, 1, 2] }, ['c'], num(fixed))).toEqual([0, 1, 2]);
    expect(old.nullable.array({ c: [0, 1, 2] }, ['c'], num(old))).toEqual([1, 2]);
  });

  it('phần tử hỏng bị bỏ và được báo kèm đường dẫn', () => {
    const issues: string[] = [];
    const p = createFieldParser({ onIssue: (i) => issues.push(`${i.path}: ${i.message}`) });
    expect(p.nullable.array({ s: [3, 'x', 4] }, ['s'], (x) => p.required.number(x, []))).toEqual([3, 4]);
    expect(issues).toEqual(['s[1]: sai kiểu số (string)']);
  });

  it('đi qua true không ném ở chế độ nullable', () => {
    expect(createFieldParser().nullable.string({ a: true }, ['a', 'b'])).toBe(null);
    expect(() => createFieldParser({ legacy: true }).nullable.string({ a: true }, ['a', 'b'])).toThrow(TypeError);
  });

  it('lỗi required ghi đường dẫn và kiểu, không dump payload', () => {
    try {
      createFieldParser().required.id({ page: { id: 5 } }, ['page', 'id']);
      throw new Error('không ném');
    } catch (e) {
      expect(e).toBeInstanceOf(FieldError);
      expect((e as FieldError).message).toBe('sai kiểu id (number) tại page.id');
    }
  });
});
```
:::

## So với thư viện và chuẩn web

- **Zod** (`z.object({ page: z.object({ id: z.string() }) }).safeParse`) báo lỗi theo đường dẫn `['page', 'id']` và không bao giờ lọc phần tử mảng: một phần tử sai làm cả mảng sai, trừ khi bạn tự viết `catch`.
- **Valibot** và **ArkType** cùng hướng, gọn hơn khi đóng gói.
- **lodash `get`** cho đường dẫn nhưng không kiểm kiểu; **`Object.hasOwn`** là cách kiểm khoá an toàn hơn `in`.
- **URLSearchParams** chỉ trả chuỗi; tham số điều hướng dạng JSON lồng nhau luôn cần một tầng đọc có kiểu như bài này.
- Trong series: [đọc route có kiểu](/blogs/facebook-typed-route-parse), [dựng URL route có kiểu](/blogs/facebook-typed-route-builder), [cache danh sách có phân trang](/blogs/facebook-paged-list-cache).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- **#293 Đọc trường JSON theo đường dẫn** (bài này)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




