---
title: 'Học từ Facebook #145: Backspace, xoá từ và Ctrl+T trong trình soạn thảo, đếm theo cái gì?'
description: 'Một trình soạn thảo tự dựng phải tự làm lại các phím sửa chữ của hệ điều hành. Draft.js ánh xạ phím sang lệnh trong getDefaultKeyBinding, rồi mỗi lệnh tự tính xoá bao nhiêu: Backspace xoá một hoặc hai đơn vị UTF-16, xoá từ dùng regex DraftRemovableWord với danh sách dấu câu viết tay, Ctrl+T đảo hai đơn vị UTF-16 mà không xét cặp surrogate. Bài này mô phỏng từng lệnh trên chuỗi, cho thấy chỗ chúng chẻ đôi emoji ghép, và viết lại theo cụm grapheme với Intl.Segmenter và lớp Unicode.'
date: '2026-12-14T00:50'
series: facebook
seriesOrder: 145
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-editor-word-commands.png
tags: ['facebook', 'draft-js', 'unicode', 'keyboard', 'editor']
---

Trong một `<textarea>`, nhấn Backspace sau emoji gia đình 👨‍👩‍👧 thì cả gia đình biến mất một lần. Nhấn Option+Backspace (macOS) hay Ctrl+Backspace (Windows) thì cả từ biến mất. Trên macOS, Ctrl+T đảo hai ký tự quanh con trỏ, sửa "teh" thành "the". Trình duyệt và hệ điều hành lo hết.

Một trình soạn thảo dựng trên `contenteditable` với mô hình dữ liệu riêng, như Draft.js, thì phải chặn các phím đó và **tự làm lại**, vì để trình duyệt tự sửa DOM sẽ làm DOM lệch khỏi mô hình. Mỗi lệnh phải tự trả lời: xoá bao nhiêu? Đếm theo đơn vị UTF-16, theo code point, hay theo thứ người dùng gọi là "một ký tự"?

Bài này đọc bốn module Draft.js trong bộ mã: `getDefaultKeyBinding` (`110.js`), `keyCommandPlainBackspace`, `keyCommandBackspaceWord` cùng `DraftRemovableWord`, và `keyCommandTransposeCharacters` (đều trong `142.js`).

> [!TIP]
> **Tóm tắt**
> - **Ánh xạ phím**: Backspace là `backspace`; thêm Option (macOS) hoặc Ctrl (nơi khác) là `backspace-word`; Cmd+Backspace trên macOS là `backspace-to-start-of-line`; Ctrl+T trên macOS là `transpose-characters`. Còn có Ctrl+W, Ctrl+H, Ctrl+D kiểu Emacs.
> - **Backspace**: nhìn **một** đơn vị UTF-16 trước con trỏ; là nửa cặp surrogate thì xoá 2, không thì xoá 1. Emoji đơn như 😀 xoá gọn; emoji ghép (gia đình, cờ, tông da) và chữ có dấu tổ hợp phải bấm nhiều lần.
> - **Xoá từ**: regex lùi từ con trỏ: một ký tự không phải dấu phân cách, rồi các ký tự chữ hoặc dấu nháy, rồi các dấu phân cách ở cuối. Dấu phân cách là khoảng trắng hoặc dấu câu trong một danh sách viết tay, trừ `_`. Regex không có cờ `u`.
> - **Ctrl+T**: ở cuối dòng thì đảo hai đơn vị cuối, ở giữa thì đảo đơn vị trước và sau con trỏ. Không xét surrogate, nên đảo cạnh một emoji là chẻ đôi nó.
> - **Viết lại**: Backspace và Ctrl+T theo cụm grapheme (`Intl.Segmenter`), xoá từ với `\p{P}`, `\p{S}` và cờ `u`, coi emoji là một "từ".

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/word-commands" title="Demo word-commands" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/word-commands" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/editorWordCommands.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/editorWordCommands.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### getDefaultKeyBinding

Hàm nhận sự kiện bàn phím và trả về tên lệnh, hoặc `null` để trình duyệt tự xử lý. Hai hàm phụ quyết định cách đọc phím bổ trợ:

- `hasCommandModifier(e)`: Cmd trên macOS, Ctrl ở nơi khác.
- "phím từ": `isMac && e.altKey` hoặc `isCtrlKeyCommand(e)`.

Các ánh xạ liên quan tới bài này:

| Phím | Lệnh |
|---|---|
| Backspace | `backspace` |
| Option+Backspace (macOS), Ctrl+Backspace | `backspace-word` |
| Cmd+Backspace (macOS) | `backspace-to-start-of-line` |
| Delete, Option/Ctrl+Delete | `delete`, `delete-word` |
| Ctrl+T (macOS) | `transpose-characters` |
| Ctrl+W (macOS) | `backspace-word` |
| Ctrl+H, Ctrl+D | `backspace`, `delete` |
| Ctrl+K, Ctrl+Y (macOS) | `secondary-cut`, `secondary-paste` (bài #138) |

Ctrl+W, Ctrl+H, Ctrl+D, Ctrl+T, Ctrl+K là các phím Emacs mà ô nhập liệu gốc của macOS hỗ trợ. Draft.js làm lại để người dùng macOS không mất thói quen khi gõ trong trình soạn thảo.

### keyCommandPlainBackspace

```js
const ch = blockText[offset - 1];
const n = ch ? UnicodeUtils.getUTF16Length(ch, 0) : 1;
return moveSelectionBackward(editorState, n); // rồi xoá đoạn đã chọn
```

`ch` là **một đơn vị UTF-16**, vì chỉ số chuỗi JavaScript đếm theo đơn vị đó. `getUTF16Length(ch, 0)` trả `1 + (ch là surrogate ? 1 : 0)`, với "là surrogate" nghĩa là mã nằm trong `D800` tới `DFFF`. Đơn vị trước con trỏ là nửa sau của một cặp surrogate thì xoá 2, xoá trọn một code point ngoài BMP như 😀.

### keyCommandBackspaceWord và DraftRemovableWord

```js
const before = blockText.slice(0, offset);
const word = offset === 0 ? '' : DraftRemovableWord.getBackward(before);
return moveSelectionBackward(editorState, word.length || 1);
```

`DraftRemovableWord` dựng regex từ ba mảnh:

- `PUNCT`: lớp ký tự lấy từ `TokenizeUtil.getPunctuation()`, một danh sách viết tay gồm dấu câu ASCII (trong đó có `_` và `'`), dấu câu CJK, Ả Rập, Devanagari, Myanmar, dải `2010` tới `2027` (gạch ngang, nháy kép, dấu ba chấm...), và một số dấu Latin-1.
- `APOS`: `['‘’]`, dấu nháy thẳng và hai dấu nháy cong.
- `SEP`: `\s|(?![_])PUNCT`, tức khoảng trắng hoặc dấu câu trừ gạch dưới.

Regex lùi (tìm ở cuối chuỗi trước con trỏ):

```
(?:(?!SEP).)(?:APOS|(?!SEP).)*(?:SEP)*$
```

Đọc từ trái qua: một ký tự không phải dấu phân cách, rồi bất kỳ số ký tự là dấu nháy hoặc không phải dấu phân cách, rồi bất kỳ số dấu phân cách, tới cuối chuỗi. Tức là "từ cuối cùng, kèm khoảng trắng và dấu câu phía sau nó". Không khớp gì (chuỗi toàn dấu phân cách) thì trả cả chuỗi.

### keyCommandTransposeCharacters

Lệnh chỉ chạy khi con trỏ thu gọn, không ở đầu dòng, và dòng dài hơn 1. Mô phỏng trên chuỗi:

- **Con trỏ ở cuối dòng**: chọn đơn vị cuối, cắt nó ra, chèn lại vào trước đơn vị áp cuối. "abc|" thành "acb|".
- **Con trỏ ở giữa**: chọn đơn vị ngay sau con trỏ, cắt ra, chèn vào trước đơn vị ngay trước con trỏ, rồi dời con trỏ lên một. "a|bc" thành "ba|c".

Tất cả vị trí là offset UTF-16 cộng trừ 1.

## Bên trong: "một ký tự" là gì

Có ba cách đếm, và chúng khác nhau với chữ thật:

| Chuỗi | Đơn vị UTF-16 | Code point | Cụm grapheme |
|---|---|---|---|
| `a` | 1 | 1 | 1 |
| `😀` | 2 | 1 | 1 |
| `é` viết bằng `e` + dấu sắc tổ hợp | 2 | 2 | 1 |
| `👍🏽` (ngón cái + tông da) | 4 | 2 | 1 |
| `🇻🇳` (hai chữ cái chỉ vùng) | 4 | 2 | 1 |
| `👨‍👩‍👧` (ba người nối bằng ZWJ) | 8 | 5 | 1 |

Người dùng nghĩ theo cột cuối: **cụm grapheme**, thứ hiện ra như một ký tự trên màn hình. Backspace của textarea gốc thường xoá theo cụm với emoji; với chữ có dấu tổ hợp, hành vi khác nhau tuỳ trình duyệt và hệ điều hành. Draft.js đếm theo code point, gần hơn đơn vị UTF-16 nhưng vẫn lệch với mọi thứ có nhiều code point.

Chạy `backspaceLegacy` (bản chép trên chuỗi) với con trỏ ở cuối:

| Chuỗi | Sau một lần Backspace |
|---|---|
| `a😀` | `a` |
| `a👨‍👩‍👧` | `a👨‍👩‍` (còn người đàn ông, ZWJ, người phụ nữ, ZWJ) |
| `a🇻🇳` | `a🇻` (còn một chữ cái chỉ vùng, hiện thành chữ V trong ô) |
| `a👍🏽` | `a👍` (mất tông da) |

Không có kết quả nào hỏng dữ liệu (không còn nửa cặp surrogate), nhưng người dùng phải bấm năm lần để xoá một gia đình, và giữa chừng thấy những emoji lạ.

## Bên trong: Ctrl+T chẻ đôi emoji

Backspace nhìn surrogate; Ctrl+T thì không. Mô phỏng `transposeLegacy`:

| Chuỗi, vị trí con trỏ | Kết quả (mã UTF-16) |
|---|---|
| `abc`, cuối | `a c b` |
| `a😀`, cuối | `61 DE00 D83D`: nửa sau đứng trước nửa đầu |
| `😀b`, sau emoji | `D83D 62 DE00`: chữ b chen giữa hai nửa |
| `ab😀`, giữa b và emoji | `61 D83D 62 DE00` |

Cả ba trường hợp emoji đều để lại **surrogate mồ côi**: một nửa cặp không có nửa kia. Trình duyệt vẽ nó thành ô hỏi chấm; `encodeURIComponent` gặp nó thì ném `URIError`; gửi lên server qua JSON thì tuỳ nơi nhận, có thể bị thay bằng ký tự thay thế `U+FFFD` hoặc bị từ chối. Demo tô đỏ những đơn vị mồ côi.

Đây là mô phỏng thao tác chuỗi theo đúng các offset mà lệnh tính ra. `DraftModifier.removeRange` và `replaceWithFragment` trong bộ mã không có bước nào điều chỉnh offset theo surrogate, nên tôi tin trình soạn thảo thật cho cùng kết quả, nhưng tôi chưa chạy Draft.js trong trình duyệt để xác nhận.

## Bên trong: regex xoá từ

Vài điểm đáng chú ý:

- **`_` không phải dấu phân cách**, nên `user_name` là một từ, giống cách lập trình viên mong đợi.
- **Dấu nháy được phép ở giữa từ**: `it's`, `don’t` bị xoá trọn. Nhưng mẫu bắt đầu bằng "một ký tự không phải dấu phân cách" và `'` nằm trong danh sách dấu câu, nên dấu nháy không thể là ký tự đầu tiên của từ.
- **Danh sách viết tay**: thứ gì không có trong danh sách thì được coi là chữ. Ký hiệu tiền tệ như `€` (`20AC`) và mũi tên như `→` (`2192`) không nằm trong các dải đã liệt kê. Chạy regex dựng lại từ danh sách gốc trên Node: "100€" là một từ; với "a → " thì lần xoá từ tiếp theo xoá "→ ", coi mũi tên là một từ.
- **Không có cờ `u`**: dấu `.` khớp một đơn vị UTF-16. Emoji và ký tự nối ZWJ không có trong danh sách nên là "chữ", và các nửa cặp surrogate được nhận như những chữ liền nhau, không vỡ: "hi 👨‍👩‍👧" xoá trọn emoji gia đình. Nhưng "chào😀" viết liền là một từ duy nhất: xoá từ sau emoji xoá luôn chữ dính liền.
- **Dấu nháy ở đầu**: với "'quoted", regex chỉ xoá "quoted", để lại dấu nháy cho lần bấm sau.

## Viết lại

::: spoiler `src/lib/editorWordCommands.ts`: Backspace và Ctrl+T theo grapheme, xoá từ theo lớp Unicode

```ts
/**
 * Các lệnh sửa chữ trong trình soạn thảo: xoá một ký tự, xoá một từ, đảo hai ký tự.
 *
 * Viết lại từ ý tưởng của keyCommandPlainBackspace, keyCommandBackspaceWord,
 * keyCommandTransposeCharacters và DraftRemovableWord trong Draft.js.
 *
 * Bản gốc đếm theo đơn vị UTF-16:
 * - Backspace xoá 1 đơn vị, hoặc 2 nếu đơn vị trước con trỏ là nửa cặp surrogate.
 *   Emoji đơn như 😀 xoá gọn, nhưng emoji ghép (gia đình, cờ, tông da) phải bấm nhiều lần.
 * - Ctrl+T (đảo ký tự) không xét surrogate: đảo hai đơn vị cuối, chẻ đôi emoji.
 * - Xoá từ dùng regex không cờ u với danh sách dấu câu viết tay.
 *
 * Bản này đếm theo cụm grapheme (Intl.Segmenter) và lớp Unicode \p{P}, \p{S}.
 */

export interface Edit {
  text: string;
  caret: number;
}

const isSurrogate = (code: number) => code >= 0xd800 && code <= 0xdfff;

/** Backspace kiểu Draft.js: nhìn đúng một đơn vị trước con trỏ. */
export function backspaceLegacy(text: string, caret: number): Edit {
  if (caret <= 0) return { text, caret };
  const n = isSurrogate(text.charCodeAt(caret - 1)) ? 2 : 1;
  const from = Math.max(0, caret - n);
  return { text: text.slice(0, from) + text.slice(caret), caret: from };
}

/**
 * Ctrl+T kiểu Draft.js (mô phỏng trên chuỗi): ở cuối dòng thì đảo hai đơn vị cuối,
 * con trỏ đứng yên; ở giữa thì đảo đơn vị trước và sau con trỏ, con trỏ tiến 1.
 */
export function transposeLegacy(text: string, caret: number): Edit {
  if (caret === 0 || text.length <= 1) return { text, caret };
  if (caret === text.length) {
    const a = text[caret - 2];
    const b = text[caret - 1];
    return { text: text.slice(0, caret - 2) + b + a, caret };
  }
  const a = text[caret - 1];
  const b = text[caret];
  return { text: text.slice(0, caret - 1) + b + a + text.slice(caret + 1), caret: caret + 1 };
}

type Seg = { segment: string; index: number };

/** Chia chuỗi thành cụm grapheme; trình duyệt cũ không có Segmenter thì chia theo code point. */
export function graphemes(text: string, locale?: string): Seg[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text), (s) => ({
      segment: s.segment,
      index: s.index,
    }));
  }
  const out: Seg[] = [];
  let i = 0;
  for (const ch of text) {
    out.push({ segment: ch, index: i });
    i += ch.length;
  }
  return out;
}

/** Cụm chứa vị trí ngay trước con trỏ, và cụm ngay sau. */
function around(segs: Seg[], caret: number) {
  let before = -1;
  for (let i = 0; i < segs.length; i++) {
    if (segs[i].index < caret) before = i;
    else break;
  }
  return { before, after: before + 1 < segs.length ? before + 1 : -1 };
}

/** Con trỏ rơi vào giữa một cụm (sau khi dán, sau bản cũ) thì kéo về đầu cụm. */
export function snapCaret(text: string, caret: number): number {
  for (const s of graphemes(text)) {
    if (caret > s.index && caret < s.index + s.segment.length) return s.index;
  }
  return caret;
}

export function backspaceGrapheme(text: string, caret: number): Edit {
  const segs = graphemes(text);
  const { before } = around(segs, caret);
  if (before < 0) return { text, caret };
  const from = segs[before].index;
  return { text: text.slice(0, from) + text.slice(caret), caret: from };
}

/** Ctrl+T theo cụm grapheme, cùng hành vi vị trí với bản gốc. */
export function transposeGrapheme(text: string, caret: number): Edit {
  const segs = graphemes(text);
  if (caret === 0 || segs.length <= 1) return { text, caret };
  const { before, after } = around(segs, caret);
  if (after < 0) {
    const a = segs[before - 1];
    const b = segs[before];
    if (!a) return { text, caret };
    return { text: text.slice(0, a.index) + b.segment + a.segment, caret };
  }
  const a = segs[before];
  const b = segs[after];
  const end = b.index + b.segment.length;
  return { text: text.slice(0, a.index) + b.segment + a.segment + text.slice(end), caret: end };
}

/**
 * Dấu phân cách từ: khoảng trắng, hoặc dấu câu và ký hiệu Unicode, trừ dấu gạch dưới
 * (để snake_case là một từ), dấu nháy đơn (để "don't", "it’s" là một từ) và emoji
 * (để emoji bị xoá như một chữ, không dính vào từ đứng trước).
 */
const SEP = String.raw`(?:\s|(?![_'‘’]|\p{Extended_Pictographic})[\p{P}\p{S}])`;
const APOS = String.raw`['‘’]`;
const WORD_BACKWARD = new RegExp(String.raw`(?:(?!${SEP}).)(?:${APOS}|(?!${SEP}).)*(?:${SEP})*$`, 'u');
const WORD_FORWARD = new RegExp(String.raw`^(?:${SEP})*(?:${APOS}|(?!${SEP}).)*(?:(?!${SEP}).)`, 'u');

/** Phần sẽ bị xoá khi bấm Option+Backspace (macOS) hoặc Ctrl+Backspace với chữ trước con trỏ. */
export function removableWordBackward(before: string): string {
  const m = WORD_BACKWARD.exec(before);
  return m ? m[0] : before;
}

export function removableWordForward(after: string): string {
  const m = WORD_FORWARD.exec(after);
  return m ? m[0] : after;
}

export function deleteWordBackward(text: string, caret: number): Edit {
  if (caret === 0) return { text, caret };
  const n = removableWordBackward(text.slice(0, caret)).length || 1;
  return { text: text.slice(0, caret - n) + text.slice(caret), caret: caret - n };
}

export function deleteWordForward(text: string, caret: number): Edit {
  if (caret === text.length) return { text, caret };
  const n = removableWordForward(text.slice(caret)).length || 1;
  return { text: text.slice(0, caret) + text.slice(caret + n), caret };
}

export type Command = 'backspace' | 'delete-word-backward' | 'delete-word-forward' | 'transpose';

/** Ánh xạ phím sang lệnh, giống getDefaultKeyBinding: macOS dùng Option, nơi khác dùng Ctrl. */
export function commandForKey(
  e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
  isMac: boolean,
): Command | null {
  const wordMod = isMac ? e.altKey : e.ctrlKey;
  if (e.key === 'Backspace') return wordMod ? 'delete-word-backward' : e.metaKey ? null : 'backspace';
  if (e.key === 'Delete' && wordMod) return 'delete-word-forward';
  if (isMac && e.ctrlKey && e.key.toLowerCase() === 't') return 'transpose';
  return null;
}
```

:::

## Đi qua code

- **`backspaceLegacy`** và **`transposeLegacy`** chép hành vi gốc trên chuỗi, để demo và test so sánh.
- **`graphemes(text)`** dùng `Intl.Segmenter` với `granularity: 'grapheme'`; trình duyệt không có thì lùi về chia theo code point (`for...of`), vẫn tốt hơn đơn vị UTF-16.
- **`backspaceGrapheme`** tìm cụm có điểm bắt đầu nằm trước con trỏ gần nhất và xoá từ đó tới con trỏ.
- **`transposeGrapheme`** giữ đúng hành vi vị trí của bản gốc (cuối dòng thì đảo hai cụm cuối, giữa thì đảo hai cụm quanh con trỏ và tiến con trỏ), nhưng trên cụm.
- **`snapCaret`** kéo con trỏ về đầu cụm nếu nó rơi vào giữa một cụm, điều có thể xảy ra sau khi dán hoặc sau một lệnh cũ.
- **`SEP`** là khoảng trắng, hoặc ký tự thuộc `\p{P}` (dấu câu) hay `\p{S}` (ký hiệu), trừ `_`, ba dấu nháy và `\p{Extended_Pictographic}` (emoji). Regex có cờ `u`, nên `.` khớp một code point. Emoji không phải dấu phân cách nhưng cũng không dính vào chữ đứng trước, vì có khoảng trắng; "hi 👨‍👩‍👧" xoá emoji trước, "hi" sau.
- **`commandForKey`** là phần nhỏ của `getDefaultKeyBinding` đủ cho demo: Option hay Ctrl theo hệ điều hành, Ctrl+T chỉ trên macOS.

## Tại sao không làm cách khác?

**Để trình duyệt quyết định.** Đây là hướng của các trình soạn thảo đời sau như Lexical: nghe `beforeinput`, đọc `inputType` (`deleteContentBackward`, `deleteWordBackward`, `deleteSoftLineBackward`...) và `getTargetRanges()`, để trình duyệt quyết định "một ký tự" hay "một từ" là bao nhiêu. Trình duyệt biết grapheme, biết quy tắc từ của từng ngôn ngữ, và biết cách bộ gõ đang làm việc. Draft.js ra đời trước khi `beforeinput` có ở mọi trình duyệt.

**`Intl.Segmenter` với `granularity: 'word'`.** Cho ranh giới từ theo locale, kể cả tiếng Thái hay tiếng Nhật không có khoảng trắng, mỗi đoạn có `isWordLike`. Mạnh hơn regex, nhưng hành vi "xoá luôn khoảng trắng phía sau" phải tự ghép, và quy tắc có thể khác hệ điều hành một chút.

**Đếm theo code point (`Array.from`).** Một bước tiến so với đơn vị UTF-16, không bao giờ để lại surrogate mồ côi, nhưng vẫn xoá emoji ghép từng mảnh. Bản viết lại chỉ dùng nó làm đường lùi.

## Edge case và cạm bẫy

- **Dấu tổ hợp tiếng Việt.** Gõ bằng bộ gõ thường ra chữ dựng sẵn (`ế` là một code point), nhưng văn bản dán từ nơi khác có thể ở dạng tổ hợp (`e` + mũ + sắc). Theo grapheme thì Backspace xoá cả chữ có dấu; một số người dùng lại quen xoá dấu trước. Không có câu trả lời đúng cho mọi người; textarea của trình duyệt cũng khác nhau ở điểm này.
- **Bộ gõ đang soạn (composition).** Trong lúc bộ gõ tiếng Việt, tiếng Nhật đang soạn chữ, Backspace thuộc về bộ gõ. Chặn nó sẽ phá việc soạn. Kiểm tra `e.isComposing` (hoặc `keyCode === 229`) trước khi chặn bất kỳ phím nào.
- **Offset trong mô hình.** Mô hình lưu offset theo đơn vị UTF-16 (như Draft.js và DOM) thì mọi lệnh xoá phải trả về số đơn vị UTF-16, kể cả khi đếm theo grapheme. Bản viết lại tính trên chỉ số chuỗi nên không lẫn.
- **Ctrl+T ngoài macOS.** Trên Windows và Linux, Ctrl+T là "mở tab mới" và trình duyệt không cho trang chặn nó. Đừng hứa phím này ở đó.
- **Lớp `\p{S}`.** Gồm cả ký hiệu toán học, tiền tệ, mũi tên. Bản viết lại coi chúng là dấu phân cách: "100€" vẫn bị xoá trong một lần, nhưng như từ "100" kèm ký hiệu phía sau, còn "a → " thì mũi tên đi cùng chữ "a". Nên thử với nội dung thật của sản phẩm trước khi chọn.
- **Hiệu năng.** `Intl.Segmenter` trên cả đoạn văn mỗi lần nhấn phím là thừa. Chỉ cần phân đoạn vài chục ký tự quanh con trỏ; bản viết lại phân đoạn cả chuỗi cho dễ đọc, đủ với ô bình luận.

## Dùng trong dự án

```tsx
import { backspaceGrapheme, commandForKey, deleteWordBackward, transposeGrapheme } from './editorWordCommands';

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, value: string, setValue: (v: string) => void) {
  if (e.nativeEvent.isComposing) return; // bộ gõ đang soạn chữ
  const cmd = commandForKey(e, isMac);
  if (!cmd) return;
  const el = e.currentTarget;
  if (el.selectionStart !== el.selectionEnd) return; // có vùng chọn: để trình duyệt xoá vùng chọn
  e.preventDefault();
  const caret = el.selectionStart;
  const next =
    cmd === 'backspace' ? backspaceGrapheme(value, caret) : cmd === 'transpose' ? transposeGrapheme(value, caret) : deleteWordBackward(value, caret);
  setValue(next.text);
  requestAnimationFrame(() => el.setSelectionRange(next.caret, next.caret));
}
```

Với textarea thường, trình duyệt đã làm đúng mọi thứ ở trên, nên đoạn mã này chỉ có ý nghĩa cho trình soạn thảo tự dựng, hoặc khi cần một hành vi khác hệ điều hành (ví dụ xoá token mention như một khối).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { backspaceGrapheme, backspaceLegacy, removableWordBackward, transposeGrapheme, transposeLegacy } from './editorWordCommands';

const hasLoneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

describe('backspace', () => {
  it('kiểu Draft.js xoá emoji ghép từng mảnh', () => {
    const s = 'a👨‍👩‍👧';
    expect(backspaceLegacy(s, s.length).text).not.toBe('a');
  });
  it('theo grapheme xoá trọn', () => {
    for (const s of ['a👨‍👩‍👧', 'a🇻🇳', 'a👍🏽', 'ae\u0301']) expect(backspaceGrapheme(s, s.length).text).toBe('a');
  });
});

describe('transpose', () => {
  it('kiểu Draft.js để lại surrogate mồ côi', () => {
    expect(hasLoneSurrogate(transposeLegacy('a😀', 3).text)).toBe(true);
  });
  it('theo grapheme đảo cả emoji', () => {
    expect(transposeGrapheme('a😀', 3).text).toBe('😀a');
    expect(transposeGrapheme('abc', 1)).toEqual({ text: 'bac', caret: 2 });
  });
});

describe('removableWordBackward', () => {
  it.each([
    ['xin chào thế giới', 'giới'],
    ["it's done", 'done'],
    ['user_name', 'user_name'],
    ['hello, ', 'hello, '],
    ['foo.bar', 'bar'],
  ])('%s', (input, removed) => expect(removableWordBackward(input)).toBe(removed));
});
```

:::

## So với thư viện và chuẩn web

- **Unicode UAX #29** định nghĩa ranh giới cụm grapheme và ranh giới từ; `Intl.Segmenter` hiện thực nó và có ở mọi trình duyệt lớn.
- **Input Events Level 2**: `beforeinput` với `inputType` như `deleteContentBackward`, `deleteWordBackward`, `deleteSoftLineBackward`, cho trình soạn thảo biết người dùng muốn xoá gì mà không phải tự ánh xạ phím.
- **`grapheme-splitter`** và **`graphemer`** (npm) là các thư viện chia grapheme trước khi có `Intl.Segmenter`.
- **Draft.js** là mã nguồn mở (facebook/draft-js, đã ngừng phát triển); **Lexical** kế nhiệm nó ở Meta.
- Trong series: [#55](/blogs/facebook-emoji-segmentation) (tách emoji), [#99](/blogs/facebook-codepoint-offset-bugs) (lỗi offset code point), [#138](/blogs/facebook-clipboard-kill-ring) (Ctrl+K và Ctrl+Y kiểu Emacs).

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
- **#145 Backspace, xoá từ và Ctrl+T theo grapheme** (bài này)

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




