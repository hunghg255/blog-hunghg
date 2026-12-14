/**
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
