---
title: 'Học từ Facebook #156: Xoá chữ quanh @nhắc tên và link, ba kiểu thay đổi của thực thể trong Draft.js'
description: 'Bấm Backspace ở cuối "Nguyễn Văn An" trong một bình luận Facebook thì tên còn "Nguyễn Văn", vẫn là một lượt nhắc. Bấm vào giữa một thẻ địa điểm thì cả thẻ biến mất. Còn link thì sửa như chữ thường. Draft.js gắn cho mỗi thực thể một kiểu thay đổi (MUTABLE, IMMUTABLE, SEGMENTED) và dùng nó để quyết định một phép xoá thực sự xoá những gì; vùng chọn cắt ngang mép thực thể thì thực thể thành chữ thường; chữ gõ vào chỉ nối vào thực thể khi con trỏ nằm hẳn bên trong một thực thể MUTABLE. Bài này đọc removeRange, getCharacterRemovalRange, DraftEntitySegments, removeEntitiesAtEdges và getEntityKeyForSelection, rồi viết lại cho một khối văn bản.'
date: '2026-12-14T02:40'
series: facebook
seriesOrder: 156
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-entity-mutability.png
tags: ['facebook', 'draft-js', 'editor', 'mention', 'contenteditable']
---

Trong trình soạn thảo của Facebook, một lượt nhắc tên không chỉ là chữ màu xanh. Nó là một **thực thể** (entity): một đoạn chữ gắn với dữ liệu (id người được nhắc). Link cũng là thực thể, thẻ địa điểm cũng vậy. Câu hỏi khó không phải là tô màu chúng, mà là: khi người dùng bấm Backspace, chọn một vùng cắt ngang, hay gõ chữ ngay cạnh, thì thực thể đó thành ra thế nào?

[#116](/blogs/facebook-mention-strategies) đã nói về cách nhận ra một lượt nhắc khi đang gõ, và [#145](/blogs/facebook-editor-word-commands) về Backspace và xoá từ. Bài này nối hai bài đó: Draft.js (trình soạn thảo mã nguồn mở của Meta, giấy phép MIT) gắn cho mỗi thực thể một **kiểu thay đổi** (mutability), và mọi phép xoá, phép gõ đều đi qua nó.

> [!TIP]
> **Tóm tắt**
> - **Ba kiểu thay đổi**: `MUTABLE` sửa như chữ thường (link), `IMMUTABLE` chạm vào là xoá cả cục (thẻ không sửa được), `SEGMENTED` xoá từng từ (tên được nhắc).
> - **Chỉ áp dụng khi cả vùng xoá nằm trong một thực thể**: ký tự đầu và ký tự cuối của vùng xoá cùng một thực thể.
> - **Từng từ**: với `SEGMENTED`, chữ của thực thể được tách theo dấu cách, mọi từ chạm vùng xoá bị xoá cả, và lấy thêm một dấu cách khi chỉ chạm một đầu, để "Nguyễn Văn An" xoá lùi còn "Nguyễn Văn" chứ không phải "Nguyễn Văn ".
> - **Cắt ngang mép**: vùng xoá cắt vào bên trong một thực thể không phải `MUTABLE` thì thực thể đó mất hẳn (chữ còn, không còn là thực thể).
> - **Chữ gõ vào**: chỉ mang thực thể khi con trỏ nằm giữa hai ký tự cùng một thực thể `MUTABLE`. Gõ ngay sau một tên được nhắc thì ra chữ thường.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/entity-removal" title="Demo entity-removal" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/entity-removal" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/entityRemoval.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/entityRemoval.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một ô soạn thảo nhỏ tự xử lý bàn phím (mũi tên, Shift để chọn, Home/End, Backspace, Delete, gõ chữ), với một câu có ba thực thể: một tên được nhắc, một link và một thẻ địa điểm. Đổi kiểu thay đổi của từng thực thể bằng các ô chọn để thấy cùng một phím bấm cho kết quả khác. Dòng dưới ô ghi quy tắc vừa được dùng và vùng chữ thực sự bị xoá.

## Facebook làm thế nào?

### Thực thể và kiểu thay đổi

Trong Draft.js, mỗi ký tự của một khối văn bản có thể mang một khoá thực thể. Thực thể nằm trong một bảng riêng, gồm `type` (ví dụ `MENTION`, `LINK`), `mutability` và dữ liệu. Ý nghĩa của kiểu thay đổi theo tài liệu của Draft.js:

- **`MUTABLE`**: chữ của thực thể sửa tự do; sửa xong vẫn là thực thể. Hợp với link: sửa chữ hiển thị của link mà không mất địa chỉ.
- **`IMMUTABLE`**: chữ không được sửa từng phần. Xoá một ký tự là xoá cả thực thể; vùng chọn cắt vào thì thực thể mất.
- **`SEGMENTED`**: chữ gồm các "đoạn" cách nhau bằng dấu cách; xoá thì mất từng đoạn. Hợp với tên người: xoá lùi "Nguyễn Văn An" còn "Nguyễn Văn", vẫn trỏ tới cùng người.

### Xoá một vùng

`DraftModifier.removeRange` nhận vùng chọn và hướng xoá (lùi hay tới). Với vùng nằm trong một khối:

1. Lấy khoá thực thể của ký tự **đầu** vùng và ký tự **cuối** vùng.
2. Nếu hai khoá giống nhau và khác rỗng (cả vùng nằm trong một thực thể), gọi `getCharacterRemovalRange` để tính vùng **thực sự** bị xoá theo kiểu thay đổi, rồi xoá vùng đó.
3. Không thì gọi `removeEntitiesAtEdges` để gỡ các thực thể không sửa được bị cắt ở hai mép, rồi xoá đúng vùng chọn.

Backspace với con trỏ (không có vùng chọn) là xoá vùng một ký tự trước con trỏ theo hướng lùi; Delete là một ký tự sau con trỏ theo hướng tới. Nên Backspace ở cuối một tên được nhắc đi vào bước 2.

### Vùng thực sự bị xoá

`getCharacterRemovalRange` xét kiểu thay đổi:

- `MUTABLE`: giữ nguyên vùng chọn.
- `IMMUTABLE`: tìm đoạn liền nhau của thực thể chứa vị trí đầu vùng; xoá cả đoạn.
- `SEGMENTED`: gọi `DraftEntitySegments.getRemovalRange` với vùng chọn, chữ của thực thể và hướng xoá.

Hàm này còn có nhánh cho trường hợp đầu và cuối vùng thuộc hai thực thể khác nhau, nhưng `removeRange` chỉ gọi nó khi hai khoá giống nhau, nên các nhánh đó không bao giờ chạy qua đường này.

### Xoá từng từ

`DraftEntitySegments.getRemovalRange` là phần thú vị nhất:

1. Tách chữ của thực thể theo dấu cách.
2. Gắn dấu cách vào từ: xoá lùi thì dấu cách đi **sau** từ (`"Nguyễn "`, `"Văn "`, `"An"`), xoá tới thì đi **trước** (`"Nguyễn"`, `" Văn"`, `" An"`).
3. Duyệt các đoạn, lấy mọi đoạn có chạm vùng chọn.
4. Nếu vùng lấy được chạm **đúng một** đầu của thực thể, mở rộng thêm một ký tự: xoá lùi thì lùi điểm đầu một ký tự (nếu chưa ở đầu thực thể), xoá tới thì đẩy điểm cuối thêm một ký tự (nếu chưa ở cuối thực thể).

Ví dụ với "Nguyễn Văn An", Backspace ở cuối: vùng chọn là chữ "n" cuối, chạm đoạn `"An"`. Vùng lấy được chạm đầu cuối của thực thể mà không chạm đầu đầu, nên lùi thêm một ký tự để lấy dấu cách trước "An". Kết quả xoá `" An"`, còn "Nguyễn Văn" không dấu cách thừa. Backspace sau chữ "Văn": vùng chọn chạm đoạn `"Văn "`, không chạm đầu nào, xoá `"Văn "`, còn "Nguyễn An".

Bước 2 và bước 4 cùng nhắm một việc: sau mỗi lần xoá, chữ còn lại của thực thể không có dấu cách thừa ở đầu hay cuối.

### Cắt ngang mép

`removeEntitiesAtEdges` xét hai vị trí: đầu và cuối vùng chọn. Ở mỗi vị trí, nếu ký tự ngay trước và ngay sau cùng một thực thể (tức vị trí nằm hẳn bên trong thực thể) và thực thể đó không phải `MUTABLE`, nó gỡ khoá khỏi **cả** đoạn của thực thể. Chữ vẫn còn, nhưng không còn là lượt nhắc hay thẻ. Lý do: nửa cái tên còn lại không còn chắc là người đó nữa, và một thẻ `IMMUTABLE` bị cắt dở không còn nghĩa.

`DraftModifier.replaceText` (gõ đè lên vùng chọn) cũng gọi hàm này rồi xoá đúng vùng chọn, **không** áp quy tắc `IMMUTABLE` hay `SEGMENTED`.

### Chữ gõ vào mang thực thể nào

`getEntityKeyForSelection` quyết định khoá thực thể cho chữ sắp chèn:

- Con trỏ không có vùng chọn: ở đầu khối thì không có thực thể. Còn lại, lấy khoá của ký tự trước và ký tự sau con trỏ; chỉ khi hai khoá giống nhau mới xét tiếp.
- Có vùng chọn: lấy khoá của ký tự đầu vùng (trừ khi vùng bắt đầu ở cuối khối).
- Cuối cùng, chỉ giữ khoá nếu thực thể là `MUTABLE`.

Nên gõ chữ ngay sau "Nguyễn Văn An" ra chữ thường (ký tự sau con trỏ không thuộc tên), và gõ vào giữa một tên `SEGMENTED` cũng ra chữ thường. Gõ vào giữa chữ của một link thì chữ mới thành một phần của link.

## Viết lại

::: spoiler `src/lib/entityRemoval.ts`: khối có thực thể, vùng xoá theo kiểu thay đổi, xoá từng từ, gỡ ở mép, chữ gõ vào

```ts
/**
 * Xoá chữ trong trình soạn thảo có "thực thể" (entity): link, @nhắc tên, ảnh nhúng.
 * Mỗi thực thể có một kiểu thay đổi (mutability):
 * - MUTABLE: sửa thoải mái như chữ thường (link);
 * - IMMUTABLE: chạm vào là xoá cả cục (một thẻ không sửa được);
 * - SEGMENTED: xoá từng từ một (tên được nhắc: "Nguyễn Văn An" xoá lùi còn "Nguyễn Văn").
 * Nhát cắt chỉ chạm mép thực thể không sửa được thì thực thể đó thành chữ thường.
 * Ý tưởng từ DraftModifier.removeRange, getCharacterRemovalRange, DraftEntitySegments,
 * removeEntitiesAtEdges và getEntityKeyForSelection của Draft.js (mã nguồn mở, MIT).
 * Đây là bản viết lại gọn cho một khối văn bản, không phải mã gốc.
 */

export type Mutability = 'MUTABLE' | 'IMMUTABLE' | 'SEGMENTED';

export interface Entity {
  type: string;
  mutability: Mutability;
}

export type EntityMap = Readonly<Record<string, Entity>>;

/** Một khối văn bản: mỗi ký tự (đơn vị UTF-16) có thể gắn một khoá thực thể. */
export interface Block {
  text: string;
  entities: readonly (string | null)[];
}

/** Vùng chọn trong khối, start <= end. */
export interface Range {
  start: number;
  end: number;
}

export type Direction = 'backward' | 'forward';

export function makeBlock(parts: readonly (string | [text: string, key: string])[]): Block {
  let text = '';
  const entities: (string | null)[] = [];
  for (const p of parts) {
    const [t, key] = typeof p === 'string' ? [p, null] : p;
    text += t;
    for (let i = 0; i < t.length; i++) entities.push(key);
  }
  return { text, entities };
}

/** Các đoạn liền nhau mang khoá `key`. */
export function entityRanges(block: Block, key: string): Range[] {
  const out: Range[] = [];
  let start = -1;
  for (let i = 0; i <= block.entities.length; i++) {
    const on = i < block.entities.length && block.entities[i] === key;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      out.push({ start, end: i });
      start = -1;
    }
  }
  return out;
}

function rangeContaining(block: Block, key: string, offset: number): Range {
  const hits = entityRanges(block, key).filter((r) => offset >= r.start && offset <= r.end);
  if (hits.length !== 1) throw new Error(`cần đúng một đoạn của thực thể ${key} chứa vị trí ${offset}`);
  return hits[0];
}

/**
 * Vùng xoá cho thực thể SEGMENTED, theo DraftEntitySegments.getRemovalRange:
 * tách chữ của thực thể theo dấu cách, gắn dấu cách vào từ (xoá lùi: sau từ, xoá tới: trước từ),
 * lấy mọi từ chạm vùng chọn; nếu chỉ chạm một đầu thực thể thì lấy thêm một ký tự
 * để không để lại dấu cách thừa.
 */
export function segmentRemovalRange(selStart: number, selEnd: number, entityText: string, entityStart: number, direction: Direction): Range {
  const words = entityText.split(' ');
  const pieces = words.map((w, i) => {
    if (direction === 'forward') return i > 0 ? ` ${w}` : w;
    return i < words.length - 1 ? `${w} ` : w;
  });
  let pos = entityStart;
  let start: number | null = null;
  let end: number | null = null;
  for (const piece of pieces) {
    const pieceEnd = pos + piece.length;
    if (selStart < pieceEnd && pos < selEnd) {
      if (start === null) start = pos;
      end = pieceEnd;
    } else if (start !== null) break;
    pos = pieceEnd;
  }
  if (start === null || end === null) return { start: selStart, end: selEnd };
  const entityEnd = entityStart + entityText.length;
  const atStart = start === entityStart;
  const atEnd = end === entityEnd;
  if (atStart !== atEnd) {
    if (direction === 'forward') {
      if (end !== entityEnd) end++;
    } else if (start !== entityStart) start--;
  }
  return { start, end };
}

/** Vùng thật sự bị xoá khi cả vùng chọn nằm trong một thực thể. */
export function removalRangeWithinEntity(block: Block, sel: Range, direction: Direction, map: EntityMap, key: string): Range {
  const mutability = map[key]?.mutability ?? 'MUTABLE';
  if (mutability === 'MUTABLE') return sel;
  const r = rangeContaining(block, key, sel.start);
  if (mutability === 'IMMUTABLE') return r;
  return segmentRemovalRange(sel.start, sel.end, block.text.slice(r.start, r.end), r.start, direction);
}

/**
 * Nếu vị trí `offset` nằm hẳn bên trong một thực thể không phải MUTABLE (ký tự trước và sau
 * cùng khoá), gỡ khoá khỏi cả đoạn đó: chữ còn, nhưng không còn là thực thể.
 */
export function stripEntityAt(block: Block, offset: number, map: EntityMap): Block {
  const before = offset > 0 ? block.entities[offset - 1] : null;
  const after = offset < block.entities.length ? block.entities[offset] : null;
  if (!after || after !== before || map[after]?.mutability === 'MUTABLE') return block;
  const r = rangeContaining(block, after, offset);
  const entities = block.entities.slice();
  for (let i = r.start; i < r.end; i++) entities[i] = null;
  return { text: block.text, entities };
}

function cut(block: Block, r: Range): Block {
  return {
    text: block.text.slice(0, r.start) + block.text.slice(r.end),
    entities: [...block.entities.slice(0, r.start), ...block.entities.slice(r.end)],
  };
}

export interface RemovalResult {
  block: Block;
  removed: Range;
  caret: number;
  /** Cách đã dùng, để demo hiển thị. */
  rule: Mutability | 'plain' | 'edges';
}

/**
 * Xoá vùng chọn, như DraftModifier.removeRange cho một khối:
 * - đầu và cuối vùng chọn cùng một thực thể: theo kiểu thay đổi của thực thể;
 * - còn lại: gỡ thực thể không sửa được bị cắt ở hai mép, rồi xoá đúng vùng chọn.
 */
export function removeRange(block: Block, sel: Range, direction: Direction, map: EntityMap): RemovalResult {
  const s = Math.min(sel.start, sel.end);
  const e = Math.max(sel.start, sel.end);
  if (s === e) return { block, removed: { start: s, end: e }, caret: s, rule: 'plain' };
  const first = block.entities[s];
  const last = block.entities[e - 1];
  if (first && first === last) {
    const removed = removalRangeWithinEntity(block, { start: s, end: e }, direction, map, first);
    return { block: cut(block, removed), removed, caret: removed.start, rule: map[first]?.mutability ?? 'MUTABLE' };
  }
  const touched = first || last;
  let b = stripEntityAt(block, s, map);
  b = stripEntityAt(b, e, map);
  return { block: cut(b, { start: s, end: e }), removed: { start: s, end: e }, caret: s, rule: touched ? 'edges' : 'plain' };
}

/** Backspace với con trỏ (không xét cụm ký tự ghép; xem bài về xoá theo grapheme). */
export function backspace(block: Block, caret: number, map: EntityMap): RemovalResult {
  if (caret <= 0) return { block, removed: { start: 0, end: 0 }, caret: 0, rule: 'plain' };
  return removeRange(block, { start: caret - 1, end: caret }, 'backward', map);
}

export function deleteForward(block: Block, caret: number, map: EntityMap): RemovalResult {
  if (caret >= block.text.length) return { block, removed: { start: caret, end: caret }, caret, rule: 'plain' };
  return removeRange(block, { start: caret, end: caret + 1 }, 'forward', map);
}

/**
 * Chữ gõ vào có mang thực thể không, như getEntityKeyForSelection:
 * chỉ khi con trỏ nằm giữa hai ký tự cùng một thực thể MUTABLE.
 * Gõ ở mép link hay giữa một tên được nhắc thì ra chữ thường.
 */
export function entityForInsertion(block: Block, sel: Range, map: EntityMap): string | null {
  let key: string | null;
  if (sel.start === sel.end) {
    if (sel.start === 0) return null;
    const before = block.entities[sel.start - 1];
    key = before !== (block.entities[sel.start] ?? null) ? null : before;
  } else {
    key = sel.start === block.text.length ? null : block.entities[sel.start];
  }
  return key && map[key]?.mutability === 'MUTABLE' ? key : null;
}

export function insertText(block: Block, sel: Range, text: string, map: EntityMap): { block: Block; caret: number } {
  const key = entityForInsertion(block, sel, map);
  // Gõ đè lên vùng chọn: như replaceText, chỉ gỡ thực thể bị cắt ở mép rồi xoá đúng vùng chọn,
  // không áp quy tắc IMMUTABLE/SEGMENTED.
  const base = sel.start === sel.end ? block : cut(stripEntityAt(stripEntityAt(block, sel.start, map), sel.end, map), sel);
  const at = sel.start;
  return {
    block: {
      text: base.text.slice(0, at) + text + base.text.slice(at),
      entities: [...base.entities.slice(0, at), ...Array.from({ length: text.length }, () => key), ...base.entities.slice(at)],
    },
    caret: at + text.length,
  };
}
```

:::

## Đi qua code

Bản viết lại làm việc trên một khối văn bản: chuỗi chữ cộng mảng khoá thực thể cùng độ dài (mỗi phần tử ứng với một đơn vị UTF-16), thay cho cấu trúc bất biến của Draft.js.

- **`makeBlock(parts)`** dựng khối từ danh sách chữ thường và cặp `[chữ, khoá]`. **`entityRanges`** tìm các đoạn liền nhau của một khoá.
- **`segmentRemovalRange(selStart, selEnd, entityText, entityStart, direction)`** là bốn bước xoá từng từ ở trên.
- **`removalRangeWithinEntity`** chọn theo kiểu thay đổi: giữ nguyên, cả đoạn, hoặc từng từ.
- **`stripEntityAt(block, offset, map)`** gỡ khoá khỏi cả đoạn khi `offset` nằm hẳn bên trong một thực thể không phải `MUTABLE`.
- **`removeRange(block, sel, direction, map)`** là `DraftModifier.removeRange` cho một khối: cùng thực thể ở hai đầu thì theo kiểu thay đổi, không thì gỡ ở mép rồi cắt. Kết quả có `rule` để demo hiển thị quy tắc đã dùng.
- **`backspace`**, **`deleteForward`** là vùng một ký tự theo hướng lùi hoặc tới. Chúng không xét cụm ký tự ghép; việc đó ở [#145](/blogs/facebook-editor-word-commands).
- **`entityForInsertion`** là `getEntityKeyForSelection`. **`insertText`** gỡ ở mép, cắt vùng chọn như `replaceText`, rồi chèn chữ với khoá vừa tính.

## Tại sao không làm cách khác?

- **Thực thể là một nút không sửa được** (`contenteditable="false"`). Đơn giản, nhưng con trỏ hay nhảy lạ quanh nút đó, IME gõ tiếng Việt và tiếng Nhật dễ lỗi, và không xoá được từng từ.
- **Thực thể là chữ thường kèm định dạng**, sửa gì thì sửa. Xoá một chữ trong tên thì tên sai mà vẫn trỏ tới người cũ; chữ gõ ngay sau tên dính vào tên.
- **Một quy tắc cho mọi loại**. Link cần sửa được chữ hiển thị, tên cần mất từng phần, thẻ cần mất cả cục. Ba kiểu thay đổi là ba câu trả lời cho ba nhu cầu, đặt ở dữ liệu thực thể chứ không ở mã của từng plugin.

## Edge case và cạm bẫy

- **Tên không có dấu cách** (một chữ, hoặc tiếng Nhật, tiếng Trung). `SEGMENTED` khi đó chỉ có một đoạn và xoá cả tên, giống `IMMUTABLE`.
- **Nhiều dấu cách liền nhau.** Tách theo `' '` tạo ra đoạn rỗng; vùng xoá có thể lệch một ký tự. Chuẩn hoá khoảng trắng khi chèn lượt nhắc.
- **Hai lượt nhắc cùng một người đứng liền nhau** mang cùng khoá thì thành một đoạn. Draft.js tạo khoá mới cho mỗi lần chèn để tránh điều này; làm theo.
- **Hoàn tác.** Gỡ thực thể ở mép là một thay đổi không nhìn thấy (chữ không đổi). Gom nó vào cùng một bước hoàn tác với phép xoá, kẻo bấm Ctrl+Z một lần chỉ trả lại khoá mà không trả lại chữ.
- **Dán chữ** vào giữa một thực thể đi qua cùng `replaceText`; chữ dán chỉ mang thực thể khi thực thể là `MUTABLE`.
- **Vị trí theo UTF-16.** Emoji trong thẻ địa điểm chiếm hai đơn vị; con trỏ không được dừng giữa hai nửa. Demo bỏ qua nửa cặp khi di chuyển con trỏ.

## Dùng trong dự án

```ts
import { backspace, insertText, makeBlock, type EntityMap } from './entityRemoval';

const map: EntityMap = {
  m1: { type: 'MENTION', mutability: 'SEGMENTED' },
  l1: { type: 'LINK', mutability: 'MUTABLE' },
};

let block = makeBlock(['Cảm ơn ', ['Nguyễn Văn An', 'm1'], ' nhé']);
let caret = 'Cảm ơn Nguyễn Văn An'.length;

({ block, caret } = backspace(block, caret, map));
// block.text === 'Cảm ơn Nguyễn Văn nhé', 'Nguyễn Văn' vẫn mang khoá m1

({ block, caret } = insertText(block, { start: caret, end: caret }, '!', map));
// '!' không mang khoá: ký tự sau con trỏ không thuộc tên
```

Nếu bạn dùng Lexical (trình soạn thảo mới hơn của Meta), các chế độ của `TextNode` (`'token'`, `'segmented'`) là cùng ý tưởng; đoạn code trên có ích để hiểu chúng hoạt động thế nào.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { backspace, entityForInsertion, makeBlock, removeRange, type EntityMap } from './entityRemoval';

const map: EntityMap = {
  m: { type: 'MENTION', mutability: 'SEGMENTED' },
  p: { type: 'PLACE', mutability: 'IMMUTABLE' },
  l: { type: 'LINK', mutability: 'MUTABLE' },
};
const b = makeBlock(['Hi ', ['Nguyễn Văn An', 'm'], ' ', ['Hồ Gươm', 'p'], ' ', ['link', 'l']]);
const end = 'Hi Nguyễn Văn An'.length;

test('SEGMENTED xoá từng từ, không để dấu cách thừa', () => {
  expect(backspace(b, end, map).block.text.startsWith('Hi Nguyễn Văn ')).toBe(true);
  expect(backspace(b, end, map).removed).toEqual({ start: end - 3, end });
});

test('IMMUTABLE xoá cả cục', () => {
  const placeEnd = 'Hi Nguyễn Văn An Hồ Gươm'.length;
  expect(backspace(b, placeEnd, map).block.text).toBe('Hi Nguyễn Văn An  link');
});

test('cắt ngang mép thì thành chữ thường', () => {
  const r = removeRange(b, { start: 0, end: 5 }, 'backward', map);
  expect(r.rule).toBe('edges');
  expect(r.block.entities.every((k) => k !== 'm')).toBe(true);
});

test('gõ sau tên ra chữ thường, gõ giữa link thì thuộc link', () => {
  expect(entityForInsertion(b, { start: end, end }, map)).toBeNull();
  const mid = b.text.length - 2;
  expect(entityForInsertion(b, { start: mid, end: mid }, map)).toBe('l');
});
```

:::

## So với thư viện và chuẩn web

- **Draft.js** đã được Meta đưa vào kho lưu trữ (không còn phát triển); các hàm trong bài vẫn đọc được trong mã nguồn mở của nó.
- **Lexical**, trình soạn thảo thay thế của Meta, có `TextNode` với chế độ `normal`, `token` (xoá cả cục, giống `IMMUTABLE`) và `segmented` (xoá từng từ, giống `SEGMENTED`).
- **ProseMirror** và **Tiptap** thường làm lượt nhắc thành một nút nội tuyến không sửa được (`atom`); xoá là mất cả nút, không có xoá từng từ sẵn.
- **Slate** có `isVoid` và `isInline` cho phần tử; cách xoá từng phần phải tự viết trong `deleteBackward`.
- Trong series: [#116](/blogs/facebook-mention-strategies) (nhận ra lượt nhắc khi gõ), [#145](/blogs/facebook-editor-word-commands) (Backspace, xoá từ), [#149](/blogs/facebook-draft-paste-html) (dán HTML vào trình soạn thảo).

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
- **#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể** (bài này)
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




