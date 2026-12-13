/**
 * Định dạng tin nhắn kiểu Messenger: *đậm*, _nghiêng_, ~gạch~, `code`, ```khối code```,
 * >>> trích dẫn nhiều dòng <<< và dòng bắt đầu bằng "> ".
 * Viết lại từ MessengerFormattingConfig, MessengerFormattingUtils và MessengerCodePasteUtils.
 *
 * Ý chính:
 * - Mỗi kiểu là một regex có "biên": dấu mở phải đứng sau khoảng trắng/dấu câu/đầu chuỗi,
 *   dấu đóng phải đứng trước khoảng trắng/dấu câu/cuối chuỗi. Nhờ vậy snake_case_name hay 2*3*4 không bị định dạng.
 * - Kết quả là danh sách range (offset, length tính theo code point), không sửa chuỗi gốc.
 *   Range nằm trọn trong range khác thì lồng vào; range cắt ngang thì bỏ.
 * - Tin có khối code được tách thành nhiều bong bóng: chữ, code, chữ.
 */

export type FormatType = 'bold' | 'italic' | 'strike' | 'code' | 'codeblock' | 'quote' | 'linequote';

export interface FormatRange {
  type: FormatType;
  /** Tính theo code point. */
  offset: number;
  length: number;
  innerOffset: number;
  innerLength: number;
  innerText: string;
  recursive: boolean;
  lang?: string;
}

interface Config {
  type: FormatType;
  re: RegExp;
  recursive: boolean;
  /** Từ kết quả exec, trả về vị trí trong match (đơn vị UTF-16) và phần bên trong. */
  pick(m: RegExpExecArray): { start: number; end: number; innerStart: number; inner: string; lang?: string };
}

// Biên trái/phải của bản gốc. Mỗi kiểu loại chính dấu của nó khỏi biên.
const inline = (delim: string, leftExtra: string, rightExtra: string, inner = '\\S(?:.*?\\S)??') =>
  new RegExp(`([\\s${leftExtra}'"(]|^)\\${delim}(${inner})\\${delim}(?=[\\s${rightExtra},.;:!?'")]|$)`, 'g');

function inlinePick(m: RegExpExecArray) {
  const lead = m[1].length;
  return { start: lead, end: m[0].length, innerStart: lead + 1, inner: m[2] };
}

export const CONFIGS: Config[] = [
  {
    type: 'quote',
    re: /(^>>> ?)([\s\S]*?\S[\s\S]*?)^<<<[^\S\r\n]*(?:\r\n|\r|\n|$)/gm,
    recursive: true,
    pick: (m) => ({ start: 0, end: m[0].length, innerStart: m[1].length, inner: m[2] }),
  },
  { type: 'bold', re: inline('*', '_~', '_~'), recursive: true, pick: inlinePick },
  { type: 'italic', re: inline('_', '*~', '*~'), recursive: true, pick: inlinePick },
  { type: 'strike', re: inline('~', '*_', '*_'), recursive: true, pick: inlinePick },
  {
    type: 'code',
    re: /([\s*_~'"(]|^)`([^`\r\n](?:.*?[^`\r\n])??)`(?=[\s\w*_~,.;:!?'")]|$)/g,
    recursive: false,
    pick: (m) => {
      const p = inlinePick(m);
      return { ...p, inner: p.inner.replace(/\s\s+/g, ' ').trim() };
    },
  },
  {
    type: 'linequote',
    re: /^> ?(.*\S.*)$/gm,
    recursive: true,
    pick: (m) => ({ start: 0, end: m[0].length, innerStart: m[0].length - m[1].length, inner: m[1] }),
  },
  {
    type: 'codeblock',
    // ``` hoặc nhiều hơn; dòng đầu (nếu có xuống dòng) là tên ngôn ngữ.
    re: /(`{3,})(?:(?:(.*?)(?:\r\n?|\n))([\s\S]*?)|(.+?))\1[^\S\r\n]*(?:\r\n?|\n|$)/g,
    recursive: false,
    pick: (m) => {
      const fence = m[1].length;
      if (m[3] === undefined) return { start: 0, end: m[0].length, innerStart: fence, inner: m[4] ?? '', lang: '' };
      const lang = m[2] ?? '';
      const innerStart = m[0].indexOf(m[3], fence + lang.length + 1);
      return { start: 0, end: m[0].length, innerStart, inner: m[3], lang: lang.replace(/[^a-zA-Z+#]/g, '') };
    },
  },
];

/** Số code point (emoji ngoài BMP tính là 1, như UnicodeUtils.strlen). */
export const cpLen = (s: string) => [...s].length;

export function getRanges(text: string, configs: Config[] = CONFIGS): FormatRange[] {
  const out: FormatRange[] = [];
  for (const cfg of configs) {
    cfg.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = cfg.re.exec(text))) {
      if (m[0].length === 0) {
        cfg.re.lastIndex++;
        continue;
      }
      const p = cfg.pick(m);
      const offset = cpLen(text.slice(0, m.index + p.start));
      out.push({
        type: cfg.type,
        offset,
        length: cpLen(m[0].slice(p.start, p.end)),
        innerOffset: cpLen(text.slice(0, m.index + p.innerStart)),
        innerLength: cpLen(p.inner),
        innerText: p.inner,
        recursive: cfg.recursive,
        lang: p.lang,
      });
    }
  }
  return out;
}

export type FormatNode = { kind: 'text'; text: string } | { kind: FormatType; lang?: string; children: FormatNode[] };

/**
 * Dựng cây: range sắp theo offset tăng, dài trước. Range nằm trọn trong phần bên trong của
 * range cha có recursive thì thành con; range cắt ngang range đã chọn thì bỏ.
 */
export function buildTree(text: string, ranges: FormatRange[] = getRanges(text)): FormatNode[] {
  const cps = [...text];
  const sorted = [...ranges].sort((a, b) => a.offset - b.offset || b.length - a.length);
  function build(start: number, end: number, pool: FormatRange[]): FormatNode[] {
    const nodes: FormatNode[] = [];
    let pos = start;
    const push = (to: number) => {
      if (to > pos) nodes.push({ kind: 'text', text: cps.slice(pos, to).join('') });
    };
    for (let i = 0; i < pool.length; i++) {
      const r = pool[i];
      if (r.offset < pos || r.offset + r.length > end) continue; // cắt ngang hoặc ngoài vùng
      push(r.offset);
      const innerEnd = r.innerOffset + r.innerLength;
      const inside = pool.filter((c) => c !== r && c.offset >= r.innerOffset && c.offset + c.length <= innerEnd);
      const children: FormatNode[] =
        r.recursive && inside.length ? build(r.innerOffset, innerEnd, inside) : [{ kind: 'text', text: r.type === 'code' ? r.innerText : cps.slice(r.innerOffset, innerEnd).join('') }];
      nodes.push({ kind: r.type, lang: r.lang, children });
      pos = r.offset + r.length;
    }
    push(end);
    return nodes;
  }
  return build(0, cps.length, sorted);
}

/** HTML cho demo và test (đã escape). */
export function toHtml(nodes: FormatNode[]): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const tag: Record<FormatType, string> = { bold: 'b', italic: 'i', strike: 's', code: 'code', codeblock: 'pre', quote: 'blockquote', linequote: 'blockquote' };
  return nodes.map((n) => (n.kind === 'text' ? esc(n.text) : `<${tag[n.kind]}>${toHtml(n.children)}</${tag[n.kind]}>`)).join('');
}

export interface Bubble {
  kind: 'text' | 'code';
  text: string;
  lang?: string;
}

/**
 * Tách tin thành các bong bóng: đoạn chữ, khối code, đoạn chữ...
 * `unit: 'utf16'` tái hiện bản gốc: offset tính theo code point nhưng cắt chuỗi bằng substring (UTF-16),
 * nên mỗi emoji ngoài BMP đứng trước khối code làm lệch chỗ cắt một đơn vị.
 */
export function splitCodeBubbles(text: string, unit: 'utf16' | 'codepoint' = 'codepoint'): Bubble[] {
  const blocks = getRanges(text)
    .filter((r) => r.type === 'codeblock' || r.type === 'quote')
    .sort((a, b) => a.offset - b.offset || b.length - a.length);
  const cps = [...text];
  const cut = (a: number, b?: number) => (unit === 'utf16' ? text.substring(a, b) : cps.slice(a, b).join(''));
  const out: Bubble[] = [];
  let from = 0;
  let coveredTo = 0;
  for (const r of blocks) {
    if (r.offset < coveredTo) continue;
    if (r.type === 'codeblock') {
      const before = cut(from, r.offset).trim();
      if (before) out.push({ kind: 'text', text: before });
      out.push({ kind: 'code', text: r.innerText, lang: r.lang });
      from = r.offset + r.length;
    }
    coveredTo = r.offset + r.length;
  }
  const rest = cut(from).trim();
  if (rest) out.push({ kind: 'text', text: rest });
  return out;
}
