---
title: 'Học từ Facebook #149: Dán HTML vào trình soạn thảo, parse ở đâu cho an toàn và đổi thẻ thành khối ra sao'
description: 'Người dùng dán từ Google Docs, Word hay một trang web bất kỳ, clipboard mang theo HTML với đủ loại thẻ, style inline, script và ảnh có onerror. Draft.js không chèn HTML đó vào trang: nó parse trong một document trơ không có cửa sổ, đi qua cây DOM, đổi thẻ và style thành khối và kiểu chữ trong mô hình của nó, và chỉ giữ link có giao thức an toàn. Bài này đọc convertFromHTMLToContentBlocks và getSafeBodyFromHTML, viết lại một bộ chuyển gọn, và cho thấy cùng một đoạn HTML độc chạy và không chạy khi parse ở hai chỗ khác nhau.'
date: '2026-12-14T01:30'
series: facebook
seriesOrder: 149
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-paste-html.png
tags: ['facebook', 'draft-js', 'editor', 'clipboard', 'security']
---

Khi người dùng dán vào một trình soạn thảo, sự kiện `paste` mang theo nhiều định dạng: `text/plain`, và thường cả `text/html`. Google Docs đưa HTML với `<b style="font-weight:normal">` bọc ngoài cùng và các `<span>` đầy style inline. Word đưa HTML với lớp CSS riêng. Một trang web bất kỳ có thể đưa `<img src=x onerror=…>` hay `<script>`.

Trình soạn thảo có mô hình dữ liệu riêng như Draft.js không thể chèn HTML đó vào trang. Nó phải **đổi** HTML thành khối (đoạn, tiêu đề, mục danh sách, khối code) và kiểu chữ (đậm, nghiêng, code) trong mô hình, bỏ hết phần còn lại. Và phải làm điều đó **mà không để HTML độc chạy** trong lúc đọc.

Draft.js làm việc này trong `convertFromHTMLToContentBlocks`, với `getSafeBodyFromHTML` lo chỗ parse. Cả hai có trong bộ mã (`142.js`), được `DraftPasteProcessor` gọi. Draft.js là mã nguồn mở, nên có thể đối chiếu với kho mã công khai.

> [!TIP]
> **Tóm tắt**
> - **Parse trong document trơ**: `document.implementation.createHTMLDocument('')` tạo một document không gắn với cửa sổ nào. Gán `innerHTML` ở đó thì script không chạy, ảnh không tải, `onerror` không bắn.
> - **Làm sạch trước**: bỏ `\r`, đổi `&nbsp;` thành dấu cách, bỏ `&#13;` và ký tự rộng 0.
> - **Đi qua cây**: thẻ khối (`p`, `h1`…, `li`, `blockquote`, `pre`) mở khối mới; thẻ kiểu chữ (`b`, `i`, `code`…) và style inline (`font-weight`, `font-style`, `text-decoration`, `font-family: monospace`) cộng dồn kiểu chữ cho từng ký tự.
> - **Style inline thắng thẻ**: `font-weight: normal` trên thẻ `<b>` bỏ đậm. Đó là cách Google Docs bọc nội dung.
> - **Link và ảnh thành entity**: link chỉ giữ khi giao thức nằm trong danh sách an toàn; ảnh thành ký tự 📷 gắn entity ảnh. Chỉ một danh sách thuộc tính được chép sang.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/paste-html" title="Demo paste-html" loading="lazy" style="height: 980px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/paste-html" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/pasteHtml.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/pasteHtml.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Trong demo, mẫu "Trang web có mã độc" chứa một ảnh có `onerror` và một `<script>`, cả hai đều tăng một bộ đếm trên `window`. Nút chuyển bằng bộ chuyển an toàn không làm bộ đếm tăng; nút "parse trong document đang hiển thị" gán cùng HTML vào một `div` của trang và bộ đếm tăng vì `onerror` bắn.

## Facebook làm thế nào?

### getSafeBodyFromHTML

Hàm tạo một document mới bằng `document.implementation.createHTMLDocument`, gán HTML vào `documentElement.innerHTML`, rồi trả về `body` của document đó. Document này không có cửa sổ (browsing context), nên trình duyệt không chạy script và không tải tài nguyên trong nó. Trên trình duyệt quá cũ không có `createHTMLDocument` (IE 9 trở xuống), hàm trả `null` và Draft.js dùng văn bản thuần.

Trước khi parse, chuỗi HTML được làm sạch: cắt khoảng trắng hai đầu, bỏ `\r`, đổi `&nbsp;` thành dấu cách, bỏ thực thể `&#13;` và `&#8203;` (ký tự rộng 0).

### Từ thẻ sang khối

Bộ chuyển đi qua cây DOM, giữ một ngăn xếp loại khối:

- Thẻ khối mở một khối mới với loại tương ứng: `h1` tới `h6` thành `header-one` tới `header-six`, `blockquote`, `pre` thành `code-block`, `li` thành mục danh sách có thứ tự hay không tuỳ thẻ bao ngoài là `ol` hay `ul`.
- Danh sách lồng tăng **độ sâu** của mục. Trong bản của Facebook còn có nhánh đọc độ sâu từ vài tên lớp CSS nội bộ (dạng `_3kq1` tới `_3kq5`), để khi dán từ chính Facebook thì độ sâu được giữ.
- `<br>` thành ký tự xuống dòng trong khối.

### Từ thẻ và style sang kiểu chữ

Mỗi ký tự mang một tập kiểu chữ, cộng dồn từ các thẻ bao ngoài:

- Thẻ: `b`, `strong` là đậm; `i`, `em` là nghiêng; `u` là gạch chân; `s`, `strike`, `del` là gạch ngang; `code` là code.
- Style inline: `font-weight` có hai danh sách, một danh sách nghĩa là đậm (`bold`, `bolder`, `500` tới `900`) và một danh sách nghĩa là **không** đậm (`normal`, `light`, `lighter`, `100` tới `400`). Giá trị trong danh sách sau xoá kiểu đậm đã cộng dồn từ thẻ.
- `font-family` chứa `monospace` thì thêm kiểu code.

Danh sách "không đậm" là chi tiết quan trọng. Google Docs bọc toàn bộ nội dung trong `<b style="font-weight:normal" id="docs-internal-guid-…">`. Không có danh sách đó, mọi thứ dán từ Google Docs đều đậm.

### Link và ảnh

- `<a>` thành entity `LINK` chỉ khi giao thức của `href` nằm trong danh sách an toàn (http, https, mailto, tel…). `javascript:` không qua được; chữ của link vẫn giữ, chỉ mất link.
- `<img>` thành ký tự 📷 gắn entity `IMAGE`. Ký tự này chiếm hai đơn vị UTF-16, nên vị trí entity tính theo UTF-16 phải cộng 2.
- Chỉ các thuộc tính trong danh sách cho phép được chép vào entity: với link là `className`, `href`, `rel`, `target`, `title`; với ảnh là `alt`, `className`, `height`, `src`, `width`. Thuộc tính sự kiện như `onerror` không bao giờ đi theo.

## Bên trong: vì sao document trơ quan trọng

Cách ngây thơ để "đọc" HTML là tạo một `div` rồi gán `innerHTML`:

```ts
const div = document.createElement('div');
div.innerHTML = html; // chưa gắn vào trang
```

`<script>` chèn bằng `innerHTML` không chạy, nhưng `<img src=x onerror=…>` thì **có**: `div` thuộc document đang hiển thị, ảnh được tải ngay khi phần tử được tạo (dù `div` chưa gắn vào trang), tải lỗi thì `onerror` bắn. Dán từ một trang độc là chạy mã trên trang của bạn.

Document tạo bằng `createHTMLDocument` không có cửa sổ, nên không tải ảnh và không chạy trình xử lý sự kiện. `DOMParser().parseFromString(html, 'text/html')` cũng cho kết quả tương tự. Việc còn lại là **không bao giờ** chuyển nút từ document trơ sang trang; chỉ đọc chúng và dựng lại dữ liệu sạch.

## Viết lại

::: spoiler `src/lib/pasteHtml.ts`: parse trơ, ngăn xếp loại khối, kiểu chữ theo ký tự, link an toàn

```ts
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
```

:::

## Đi qua code

- **`MiniNode`** là phần nhỏ của DOM mà bộ chuyển cần (`nodeType`, `nodeName`, `childNodes`, `textContent`, `getAttribute`, `style`). Nhờ vậy test chạy được bằng cây giả, không cần trình duyệt.
- **`TAG_STYLE`, `BLOCK_TAGS`** là `Map`, không phải object. Với object, thẻ lạ tên `<constructor>` sẽ tra trúng `Object.prototype.constructor`. Lỗi này có trong phiên bản đầu của bài viết lại và được test bắt.
- **`stylesFor`** lấy tập kiểu chữ của cha, cộng kiểu của thẻ, rồi áp style inline (thêm hoặc xoá). Style áp sau thẻ nên thắng thẻ.
- **`safeUrl`** dùng `new URL(href, base)` rồi kiểm tra `protocol`. Link tương đối được phân giải theo `base`; `//evil.example` thành `https://evil.example/` (giao thức vẫn an toàn, chỉ khác tên miền, nên được giữ).
- **`convertBody`** giữ ngăn xếp loại khối và ngăn xếp thẻ danh sách. Gặp thẻ khối thì đóng khối đang dở (`flush`) rồi mở khối mới; `<p>` nằm trong `<li>` hay `<blockquote>` thì lấy loại của khối cha, để mục danh sách có `<p>` bên trong không thành đoạn thường.
- **Khoảng trắng**: ngoài `<pre>`, xuống dòng trong văn bản thành dấu cách; với `collapseSpaces` (mặc định bật) thì nhiều dấu cách thành một. Trong `<pre>` giữ nguyên.
- **`flush`** cắt khoảng trắng hai đầu khối, nhưng không cắt vào ký tự thuộc entity, và trong khối code chỉ cắt dòng trống chứ không cắt thụt lề.
- **`compress`** đổi mảng "kiểu chữ theo từng ký tự" thành các đoạn `{offset, length, style}` liền nhau, như dạng lưu của Draft.js (`inlineStyleRanges`, `entityRanges`).

## Tại sao không làm cách khác?

- **Sanitize HTML rồi chèn thẳng (DOMPurify).** Đúng cho trường hợp muốn **hiển thị** HTML. Trình soạn thảo có mô hình riêng thì vẫn phải đổi sang mô hình; sanitize không giúp phần đó. Đổi thẳng từ document trơ vừa an toàn vừa ra đúng dạng cần.
- **Chỉ lấy `text/plain`.** An toàn tuyệt đối nhưng mất đậm, nghiêng, link, danh sách. Người dùng dán từ Google Docs sẽ thấy khác hẳn.
- **Để `contenteditable` tự dán.** Trình duyệt chèn HTML gần như nguyên trạng (có lọc script), DOM lệch khỏi mô hình, và style inline lạ tràn vào.

## Edge case và cạm bẫy

- **Vị trí theo UTF-16.** Draft.js đo offset theo đơn vị UTF-16. Ký tự 📷 và emoji chiếm 2 đơn vị; bộ chuyển phải đếm `text.length`, không đếm code point. Xem thêm [#145](/blogs/facebook-editor-word-commands) về hậu quả của việc đếm theo UTF-16.
- **Word và lớp CSS.** HTML từ Word dùng lớp như `MsoListParagraph` và style riêng thay vì `ul`/`li` thật. Bộ chuyển chỉ đọc thẻ và style inline thì danh sách từ Word thành đoạn thường; muốn giữ phải thêm luật riêng.
- **Bảng.** `table` không có trong danh sách khối; nội dung ô bị dồn thành văn bản. Đây là lựa chọn có chủ đích của Draft.js (mô hình không có bảng).
- **Link tương đối.** Dán từ một trang khác, `href="/foo"` phân giải theo `base` nào? Bản viết lại nhận `baseUrl`; không có thì dùng một gốc giả, link vẫn sống nhưng trỏ sai. Nếu clipboard có `text/uri-list` hay HTML có `<base>`, nên đọc ra làm gốc.
- **`data:` URL.** Bị bỏ khỏi link. Ảnh `data:` vẫn thành entity ảnh với `src` là dữ liệu đó; nếu ứng dụng không muốn lưu ảnh nhúng thì lọc thêm.
- **Khoảng trắng.** Draft.js gốc không gộp nhiều dấu cách liên tiếp; HTML hiển thị thì gộp. Bản viết lại gộp theo mặc định để khớp những gì người dùng thấy lúc copy, có tuỳ chọn tắt.

## Dùng trong dự án

```ts
editor.addEventListener('paste', (e) => {
  const html = e.clipboardData?.getData('text/html');
  if (!html) return; // để luồng văn bản thuần xử lý
  e.preventDefault();
  const result = convertHtml(html, { baseUrl: location.href });
  if (!result) return insertPlainText(e.clipboardData!.getData('text/plain'));
  model.insertBlocks(result.blocks, result.entities);
});
```

`model.insertBlocks` là phần của trình soạn thảo của bạn: chèn các khối tại con trỏ, gộp khối đầu vào khối hiện tại nếu cùng loại.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { convertHtml, preprocessHtml, safeUrl } from './pasteHtml';

test('Google Docs: <b font-weight:normal> không làm mọi thứ đậm', () => {
  const r = convertHtml('<b style="font-weight:normal"><p><span style="font-weight:700">Đậm</span> và thường</p></b>')!;
  expect(r.blocks[0].text).toBe('Đậm và thường');
  expect(r.blocks[0].styles).toEqual([{ offset: 0, length: 3, style: 'BOLD' }]);
});

test('danh sách lồng có độ sâu', () => {
  const r = convertHtml('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')!;
  expect(r.blocks.map((b) => `${b.text}/${b.depth}`)).toEqual(['a/0', 'b/1', 'c/0']);
});

test('link javascript: mất link, giữ chữ', () => {
  const r = convertHtml('<p><a href="javascript:alert(1)">bấm</a></p>')!;
  expect(r.blocks[0].text).toBe('bấm');
  expect(r.entities).toEqual([]);
});

test('URL và tiền xử lý', () => {
  expect(safeUrl('data:text/html,x')).toBeNull();
  expect(safeUrl('mailto:a@b.c')).toBe('mailto:a@b.c');
  expect(preprocessHtml('  <p>a&nbsp;b\r\nc</p> ')).toBe('<p>a b\nc</p>');
});
```

:::

Các test dùng `convertHtml` cần DOM (jsdom hoặc trình duyệt). Phần `convertBody` có thể kiểm thử bằng cây `MiniNode` tự dựng.

## So với thư viện và chuẩn web

- **Draft.js** (mã nguồn mở, đã ngừng phát triển tích cực) có hàm `convertFromHTML` công khai, chính là hàm này.
- **Lexical** (trình soạn thảo kế nhiệm của Meta) có `$generateNodesFromDOM` và cho mỗi loại node tự khai báo cách import từ DOM.
- **ProseMirror** dùng `DOMParser` với "parse rules" khai báo theo schema; Tiptap đi theo cách đó.
- **Async Clipboard API** (`navigator.clipboard.read()`) cho đọc HTML ngoài sự kiện paste; Chrome còn có tuỳ chọn `unsanitized` cho HTML. Dù đọc từ đâu, bước parse trơ vẫn cần.
- Trong series: [#98](/blogs/facebook-markdown-shortcuts-editor) (phím tắt Markdown trong editor), [#138](/blogs/facebook-clipboard-kill-ring) (sao chép có đường lùi), [#145](/blogs/facebook-editor-word-commands) (lệnh sửa chữ theo grapheme).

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
- **#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối** (bài này)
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




