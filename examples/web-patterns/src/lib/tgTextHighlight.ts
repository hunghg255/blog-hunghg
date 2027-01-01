/**
 * Tô sáng chữ tìm được mà không sửa DOM, bằng CSS Custom Highlight API. Theo ý tưởng của Telegram Web K
 * (helpers/dom/textHighlight.ts) và Web A (hooks/useTextHighlight.ts). Viết lại từ đầu, thêm tìm tiếng Việt không dấu.
 */
export type Span = readonly [start: number, end: number];

interface Segment {
  node: Text;
  start: number;
  end: number;
}

// ---------------------------------------------------------------- 1. Tìm trong chuỗi

/**
 * Bỏ dấu và hạ chữ thường, nhưng nhớ mỗi ký tự kết quả đến từ vị trí nào trong chuỗi gốc.
 * Cần bảng này vì "ế" có thể là một hoặc ba đơn vị mã, bỏ dấu xong thì vị trí không còn khớp.
 */
export function foldText(text: string) {
  let folded = '';
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    const plain = char
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/đ/g, 'd');
    for (let i = 0; i < plain.length; i++) origin.push(index);
    folded += plain;
    index += char.length;
  }
  origin.push(text.length);
  return { folded, origin };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Tìm cả cụm trước. Không thấy thì tìm từng từ, rút ngắn dần từ cuối tới khi còn nửa từ
 * ("messages" khớp "message"). Chỉ khớp ở đầu từ.
 */
export function findSpans(text: string, query: string): Span[] {
  const { folded, origin } = foldText(text);
  const needle = foldText(query.trim()).folded;
  if (!needle) return [];

  const findAll = (pattern: string) => {
    const spans: [number, number][] = [];
    for (const match of folded.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}`, 'gu'))) {
      spans.push([origin[match.index], endOf(match.index + match[0].length)]);
    }
    return spans;
  };
  // dấu rời đứng sau chữ cái (dạng NFD) phải được tô cùng chữ đó
  const endOf = (foldedEnd: number) => origin[foldedEnd];

  const phrase = findAll(escapeRegExp(needle));
  if (phrase.length) return mergeSpans(phrase);

  const spans: [number, number][] = [];
  for (const word of needle.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    for (let length = word.length; length >= Math.ceil(word.length / 2); length--) {
      const found = findAll(`${escapeRegExp(word.slice(0, length))}[\\p{L}\\p{N}]*`);
      if (found.length) {
        spans.push(...found);
        break;
      }
    }
  }
  return mergeSpans(spans);
}

export function mergeSpans(spans: [number, number][]): Span[] {
  const merged: [number, number][] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

// ---------------------------------------------------------------- 2. Từ vị trí trong chuỗi sang Range

/** Gộp chữ của mọi text node, nhớ mỗi node chiếm đoạn nào. Nhờ vậy tìm được cụm nằm vắt qua nhiều thẻ. */
function readText(root: HTMLElement) {
  const segments: Segment[] = [];
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    segments.push({ node, start: text.length, end: text.length + node.data.length });
    text += node.data;
  }
  return { text, segments };
}

export function buildRanges(root: HTMLElement, query: string): Range[] {
  const { text, segments } = readText(root);
  const ranges: Range[] = [];
  let index = 0;
  for (const [start, end] of findSpans(text, query)) {
    while (segments[index].end <= start) index++;
    let last = index;
    while (segments[last].end < end) last++;
    const range = document.createRange();
    range.setStart(segments[index].node, start - segments[index].start);
    range.setEnd(segments[last].node, end - segments[last].start);
    ranges.push(range);
  }
  return ranges;
}

// ---------------------------------------------------------------- 3. Đăng ký với trình duyệt

export const isHighlightSupported = () =>
  typeof Highlight === 'function' && typeof CSS !== 'undefined' && 'highlights' in CSS;

/**
 * Tô `query` trong `root`. Nhiều vùng dùng chung một tên: mỗi vùng chỉ thêm và gỡ Range của chính nó.
 * Vùng đổi nội dung thì tự tìm lại. Nhớ gọi dispose().
 */
export function highlightText(root: HTMLElement, query: string, name = 'search') {
  let ranges: Range[] = [];
  const clear = () => {
    const highlight = CSS.highlights.get(name);
    for (const range of ranges) highlight?.delete(range);
    if (highlight?.size === 0) CSS.highlights.delete(name);
    ranges = [];
  };
  const apply = () => {
    clear();
    ranges = buildRanges(root, query);
    if (!ranges.length) return;
    const highlight = CSS.highlights.get(name) ?? new Highlight();
    for (const range of ranges) highlight.add(range);
    CSS.highlights.set(name, highlight);
  };
  const observer = new MutationObserver(apply);
  observer.observe(root, { childList: true, characterData: true, subtree: true });
  apply();
  return {
    count: () => ranges.length,
    dispose() {
      observer.disconnect();
      clear();
    },
  };
}
