---
title: 'Học từ Facebook #228: Một lần dán đi đường nào, file, HTML, clipboard nội bộ hay chữ thường, và hai chỗ isImage với indexOf làm lệch hướng'
description: 'Khi bạn dán vào ô soạn thảo Draft.js, editOnPaste phải chọn giữa đọc chữ trong file, dán lại đúng các khối vừa sao chép trong chính trình soạn thảo, chuyển HTML thành khối, hay tách chữ thường theo dòng. Bài này đọc cây quyết định ấy cùng DataTransfer và getTextContentFromFiles, chỉ ra vì sao clipboard chỉ có RTF bị coi là không giàu, vì sao html?.indexOf(key) !== -1 đúng khi không có HTML, và khi nào hai chỗ đó cộng lại thành dán nhầm nội dung cũ.'
date: '2026-12-15T13:40'
series: facebook
seriesOrder: 228
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-paste-decision.png
tags: ['facebook', 'draft-js', 'clipboard', 'editor', 'javascript']
---

Ctrl+V vào một ô soạn thảo giàu định dạng không đơn giản là "chèn chữ". Clipboard có thể chứa chữ thường, HTML, RTF, một hay nhiều file, hoặc chỉ một kiểu riêng của Safari. Trình soạn thảo còn có clipboard nội bộ của nó: các khối vừa sao chép, với đủ kiểu chữ và entity (mention, link), thứ mà HTML trên clipboard hệ thống không giữ trọn. Chọn sai đường thì hoặc mất định dạng, hoặc tệ hơn, dán vào thứ người dùng không sao chép.

Bản Draft.js trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) có `editOnPaste`, cùng hai module phụ `DataTransfer` (lớp bọc `clipboardData`) và `getTextContentFromFiles`. Draft.js theo giấy phép MIT, nên phần trích ở đây khá sát. Bài [#149](/blogs/facebook-draft-paste-html) đã đọc nhánh HTML (parse ở đâu cho an toàn, đổi thẻ thành khối ra sao); bài này đọc phần đứng trước nó: chọn nhánh nào.

> [!TIP]
> **Tóm tắt**
> - Clipboard "không giàu" mà có file: cho ứng dụng xử lý file trước (`handlePastedFiles`); không thì đọc chữ trong file (chỉ `text/plain`, `text/html`, `text/rtf`, tối đa 5000 ký tự mỗi file), không đọc được gì thì dùng chữ thường của clipboard.
> - Rồi `formatPastedText`, rồi `handlePastedText`. Sau đó, nếu được giữ kiểu: HTML chứa khoá của chính trình soạn thảo, hoặc chữ dán là một dòng trùng với clipboard nội bộ một khối, thì dán clipboard nội bộ. Safari đôi khi chỉ đưa `com.apple.webarchive`: chữ khớp từng khối thì cũng dán clipboard nội bộ.
> - Còn HTML thì chuyển thành khối. Không thì xoá clipboard nội bộ và tách chữ thường theo dòng, mỗi dòng một khối mang kiểu chữ và loại khối đang đứng.
> - `isImage()` trả `true` khi không có file nào (vòng lặp không chạy), nên clipboard chỉ có RTF và chữ thường bị coi là không giàu, và đi nhánh chữ thường.
> - `html?.indexOf(key) !== -1` đúng khi không có HTML (`undefined !== -1`). Clipboard có RTF, chữ thường và một file không phải ảnh, cộng với clipboard nội bộ còn từ lần sao chép trước, thì trình soạn thảo dán nội dung cũ thay vì chữ vừa sao chép.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/paste-route" title="Demo paste route" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/paste-route" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/pasteRoute.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/pasteRoute.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có sáu kiểu clipboard soạn sẵn và một ô để dán thật. Hai cột cho thấy đường đi của bản như Draft.js và bản sửa. Mở sẵn là "RTF + chữ thường + một file .rtf": cột trái báo dán clipboard nội bộ ("khối CŨ đã sao chép lúc trước"), cột phải dán chữ vừa sao chép. Tắt "Có clipboard nội bộ" thì hai cột như nhau. Bấm "Kéo hai file từ Finder" rồi "Đọc chữ trong file" để thấy file `.textClipping` không có type được đọc thành tên của nó, còn ảnh thì bị bỏ. Dán thật từ Word, trang web hay chính ô này để xem trình duyệt của bạn đưa những kiểu gì.

## Facebook làm thế nào?

```js
// DataTransfer (rút gọn)
const RICH = { 'text/rtf': 1, 'text/html': 1 };
isRichText() {
  if (this.getHTML() && this.getText()) return true;
  return this.isImage() ? false : this.types.some(t => RICH[t]);
}
isImage() {
  if (this.types.some(t => t.indexOf('application/x-moz-file') != -1)) return true;
  const files = this.getFiles();
  for (let i = 0; i < files.length; i++) if (!PhotosMimeType.isImage(files[i].type)) return false;
  return true;                        // không có file nào cũng tới đây
}
getText() {
  const t = !this.types.length ? this.data.getData('Text')
          : this.types.indexOf('text/plain') != -1 ? this.data.getData('text/plain') : undefined;
  return t ? t.replace(/\r\n/g, '\n') : null;
}
getHTML() {
  if (!this.types.length) return this.data.getData('Text');   // IE cũ chỉ có 'Text'
  if (this.types.indexOf('text/html') != -1) return this.data.getData('text/html');
}
```

```js
// editOnPaste (bản trong bundle, rút gọn)
const data = new DataTransfer(e.clipboardData);
if (!data.isRichText()) {
  const files = data.getFiles(), fallback = data.getText();
  if (files.length > 0) {
    if (editor.props.handlePastedFiles && isEventHandled(editor.props.handlePastedFiles(files))) return;
    getTextContentFromFiles(files, fileText => {
      fileText = fileText || fallback;
      if (fileText) insert(processText(splitTextIntoTextBlocks(fileText), currentStyleAndEntity, currentBlockType));
    });
    return;
  }
}
let text = data.getText(), html = data.getHTML(), blocks = [];
if (editor.props.formatPastedText) ({ text, html } = editor.props.formatPastedText(text, html));
if (editor.props.handlePastedText && isEventHandled(editor.props.handlePastedText(text, html, editorState))) return;
if (text) blocks = splitTextIntoTextBlocks(text);
if (!editor.props.stripPastedStyles) {
  const internal = editor.getClipboard();
  if (!editor.props.formatPastedText && data.isRichText() && internal) {
    if (html?.indexOf(editor.getEditorKey()) !== -1 ||
        (blocks.length === 1 && internal.size === 1 && internal.first().getText() === text)) {
      return insertFragment(internal);
    }
  } else if (internal && data.types.includes('com.apple.webarchive') && !data.types.includes('text/html') &&
             blocksEqual(blocks, internal)) {
    return insertFragment(internal);
  }
  if (html) { const f = processHTML(html, blockRenderMap); if (f?.contentBlocks) return insertFragment(f.contentBlocks, f.entityMap); }
  editor.setClipboard(null);
}
if (blocks.length) insertFragment(processText(blocks, currentStyleAndEntity, currentBlockType));
```

```js
// getTextContentFromFiles (rút gọn)
const READABLE = { 'text/plain': true, 'text/html': true, 'text/rtf': true }, LIMIT = 5000;
function getTextContentFromFiles(files, cb) {
  let done = 0; const out = [];
  files.forEach(f => readFile(f, text => {
    done++; if (text) out.push(text.slice(0, LIMIT));
    if (done == files.length) cb(out.join('\r'));
  }));
}
function readFile(f, cb) {
  if (!window.FileReader || (f.type && !(f.type in READABLE))) return cb('');
  if (f.type === '') return cb(/\.textClipping$/.test(f.name) ? f.name.replace(/\.textClipping$/, '') : '');
  const r = new FileReader(); r.onload = () => cb(r.result); r.onerror = () => cb(''); r.readAsText(f);
}
```

Bản Draft.js mới nhất trên GitHub khác bản trong bundle một chỗ: `handlePastedText` được dời vào trong khối `!stripPastedStyles`, gọi *sau* khi đã quyết định có dán clipboard nội bộ hay không, và nhận thêm tham số thứ tư cho biết điều đó. Hệ quả của bản mới mà tôi đọc ra từ mã: khi bật `stripPastedStyles`, `handlePastedText` không được gọi. Bài này theo bản trong bundle.

## Bên trong: hai chỗ lệch

**`isImage()` không có file thì trả `true`.** Hàm hỏi "mọi file đều là ảnh?", và với danh sách rỗng câu trả lời theo logic là "đúng". Nhưng `isRichText` dùng nó để hỏi "đây có phải dán ảnh không", và với clipboard không có file thì câu trả lời đúng phải là "không". Kết quả:

| Clipboard | `getHTML && getText` | `isImage()` | `isRichText()` |
|---|---|---|---|
| chữ + HTML (trang web) | đúng | | **giàu** |
| chỉ HTML | sai (không có chữ) | đúng (không file) | không giàu |
| chữ + RTF (TextEdit, Word trên vài hệ điều hành) | sai (không có HTML) | đúng (không file) | không giàu |
| chữ + RTF + file không phải ảnh | sai | sai | **giàu** |

Clipboard chỉ có HTML vẫn đi được nhánh HTML (vì `if (html)` không hỏi `isRichText`), chỉ mất bước so khoá nội bộ. Clipboard chữ + RTF thì đi thẳng nhánh chữ thường. Với Draft.js, RTF không bao giờ được parse, nên "giàu" ở đây chỉ quyết định có so với clipboard nội bộ hay không. Vì vậy tôi cho rằng riêng chỗ lệch này không làm ô dán của Draft.js mất gì đáng kể.

**`html?.indexOf(key) !== -1` khi `html` là `undefined`.** `undefined?.indexOf(...)` là `undefined`, và `undefined !== -1` là `true`. Ý định là "HTML có chứa khoá của trình soạn thảo" (Draft.js gắn `data-editor="khoá"` lên mỗi khối nó render, nên HTML sao chép từ chính nó mang khoá ấy). Viết đúng phải là `html != null && html.indexOf(key) !== -1`.

Nhánh này chỉ chạy khi `isRichText()` đúng. Với chỗ lệch thứ nhất, "giàu mà không có HTML" chỉ xảy ra khi có RTF và một file không phải ảnh. Khi đó, nếu clipboard nội bộ còn (người dùng đã sao chép gì đó bên trong trình soạn thảo trước đó trong phiên), Draft.js dán lại khối nội bộ cũ. Chỗ lệch thứ nhất che bớt chỗ lệch thứ hai: sửa riêng `isImage` cho đúng nghĩa mà không sửa `indexOf` thì clipboard chữ + RTF (rất phổ biến) sẽ bắt đầu dán nhầm. Clipboard nào có đủ chữ, RTF và file thì tuỳ ứng dụng nguồn; tôi chỉ dựng được trường hợp này bằng dữ liệu giả.

## Viết lại

::: spoiler `src/lib/pasteRoute.ts`: snapshot clipboard, cây quyết định như Draft.js và bản sửa

```ts /**
 * Chọn đường đi cho một lần dán vào trình soạn thảo: file, chữ thường, HTML, hay chính nội dung
 * vừa sao chép từ trình soạn thảo này (clipboard nội bộ, giữ nguyên khối và kiểu chữ).
 *
 * Thứ tự quyết định như editOnPaste của Draft.js (giấy phép MIT):
 *  1. Clipboard không "giàu" (không có HTML lẫn chữ, không có RTF) mà có file:
 *     ứng dụng xử lý file trước; không thì đọc chữ trong file (chỉ text/plain, text/html, text/rtf,
 *     tối đa 5000 ký tự mỗi file), không đọc được thì dùng chữ thường của clipboard.
 *  2. Cho ứng dụng sửa chữ và HTML (formatPastedText), rồi cho ứng dụng tự xử lý (handlePastedText).
 *  3. Nếu được giữ kiểu: HTML chứa khoá của chính trình soạn thảo, hoặc chữ dán là đúng một dòng
 *     trùng với clipboard nội bộ một khối, thì dán clipboard nội bộ. Safari đôi khi chỉ đưa
 *     `com.apple.webarchive` không có HTML: chữ khớp từng khối thì cũng dán clipboard nội bộ.
 *  4. Còn HTML thì chuyển HTML thành khối.
 *  5. Không thì tách chữ thường theo dòng, mỗi dòng một khối, mang kiểu chữ và loại khối đang đứng.
 *
 * Hai chỗ đáng để ý của bản gốc, giữ nguyên ở `decidePasteLikeDraft`:
 *  - `isImage()` trả true khi không có file nào (vòng lặp không chạy), nên clipboard chỉ có RTF
 *    và chữ thường, hay chỉ có HTML, bị coi là không giàu.
 *  - `html?.indexOf(key) !== -1` cho kết quả true khi không có HTML (undefined !== -1). Nhờ lỗi
 *    trên, chuyện này hiếm khi xảy ra; nó lộ ra khi clipboard có RTF, chữ thường và một file không
 *    phải ảnh: lúc đó trình soạn thảo dán clipboard nội bộ cũ thay vì chữ vừa sao chép.
 * `decidePaste` là bản sửa hai chỗ trên.
 */

export interface PasteFile {
  name: string;
  type: string;
  text?: () => Promise<string>;
}

export interface ClipboardSnapshot {
  types: string[];
  data: Record<string, string>;
  files: PasteFile[];
}

const RICH_TYPES = new Set(['text/rtf', 'text/html']);
const READABLE = new Set(['text/plain', 'text/html', 'text/rtf']);

export function getText(c: ClipboardSnapshot): string | null {
  let t: string | undefined;
  if (!c.types.length) t = c.data['Text'];
  else if (c.types.includes('text/plain')) t = c.data['text/plain'];
  return t ? t.replace(/\r\n/g, '\n') : null;
}

export function getHTML(c: ClipboardSnapshot): string | undefined {
  if (!c.types.length) return c.data['Text'];
  if (c.types.includes('text/html')) return c.data['text/html'];
  return undefined;
}

/** Như bản gốc: vòng lặp không chạy khi không có file, nên kết quả là true. */
export function isImageLikeOriginal(c: ClipboardSnapshot): boolean {
  if (c.types.some((t) => t.includes('application/x-moz-file'))) return true;
  for (const f of c.files) if (!f.type.startsWith('image/')) return false;
  return true;
}

export function isRichText(c: ClipboardSnapshot, fixed = false): boolean {
  if (getHTML(c) && getText(c)) return true;
  const image = fixed ? c.files.length > 0 && isImageLikeOriginal(c) : isImageLikeOriginal(c);
  return image ? false : c.types.some((t) => RICH_TYPES.has(t));
}

export function splitLines(text: string): string[] {
  return text.split(/\r\n?|\n/g);
}

/** Đọc chữ trong file như getTextContentFromFiles: loại không đọc được thành rỗng, nối bằng \r. */
export async function readFilesText(files: PasteFile[], limit = 5000): Promise<string> {
  const parts = await Promise.all(
    files.map(async (f) => {
      if (f.type && !READABLE.has(f.type)) return '';
      if (f.type === '') return /\.textClipping$/.test(f.name) ? f.name.replace(/\.textClipping$/, '') : '';
      try {
        return (await f.text?.()) ?? '';
      } catch {
        return '';
      }
    }),
  );
  return parts
    .filter(Boolean)
    .map((p) => p.slice(0, limit))
    .join('\r');
}

export interface PasteEditor {
  /** khoá riêng của trình soạn thảo, có trong HTML khi sao chép từ chính nó */
  key: string;
  /** chữ của từng khối trong clipboard nội bộ (lần sao chép gần nhất trong trình soạn thảo) */
  internal: string[] | null;
  stripPastedStyles?: boolean;
  formatPastedText?: (text: string | null, html: string | undefined) => { text: string | null; html: string | undefined };
  handlePastedText?: (text: string | null, html: string | undefined) => boolean;
  handlePastedFiles?: (files: PasteFile[]) => boolean;
}

export type PasteDecision =
  | { route: 'files-by-app' }
  | { route: 'files-text'; files: PasteFile[]; fallback: string | null }
  | { route: 'by-app' }
  | { route: 'internal'; why: 'editor-key' | 'same-line' | 'webarchive' | 'no-html'; blocks: string[] }
  | { route: 'html'; html: string }
  | { route: 'text'; blocks: string[]; clearedInternal: boolean }
  | { route: 'nothing'; clearedInternal: boolean };

function decide(c: ClipboardSnapshot, ed: PasteEditor, fixed: boolean): PasteDecision {
  const rich = isRichText(c, fixed);
  if (!rich && c.files.length > 0) {
    if (ed.handlePastedFiles?.(c.files)) return { route: 'files-by-app' };
    return { route: 'files-text', files: c.files, fallback: getText(c) };
  }
  let text = getText(c);
  let html = getHTML(c);
  if (ed.formatPastedText) ({ text, html } = ed.formatPastedText(text, html));
  if (ed.handlePastedText?.(text, html)) return { route: 'by-app' };
  const blocks = text ? splitLines(text) : [];
  let cleared = false;
  if (!ed.stripPastedStyles) {
    const l = ed.internal;
    if (!ed.formatPastedText && rich && l) {
      const keyHit = fixed ? html != null && html.includes(ed.key) : html?.indexOf(ed.key) !== -1;
      if (keyHit) return { route: 'internal', why: html == null ? 'no-html' : 'editor-key', blocks: l };
      if (blocks.length === 1 && l.length === 1 && l[0] === text) return { route: 'internal', why: 'same-line', blocks: l };
    } else if (
      l &&
      c.types.includes('com.apple.webarchive') &&
      !c.types.includes('text/html') &&
      blocks.length === l.length &&
      l.every((b, i) => b === blocks[i])
    ) {
      return { route: 'internal', why: 'webarchive', blocks: l };
    }
    if (html) return { route: 'html', html };
    cleared = true; // bản gốc xoá clipboard nội bộ ở đây
  }
  if (blocks.length) return { route: 'text', blocks, clearedInternal: cleared };
  return { route: 'nothing', clearedInternal: cleared };
}

export function decidePasteLikeDraft(c: ClipboardSnapshot, ed: PasteEditor): PasteDecision {
  return decide(c, ed, false);
}

export function decidePaste(c: ClipboardSnapshot, ed: PasteEditor): PasteDecision {
  return decide(c, ed, true);
}

/** Đọc một ClipboardEvent thật thành snapshot (trong trình duyệt). */
export function snapshotFromEvent(e: { clipboardData: DataTransfer | null }): ClipboardSnapshot {
  const dt = e.clipboardData;
  if (!dt) return { types: [], data: {}, files: [] };
  const types = Array.from(dt.types);
  const data: Record<string, string> = {};
  for (const t of types) if (t !== 'Files') data[t] = dt.getData(t);
  const files = Array.from(dt.files).map((f) => ({ name: f.name, type: f.type, text: () => f.text() }));
  return { types, data, files };
}
```

:::

## Đi qua code

**`ClipboardSnapshot`** là `{ types, data, files }` chụp lại từ `DataTransfer`. Đọc hết ngay trong sự kiện `paste` là bắt buộc: sau khi hàm xử lý sự kiện trả về, `clipboardData` thành rỗng. `snapshotFromEvent` làm việc đó và bọc mỗi file bằng `text: () => f.text()`.

**`getText`**, **`getHTML`**, **`isImageLikeOriginal`**, **`isRichText`** chuyển từ `DataTransfer`. `isRichText(c, true)` là bản sửa: chỉ coi là ảnh khi *có* file và mọi file là ảnh.

**`readFilesText`** chuyển từ `getTextContentFromFiles` nhưng trả `Promise`. Loại file có type mà không đọc được thành chuỗi rỗng; file không có type thì không đọc nội dung, chỉ lấy tên nếu là `.textClipping` (mẩu chữ kéo ra Finder trên macOS); kết quả nối bằng `\r`, nên mỗi file thành ít nhất một khối khi tách dòng.

**`decide`** là cây quyết định, trả một `PasteDecision` thay vì sửa trình soạn thảo:

- `files-by-app`, `files-text`: nhánh file.
- `by-app`: `handlePastedText` đã xử lý.
- `internal` với `why`: `editor-key`, `same-line`, `webarchive`, hoặc `no-html` (trường hợp của lỗi `indexOf`).
- `html`, `text` (kèm `clearedInternal`), `nothing`.

**`decidePasteLikeDraft`** và **`decidePaste`** gọi `decide` với `fixed` là `false` hay `true`. Bản sửa đổi hai chỗ: `isRichText(c, true)` và `html != null && html.includes(key)`.

## Tại sao không làm cách khác?

- **Sao cần clipboard nội bộ?** HTML mà trình duyệt đưa lên clipboard khi sao chép từ `contenteditable` chỉ là thẻ và style. Mention (entity có dữ liệu như id người dùng), loại khối riêng, metadata thì mất. Giữ các khối vừa sao chép trong bộ nhớ và nhận ra lần dán là của chính mình cho phép dán lại nguyên vẹn.
- **Sao lại so chữ một dòng?** Mã không giải thích; tôi đoán là khi sao chép một đoạn bên trong một khối, trình duyệt có thể không đưa phần tử khối (mang `data-editor`) lên clipboard, nên khoá không có trong HTML, và so chữ là phương án dự phòng.
- **Sao Safari có nhánh riêng?** Chú thích trong bản mã nguồn mở trên GitHub dẫn tới lỗi WebKit 19893: Safari đôi khi chỉ đưa `com.apple.webarchive` mà không có `text/html`.
- **Sao xoá clipboard nội bộ ở nhánh chữ thường?** Đã tới đây nghĩa là lần dán không đến từ trình soạn thảo; clipboard nội bộ cũ không còn khớp với clipboard hệ thống, giữ lại chỉ tạo thêm cơ hội dán nhầm.
- **Sao đọc file thành chữ?** Kéo một file `.txt` vào ô bình luận mà không có `handlePastedFiles` thì chèn nội dung của nó là hợp lý hơn bỏ qua.

## Edge case và cạm bẫy

- **File HTML được chèn như chữ.** `text/html` nằm trong danh sách đọc được, nhưng nội dung được chèn qua nhánh chữ thường, nên người dùng thấy mã HTML thô.
- **File không có type.** Trên một số hệ thống, `.md` hay `.csv` có `type === ''`. Bản gốc không đọc nội dung những file này, chỉ lấy tên nếu là `.textClipping`.
- **5000 ký tự mỗi file**, cắt cứng, có thể giữa một ký tự ghép (emoji hai đơn vị UTF-16).
- **`formatPastedText` tắt so khoá nội bộ.** Có `formatPastedText` thì nhánh "giàu" bị bỏ qua hoàn toàn, kể cả khi HTML chứa khoá; ứng dụng muốn sửa chữ dán *và* giữ dán nội bộ thì phải tự làm trong `handlePastedText`.
- **Danh sách file rỗng trong `getTextContentFromFiles`.** Hàm không bao giờ gọi callback khi mảng rỗng (bộ đếm không bao giờ bằng 0 sau khi tăng). `editOnPaste` chỉ gọi nó khi có file nên không sao, nhưng tái dùng hàm ở chỗ khác thì phải nhớ.
- **Dán khi đang IME.** Không thuộc module này; xem bài [#200](/blogs/facebook-draft-ime-composition).

## Dùng trong dự án

Dùng `decidePaste` để quyết định, rồi để trình soạn thảo của bạn làm phần chèn:

```ts
import { decidePaste, readFilesText, snapshotFromEvent, type PasteEditor } from './pasteRoute';

let internal: string[] | null = null; // khối vừa sao chép trong trình soạn thảo

editorEl.addEventListener('copy', () => {
  internal = getSelectedBlocksText(); // của bạn
});

editorEl.addEventListener('paste', async (e) => {
  e.preventDefault();
  const snap = snapshotFromEvent(e); // đọc ngay, trước mọi await
  const ed: PasteEditor = { key: EDITOR_KEY, internal };
  const d = decidePaste(snap, ed);
  switch (d.route) {
    case 'files-text': {
      const text = (await readFilesText(d.files)) || d.fallback;
      if (text) insertLines(text.split(/\r\n?|\n/));
      break;
    }
    case 'internal': insertBlocks(internalFragment()); break;
    case 'html': insertHtml(sanitize(d.html)); break;
    case 'text': if (d.clearedInternal) internal = null; insertLines(d.blocks); break;
  }
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { decidePaste, decidePasteLikeDraft, isRichText, readFilesText, type ClipboardSnapshot, type PasteEditor } from './pasteRoute';

const ed: PasteEditor = { key: 'ed42', internal: ['khối cũ'] };
const rtf = (files: ClipboardSnapshot['files'] = []): ClipboardSnapshot => ({
  types: ['text/plain', 'text/rtf', ...(files.length ? ['Files'] : [])],
  data: { 'text/plain': 'chữ mới', 'text/rtf': '{\\rtf1 chữ mới}' },
  files,
});

describe('pasteRoute', () => {
  it('chữ + RTF không có file bị coi là không giàu và đi nhánh chữ', () => {
    expect(isRichText(rtf())).toBe(false);
    expect(decidePasteLikeDraft(rtf(), ed)).toEqual({ route: 'text', blocks: ['chữ mới'], clearedInternal: true });
  });

  it('thêm một file không phải ảnh: bản gốc dán clipboard nội bộ cũ', () => {
    const c = rtf([{ name: 'a.rtf', type: 'text/rtf' }]);
    expect(decidePasteLikeDraft(c, ed)).toMatchObject({ route: 'internal', why: 'no-html', blocks: ['khối cũ'] });
    expect(decidePaste(c, ed)).toMatchObject({ route: 'text', blocks: ['chữ mới'] });
  });

  it('HTML có khoá của trình soạn thảo thì dán nội bộ, HTML lạ thì parse', () => {
    const own: ClipboardSnapshot = { types: ['text/plain', 'text/html'], data: { 'text/plain': 'x', 'text/html': '<div data-editor="ed42">x</div>' }, files: [] };
    const web: ClipboardSnapshot = { types: ['text/plain', 'text/html'], data: { 'text/plain': 'a', 'text/html': '<p>a</p>' }, files: [] };
    expect(decidePaste(own, ed)).toMatchObject({ route: 'internal', why: 'editor-key' });
    expect(decidePaste(web, ed)).toEqual({ route: 'html', html: '<p>a</p>' });
  });

  it('chữ thường tách dòng, \\r\\n thành \\n', () => {
    const c: ClipboardSnapshot = { types: ['text/plain'], data: { 'text/plain': 'l1\r\nl2' }, files: [] };
    expect(decidePaste(c, { key: 'k', internal: null })).toEqual({ route: 'text', blocks: ['l1', 'l2'], clearedInternal: true });
  });

  it('đọc file như Draft.js', async () => {
    const text = await readFilesText([
      { name: 'a.txt', type: 'text/plain', text: async () => 'trong file' },
      { name: 'Ghi chú.textClipping', type: '' },
      { name: 'x.png', type: 'image/png' },
    ]);
    expect(text).toBe('trong file\rGhi chú');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Async Clipboard API (`navigator.clipboard.read`).** Đọc được `ClipboardItem` với nhiều kiểu ngoài sự kiện `paste`, cần quyền; Chrome giới hạn kiểu được đọc (chữ, HTML, PNG, và kiểu "web " tự đặt).
- **Kiểu tự đặt trên clipboard.** Thay vì nhúng khoá vào HTML, có thể ghi một kiểu riêng (`web application/x-my-editor` với Async Clipboard API, hoặc kiểu tự đặt qua `setData` trong sự kiện `copy`) mang JSON của các khối. Lexical và Slate làm theo hướng này.
- **ProseMirror `clipboardParser`, `transformPastedHTML`, `handlePaste`.** Cùng chuỗi móc như `formatPastedText`/`handlePastedText`, và ProseMirror gắn `data-pm-slice` vào HTML để nhận ra lần dán của chính nó, cùng ý tưởng với `data-editor`.
- **`DataTransfer.items` và `webkitGetAsEntry`.** `DataTransfer` của Facebook còn đọc được cả thư mục khi kéo thả, qua `webkitGetAsEntry().createReader()`; nhánh dán không dùng tới.
- Trong series: [#138 sao chép liên kết có đường lùi](/blogs/facebook-clipboard-kill-ring), [#149 dán HTML vào trình soạn thảo](/blogs/facebook-draft-paste-html), [#225 xoá vùng chọn trong cây khối](/blogs/facebook-draft-tree-remove-range).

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
- **#228 Một lần dán đi đường nào** (bài này)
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




