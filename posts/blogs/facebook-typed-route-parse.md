---
title: 'Học từ Facebook #251: Đọc URL theo bảng kiểu của route, lỗi ngay khi dựng thay vì lúc dùng'
description: '#172 đã đọc cách Facebook dựng URL từ một mẫu có khai báo kiểu. XRequest là chiều ngược lại: nhận một URL, khớp với mẫu đường dẫn, rồi ép từng tham số theo tên kiểu như FBID, IntSet, NullableString, StringToIntMap. Bài này đọc ngữ pháp tên kiểu, luật get và getOptional, ba chỗ ép kiểu lỏng hơn tên gọi (Int không neo, FBID rỗng, Set đổi thứ tự), và viết lại có test.'
date: '2026-12-17T15:30'
series: facebook
seriesOrder: 251
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-typed-route-parse.png
tags: ['facebook', 'routing', 'url', 'typescript', 'validation']
---

Đọc tham số từ URL là việc ai cũng làm và ai cũng làm hơi ẩu. `new URLSearchParams(location.search).get('t')` cho một chuỗi hoặc `null`. Muốn một số nguyên thì `parseInt`, muốn danh sách id thì `split(',')`, muốn boolean thì so với `'1'` hay `'true'` tuỳ người viết. Mỗi chỗ đọc tự quyết, và URL lạ sẽ lọt qua chỗ nào quên kiểm.

[#172](/blogs/facebook-typed-route-builder) đã đọc phía dựng URL của Facebook: mỗi route có một mẫu đường dẫn và một bảng kiểu cho từng tham số, `setInt`, `setFBIDVector` kiểm kiểu trước khi ghép vào URL. Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `XRequest` là phía đọc của cùng hệ thống đó. Nó nhận mẫu, bảng kiểu và một URL, rồi cho đọc tham số bằng các hàm như `getFBID`, `getOptionalIntSet`.

> [!TIP]
> **Tóm tắt**
> - Mẫu như `/video/{video_id}/{?tab}/{*rest}`: đoạn chữ phải khớp đúng, `{x}` bắt buộc, `{?x}` tuỳ chọn, `{*x}` nuốt phần còn lại và chỉ được đứng cuối. Dấu `?` trong mẫu phải khớp với `required` trong bảng kiểu.
> - Giá trị lấy từ query trước, đoạn đường dẫn ghi đè. Thiếu tham số bắt buộc thì lỗi ngay trong constructor.
> - Tên kiểu là ngữ pháp đệ quy: `Int`, `Float`, `Bool`, `FBID`, `String`, `Enum` làm gốc; `NullableX`, `XVector`, `XSet`, `XKeyset`, `XToYMap` bọc ngoài.
> - `getX` đòi kiểu khớp bảng và tham số phải bắt buộc, hoặc có mặc định, hoặc là `Bool`. `getOptionalX` đòi tham số không bắt buộc và không có mặc định, trả `null` khi thiếu.
> - Ba chỗ lỏng: `Int` kiểm bằng `/-?\d+/` không neo nên `"12abc"` lọt; `FBID` rỗng lọt; `Set` bỏ trùng qua khoá object nên phần tử số ra theo thứ tự tăng dần.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/route-parse" title="Demo đọc URL theo bảng kiểu" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/route-parse" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/routeParse.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/routeParse.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng mẫu `/video/{video_id}/{?tab}` với bảng kiểu có `video_id` (FBID, bắt buộc), `tab` (String), `t` (Int, mặc định 0), `ids` (FBIDVector), `tags` (IntSet), `autoplay` (Bool) và `quality` (Enum chuỗi). Bấm "URL 1": id 19 chữ số giữ nguyên dạng chuỗi, `tags=3,1,2,1` ra `["1","2","3"]`. "URL 2" có `t=12abc`: hai ô "Kiểm Int kiểu gốc" và "Kiểm Int có neo" cho thấy bản gốc cho lọt còn bản viết lại chặn, và dòng `t` báo lỗi. "URL 3" cho `autoplay=false` ra `false` và `quality=hd`. "URL 4" thiếu `video_id` nên lỗi ngay khi dựng. "URL 5" sai đoạn chữ `video`. Có thể sửa URL trong ô nhập rồi bấm "Đọc".

## Facebook làm thế nào?

Constructor khớp mẫu với đường dẫn từng đoạn một:

```js
// XRequest constructor (rút gọn)
constructor(template, spec, uri) {
  this.spec = spec;
  this.data = { ...uri.getQueryData() };
  const tpl = template.split('/').filter(Boolean);
  const parts = uri.getPath().split('/').filter(Boolean);
  for (let i = 0; i < tpl.length; i++) {
    const m = /^\{(\?)?(\*)?(\w+)\}$/.exec(tpl[i]);
    if (!m) { invariant(tpl[i] === parts[i], 'path mismatch'); continue; }
    const optional = !!m[1], rest = !!m[2], name = m[3];
    invariant(!rest || i === tpl.length - 1, '{*x} must be last');
    invariant(hasOwn(spec, name), 'unknown param');
    spec[name].required ? invariant(!optional) : invariant(optional);
    if (parts[i]) this.data[name] = rest ? parts.slice(i).join('/') : parts[i];
  }
  for (const name of Object.keys(spec))
    invariant(!spec[name].required || hasOwn(this.data, name), 'missing required');
}
```

Ép kiểu là một hàm đệ quy theo tên kiểu:

```js
function coerce(type, raw, enumType) {
  switch (type) {
    case 'Bool':  return (raw && raw !== 'false' && raw !== '0') || false;
    case 'Int':   { const s = raw.toString(); invariant(/-?\d+/.test(s)); return s; }
    case 'Float': { const n = parseFloat(raw); invariant(!isNaN(n)); return n; }
    case 'FBID':  { const s = raw.toString();
                    for (const ch of s) invariant(ch >= '0' && ch <= '9'); return s; }
    case 'String': return raw.toString();
    case 'Enum':  return enumType === 0 ? coerce('Int', raw) : enumType === 1 ? coerce('String', raw) : raw;
  }
  let m;
  if ((m = /^Nullable(\w+)$/.exec(type))) return raw === null ? null : coerce(m[1], raw, enumType);
  if ((m = /^(\w+)Vector$/.exec(type))) return toList(raw).map((x) => coerce(m[1], x, enumType));
  if ((m = /^(\w+)(Set|Keyset)$/.exec(type))) {
    const obj = toList(raw).reduce((o, x) => ((o[x] = x), o), {});
    return Object.keys(obj).map((x) => coerce(m[1], x, enumType));
  }
  if ((m = /^(\w+)To(\w+)Map$/.exec(type))) { /* ép từng khoá và từng giá trị */ }
}
// toList: mảng thì giữ, chuỗi thì '' -> [], còn lại split(',')
```

Hai hàm đọc chung cho mọi kiểu:

```js
get(name, type) {          // getInt, getFBID, getIntSet... đều gọi hàm này
  const p = this.check(name, type);   // tên phải có trong bảng, kiểu phải khớp
  if (!hasOwn(this.data, name) && p.defaultValue != null) {
    invariant(!p.required);
    return coerce(type, p.defaultValue, p.enumType);
  }
  invariant(p.required || type === 'Bool' || p.defaultValue != null, 'use getOptional');
  return coerce(type, this.data[name], p.enumType);
}
getOptional(name, type) {
  const p = this.check(name, type);
  invariant(!p.required); invariant(p.defaultValue == null);
  return hasOwn(this.data, name) ? coerce(type, this.data[name], p.enumType) : null;
}
```

## Bên trong: hợp đồng giữa bảng kiểu và chỗ đọc

**Lỗi sớm.** Mọi kiểm tra về hình dạng URL nằm trong constructor: đường dẫn sai, thiếu tham số bắt buộc, mẫu với bảng kiểu lệch nhau. Controller nhận được một `XRequest` thì biết chắc URL đúng mẫu. Kiểm tra giá trị (chuỗi có phải số không) thì xảy ra lúc đọc, vì có tham số controller không bao giờ đọc tới.

**Kiểm cả chỗ đọc.** `check` đòi kiểu ở chỗ gọi khớp kiểu trong bảng. Gọi `getInt('video_id')` khi bảng ghi `FBID` là lỗi, dù giá trị trông như số nguyên. Hai hàm `get` và `getOptional` cũng mã hoá một hợp đồng: tham số không bắt buộc và không có mặc định thì chỗ đọc phải xử lý `null`, nên phải gọi `getOptional`. Gọi nhầm là lỗi ngay ở lần chạy đầu tiên, không đợi tới lúc tham số vắng mặt trên production. `Bool` được miễn vì thiếu tức là `false`.

**Id là chuỗi.** `Int` và `FBID` trả về chuỗi số. Id của Facebook dài tới 19 chữ số, vượt `Number.MAX_SAFE_INTEGER` (16 chữ số). `parseInt('1234567890123456789')` cho `1234567890123456800`. Giữ nguyên chuỗi tránh hẳn chuyện đó; [#185](/blogs/facebook-view-state-url-roundtrip) có cùng lưu ý khi ghi id ra URL.

**Ngữ pháp tên kiểu.** Năm mẫu regex đủ cho mọi tổ hợp: `NullableFBIDVector`, `StringToIntMap`, `EnumKeyset`. Mỗi lớp bọc bóc đúng một tiền tố hoặc hậu tố rồi gọi lại chính hàm ép. Thứ tự kiểm quan trọng: `Nullable` trước `Vector`, nên `NullableIntVector` là "có thể null, nếu không thì là vector Int". Không có kiểu "vector các phần tử có thể null", vì danh sách cách nhau dấu phẩy không có cách viết null.

**Ba chỗ lỏng.** Thứ nhất, `/-?\d+/.test(s)` không có `^` và `$`, nên chỉ cần chuỗi chứa một chữ số: `"12abc"`, `"abc1"`, `"1.5"` đều lọt. Giá trị trả về là chính chuỗi đó, nên controller nhận `"12abc"` dưới tên `Int`. Thứ hai, vòng kiểm `FBID` chạy qua từng ký tự, chuỗi rỗng không có ký tự nào nên lọt. Thứ ba, `Set` bỏ trùng bằng cách gán vào object rồi lấy `Object.keys`. JavaScript xếp khoá dạng số nguyên (tới 2³² − 2) theo thứ tự tăng dần trước mọi khoá khác, nên `tags=3,1,2` ra `["1","2","3"]`. Với `Set` thì thứ tự có lẽ không quan trọng, nhưng một FBID 19 chữ số không phải "chỉ số mảng" nên giữ thứ tự chèn: cùng một hàm cho hai kiểu thứ tự khác nhau tuỳ độ dài số. Tôi đoán chỗ Int không neo là sơ suất vì thông báo lỗi đi kèm là "không phải số nguyên"; còn thứ tự Set có thể chỉ là hệ quả không ai để ý.

## Viết lại

::: spoiler `src/lib/routeParse.ts`: khớp mẫu, ngữ pháp kiểu đệ quy, get và getOptional
```ts /**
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
```
:::

## Đi qua code

`coerce` có `switch` cho sáu kiểu gốc rồi bốn regex cho lớp bọc. `Int` dùng `isInt` có neo; `isIntLegacy` giữ regex gốc để demo so. `FBID` dùng `/^\d+$/`, chặn chuỗi rỗng. `Float` vẫn dùng `parseFloat` như bản gốc, nên `"1.5kg"` vẫn ra `1.5`; muốn chặt thì thêm regex số thực.

`splitList` là bước "mảng thì giữ, chuỗi rỗng thì mảng rỗng, còn lại cắt dấu phẩy". Query lặp lại (`?ids=1&ids=2`) cho mảng nếu tầng trên gom thành mảng, còn `?ids=1,2` cho chuỗi; cả hai đi qua cùng một đường.

`Set` và `Keyset` cố ý giữ cách bỏ trùng qua khoá object để kết quả giống bản gốc, có ghi chú ngay trong code. Muốn giữ thứ tự xuất hiện thì đổi sang `[...new Set(list)]`.

`TypedRequest` chép query vào `data`, cắt mẫu và đường dẫn thành đoạn, khớp từng đoạn. Đoạn chữ lệch thì ném `RouteError` kèm đường dẫn. Tham số `{*x}` lấy `parts.slice(i).join('/')`. Sau vòng lặp là bước kiểm tham số bắt buộc. `get` và `getOptional` giữ đúng hợp đồng của bản gốc; `check` đứng đầu cả hai.

Lỗi là `RouteError`, một lớp con của `Error`, để nơi gọi phân biệt "URL sai" (trả 404 hay chuyển hướng) với lỗi lập trình khác.

## Tại sao không làm cách khác?

**Schema validator chung (Zod, Valibot).** `z.object({ t: z.coerce.number().int() })` làm được phần ép kiểu và báo lỗi tốt hơn. Cái nó không có sẵn là mẫu đường dẫn và hợp đồng `get`/`getOptional` gắn với từng route. Nhiều router hiện đại (TanStack Router với `validateSearch`) ghép hai thứ đó lại, cùng tinh thần với XRequest.

**Kiểu là tên chuỗi thay vì kiểu TypeScript.** Bản gốc viết trước khi Flow và TypeScript đủ mạnh để suy kiểu từ mẫu chuỗi. Tên kiểu dạng chuỗi có lợi là giống hệt bảng kiểu phía server (bản PHP/Hack của XController), sinh tự động từ cùng một nguồn. Bản viết lại giữ chuỗi để bám bản gốc; trong dự án mới, template literal types của TypeScript suy được kiểu tham số từ mẫu đường dẫn.

**Ép kiểu lúc dựng thay vì lúc đọc.** Ép hết trong constructor thì một tham số rác mà controller không dùng cũng làm hỏng cả trang. Bản gốc chỉ kiểm hình dạng ở constructor, giá trị để lúc đọc.

**Trả number cho Int.** Tiện hơn cho số nhỏ nhưng sai với id lớn. Hai kiểu riêng `Int` và `FBID` đều trả chuỗi; nơi gọi tự đổi khi biết số nhỏ.

## Edge case và cạm bẫy

- **Đoạn đường dẫn thừa.** Mẫu `/video/{video_id}/{?tab}` không kiểm phần sau `tab`, nên `/video/1/comments/rác` vẫn khớp. Cần chặt thì so số đoạn khi mẫu không có `{*x}`.
- **Đường dẫn ghi đè query.** `/video/1?video_id=2` cho `video_id` là `1`. Đây là chủ ý, nhưng log cả hai giá trị khi chúng khác nhau giúp tìm link sai.
- **`Bool` là chuỗi gì?** `"0"`, `"false"`, chuỗi rỗng là false; mọi chuỗi khác, kể cả `"no"` hay `"off"`, là true.
- **Giá trị đã giải mã.** Mẫu so đoạn đường dẫn thô. `/video/abc%20def` có đoạn `abc%20def`; nhớ `decodeURIComponent` trước khi so hoặc ép. `{*x}` nối lại bằng `/`, nên `%2F` trong một đoạn sẽ không phân biệt được với dấu `/` thật nếu giải mã trước.
- **Khoá `__proto__`.** `XToYMap` ghi vào object thường. Query có khoá `__proto__` có thể đổi prototype của kết quả. Dùng `Object.create(null)` hoặc `Map` cho dữ liệu từ ngoài.
- **Mặc định cũng phải qua ép kiểu.** Mặc định khai trong bảng đi qua `coerce` như giá trị thật, nên viết `defaultValue: '0'` hay `0` đều ra chuỗi `"0"` cho `Int`.

## Dùng trong dự án

Một bảng kiểu cho mỗi route, dùng chung cho cả dựng và đọc, là cách gọn để giữ link nội bộ và link từ ngoài vào cùng một chuẩn.

```ts
const VIDEO = {
  template: '/video/{video_id}/{?tab}',
  spec: {
    video_id: { type: 'FBID', required: true },
    tab: { type: 'String' },
    t: { type: 'Int', defaultValue: 0 },
    autoplay: { type: 'Bool' },
  },
} as const;

export function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  try {
    const req = new TypedRequest(VIDEO.template, VIDEO.spec, url.pathname, Object.fromEntries(url.searchParams));
    return { id: req.get('video_id', 'FBID'), tab: req.getOptional('tab', 'String'), t: Number(req.get('t', 'Int')) };
  } catch (e) {
    if (e instanceof RouteError) throw new Response('Not found', { status: 404 });
    throw e;
  }
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, test } from 'vitest';
import { RouteError, TypedRequest, coerce, isIntLegacy } from './routeParse';

const SPEC = {
  video_id: { type: 'FBID', required: true },
  tab: { type: 'String' },
  t: { type: 'Int', defaultValue: '0' },
  tags: { type: 'IntSet' },
  autoplay: { type: 'Bool' },
};

describe('routeParse', () => {
  test('khớp mẫu và đọc tham số theo kiểu', () => {
    const r = new TypedRequest('/video/{video_id}/{?tab}', SPEC, '/video/1234567890123456789/comments', { tags: '3,1,2,1' });
    expect(r.get('video_id', 'FBID')).toBe('1234567890123456789');
    expect(r.getOptional('tab', 'String')).toBe('comments');
    expect(r.get('t', 'Int')).toBe('0');
    expect(r.getOptional('tags', 'IntSet')).toEqual(['1', '2', '3']);
    expect(r.get('autoplay', 'Bool')).toBe(false);
  });

  test('đoạn đường dẫn ghi đè query; {*rest} nuốt phần còn lại', () => {
    const r = new TypedRequest('/files/{*path}', { path: { type: 'String', required: true } }, '/files/a/b/c.txt', { path: 'x' });
    expect(r.get('path', 'String')).toBe('a/b/c.txt');
  });

  test('lỗi ngay khi dựng: sai chữ, thiếu bắt buộc, dấu ? không khớp bảng', () => {
    expect(() => new TypedRequest('/video/{video_id}', SPEC, '/watch/1')).toThrow(RouteError);
    expect(() => new TypedRequest('/video/{video_id}', SPEC, '/video')).toThrow(/thiếu tham số bắt buộc/);
    expect(() => new TypedRequest('/video/{video_id}/{tab}', SPEC, '/video/1/x')).toThrow(/thiếu dấu \?/);
  });

  test('kiểu đệ quy', () => {
    expect(coerce('NullableInt', null)).toBeNull();
    expect(coerce('FBIDVector', '11,22')).toEqual(['11', '22']);
    expect(coerce('StringToIntMap', { a: '1', b: '-2' })).toEqual({ a: '1', b: '-2' });
    expect(coerce('Enum', '3', 0)).toBe('3');
  });

  test('Int có neo: "12abc" bị chặn, phép kiểm gốc thì lọt', () => {
    expect(isIntLegacy('12abc')).toBe(true);
    expect(() => coerce('Int', '12abc')).toThrow(RouteError);
    expect(() => coerce('FBID', '')).toThrow(RouteError);
  });

  test('đọc sai kiểu hoặc sai hàm thì ném', () => {
    const r = new TypedRequest('/video/{video_id}/{?tab}', SPEC, '/video/1');
    expect(() => r.get('video_id', 'Int')).toThrow(/có kiểu FBID/);
    expect(() => r.get('tab', 'String')).toThrow(/getOptional/);
    expect(r.getOptional('tab', 'String')).toBeNull();
  });
});
```
:::

## So với thư viện và chuẩn web

- **URLPattern** (chuẩn web mới) khớp mẫu như `/video/:id/:tab?` và trả các nhóm tên, nhưng không ép kiểu.
- **TanStack Router** có `validateSearch` và `params.parse` cho từng route, suy kiểu bằng TypeScript; **React Router** có `useParams` trả chuỗi, ép kiểu để người dùng tự làm.
- **Zod** với `z.coerce` và **Valibot** ép và kiểm giá trị chuỗi; ghép với URLPattern là được gần hết XRequest.
- **`path-to-regexp`** (Express) có cú pháp `:name?` và `:name*` tương ứng `{?x}` và `{*x}`.
- Trong series: [#172 dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder), [#155 đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing), [#185 cả màn hình Messenger trong một URL](/blogs/facebook-view-state-url-roundtrip).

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
- **#251 Đọc URL theo bảng kiểu của route** (bài này)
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
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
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




