/**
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
