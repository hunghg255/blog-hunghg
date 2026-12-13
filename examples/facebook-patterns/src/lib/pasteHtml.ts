/**
 * Đổi HTML dán vào (từ Google Docs, Word, trang web) thành các khối văn bản
 * có kiểu chữ và link, như một editor kiểu Draft.js cần.
 * Ý tưởng từ convertFromHTMLToContentBlocks và getSafeBodyFromHTML của Draft.js
 * (mã nguồn mở). Đây là bản viết lại gọn, không chép nguyên.
 */

export type InlineStyle = 'BOLD' | 'ITALIC' | 'UNDERLINE' | 'STRIKETHROUGH' | 'CODE' | 'HIGHLIGHT';

export type BlockType =
  | 'unstyled'
  | 'header-one'
  | 'header-two'
  | 'header-three'
  | 'header-four'
  | 'header-five'
  | 'header-six'
  | 'blockquote'
  | 'code-block'
  | 'atomic'
  | 'unordered-list-item'
  | 'ordered-list-item';

export type Entity = { type: 'LINK'; url: string; title?: string } | { type: 'IMAGE'; src: string; alt?: string };

export interface Range {
  offset: number;
  length: number;
}

export interface Block {
  type: BlockType;
  depth: number;
  text: string;
  styles: (Range & { style: InlineStyle })[];
  entities: (Range & { key: number })[];
}

/** Phần nhỏ của DOM Node mà bộ chuyển cần, để kiểm thử được không cần trình duyệt. */
export interface MiniNode {
  nodeType: number;
  nodeName: string;
  childNodes: ArrayLike<MiniNode>;
  textContent: string | null;
  getAttribute?: (name: string) => string | null;
  style?: { fontWeight?: string; fontStyle?: string; textDecoration?: string; textDecorationLine?: string; fontFamily?: string };
}

const TAG_STYLE = new Map<string, InlineStyle>(Object.entries({
  b: 'BOLD',
  strong: 'BOLD',
  i: 'ITALIC',
  em: 'ITALIC',
  u: 'UNDERLINE',
  s: 'STRIKETHROUGH',
  strike: 'STRIKETHROUGH',
  del: 'STRIKETHROUGH',
  code: 'CODE',
  mark: 'HIGHLIGHT',
} as Record<string, InlineStyle>));

const BOLD_WEIGHTS = ['bold', 'bolder', '500', '600', '700', '800', '900'];
const NOT_BOLD_WEIGHTS = ['light', 'lighter', 'normal', '100', '200', '300', '400'];

// Map thay cho object: tên thẻ lạ như <constructor> không được trùng thuộc tính của Object.prototype.
const BLOCK_TAGS = new Map<string, BlockType>(Object.entries({
  p: 'unstyled',
  div: 'unstyled',
  h1: 'header-one',
  h2: 'header-two',
  h3: 'header-three',
  h4: 'header-four',
  h5: 'header-five',
  h6: 'header-six',
  blockquote: 'blockquote',
  pre: 'code-block',
  figure: 'atomic',
} as Record<string, BlockType>));

const SKIP = new Set(['script', 'style', 'template', 'noscript', 'head', 'title', 'meta', 'link']);
const SAFE_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:'];
const IMAGE_CHAR = '\u{1F4F7}'; // 📷, 2 đơn vị UTF-16 như bản gốc

/** Làm sạch chuỗi trước khi parse: bỏ \r, &nbsp; thành dấu cách, bỏ &#13; và ký tự rộng 0. */
export function preprocessHtml(html: string): string {
  return html.trim().replace(/\r/g, '').replace(/&nbsp;/g, ' ').replace(/&#13;?/g, '').replace(/&#8203;?/g, '');
}

/**
 * Parse trong một document trơ (không có cửa sổ): script không chạy,
 * ảnh không tải, onerror không bắn. Đây là điểm an toàn chính khi dán HTML lạ.
 */
export function htmlToBody(html: string, doc: Document = document): HTMLElement | null {
  if (!doc.implementation?.createHTMLDocument) return null;
  const inert = doc.implementation.createHTMLDocument('');
  inert.documentElement.innerHTML = preprocessHtml(html);
  return inert.body;
}

/** Kiểu chữ sau khi tính thẻ rồi tới style inline (style thắng, như Google Docs dùng <b style="font-weight:normal">). */
export function stylesFor(node: MiniNode, inherited: ReadonlySet<InlineStyle>): Set<InlineStyle> {
  const s = new Set(inherited);
  const tag = node.nodeName.toLowerCase();
  const byTag = TAG_STYLE.get(tag);
  if (byTag) s.add(byTag);
  const st = node.style;
  if (st) {
    const w = st.fontWeight ?? '';
    if (BOLD_WEIGHTS.includes(w)) s.add('BOLD');
    else if (NOT_BOLD_WEIGHTS.includes(w)) s.delete('BOLD');
    if (st.fontStyle === 'italic') s.add('ITALIC');
    else if (st.fontStyle === 'normal') s.delete('ITALIC');
    const deco = st.textDecorationLine || st.textDecoration || '';
    if (deco.includes('underline')) s.add('UNDERLINE');
    if (deco.includes('line-through')) s.add('STRIKETHROUGH');
    if (deco === 'none') {
      s.delete('UNDERLINE');
      s.delete('STRIKETHROUGH');
    }
    if ((st.fontFamily ?? '').includes('monospace')) s.add('CODE');
  }
  return s;
}

/** Chỉ giữ link http(s), mailto, tel; javascript: và data: bị bỏ (chữ vẫn giữ). */
export function safeUrl(href: string | null | undefined, base = 'https://example.invalid/'): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, base);
    return SAFE_PROTOCOLS.includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}

interface CharMeta {
  styles: InlineStyle[];
  entity: number | null;
}

function compress(chars: CharMeta[]): Pick<Block, 'styles' | 'entities'> {
  const styles: Block['styles'] = [];
  const entities: Block['entities'] = [];
  const open = new Map<InlineStyle, number>();
  let ent: { key: number; start: number } | null = null;
  for (let i = 0; i <= chars.length; i++) {
    const c = chars[i];
    const now = new Set(c?.styles ?? []);
    for (const [st, start] of [...open]) {
      if (!now.has(st)) {
        styles.push({ offset: start, length: i - start, style: st });
        open.delete(st);
      }
    }
    for (const st of now) if (!open.has(st)) open.set(st, i);
    const e = c?.entity ?? null;
    if (ent && ent.key !== e) {
      entities.push({ offset: ent.start, length: i - ent.start, key: ent.key });
      ent = null;
    }
    if (e !== null && !ent) ent = { key: e, start: i };
  }
  styles.sort((a, b) => a.offset - b.offset || a.style.localeCompare(b.style));
  return { styles, entities };
}

export interface ConvertOptions {
  /** Gộp nhiều khoảng trắng liền nhau ngoài <pre> (bản gốc giữ nguyên). */
  collapseSpaces?: boolean;
  baseUrl?: string;
}

export function convertBody(body: MiniNode, opts: ConvertOptions = {}): { blocks: Block[]; entities: Entity[] } {
  const collapse = opts.collapseSpaces ?? true;
  const blocks: Block[] = [];
  const entities: Entity[] = [];
  let text = '';
  let chars: CharMeta[] = [];
  const typeStack: BlockType[] = ['unstyled'];
  const wrapperStack: ('ul' | 'ol' | null)[] = [null];
  let listLevel = 0;
  let inPre = 0;

  const append = (t: string, styles: ReadonlySet<InlineStyle>, entity: number | null) => {
    if (!t) return;
    text += t;
    const meta = { styles: [...styles], entity };
    for (let i = 0; i < t.length; i++) chars.push(meta);
  };

  /** Cắt khoảng trắng hai đầu, nhưng không cắt vào ký tự thuộc entity. */
  const flush = () => {
    const type = typeStack[typeStack.length - 1];
    // Trong khối code chỉ bỏ dòng trống hai đầu, giữ thụt lề (bản gốc cắt cả dấu cách).
    const lead = type === 'code-block' ? /^\n+/ : /^\s+/;
    const trail = type === 'code-block' ? /\n+$/ : /\s+$/;
    let start = text.match(lead)?.[0].length ?? 0;
    let end = text.length - (text.match(trail)?.[0].length ?? 0);
    const firstEnt = chars.findIndex((c) => c.entity !== null);
    if (firstEnt !== -1) start = Math.min(start, firstEnt);
    let lastEnt = -1;
    for (let i = chars.length - 1; i >= 0; i--)
      if (chars[i].entity !== null) {
        lastEnt = i;
        break;
      }
    if (lastEnt !== -1) end = Math.max(end, lastEnt + 1);
    if (start < end) {
      const t = text.slice(start, end);
      const isList = type === 'unordered-list-item' || type === 'ordered-list-item';
      blocks.push({ type, depth: isList ? Math.max(listLevel - 1, 0) : 0, text: t, ...compress(chars.slice(start, end)) });
    }
    text = '';
    chars = [];
  };

  const walk = (node: MiniNode, styles: ReadonlySet<InlineStyle>, entity: number | null) => {
    if (node.nodeType === 3) {
      let t = node.textContent ?? '';
      if (!inPre) {
        if (t.trim() === '') t = ' ';
        t = t.replace(/^\n/, '').replace(/\n/g, ' ');
        if (collapse) {
          t = t.replace(/[ \t]+/g, ' ');
          if (t.startsWith(' ') && (text === '' || text.endsWith(' ') || text.endsWith('\n'))) t = t.slice(1);
        }
      }
      append(t, styles, entity);
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.nodeName.toLowerCase();
    if (SKIP.has(tag)) return;
    const kids = () => Array.from(node.childNodes);

    if (tag === 'br') return append('\n', styles, entity);

    if (tag === 'img') {
      const src = node.getAttribute?.('src');
      if (!src) return;
      entities.push({ type: 'IMAGE', src, ...(node.getAttribute?.('alt') ? { alt: node.getAttribute!('alt')! } : {}) });
      return append(IMAGE_CHAR, styles, entities.length - 1);
    }

    if (tag === 'ul' || tag === 'ol' || tag === 'body') {
      flush();
      if (tag !== 'body') {
        wrapperStack.push(tag);
        listLevel++;
      }
      for (const k of kids()) walk(k, styles, entity);
      flush();
      if (tag !== 'body') {
        wrapperStack.pop();
        listLevel--;
      }
      return;
    }

    if (tag === 'li' || BLOCK_TAGS.has(tag)) {
      flush();
      const parentType = typeStack[typeStack.length - 1];
      let type: BlockType;
      if (tag === 'li') type = wrapperStack[wrapperStack.length - 1] === 'ol' ? 'ordered-list-item' : 'unordered-list-item';
      else type = BLOCK_TAGS.get(tag)!;
      // <p> nằm trong <li> hay <blockquote> thì thuộc về khối cha.
      if (type === 'unstyled' && parentType !== 'unstyled') type = parentType;
      typeStack.push(type);
      if (tag === 'pre') inPre++;
      for (const k of kids()) walk(k, styles, entity);
      flush();
      if (tag === 'pre') inPre--;
      typeStack.pop();
      return;
    }

    if (tag === 'a') {
      const url = safeUrl(node.getAttribute?.('href'), opts.baseUrl);
      if (url) {
        const title = node.getAttribute?.('title');
        entities.push({ type: 'LINK', url, ...(title ? { title } : {}) });
        const key = entities.length - 1;
        for (const k of kids()) walk(k, stylesFor(node, styles), key);
        return;
      }
    }

    const next = stylesFor(node, styles);
    for (const k of kids()) walk(k, next, entity);
  };

  walk(body, new Set(), null);
  flush();
  return { blocks, entities };
}

/** Tiện cho trình duyệt: chuỗi HTML -> khối. */
export function convertHtml(html: string, opts?: ConvertOptions): { blocks: Block[]; entities: Entity[] } | null {
  const body = htmlToBody(html);
  return body ? convertBody(body as unknown as MiniNode, opts) : null;
}
