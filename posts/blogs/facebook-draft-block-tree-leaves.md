---
title: 'Học từ Facebook #199: Cây lá của khối chữ trong Draft.js, decorator ghép, metadata dùng chung và so sánh bằng ==='
description: 'Một dòng trong ô soạn thảo Draft.js có chữ đậm, chữ nghiêng, một #hashtag và một @nhắc tên. Trước khi vẽ, BlockTree chia dòng đó thành cây hai tầng: các đoạn cùng decorator, rồi trong mỗi đoạn các lá cùng kiểu chữ. Mỗi lá là một span. Phép chia chỉ so bằng ===, và điều đó đúng nhờ CharacterMetadata dùng chung một đối tượng cho mọi ký tự cùng kiểu. Bài này đọc BlockTree, findRangesImmutable, CompositeDraftDecorator, CharacterMetadata và viết lại.'
date: '2026-12-14T09:50'
series: facebook
seriesOrder: 199
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-block-tree-leaves.png
tags: ['facebook', 'draft-js', 'rich-text', 'immutable', 'javascript']
---

Một ô soạn thảo có định dạng phải trả lời câu hỏi: dòng chữ này vẽ thành bao nhiêu thẻ? Vẽ mỗi ký tự một `<span>` thì đúng nhưng chậm và làm hỏng vùng chọn. Vẽ cả dòng một thẻ thì không thể hiện được chữ đậm ở giữa. Câu trả lời là gom các ký tự liền nhau có cùng định dạng.

Draft.js (MIT, trong `all.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) gom theo hai tầng, vì có hai loại "định dạng": decorator (một đoạn được vẽ bằng một component riêng, như hashtag hay link) và kiểu chữ (đậm, nghiêng). `BlockTree.generate` dựng cây đó, `EditorState` lưu nó trong `treeMap`, và `DraftEditorBlock.react` vẽ theo nó. Điều đáng học là cách làm cho phép so sánh rẻ: mọi thứ so bằng `===`.

> [!TIP]
> **Tóm tắt**
> - Mỗi ký tự có một `CharacterMetadata` gồm tập kiểu chữ (`OrderedSet`) và entity. `CharacterMetadata.create` tra một bể chung: cùng kiểu và entity thì trả **cùng một đối tượng**. Khối 10.000 ký tự thường chỉ có vài đối tượng metadata.
> - `CompositeDraftDecorator.getDecorations` tạo một mảng dài bằng chữ, mỗi ô là khoá decorator hoặc `null`. Các decorator chạy theo thứ tự; một đoạn khớp chỉ được nhận nếu **toàn bộ** còn trống, không thì bỏ cả đoạn. Khoá có dạng `"thứ tự decorator.thứ tự lần khớp"`.
> - `findRangesImmutable(list, so sánh, lọc, báo)` gom các phần tử liền nhau bằng nhau thành đoạn `[start, end)`.
> - Tầng 1: gom mảng decorator. Tầng 2: trong mỗi đoạn, gom `getStyle()` của từng ký tự, so bằng `===`. Khối rỗng có một lá `[0, 0]`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/block-tree" title="Demo block-tree" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/block-tree" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/blockTree.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/blockTree.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Gõ vào ô chữ hoặc thêm đoạn đậm, nghiêng theo vị trí. Phần xem trước vẽ đúng cây: nền màu là đoạn decorator, khung nét đứt là từng lá. Danh sách bên dưới in cây dạng chữ. Bấm "Đổi thứ tự ưu tiên" khi một link chứa `#` (ví dụ `https://react.dev/#hooks`): decorator đứng trước giành đoạn đó, decorator đứng sau bỏ cả lần khớp. Ô "Bản metadata dùng chung" chỉ tăng khi xuất hiện một tổ hợp kiểu chữ mới.

## Facebook làm thế nào?

### Metadata dùng chung

```js
// CharacterMetadata (rút gọn)
var EMPTY_SET = OrderedSet();
class CharacterMetadata extends Record({ style: EMPTY_SET, entity: null }) {
  getStyle() { return this.get("style"); }
  static applyStyle(m, s) { return CharacterMetadata.create(m.set("style", m.getStyle().add(s))); }
  static removeStyle(m, s) { return CharacterMetadata.create(m.set("style", m.getStyle().remove(s))); }
  static create(config) {
    if (!config) return EMPTY;
    var key = Map({ style: EMPTY_SET, entity: null }).merge(config);
    var found = pool.get(key);
    if (found) return found;
    var created = new CharacterMetadata(key);
    pool = pool.set(key, created);
    return created;
  }
  static fromJS({ style, entity }) {
    return new CharacterMetadata({ style: Array.isArray(style) ? OrderedSet(style) : style, entity: ... });
  }
}
var EMPTY = new CharacterMetadata();
var pool = Map([[Map({ style: EMPTY_SET, entity: null }), EMPTY]]);
```

Bể là một `Immutable.Map` có khoá là một `Map` khác. Map của Immutable so khoá theo giá trị (`hashCode` và `equals`), nên hai cấu hình giống nhau tìm ra cùng một bản. Mọi đường sửa kiểu chữ (`applyStyle`, `removeStyle`, `applyEntity`) đều đi qua `create`. `fromJS` thì dùng `new` trực tiếp, không qua bể.

### Gom thành đoạn

```js
// findRangesImmutable (gần như nguyên bản)
function findRanges(list, areEqual, filter, found) {
  if (!list.size) return;
  var cursor = 0;
  list.reduce((prev, next, i) => {
    if (!areEqual(prev, next)) {
      if (filter(prev)) found(cursor, i);
      cursor = i;
    }
    return next;
  });
  filter(list.last()) && found(cursor, list.count());
}
```

`reduce` không có giá trị đầu nên bắt đầu từ phần tử thứ hai, với `prev` là phần tử đầu.

### Decorator ghép

```js
// CompositeDraftDecorator (rút gọn)
getDecorations(block, contentState) {
  var out = Array(block.getText().length).fill(null);
  this.decorators.forEach((d, i) => {
    var n = 0;
    d.strategy(block, (start, end) => {
      if (allNull(out, start, end)) { fill(out, start, end, i + "." + n); n++; }
    }, contentState);
  });
  return List(out);
}
getComponentForKey(key) { return this.decorators[parseInt(key.split(".")[0], 10)].component; }
```

Khoá gồm hai phần để hai hashtag liền nhau (`#a#b` nếu strategy cho phép) vẫn là hai đoạn khác nhau: `"0.0"` và `"0.1"`.

### Cây hai tầng

```js
// BlockTree.generate (rút gọn)
generate(contentState, block, decorator) {
  var len = block.getLength();
  if (!len) return List.of(DecoratorRange({ start: 0, end: 0, decoratorKey: null, leaves: List.of(Leaf({ start: 0, end: 0 })) }));
  var ranges = [];
  var decorations = decorator ? decorator.getDecorations(block, contentState) : List(Repeat(null, len));
  var chars = block.getCharacterList();
  findRanges(decorations, (a, b) => a === b, () => true, (start, end) => {
    ranges.push(DecoratorRange({
      start, end, decoratorKey: decorations.get(start),
      leaves: leavesOf(chars.slice(start, end).toList(), start),
    }));
  });
  return List(ranges);
}
function leavesOf(chars, offset) {
  var leaves = [];
  findRanges(chars.map(c => c.getStyle()).toList(), (a, b) => a === b, () => true,
    (s, e) => leaves.push(Leaf({ start: s + offset, end: e + offset })));
  return List(leaves);
}
```

`EditorState` giữ một `treeMap` (khoá khối → cây) và chỉ dựng lại cây cho khối nào đổi, so khối cũ và mới bằng `!==`. Khi đổi decorator, nó dựng lại khối nào có `getDecorations` khác trước.

## Bên trong: vì sao `===` là đủ

Tầng 2 so `getStyle()` của hai ký tự bằng `===`. Hai `OrderedSet` cùng nội dung nhưng khác đối tượng sẽ là "khác nhau" và tạo hai lá. Phép so chỉ đúng khi mọi ký tự cùng kiểu dùng chung một tập. Bể của `CharacterMetadata` đảm bảo điều đó: hai ký tự cùng kiểu là cùng một đối tượng metadata, nên `getStyle()` trả cùng một tập.

Lợi ích có ba lớp:

1. **So sánh O(1).** Không phải so từng phần tử của tập kiểu chữ.
2. **Bộ nhớ.** Danh sách ký tự của một khối là một `List` các con trỏ tới vài đối tượng. Một bài dài 10.000 ký tự với ba kiểu chữ chỉ có vài metadata.
3. **Bỏ qua render.** `DraftEditorLeaf.shouldComponentUpdate` so `styleSet` mới và cũ bằng `!==` (xem bài [#196 về vùng chọn có hướng](/blogs/facebook-draft-directional-selection)). Nhờ bể, lá không đổi kiểu thì không vẽ lại.

Hai giới hạn của cách này:

- **Thứ tự trong tập.** Khoá bể chứa một `OrderedSet`. Theo tài liệu Immutable.js, hai tập có thứ tự chỉ bằng nhau khi cùng thứ tự, nên "đậm rồi nghiêng" và "nghiêng rồi đậm" là hai metadata khác nhau và tạo hai lá dù vẽ ra giống nhau. Tôi suy luận điều này từ cách Immutable so sánh, chưa chạy thử trên Draft.
- **`fromJS` không qua bể.** Metadata dựng bằng `fromJS` có tập kiểu chữ riêng; hai ký tự đậm dựng như vậy không còn `===` nhau. Trong bundle, `CharacterMetadata.fromJS` chỉ được gọi từ `ContentState.fromJS` (dựng lại nội dung từ object thường), và tôi không biết nội dung dựng theo đường đó có được vẽ thẳng hay không. Nếu bạn tự dựng nội dung, luôn đi qua `create`.

Tầng 1 cũng có một luật đáng chú ý: decorator sau gặp một đoạn đã có chủ thì **bỏ cả lần khớp**, không cắt bớt phần chồng. Link `https://a.com/#b` với hashtag đứng trước: hashtag chiếm `#b`, link không lấy được phần còn lại `https://a.com/` vì lần khớp của nó chồng lên ô đã có chủ. Kết quả là chữ link thường kèm một hashtag lạ. Thứ tự decorator quyết định.

## Viết lại

::: spoiler `src/lib/blockTree.ts`: bể metadata, gom đoạn, decorator ghép, dựng cây hai tầng

```ts /**
 * Viết lại ý tưởng của `BlockTree` + `CompositeDraftDecorator` + `CharacterMetadata` (Draft.js, MIT):
 * biến một khối văn bản có định dạng thành cây hai tầng để vẽ.
 * - Mỗi ký tự có metadata (tập style, entity). Metadata được "intern": hai ký tự cùng style và entity
 *   dùng chung MỘT đối tượng, nên so sánh bằng `===` là đủ và một khối 10.000 ký tự chỉ có vài đối tượng;
 * - tầng 1: các đoạn liền nhau cùng decorator (hashtag, mention, link...), ô không có decorator là null;
 * - tầng 2: trong mỗi đoạn, các lá liền nhau cùng style. Mỗi lá vẽ thành một <span>;
 * - decorator ghép: chạy từng strategy theo thứ tự, đoạn nào đã có decorator trước thì strategy sau
 *   bỏ qua CẢ đoạn nó tìm được (không cắt bớt). Khoá decorator là "thứ tự decorator.thứ tự lần khớp".
 * Khác bản gốc: khoá intern sắp xếp tên style, nên BOLD+ITALIC và ITALIC+BOLD là một (bản gốc dùng
 * OrderedSet của Immutable làm khoá).
 */

export interface CharMeta {
  readonly style: readonly string[];
  readonly entity: string | null;
}

const pool = new Map<string, CharMeta>();
const keyOf = (style: readonly string[], entity: string | null) => `${[...style].sort().join(',')}|${entity ?? ''}`;

export const EMPTY_META: CharMeta = meta([], null);

/** Lấy (hoặc tạo) metadata dùng chung cho một tổ hợp style + entity. */
export function meta(style: readonly string[], entity: string | null = null): CharMeta {
  const k = keyOf(style, entity);
  let m = pool.get(k);
  if (!m) {
    m = Object.freeze({ style: Object.freeze([...new Set(style)].sort()), entity });
    pool.set(k, m);
  }
  return m;
}

export function poolSize() {
  return pool.size;
}

export function applyStyle(m: CharMeta, s: string): CharMeta {
  return m.style.includes(s) ? m : meta([...m.style, s], m.entity);
}

export function removeStyle(m: CharMeta, s: string): CharMeta {
  return m.style.includes(s) ? meta(m.style.filter((x) => x !== s), m.entity) : m;
}

export interface Block {
  key: string;
  text: string;
  chars: CharMeta[];
}

export function plainBlock(key: string, text: string): Block {
  return { key, text, chars: Array.from({ length: text.length }, () => EMPTY_META) };
}

/** Đặt một style cho [start, end). Trả về khối mới, không sửa khối cũ. */
export function styleRange(b: Block, start: number, end: number, s: string, on = true): Block {
  const chars = b.chars.slice();
  for (let i = Math.max(0, start); i < Math.min(end, chars.length); i++) chars[i] = on ? applyStyle(chars[i], s) : removeStyle(chars[i], s);
  return { ...b, chars };
}

/**
 * Gom các phần tử liền nhau "bằng nhau" thành đoạn [start, end). `keep` lọc đoạn nào được báo.
 * Đây là `findRangesImmutable` của bản gốc, viết cho mảng thường.
 */
export function findRanges<T>(list: readonly T[], same: (a: T, b: T) => boolean, keep: (v: T) => boolean, found: (start: number, end: number) => void) {
  if (list.length === 0) return;
  let start = 0;
  for (let i = 1; i < list.length; i++) {
    if (!same(list[i - 1], list[i])) {
      if (keep(list[i - 1])) found(start, i);
      start = i;
    }
  }
  if (keep(list[list.length - 1])) found(start, list.length);
}

export type Strategy = (text: string, callback: (start: number, end: number) => void) => void;

export interface Decorator<C = string> {
  strategy: Strategy;
  component: C;
}

export function regexStrategy(re: RegExp): Strategy {
  return (text, cb) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(text))) {
      if (m[0].length === 0) {
        g.lastIndex++;
        continue;
      }
      cb(m.index, m.index + m[0].length);
    }
  };
}

export class CompositeDecorator<C = string> {
  private readonly list: Decorator<C>[];
  constructor(list: Decorator<C>[]) {
    this.list = list.slice();
  }

  /** Mảng dài bằng văn bản: mỗi ô là khoá decorator hoặc null. */
  getDecorations(text: string): (string | null)[] {
    const out: (string | null)[] = new Array(text.length).fill(null);
    this.list.forEach((d, i) => {
      let n = 0;
      d.strategy(text, (start, end) => {
        for (let k = start; k < end; k++) if (out[k] !== null) return; // đã có chủ: bỏ qua cả đoạn
        for (let k = start; k < end; k++) out[k] = `${i}.${n}`;
        n++;
      });
    });
    return out;
  }

  componentFor(key: string): C {
    return this.list[parseInt(key.split('.')[0], 10)].component;
  }
}

export interface LeafRange {
  start: number;
  end: number;
}

export interface DecoratorRange {
  start: number;
  end: number;
  decoratorKey: string | null;
  leaves: LeafRange[];
}

/** Dựng cây hai tầng cho một khối. Khối rỗng vẫn có một lá [0, 0] để còn chỗ đặt con trỏ. */
export function generateTree(block: Block, decorator?: CompositeDecorator<unknown> | null): DecoratorRange[] {
  const len = block.text.length;
  if (!len) return [{ start: 0, end: 0, decoratorKey: null, leaves: [{ start: 0, end: 0 }] }];
  const decorations = decorator ? decorator.getDecorations(block.text) : new Array<string | null>(len).fill(null);
  const out: DecoratorRange[] = [];
  findRanges(
    decorations,
    (a, b) => a === b,
    () => true,
    (start, end) => {
      const leaves: LeafRange[] = [];
      findRanges(
        block.chars.slice(start, end).map((c) => c.style),
        (a, b) => a === b, // đúng nhờ intern: cùng tổ hợp style là cùng một mảng
        () => true,
        (s, e) => leaves.push({ start: s + start, end: e + start }),
      );
      out.push({ start, end, decoratorKey: decorations[start], leaves });
    },
  );
  return out;
}

/** Số span sẽ vẽ, để thấy chỗ lợi của việc gom. */
export function countLeaves(tree: DecoratorRange[]): number {
  return tree.reduce((n, d) => n + d.leaves.length, 0);
}

export const HASHTAG = /#[\p{L}\p{N}_]+/u;
export const MENTION = /@[\p{L}\p{N}_.]+/u;
export const URL_RE = /https?:\/\/[^\s]+/u;
```

:::

## Đi qua code

- **`meta(style, entity)`** là `CharacterMetadata.create` cho mảng thường. Khoá bể là chuỗi tạo từ tên kiểu chữ **đã sắp xếp** cộng entity, nên thứ tự thêm kiểu không còn quan trọng. Đối tượng và mảng `style` bị `Object.freeze` để không ai sửa tại chỗ (sửa một bản là sửa cho mọi ký tự dùng chung nó).
- **`applyStyle`, `removeStyle`** trả lại chính đối tượng cũ nếu không có gì đổi, nên không tạo khoá mới vô ích.
- **`styleRange`** trả khối mới, mảng ký tự mới, giữ khối cũ nguyên vẹn, giống tinh thần bất biến của Draft.
- **`findRanges`** là `findRangesImmutable` viết bằng vòng `for` trên mảng.
- **`CompositeDecorator`** giữ đúng luật "bỏ cả đoạn" và dạng khoá `i.n`. Strategy nhận chuỗi chữ thay vì `ContentBlock`; nếu bạn cần entity (như decorator nhắc tên của Draft), truyền khối vào.
- **`regexStrategy`** bọc một biểu thức chính quy, tự thêm cờ `g` và bỏ qua lần khớp rỗng để không lặp vô hạn.
- **`generateTree`** dựng cây với mảng thường. So kiểu chữ bằng `===` trên mảng `style`, đúng nhờ bể.

## Tại sao không làm cách khác?

**Mỗi ký tự một span.** Đơn giản nhất và sai nhất: hàng nghìn nút DOM, kiểm tra chính tả của trình duyệt chia từ sai, vùng chọn và IME (gõ tiếng Việt, tiếng Nhật) hoạt động kém.

**Lưu khoảng định dạng (`[{start, end, style}]`) thay cho metadata từng ký tự.** Đây là cách của nhiều trình soạn thảo khác và của định dạng thô của Draft (`inlineStyleRanges`). Gọn khi lưu, nhưng mỗi lần gõ phải dịch mọi khoảng phía sau, và chồng khoảng phải tách. Metadata từng ký tự làm việc chèn và xoá trở thành thao tác trên danh sách; nhờ bể thì chi phí bộ nhớ thấp.

**So sánh sâu (`Immutable.is`) thay cho bể.** Đúng cả khi không dùng chung đối tượng, nhưng mỗi lần dựng cây phải so từng tập. Bể trả chi phí một lần lúc tạo.

**Cho decorator sau cắt bớt phần chồng.** Có vẻ "khôn" hơn, nhưng một link bị cắt còn `https://a.com/` sẽ trỏ sai chỗ. Bỏ cả lần khớp an toàn hơn: phần đó hiện thành chữ thường.

## Edge case và cạm bẫy

- **Bể chỉ lớn lên.** Bản gốc và bản viết lại đều không bao giờ xoá metadata khỏi bể. Mỗi tổ hợp kiểu chữ và entity một bản. Với entity (mỗi link, mỗi nhắc tên là một entity khác nhau), bể lớn theo số entity từng thấy trong phiên.
- **Khối rỗng vẫn có một lá.** Không có lá thì không có nút DOM để đặt con trỏ vào dòng trống.
- **Biểu thức chính quy có cờ `g` dùng chung.** `lastIndex` là trạng thái của đối tượng regex. `regexStrategy` tạo regex mới mỗi lần gọi để tránh lỗi khớp sót khi gọi xen kẽ.
- **Decorator đổi nhưng cây không dựng lại.** `EditorState` chỉ dựng lại khối có `getDecorations` khác trước. `CompositeDraftDecorator` trả một `List` mới mỗi lần nên luôn "khác"; một decorator tự viết có cache phải trả đối tượng mới khi kết quả đổi.
- **Ký tự ngoài BMP.** Độ dài và offset tính theo đơn vị UTF-16. Emoji chiếm hai ô; một strategy đếm theo code point sẽ lệch.

## Dùng trong dự án

Bể đối tượng dùng chung hợp với bất kỳ cấu trúc nào có nhiều phần tử mang ít tổ hợp thuộc tính: ô trong bảng tính (định dạng ô), ký tự trong trình soạn thảo code (màu cú pháp), điểm trên bản đồ (kiểu marker).

```ts
import { CompositeDecorator, HASHTAG, MENTION, generateTree, plainBlock, regexStrategy, styleRange } from './blockTree';

const decorator = new CompositeDecorator([
  { strategy: regexStrategy(MENTION), component: Mention },
  { strategy: regexStrategy(HASHTAG), component: Hashtag },
]);

function Line({ text, bold }: { text: string; bold: [number, number][] }) {
  const block = bold.reduce((b, [s, e]) => styleRange(b, s, e, 'BOLD'), plainBlock('l', text));
  return (
    <p>
      {generateTree(block, decorator).map((d) => {
        const leaves = d.leaves.map((l) => (
          <span key={l.start} style={{ fontWeight: block.chars[l.start].style.includes('BOLD') ? 700 : 400 }}>
            {text.slice(l.start, l.end)}
          </span>
        ));
        if (!d.decoratorKey) return leaves;
        const C = decorator.componentFor(d.decoratorKey);
        return <C key={d.start} text={text.slice(d.start, d.end)}>{leaves}</C>;
      })}
    </p>
  );
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { CompositeDecorator, HASHTAG, MENTION, URL_RE, countLeaves, findRanges, generateTree, meta, plainBlock, regexStrategy, styleRange } from './blockTree';

describe('blockTree', () => {
  it('metadata dùng chung, không phụ thuộc thứ tự kiểu chữ', () => {
    expect(meta(['BOLD', 'ITALIC'])).toBe(meta(['ITALIC', 'BOLD']));
    expect(meta([])).toBe(meta([], null));
    expect(meta(['BOLD'], 'e1')).not.toBe(meta(['BOLD']));
  });

  it('findRanges gom phần tử liền nhau', () => {
    const out: [number, number][] = [];
    findRanges([1, 1, 2, 2, 2, 1], (a, b) => a === b, () => true, (s, e) => out.push([s, e]));
    expect(out).toEqual([[0, 2], [2, 5], [5, 6]]);
  });

  it('decorator đứng trước giành đoạn, decorator sau bỏ cả lần khớp', () => {
    const tagFirst = new CompositeDecorator([
      { strategy: regexStrategy(HASHTAG), component: 'tag' },
      { strategy: regexStrategy(URL_RE), component: 'url' },
    ]);
    const d = tagFirst.getDecorations('https://a.com/#b');
    expect(d.filter((k) => k?.startsWith('1.'))).toHaveLength(0);
    expect(d.slice(14)).toEqual(['0.0', '0.0']);
  });

  it('cây hai tầng: đoạn decorator rồi lá theo kiểu chữ', () => {
    let b = plainBlock('k', 'Xin chào #react và @lan');
    b = styleRange(b, 4, 12, 'BOLD');
    const dec = new CompositeDecorator([
      { strategy: regexStrategy(HASHTAG), component: 'tag' },
      { strategy: regexStrategy(MENTION), component: 'mention' },
    ]);
    const tree = generateTree(b, dec);
    expect(tree.map((r) => [r.start, r.end, r.decoratorKey])).toEqual([[0, 9, null], [9, 15, '0.0'], [15, 19, null], [19, 23, '1.0']]);
    expect(tree[0].leaves).toEqual([{ start: 0, end: 4 }, { start: 4, end: 9 }]);
    expect(tree[1].leaves).toEqual([{ start: 9, end: 12 }, { start: 12, end: 15 }]);
    expect(countLeaves(tree)).toBe(6);
  });

  it('khối rỗng có một lá', () => {
    expect(generateTree(plainBlock('e', ''))).toEqual([{ start: 0, end: 0, decoratorKey: null, leaves: [{ start: 0, end: 0 }] }]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Lexical.** Mỗi đoạn chữ cùng định dạng là một `TextNode` riêng; trình soạn thảo tự gộp các nút liền nhau giống nhau (normalization), cùng mục tiêu với tầng 2 ở đây.
- **ProseMirror.** Lưu "marks" trên từng nút chữ và tự gộp nút liền nhau có cùng tập mark; mark được so bằng giá trị.
- **Flyweight pattern.** Tên chung cho kỹ thuật dùng chung đối tượng bất biến giữa nhiều chỗ; trình duyệt dùng nó cho kiểu tính toán của nút DOM.
- **CSS Custom Highlight API.** Tô màu đoạn chữ mà không thêm nút DOM; hợp cho tô cú pháp hay kết quả tìm kiếm, không thay được cấu trúc lá khi cần component.
- Trong series: [#196 vùng chọn có hướng](/blogs/facebook-draft-directional-selection), [#156 xoá chữ quanh thực thể trong Draft.js](/blogs/facebook-draft-entity-mutability), [#149 dán HTML vào trình soạn thảo](/blogs/facebook-draft-paste-html), [#143 khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar).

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
- **#199 Cây lá của khối chữ Draft.js** (bài này)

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




