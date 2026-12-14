---
title: 'Học từ Facebook #190: Đổi ":)" thành emoji đúng lúc, biên của một "từ" và con trỏ đang gõ dở'
description: 'Gõ ":)" trong ô bình luận facebook.com thì nó thành emoji, nhưng "a:)" hay ":))" thì không, và gõ ":-" rồi "P" vẫn ra ":-P". EmoticonsList ghép mọi mặt cười vào một biểu thức có biên trái, biên phải và lookahead cấm ")" theo sau. Hàm thay trong ô soạn thảo bỏ qua mặt cười đang sát con trỏ, đoạn đã có entity và lúc đang chọn chữ. Bài này đọc các module đó, chỉ ra vì sao biên phải bị "ăn" làm ":) :)" chỉ đổi được mặt đầu ở một chỗ, và viết lại bằng lookbehind.'
date: '2026-12-14T08:20'
series: facebook
seriesOrder: 190
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-emoticon-boundary-replace.png
tags: ['facebook', 'regex', 'emoji', 'editor', 'javascript']
---

Đổi mặt cười chữ thành emoji nghe như một dòng `replace`. Viết `text.replaceAll(':)', '🙂')` là có ngay bug: đường link `http://a.b/:)x`, mã nguồn `f(a:)`, chuỗi `:)))` của người đang cười lớn, tất cả bị đổi. Trong ô soạn thảo còn khó hơn: người dùng gõ `:` rồi `-` rồi `P`. Đổi ngay khi thấy `:-` khớp một mẫu nào đó là cắt ngang chữ đang gõ.

Facebook xử lý chuyện này ở ba chỗ. `EmoticonsList` (file `2.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) giữ danh sách và biểu thức chính quy. `EmoticonRenderer` và `iterateEmoticons` dùng nó để vẽ tin nhắn đã gửi. `replaceEmoticonsWithEntitiesInEditorState` (trong bundle `UFI2RichComposerInput.react.js`) đổi mặt cười trong ô soạn thảo Draft.js. Bài [#99](/blogs/facebook-codepoint-offset-bugs) nói về chuyện đếm vị trí theo code point khi có emoji; bài này nói về lúc nào được đổi.

> [!TIP]
> **Tóm tắt**
> - Mặt cười chỉ khớp khi đứng riêng: bên trái là đầu chuỗi, khoảng trắng, nháy, dấu chấm hoặc mở ngoặc; bên phải là khoảng trắng, nháy, dấu câu, đóng ngoặc, `<br>` hoặc cuối chuỗi.
> - Mặt cười kết thúc bằng `)` có thêm `(?!\))`: `:))` không đổi, vì có thể là cười lớn hoặc một biểu thức.
> - Danh sách có cả `&lt;3` cạnh `<3`, để khớp được chuỗi đã mã hoá HTML.
> - Trong ô soạn thảo: không làm gì nếu đang chọn một đoạn; bỏ qua mặt cười mà con trỏ nằm trong hoặc sát hai bên; bỏ qua chữ đã thuộc một entity (nhắc tên, link). Mặt cười được thay bằng một ký tự U+3000 gắn entity `EMOTICON` bất biến.
> - Biên trái và phải là nhóm bắt nên bị "ăn". Hàm vẽ tin nhắn cắt chuỗi rồi khớp lại từ đầu nên vẫn ổn, còn hàm trong ô soạn thảo dùng `split` nên `:) :)` chỉ đổi được mặt đầu. Bản viết lại dùng lookbehind và lookahead.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/emoticon-replace" title="Demo emoticon-replace" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/emoticon-replace" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/emoticons.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/emoticons.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Gõ vào ô chữ. Mặt cười chỉ đổi khi bạn đã gõ thêm một ký tự sau nó (con trỏ rời đi). Gõ `:-` rồi `P` để thấy nó không bị đổi giữa chừng. Bảng bên dưới so hai cách viết biên trên cùng một danh sách: cột giữa là biên bị "ăn" như bản gốc, cột phải là lookbehind và lookahead.

## Facebook làm thế nào?

### Một biểu thức cho cả danh sách

`EmoticonsList` có ba bảng: `emotes` từ chuỗi gõ sang tên (`":)": "smile"`, `":-)": "smile"`, `"(:": "smile"`...), `symbols` từ tên sang chuỗi đại diện, và `emoji` từ tên sang code point (`smile: "1f642"`). Ba tên đặc biệt `LIKE`, `PACMAN`, `FACE_WITH_COLON_THREE` không có emoji Unicode tương ứng và được vẽ bằng ảnh riêng. Cuối module là biểu thức đã sinh sẵn:

```js
// (rút gọn, chỉ giữ vài mẫu)
regexp: /(^|[\s'".(])(O:\)(?!\))|:3|:\(|:\-\(|<3|&lt;3|:\)(?!\))|:\-\)(?!\))|:P|;\)(?!\))|.../)([\s'".,!?)]|<br>|$)/
```

Ba nhóm: biên trái, mặt cười, biên phải. Các mẫu theo đúng thứ tự trong `emotes`, không sắp theo độ dài. Điều đó không gây lỗi nhờ biên hai bên: `>:(` không bị khớp thành `:(` vì ký tự trước `:` là `>`, không phải biên trái; `:|]` không dừng ở `:|` vì `]` không phải biên phải, máy regex quay lui và thử mẫu dài hơn.

### Vẽ tin nhắn đã gửi

```js
// (rút gọn)
function parse(text) {
  var out = [], re = new RegExp(EmoticonsList.regexp), consumed = 0, m = text.match(re);
  while (m !== null) {
    var left = m[1], code = m[2], name = EmoticonsList.emotes[code];
    out.push({ chars: code.split(''), key: EmoticonsList.emoji[name], offset: consumed + m.index + left.length });
    consumed += m.index + m[0].length;
    m = text.slice(consumed).match(re);
  }
  return out;
}
```

Sau mỗi lần khớp, phần còn lại được cắt ra và khớp lại. Biên phải đã bị tính vào `m[0]`, nhưng chuỗi cắt ra bắt đầu bằng mặt cười kế tiếp, và `^` khớp ở đầu chuỗi mới. Nên `:) :)` vẫn ra hai emoji.

### Đổi trong ô soạn thảo

```js
// (rút gọn)
function replaceEmoticons(editorState) {
  var sel = editorState.getSelection();
  if (!sel.isCollapsed()) return editorState;
  // với mỗi khối:
  var parts = block.getText().split(EmoticonsList.regexp);
  var offset = parts.shift().length;
  // phần còn lại đi theo cặp [biên trái, mặt cười], [biên phải, chữ giữa], ...
  pairs.forEach(function ([before, code], i) {
    var start = offset + before.length;
    var skip =
      !EmoticonsList.emotes[code] ||
      (block === lastBlock && i === pairs.length - 1) ||
      (isCaretBlock && sel.anchorOffset >= start && sel.anchorOffset <= start + code.length) ||
      anyCharHasEntity(block, start, code.length);
    if (skip) { offset += before.length + code.length; return; }
    var key = content.createEntity('EMOTICON', 'IMMUTABLE', { originalEmoticon: code, type: EmoticonsList.emotes[code] });
    text = text.slice(0, start) + '\u3000' + text.slice(start + code.length);
    // ký tự U+3000 mang entity `key`
    offset = start + 1;
  });
}
```

Bốn điều kiện bỏ qua:

1. chuỗi không có trong `emotes` (cặp `[biên phải, chữ giữa]` rơi vào đây và chỉ làm `offset` tiến lên);
2. cặp cuối cùng của khối cuối cùng;
3. con trỏ nằm trong mặt cười hoặc ngay sát hai đầu;
4. có ký tự đã thuộc một entity.

Mặt cười được thay bằng **một** ký tự U+3000 (khoảng trắng ý đồ, rộng bằng một chữ Hán) mang entity `EMOTICON` kiểu `IMMUTABLE`. Decorator của Draft.js vẽ entity đó thành ảnh emoji. Văn bản gốc vẫn giữ trong dữ liệu entity (`originalEmoticon`). Con trỏ được lùi lại đúng bằng độ ngắn đi của khối.

## Bên trong: biên bị "ăn" và hai cách lặp

`String.prototype.split` với regex có nhóm bắt chèn các nhóm vào kết quả, và tiếp tục tìm từ **sau** toàn bộ chuỗi khớp. Với `":) :)"`:

```
split → ['', '', ':)', ' ', ':)']
         chữ  trái  mặt   phải  chữ giữa
```

Lần khớp đầu ăn `":) "` (cả dấu cách là biên phải). Lần khớp sau bắt đầu ở `":)"` thứ hai, nhưng biên trái cần một ký tự biên hoặc `^`, mà `^` không khớp giữa chuỗi. Mặt cười thứ hai rơi vào phần "chữ giữa" và không bao giờ được xét. Tôi chạy thử biểu thức rút gọn trong Node để xác nhận kết quả trên; tôi chưa thử trên ô soạn thảo thật.

`parse` và `iterateEmoticons` không gặp vấn đề vì cắt chuỗi rồi khớp lại, `^` khớp ở đầu đoạn mới. Đổi lại, `^` ở đầu đoạn mới coi như luôn có biên trái. Với `:)!:)`, dấu `!` là biên phải của mặt đầu nhưng không thuộc tập biên trái, vậy mà `parse` vẫn nhận mặt thứ hai (tôi chạy thử bản rút gọn của `parse` trong Node).

Lookbehind `(?<=^|[\s'".(])` và lookahead `(?=[\s'".,!?)]|$)` kiểm tra biên mà không tiêu thụ ký tự. Một dấu cách vừa là biên phải của mặt cười trước vừa là biên trái của mặt cười sau. Lặp bằng `matchAll` với cờ `g` là đủ, không cần cắt chuỗi.

Về điều kiện con trỏ: `anchorOffset` bằng `start + code.length` nghĩa là con trỏ đứng ngay sau mặt cười. Người dùng có thể đang gõ tiếp (`:-` chưa xong, hoặc `:P` sắp thành `:Pp`). Chỉ khi gõ thêm một ký tự (thường là dấu cách) thì con trỏ rời khỏi mặt cười và lần chạy kế tiếp mới đổi.

## Viết lại

::: spoiler `src/lib/emoticons.ts`: biên không tiêu thụ ký tự, mẫu dài trước, đổi trong ô soạn thảo giữ đúng con trỏ

```ts
/**
 * Viết lại ý tưởng của `EmoticonsList` + `replaceEmoticonsWithEntitiesInEditorState` (facebook.com):
 * đổi ":)" thành emoji, nhưng chỉ khi nó đứng riêng như một "từ".
 * - Biên trái: đầu chuỗi hoặc khoảng trắng, nháy, dấu chấm, mở ngoặc;
 *   biên phải: khoảng trắng, nháy, dấu câu, đóng ngoặc hoặc cuối chuỗi;
 * - mặt cười kết thúc bằng ")" không được theo sau bởi ")" nữa, nên ":))" giữ nguyên;
 * - trong ô soạn thảo: không đổi khi đang chọn một đoạn, khi con trỏ nằm trong hoặc sát
 *   mặt cười (người dùng có thể đang gõ dở ":-" thành ":-P"), hay khi chữ đã thuộc một entity.
 * Khác bản gốc: biên hai bên là lookbehind/lookahead nên không "ăn" ký tự biên
 * (bản gốc ăn biên phải nên ":) :)" chỉ đổi được mặt cười đầu), danh sách ngắn hơn,
 * mẫu dài thử trước, và chèn thẳng emoji thay vì ký tự giữ chỗ U+3000 kèm entity.
 */

export interface EmoticonDef {
  name: string;
  emoji: string;
  codes: string[];
}

export const EMOTICONS: EmoticonDef[] = [
  { name: 'smile', emoji: '🙂', codes: [':)', ':-)', ':]', '(:'] },
  { name: 'grin', emoji: '😀', codes: [':D', ':-D', '=D'] },
  { name: 'frown', emoji: '🙁', codes: [':(', ':-(', ':[', '=('] },
  { name: 'wink', emoji: '😉', codes: [';)', ';-)'] },
  { name: 'tongue', emoji: '😛', codes: [':P', ':-P', ':p', ':-p'] },
  { name: 'gasp', emoji: '😮', codes: [':o', ':O', ':-o', ':-O'] },
  { name: 'cry', emoji: '😢', codes: [":'(", ":'-("] },
  { name: 'heart', emoji: '❤️', codes: ['<3'] },
  { name: 'kiss', emoji: '😘', codes: [':*', ':-*'] },
  { name: 'unsure', emoji: '😕', codes: [':/', ':-/'] },
  { name: 'grumpy', emoji: '😠', codes: ['>:(', '>:-('] },
  { name: 'angel', emoji: '😇', codes: ['O:)', 'O:-)'] },
  { name: 'devil', emoji: '😈', codes: ['3:)', '3:-)'] },
  { name: 'like', emoji: '👍', codes: ['(y)', '(Y)'] },
  { name: 'sunglasses', emoji: '😎', codes: ['B-)', '8-)'] },
  { name: 'squint', emoji: '😑', codes: ['-_-'] },
  { name: 'kiki', emoji: '😊', codes: ['^_^'] },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

export interface EmoticonTable {
  regexp: RegExp;
  lookup: Map<string, EmoticonDef>;
}

export function buildTable(defs: EmoticonDef[] = EMOTICONS): EmoticonTable {
  const lookup = new Map<string, EmoticonDef>();
  for (const d of defs) for (const c of d.codes) lookup.set(c, d);
  // mẫu dài thử trước: ">:(" phải thắng ":(" khi cả hai cùng khớp ở một vị trí
  const codes = [...lookup.keys()].sort((a, b) => b.length - a.length);
  const alts = codes.map((c) => escape(c) + (c.endsWith(')') ? '(?!\\))' : ''));
  const regexp = new RegExp(`(?<=^|[\\s'".(])(?:${alts.join('|')})(?=[\\s'".,!?)]|$)`, 'g');
  return { regexp, lookup };
}

const defaultTable = buildTable();

export interface EmoticonMatch {
  start: number;
  end: number;
  code: string;
  def: EmoticonDef;
}

export function findEmoticons(text: string, table: EmoticonTable = defaultTable): EmoticonMatch[] {
  const out: EmoticonMatch[] = [];
  table.regexp.lastIndex = 0;
  for (const m of text.matchAll(table.regexp)) {
    const code = m[0];
    out.push({ start: m.index!, end: m.index! + code.length, code, def: table.lookup.get(code)! });
  }
  return out;
}

/** Đổi mọi mặt cười đứng riêng (dùng khi hiển thị tin nhắn đã gửi). */
export function renderEmoticons(text: string, table: EmoticonTable = defaultTable): string {
  let out = '';
  let last = 0;
  for (const m of findEmoticons(text, table)) {
    out += text.slice(last, m.start) + m.def.emoji;
    last = m.end;
  }
  return out + text.slice(last);
}

export interface EditorInput {
  text: string;
  /** Vị trí con trỏ khi không chọn gì; selectionStart !== selectionEnd nghĩa là đang chọn. */
  selectionStart: number;
  selectionEnd: number;
  /** Các khoảng đã là entity (mention, link...): không đổi chữ nằm trong đó. */
  entities?: Array<[number, number]>;
}

export interface SkipReason {
  code: string;
  start: number;
  reason: 'caret' | 'entity';
}

export interface EditorResult {
  text: string;
  caret: number;
  replaced: EmoticonMatch[];
  skipped: SkipReason[];
  changed: boolean;
}

/** Chạy sau mỗi lần gõ trong ô soạn thảo: đổi mặt cười đã "gõ xong", giữ con trỏ đúng chỗ. */
export function replaceWhileTyping(input: EditorInput, table: EmoticonTable = defaultTable): EditorResult {
  const { text, selectionStart, selectionEnd } = input;
  const base: EditorResult = { text, caret: selectionEnd, replaced: [], skipped: [], changed: false };
  if (selectionStart !== selectionEnd) return base; // đang chọn một đoạn: không đụng vào
  const caret = selectionStart;
  const entities = input.entities ?? [];
  let out = '';
  let last = 0;
  let newCaret = caret;
  for (const m of findEmoticons(text, table)) {
    if (caret >= m.start && caret <= m.end) {
      base.skipped.push({ code: m.code, start: m.start, reason: 'caret' });
      continue;
    }
    if (entities.some(([s, e]) => m.start < e && m.end > s)) {
      base.skipped.push({ code: m.code, start: m.start, reason: 'entity' });
      continue;
    }
    out += text.slice(last, m.start) + m.def.emoji;
    last = m.end;
    if (m.end <= caret) newCaret += m.def.emoji.length - m.code.length;
    base.replaced.push(m);
  }
  if (!base.replaced.length) return base;
  return { ...base, text: out + text.slice(last), caret: newCaret, changed: true };
}
```

:::

## Đi qua code

- `EMOTICONS` là danh sách ngắn hơn bản gốc, mỗi mục có tên, emoji và các chuỗi gõ. Không có `&lt;3`: bản viết lại làm việc trên văn bản thuần, mã hoá HTML là việc của tầng hiển thị.
- `buildTable` sắp mẫu từ dài tới ngắn. Với biên không tiêu thụ ký tự, thứ tự vẫn quan trọng ở chỗ hai mẫu cùng bắt đầu một vị trí và cùng có biên hợp lệ, ví dụ `:-)` và `:-` nếu sau này thêm mẫu ngắn; sắp theo độ dài loại hẳn khả năng đó.
- `escape` thoát mọi ký tự đặc biệt của regex, kể cả `-` và `/`. Mẫu kết thúc bằng `)` được gắn `(?!\))` như bản gốc.
- `findEmoticons` dùng `matchAll`. Cờ `g` cần `lastIndex = 0` trước khi dùng lại một regex dùng chung; `matchAll` tự sao chép regex nên an toàn, dòng đặt `lastIndex` để phòng ai đó dùng `exec`.
- `renderEmoticons` đổi hết, dùng cho tin nhắn đã gửi.
- `replaceWhileTyping` trả về văn bản, vị trí con trỏ mới, danh sách đã đổi và đã bỏ qua kèm lý do. Đang chọn một đoạn thì trả nguyên. Con trỏ nằm trong `[start, end]` thì bỏ qua. Mặt cười chồng lên một khoảng entity thì bỏ qua. Con trỏ được dịch theo hiệu độ dài chỉ với các mặt cười nằm hẳn trước nó.
- Bản viết lại chèn thẳng emoji thay vì U+3000 kèm entity. Emoji có thể dài 2 tới 4 đơn vị UTF-16 (`❤️` là 2, emoji có tông da dài hơn), nên phép dịch con trỏ dùng `emoji.length − code.length` chứ không giả định 1.

## Tại sao không làm cách khác?

**`replaceAll` từng mẫu.** Đổi cả trong link, mã, và chuỗi `:)))`. Không có khái niệm biên.

**Dùng `\b`.** `\b` là biên giữa chữ-số và phần còn lại. Mặt cười toàn dấu câu, `\b` không xuất hiện ở đầu `:)` khi trước nó là dấu cách. Phải tự định nghĩa tập ký tự biên.

**Đổi ngay mỗi phím.** Cắt ngang `:-P` ở `:-`... nếu danh sách có mẫu `:-`. Và người dùng không kịp sửa nếu không muốn đổi. Chờ con trỏ rời đi cho cơ hội đó: gõ `:)` rồi Backspace ngay thì không có gì bị đổi.

**Thay bằng ký tự giữ chỗ như bản gốc.** Giữ độ dài văn bản cố định một ký tự mỗi emoji, entity mang dữ liệu gốc, và có thể "hoàn tác" về `:)` khi gửi dạng chữ. Đổi lại phải có decorator và mọi chỗ đọc văn bản phải hiểu U+3000. Chèn thẳng emoji đơn giản hơn khi không cần giữ chuỗi gốc.

## Edge case và cạm bẫy

- **Lookbehind cần trình duyệt mới.** Safari có từ 16.4 (2023). Nếu phải hỗ trợ cũ hơn, dùng cách của `parse`: khớp, cắt, khớp lại phần còn lại.
- **Biên phải gồm `.`, `,`, `!`, `?`.** `:).` được đổi, `:)a` thì không. Biên trái không có `,`: `a,:)` không đổi. Đó là lựa chọn của danh sách gốc; tuỳ ngôn ngữ mà chỉnh.
- **`8)` và `B)`.** Danh sách gốc chỉ có `8-)` và `B-)`. Tôi đoán lý do là `8)` hay xuất hiện trong danh sách đánh số kiểu "8) mục thứ tám".
- **Danh sách có `)=` (mặt buồn ngược).** Trong `(a )= b`, dấu cách trước `)=` là biên trái và dấu cách sau là biên phải, nên bản gốc đổi thành mặt buồn. Mẫu ngược hiếm khi đáng giá nguy cơ đổi nhầm; bản viết lại bỏ chúng.
- **Văn bản đã mã hoá HTML.** `&lt;3` trong danh sách gốc cho thấy có chỗ chạy regex trên HTML đã thoát. Chạy trên HTML thì phải cẩn thận không đổi bên trong thuộc tính hay thẻ.
- **IME và gõ tổ hợp.** Trong lúc soạn chữ bằng bộ gõ (`compositionstart` tới `compositionend`), đừng sửa văn bản; đổi xong khi kết thúc tổ hợp.
- **Hoàn tác.** Đổi tự động nên là một bước riêng trong lịch sử hoàn tác, để Ctrl+Z trả lại `:)`. Draft.js làm việc đó bằng `EditorState.push(..., 'insert-characters')`.

## Dùng trong dự án

```tsx
import { useLayoutEffect, useRef, useState } from 'react';
import { renderEmoticons, replaceWhileTyping } from './emoticons';

function Composer({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const caret = useRef<number | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);

  useLayoutEffect(() => {
    if (caret.current !== null) ref.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  return (
    <textarea
      ref={ref}
      value={text}
      onCompositionStart={() => (composing.current = true)}
      onCompositionEnd={() => (composing.current = false)}
      onChange={(e) => {
        const el = e.currentTarget;
        if (composing.current) return setText(el.value);
        const r = replaceWhileTyping({ text: el.value, selectionStart: el.selectionStart, selectionEnd: el.selectionEnd });
        setText(r.text);
        if (r.changed) caret.current = r.caret;
      }}
      onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), onSend(renderEmoticons(text)))}
    />
  );
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { findEmoticons, renderEmoticons, replaceWhileTyping } from './emoticons';

describe('emoticons', () => {
  it('chỉ đổi mặt cười đứng riêng', () => {
    expect(renderEmoticons(':) :)')).toBe('🙂 🙂');
    expect(renderEmoticons('a:)')).toBe('a:)');
    expect(renderEmoticons(':))')).toBe(':))');
    expect(renderEmoticons('(:D)')).toBe('(😀)');
    expect(renderEmoticons('http://a.b')).toBe('http://a.b');
  });

  it('mẫu dài thắng mẫu ngắn', () => {
    expect(findEmoticons('>:( hừ')[0].code).toBe('>:(');
  });

  it('không đổi khi con trỏ còn sát mặt cười', () => {
    const r = replaceWhileTyping({ text: 'ok :D', selectionStart: 5, selectionEnd: 5 });
    expect(r.changed).toBe(false);
    expect(r.skipped[0].reason).toBe('caret');
  });

  it('đổi mặt cười đã gõ xong và dịch con trỏ', () => {
    const r = replaceWhileTyping({ text: '<3 x', selectionStart: 4, selectionEnd: 4 });
    expect(r.text).toBe('❤️ x');
    expect(r.caret).toBe(4); // '<3' và '❤️' cùng dài 2 đơn vị UTF-16
  });

  it('không đụng vào đoạn đang chọn và chữ thuộc entity', () => {
    expect(replaceWhileTyping({ text: ':) x', selectionStart: 0, selectionEnd: 2 }).changed).toBe(false);
    const r = replaceWhileTyping({ text: ':( x', selectionStart: 4, selectionEnd: 4, entities: [[0, 2]] });
    expect(r.skipped[0].reason).toBe('entity');
  });
});
```

:::

## So với thư viện và chuẩn web

- **emoticon-to-emoji, emoji-regex.** Các gói npm cho danh sách và regex; `emoji-regex` làm chiều ngược lại (tìm emoji Unicode có sẵn), không đổi mặt cười chữ.
- **Slack, Discord.** Đổi `:)` khi gửi, không đổi trong ô soạn thảo, và có tuỳ chọn tắt. Cách đó tránh mọi chuyện về con trỏ.
- **macOS, iOS text replacement.** Hệ điều hành đổi khi gặp dấu cách hoặc dấu câu sau chuỗi, cùng ý "chờ người dùng gõ qua biên".
- **Intl.Segmenter.** Khi cần đếm emoji đã chèn theo đơn vị người dùng nhìn thấy (grapheme), không theo UTF-16.
- Trong series: [#99 code point hay UTF-16](/blogs/facebook-codepoint-offset-bugs), [#156 ba kiểu thay đổi của thực thể trong Draft.js](/blogs/facebook-draft-entity-mutability), [#98 phím tắt Markdown, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor).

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
- **#190 Đổi :) thành emoji đúng lúc** (bài này)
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




