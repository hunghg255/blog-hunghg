---
title: 'Học từ Facebook #213: Câu tìm kiếm có cấu trúc, dãy mảnh chữ và thực thể thay cho một chuỗi'
description: 'Gõ "ảnh của" rồi chọn "Lan" trong gợi ý của ô tìm kiếm Facebook: câu tìm kiếm lúc đó không còn là chuỗi "ảnh của Lan" mà là hai mảnh, một mảnh chữ và một mảnh thực thể có kiểu ent:user và uid. FacebarStructuredText giữ dãy mảnh đó: so khớp theo uid, kiểu phân tầng so theo tiền tố, trim và pad để gõ tiếp sau thực thể, và một khoá cache. Bài này đọc nó, chỉ ra hai thực thể khác nhau có thể trùng khoá cache, rồi viết lại bằng TypeScript.'
date: '2026-12-15T11:10'
series: facebook
seriesOrder: 213
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-facebar-structured-query.png
tags: ['facebook', 'search', 'typeahead', 'data-model', 'javascript']
---

Ô tìm kiếm trên cùng của facebook.com (tên nội bộ "Facebar") không chỉ nhận chữ. Gõ "ảnh của", chọn "Lan" trong gợi ý, gõ tiếp " ở ", chọn "Huế": hiển thị vẫn là một dòng chữ, nhưng máy chủ cần biết "Lan" là người có id 101 chứ không phải chữ "Lan", và "Huế" là địa điểm id 303. Gửi đi một chuỗi thì mất thông tin đó; gửi đi một cây phân tích thì quá nặng cho một ô nhập.

Facebook chọn ở giữa: câu tìm kiếm là một dãy mảnh. Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hai module `FacebarStructuredText` và `FacebarStructuredFragment` giữ mô hình này; `FacebarNavigation` chuyển dữ liệu từ máy chủ về đối tượng này trước khi dùng.

> [!TIP]
> **Tóm tắt**
> - Mỗi mảnh có chữ, kiểu phân tầng (`ent:user`, `ent:page`, `keyword:photos`), uid nếu là thực thể đã chọn, cờ "cục bộ" và tên nhóm.
> - `isType('ent')` khớp mọi `ent:*`; so từng tầng, không phân biệt hoa thường.
> - Hai câu "giống nhau" khi cùng số mảnh và từng cặp cùng uid, hoặc cùng chữ và kiểu nếu không có uid.
> - `trim()` bỏ mảnh trắng hai đầu; `pad()` thêm một mảnh khoảng trắng sau thực thể để gõ tiếp.
> - Khoá cache: mảnh thực thể viết thành `[[tầng-đầu::chữ]]`, nên `Lan` người và `Lan` Page trùng khoá.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/structured-query" title="Demo structured-query" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/structured-query" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/structuredQuery.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/structuredQuery.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "+ Lan (người)" rồi "Tìm": cache trượt, lưu khoá `"ảnh của [[ent::Lan]]"`. Bấm "Xoá mảnh cuối", "+ Lan (Page quán cà phê)", "Tìm" lần nữa: cache trúng cùng khoá và trả kết quả của người tên Lan, dòng log đỏ ghi kết quả đúng phải là gì. Bật "Khoá có uid" và thử lại: hai khoá khác nhau. Các nút `pad()`, `trim()` và các ô `matchType`, `endsOnType` cho thấy các phép trên dãy mảnh.

## Facebook làm thế nào?

### Một mảnh

```js
// FacebarStructuredFragment (rút gọn, đổi tên)
const RTL = /[֐-޿ࢠ-ࣿיִ-ﭏﭐ-ﻼ‎-‏‪-‮]/;
const sameCi = (a, b) => (a && b ? a.toLowerCase() == b.toLowerCase() : !a && !b);

class Fragment {
  constructor(d) {
    this.text = String(d.text);
    this.uid = d.uid ? String(d.uid) : null;
    this.type = d.type ? String(d.type) : null;
    this.isLocal = Boolean(d.isLocal);
    this.categoryName = d.categoryName || null;
  }
  typeParts() { return this._parts ??= this.type != null ? this.type.split(':') : []; }
  isType(...parts) {
    for (let i = 0; i < parts.length; i++) if (!sameCi(parts[i], this.typeParts()[i])) return false;
    return true;
  }
  isWhitespace() { return /^\s*$/.test(this.text); }
  hasRTL() { return RTL.test(this.text); }
  getHash(depth) {
    const t = depth != null ? this.typeParts().slice(0, depth).join(':') : this.type;
    return String(t) + '::' + this.text;
  }
}
```

### Dãy mảnh

```js
// FacebarStructuredText (rút gọn)
const TRAILING = /\s+$/;
class StructuredText {
  constructor(fragments) { this.fragments = fragments || []; this._hash = null; }

  matches(other, ignoreUid) {
    if (!other) return false;
    const a = this.fragments, b = other.fragments;
    return a.length == b.length && !a.some((f, i) => {
      const differs = !ignoreUid && f.uid
        ? f.uid != b[i].uid
        : f.text != b[i].text || f.type != b[i].type;
      return differs || f.isLocal != b[i].isLocal;
    });
  }
  trim() {
    let first = null, last = null;
    this.fragments.forEach((f, i) => { if (!f.isWhitespace()) { if (first === null) first = i; last = i; } });
    if (last === null) return new StructuredText([]);
    const out = this.fragments.slice(first, last + 1);
    out.push(replaceText(out.pop(), TRAILING, ''));    // chỉ bỏ khoảng trắng CUỐI
    return new StructuredText(out);
  }
  pad() {
    const last = this.getFragment(-1);
    return last && !TRAILING.test(last.text) && last.text !== ''
      ? new StructuredText(this.fragments.concat(textFragment(' ')))
      : this;
  }
  matchType(...parts) {
    let found = null;
    for (const f of this.fragments) {
      const hit = f.isType(...parts);
      if (hit && !found) found = f;
      else if (hit || !f.isWhitespace()) return null;
    }
    return found;
  }
  getHash() {
    return this._hash ??= this.fragments
      .map((f) => (f.uid ? '[[' + f.getHash(1) + ']]' : f.text))
      .join('');
  }
}
```

Còn có `hasType`, `endsOnType`, `isEmptyOrWhitespace`, `hasRTL`, `getLength`, `toString`, `toStruct` và `fromStruct`, `fromString`.

## Bên trong: vì sao là dãy mảnh

**Hiển thị và ý nghĩa đi cùng nhau.** `toString()` nối chữ các mảnh lại, đúng thứ người dùng thấy. `toStruct()` cho máy chủ danh sách `{text, type, uid}`. Một đối tượng phục vụ cả hai, không phải đồng bộ một chuỗi với một danh sách thực thể riêng (cách dễ lệch nhau nhất khi người dùng sửa chữ ở giữa).

**Kiểu phân tầng cho phép hỏi ở mức thô.** `ent:user`, `ent:page`, `ent:place` đều là `ent`. `hasType('ent')` trả lời "câu này đã có thực thể nào chưa", `hasType('ent', 'place')` trả lời "đã chọn địa điểm chưa". So từng tầng, truyền ít tầng hơn là so tiền tố. Ý tưởng giống namespace của sự kiện (`click.menu`) hay MIME type (`image/*`).

**`matchType` nhận ra câu "chỉ có một thực thể".** Người dùng chọn đúng một trang trong gợi ý rồi bấm Enter: câu là `[ent:page "Lan"]`, có thể thêm khoảng trắng hai bên. `matchType('ent')` trả về mảnh đó, và tôi đoán `FacebarNavigation` dùng kiểu kiểm tra này để đi thẳng tới trang của thực thể thay vì mở trang kết quả tìm kiếm.

**`pad` cho người dùng gõ tiếp.** Sau khi chọn "Lan", con trỏ đứng ngay sau thực thể. Chữ gõ tiếp phải thành một mảnh chữ mới, không dính vào thực thể. `pad()` thêm sẵn mảnh `" "`; `trim()` dọn lại trước khi gửi đi.

## Viết lại

::: spoiler `src/lib/structuredQuery.ts`: dãy mảnh chữ và thực thể

```ts /**
 * Viết lại ý tưởng của `FacebarStructuredText` + `FacebarStructuredFragment` (ô tìm kiếm trên cùng
 * của facebook.com): câu tìm kiếm không phải một chuỗi mà là một dãy mảnh. Mỗi mảnh có chữ, và có thể
 * có kiểu phân tầng (`ent:user`, `ent:page`, `keyword`...) cùng uid của thực thể đã chọn.
 * - isType(...parts): so từng tầng kiểu, không phân biệt hoa thường; truyền ít tầng hơn là so tiền tố;
 * - matches(): hai câu giống nhau khi cùng số mảnh và từng cặp cùng uid (nếu có uid), hoặc cùng chữ và
 *   kiểu (nếu không có uid, hoặc khi bỏ qua uid), và cùng cờ "cục bộ";
 * - trim(): bỏ mảnh trắng ở hai đầu và khoảng trắng cuối của mảnh cuối; pad(): thêm một mảnh " " nếu câu
 *   chưa kết thúc bằng khoảng trắng (để người dùng gõ tiếp sau một thực thể);
 * - matchType(): câu chỉ gồm đúng một mảnh có kiểu đó (cộng khoảng trắng) thì trả về mảnh đó;
 * - hash(): khoá cho cache, mảnh có uid viết thành `[[tầng-đầu::chữ]]`, mảnh thường giữ nguyên chữ.
 * Khác bản gốc: đối tượng bất biến bằng readonly; trim còn bỏ khoảng trắng đầu của mảnh đầu khi
 * `trimStart` bật (bản gốc chỉ bỏ ở cuối); hash có tuỳ chọn ghi cả uid.
 */

export interface FragmentInit {
  text: string;
  type?: string | null;
  uid?: string | number | null;
  isLocal?: boolean;
  categoryName?: string | null;
}

/** Dải ký tự RTL mà bản gốc kiểm (Hebrew, Arabic, Syriac, Thaana, dấu điều khiển hướng). */
export const RTL_RE = /[֐-޿ࢠ-ࣿיִ-ﭏﭐ-ﻼ‎-‏‪-‮]/;
const TRAILING_WS = /\s+$/;

function sameCi(a: string | undefined, b: string | undefined): boolean {
  if (a && b) return a.toLowerCase() === b.toLowerCase();
  return !a && !b;
}

export class Fragment {
  readonly text: string;
  readonly type: string | null;
  readonly uid: string | null;
  readonly isLocal: boolean;
  readonly categoryName: string | null;
  private parts: string[] | null = null;

  constructor(init: FragmentInit) {
    this.text = String(init.text);
    this.type = init.type ? String(init.type) : null;
    this.uid = init.uid != null && init.uid !== '' ? String(init.uid) : null;
    this.isLocal = Boolean(init.isLocal);
    this.categoryName = init.categoryName ?? null;
  }

  get typeParts(): string[] {
    return (this.parts ??= this.type != null ? this.type.split(':') : []);
  }

  get length(): number {
    return this.text.length;
  }

  /** isType('ent') khớp 'ent:user'; isType('ent', 'user') chỉ khớp 'ent:user'. */
  isType(...parts: string[]): boolean {
    return parts.every((p, i) => sameCi(p, this.typeParts[i]));
  }

  isWhitespace(): boolean {
    return /^\s*$/.test(this.text);
  }

  hasRTL(): boolean {
    return RTL_RE.test(this.text);
  }

  /** `tầng::chữ`; depth là số tầng kiểu giữ lại (mặc định giữ cả kiểu). */
  hash(depth?: number): string {
    const t = depth != null ? this.typeParts.slice(0, depth).join(':') : this.type;
    return `${String(t)}::${this.text}`;
  }

  withText(text: string): Fragment {
    return new Fragment({ text, type: this.type, uid: this.uid, isLocal: this.isLocal, categoryName: this.categoryName });
  }

  toStruct(): FragmentInit {
    return { text: this.text, type: this.type, uid: this.uid, isLocal: this.isLocal, categoryName: this.categoryName };
  }
}

export const textFragment = (text: string) => new Fragment({ text, type: 'text' });

export interface HashOptions {
  /** Ghi cả uid vào khoá (bản gốc không ghi, nên hai thực thể cùng chữ và cùng tầng đầu trùng khoá). */
  withUid?: boolean;
}

export class StructuredQuery {
  readonly fragments: readonly Fragment[];
  private hashCache = new Map<string, string>();

  constructor(fragments: readonly Fragment[] = []) {
    this.fragments = fragments;
  }

  static fromString(s: string): StructuredQuery {
    return new StructuredQuery([textFragment(s)]);
  }

  static fromStruct(list: FragmentInit[] | FragmentInit | null | undefined): StructuredQuery {
    if (!list) return new StructuredQuery([]);
    const arr = Array.isArray(list) ? list : [list];
    return new StructuredQuery(arr.map((f) => new Fragment(f)));
  }

  get count(): number {
    return this.fragments.length;
  }

  get length(): number {
    return this.fragments.reduce((n, f) => n + f.length, 0);
  }

  /** Chỉ số âm đếm từ cuối. */
  at(i: number): Fragment | undefined {
    return this.fragments[i >= 0 ? i : this.fragments.length + i];
  }

  matches(other: StructuredQuery | null | undefined, ignoreUid = false): boolean {
    if (!other) return false;
    const a = this.fragments;
    const b = other.fragments;
    if (a.length !== b.length) return false;
    return a.every((f, i) => {
      const g = b[i];
      const differs = !ignoreUid && f.uid ? f.uid !== g.uid : f.text !== g.text || f.type !== g.type;
      return !differs && f.isLocal === g.isLocal;
    });
  }

  trim(opts: { trimStart?: boolean } = {}): StructuredQuery {
    let first = -1;
    let last = -1;
    this.fragments.forEach((f, i) => {
      if (f.isWhitespace()) return;
      if (first === -1) first = i;
      last = i;
    });
    if (last === -1) return new StructuredQuery([]);
    const out = this.fragments.slice(first, last + 1);
    const tail = out[out.length - 1];
    const newTail = tail.text.replace(TRAILING_WS, '');
    if (newTail !== tail.text) out[out.length - 1] = tail.withText(newTail);
    if (opts.trimStart) {
      const head = out[0];
      const newHead = head.text.replace(/^\s+/, '');
      if (newHead !== head.text) out[0] = head.withText(newHead);
    }
    return new StructuredQuery(out);
  }

  pad(): StructuredQuery {
    const last = this.at(-1);
    if (last && last.text !== '' && !TRAILING_WS.test(last.text)) {
      return new StructuredQuery([...this.fragments, textFragment(' ')]);
    }
    return this;
  }

  /** Đúng một mảnh có kiểu đó, các mảnh còn lại toàn khoảng trắng. */
  matchType(...parts: string[]): Fragment | null {
    let found: Fragment | null = null;
    for (const f of this.fragments) {
      const hit = f.isType(...parts);
      if (hit && !found) found = f;
      else if (hit || !f.isWhitespace()) return null;
    }
    return found;
  }

  hasType(...parts: string[]): boolean {
    return this.fragments.some((f) => !f.isWhitespace() && f.isType(...parts));
  }

  endsOnType(...parts: string[]): boolean {
    const last = this.at(-1);
    return !!last && !last.isWhitespace() && last.isType(...parts);
  }

  isEmptyOrWhitespace(): boolean {
    return this.fragments.every((f) => f.isWhitespace());
  }

  isLocal(): boolean {
    return this.fragments.some((f) => f.isLocal);
  }

  hasRTL(): boolean {
    return this.fragments.some((f) => f.hasRTL());
  }

  hash(opts: HashOptions = {}): string {
    const key = opts.withUid ? 'uid' : 'plain';
    let h = this.hashCache.get(key);
    if (h === undefined) {
      h = this.fragments
        .map((f) => (f.uid ? `[[${f.hash(1)}${opts.withUid ? `#${f.uid}` : ''}]]` : f.text))
        .join('');
      this.hashCache.set(key, h);
    }
    return h;
  }

  toString(): string {
    return this.fragments.map((f) => f.text).join('');
  }

  toStruct(): FragmentInit[] {
    return this.fragments.map((f) => f.toStruct());
  }

  append(...fs: Fragment[]): StructuredQuery {
    return new StructuredQuery([...this.fragments, ...fs]);
  }
}
```

:::

## Đi qua code

- **`Fragment`** bất biến (các trường `readonly`); `withText` tạo mảnh mới thay vì sửa. `typeParts` được tính một lần.
- **`isType`** dùng `every`, trả về `true` khi không truyền tầng nào, giống vòng `for` của bản gốc.
- **`matches(other, ignoreUid)`** viết đúng điều kiện của bản gốc. Cờ `isLocal` luôn phải khớp, kể cả khi uid khớp.
- **`trim({ trimStart })`** mặc định giống bản gốc; bật `trimStart` để bỏ cả khoảng trắng đầu của mảnh đầu.
- **`hash({ withUid })`** mặc định giống bản gốc; bật `withUid` để ghi thêm `#uid`. Mỗi biến thể được nhớ riêng.
- **`append`** tiện cho việc thêm mảnh; bản gốc tạo đối tượng mới bằng `new` ở mọi chỗ.

## Tại sao không làm cách khác?

**Chuỗi có đánh dấu.** `"ảnh của @[101:Lan]"` như cách nhiều ô mention lưu. Gọn khi lưu, nhưng mọi phép (độ dài hiển thị, vị trí con trỏ, so khớp) phải phân tích lại chuỗi, và người dùng gõ đúng chuỗi đánh dấu thì bị hiểu nhầm thành thực thể. Dãy mảnh không có vấn đề đó.

**Cây cú pháp.** Một câu tìm kiếm có cấu trúc thật ("ảnh của bạn tôi ở Huế năm 2019") có thể phân tích thành cây. Việc đó làm ở máy chủ; client chỉ cần giữ những gì người dùng đã chọn và đã gõ, theo thứ tự.

**Mô hình của trình soạn thảo** (Draft.js, ProseMirror). Có thực thể, có phạm vi, có lịch sử hoàn tác. Quá nặng cho một ô một dòng; Facebook dùng Draft.js cho các ô soạn thảo nhiều dòng, còn ô tìm kiếm thì dùng dãy mảnh.

## Edge case và cạm bẫy

- **Khoá cache trùng.** `getHash` gọi `getHash(1)` trên mảnh thực thể: chỉ giữ tầng kiểu đầu và chữ, bỏ uid. `[ent:user "Lan" #101]` và `[ent:page "Lan" #202]` cùng khoá `[[ent::Lan]]`. Hai người cùng tên "Nguyễn Văn An" cũng trùng. Nếu khoá này dùng làm khoá cache kết quả, người dùng chọn người thứ hai có thể thấy kết quả của người thứ nhất. Tôi không thấy chỗ nào trong dump gọi `getHash` của câu tìm kiếm, nên không chắc nó có dùng cho cache hay không; có thể chính vì muốn gom các thực thể cùng tên mà tác giả bỏ uid.
- **`trim` chỉ bỏ khoảng trắng cuối.** Mảnh đầu `"  ảnh"` giữ nguyên hai khoảng trắng đầu. Các mảnh toàn khoảng trắng ở đầu thì bị bỏ, nên trường hợp này chỉ xảy ra khi khoảng trắng nằm chung một mảnh với chữ.
- **So sánh `==`.** Bản gốc so `uid` bằng `!=`; cả hai đã được `String()` lúc tạo mảnh nên không có bất ngờ. Riêng `uid` bằng `0` thì bị bỏ (`d.uid ? String(d.uid) : null`), tức mảnh có uid 0 bị coi như không có uid. Bản viết lại giữ uid 0.
- **`hasRTL` chỉ kiểm vài dải chữ.** Hebrew, Arabic, Syriac, Thaana và các dấu điều khiển hướng. Chữ N'Ko, Adlam hay Hanifi Rohingya (cũng viết từ phải sang trái) nằm ngoài các dải này. Đủ cho người dùng phổ biến, không đầy đủ; xem [#106](/blogs/facebook-bidi-paragraph-direction) cho cách đoán hướng đoạn văn.
- **`toString` không giữ ranh giới.** Hai câu khác cấu trúc có thể cùng `toString()`. Đừng dùng chuỗi hiển thị làm khoá cho bất cứ thứ gì phụ thuộc thực thể.

## Dùng trong dự án

```ts
import { Fragment, StructuredQuery, textFragment } from './structuredQuery';

let query = new StructuredQuery([textFragment('ảnh của ')]);

function onPickSuggestion(s: { name: string; kind: string; id: string }) {
  query = query.pad().append(new Fragment({ text: s.name, type: `ent:${s.kind}`, uid: s.id })).pad();
}

function onSubmit() {
  const q = query.trim();
  const single = q.matchType('ent');
  if (single) return navigate(`/${single.typeParts[1]}/${single.uid}`);
  const key = q.hash({ withUid: true });
  return cache.get(key) ?? fetchResults(q.toStruct());
}
```

Hợp với ô tìm kiếm có gợi ý thực thể, bộ lọc dạng "chip" (`tác giả: An`, `nhãn: lỗi`), ô nhập lệnh có tham số đã chọn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { Fragment, StructuredQuery, textFragment } from './structuredQuery';

const lanUser = new Fragment({ text: 'Lan', type: 'ent:user', uid: 101 });
const lanPage = new Fragment({ text: 'Lan', type: 'ent:page', uid: 202 });
const hue = new Fragment({ text: 'Huế', type: 'ent:place', uid: 303 });

describe('StructuredQuery', () => {
  it('kiểu phân tầng so theo tiền tố, không phân biệt hoa thường', () => {
    expect(lanUser.isType('ent')).toBe(true);
    expect(lanUser.isType('ENT', 'User')).toBe(true);
    expect(lanUser.isType('ent', 'page')).toBe(false);
  });

  it('trim bỏ mảnh trắng hai đầu và khoảng trắng cuối; pad thêm một mảnh trắng', () => {
    const q = new StructuredQuery([textFragment(' '), textFragment('ảnh của '), lanUser, textFragment('  ')]);
    expect(q.trim().toString()).toBe('ảnh của Lan');
    expect(q.trim().pad().count).toBe(3);
    expect(q.pad()).toBe(q);
  });

  it('matchType: đúng một thực thể, còn lại là khoảng trắng', () => {
    expect(new StructuredQuery([textFragment(' '), hue]).matchType('ent')).toBe(hue);
    expect(new StructuredQuery([textFragment('ảnh '), hue]).matchType('ent')).toBe(null);
    expect(new StructuredQuery([lanUser, hue]).matchType('ent')).toBe(null);
  });

  it('matches theo uid, hoặc theo chữ và kiểu khi bỏ qua uid', () => {
    const a = new StructuredQuery([lanUser]);
    const renamed = new StructuredQuery([new Fragment({ text: 'Lan Anh', type: 'ent:user', uid: 101 })]);
    expect(a.matches(renamed)).toBe(true);
    expect(a.matches(renamed, true)).toBe(false);
  });

  it('khoá của bản gốc trùng giữa hai thực thể cùng chữ', () => {
    const u = new StructuredQuery([textFragment('ảnh của '), lanUser]);
    const p = new StructuredQuery([textFragment('ảnh của '), lanPage]);
    expect(u.hash()).toBe('ảnh của [[ent::Lan]]');
    expect(u.hash()).toBe(p.hash());
    expect(u.hash({ withUid: true })).not.toBe(p.hash({ withUid: true }));
  });

  it('nhận ra chữ RTL', () => {
    expect(new StructuredQuery([textFragment('שלום')]).hasRTL()).toBe(true);
    expect(new StructuredQuery([textFragment('xin chào')]).hasRTL()).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Ô tìm kiếm có cú pháp của GitHub, Linear.** Lưu câu thành chuỗi (`is:open author:an`) và phân tích lại; đổi lại người dùng gõ tay được bộ lọc.
- **Downshift, React Aria Combobox.** Lo phần gợi ý và bàn phím; mô hình câu (chuỗi hay dãy mảnh) là việc của ứng dụng.
- **Lexical, Slate.** Có node thực thể trong ô một dòng nếu cần soạn phức tạp hơn, kèm hoàn tác và dán.
- Trong series: [#100 typeahead không nhảy, cache tiền tố](/blogs/facebook-typeahead-stable-results), [#132 chỉ mục ngược cho ô tìm bạn bè](/blogs/facebook-local-typeahead-index), [#116 mention](/blogs/facebook-mention-strategies), [#106 hướng đoạn văn](/blogs/facebook-bidi-paragraph-direction).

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
- **#213 Câu tìm kiếm có cấu trúc của Facebar** (bài này)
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




