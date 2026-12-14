/**
 * Tìm emoji theo từ đồng nghĩa, danh sách "dùng gần đây", và nạp danh mục vừa đủ một màn hình.
 *
 * - Chỉ mục: mỗi từ đồng nghĩa (viết thường) trỏ tới danh sách emoji. Khoá được gắn hậu tố `@@` để từ
 *   như `constructor` hay `__proto__` không đụng vào thuộc tính có sẵn của object thường.
 * - Tìm: dưới 3 ký tự thì chưa gợi ý. Từ khoá nào chứa chuỗi tìm thì gom emoji của nó, mỗi emoji (khoá
 *   là dãy code point) chỉ giữ từ khoá gặp đầu tiên. Xếp: khớp nguyên từ, rồi khớp đầu từ, rồi từ ngắn
 *   hơn. Lấy 8 kết quả.
 * - Bản gốc so "khớp nguyên từ" giữa chuỗi tìm và khoá còn nguyên hậu tố `@@`, nên tầng này không bao
 *   giờ đúng. Thứ tự vẫn không đổi, vì từ khớp nguyên luôn là khoá ngắn nhất trong các khoá khớp đầu từ.
 *   Lỗi thấy được là chuỗi tìm có `@` khớp vào chính hậu tố. `legacyKeys: true` giữ hành vi gốc.
 * - Gần đây: emoji vừa chọn lên đầu, bỏ bản trùng (so theo dãy code point), cắt theo giới hạn.
 * - Nạp danh mục: lần đầu chỉ đánh dấu đủ danh mục để lấp kín lưới cột × hàng; chọn danh mục nào thì
 *   thêm danh mục đó. Bản gốc lặp tới khi đếm đủ ô mà không dừng khi hết danh mục.
 *
 * Ý tưởng từ EmojiPickerStore của Facebook. Đây là bản viết lại.
 */

export type Codepoints = number[];
export interface EmojiEntry {
  codepoint: Codepoints;
  synonyms?: string[];
}
export interface Category {
  name: string;
  emoji: EmojiEntry[];
}

export const MIN_QUERY = 3;
export const MAX_SUGGESTIONS = 8;
const SUFFIX = '@@';

export const cpKey = (cp: Codepoints) => cp.join('_');
export const cpString = (cp: Codepoints) => String.fromCodePoint(...cp);

export type SynonymIndex = Record<string, Codepoints[]>;

export function buildIndex(categories: Category[]): SynonymIndex {
  const idx: SynonymIndex = {};
  for (const c of categories)
    for (const e of c.emoji)
      for (const s of e.synonyms ?? []) {
        const k = s.toLowerCase() + SUFFIX;
        (idx[k] ??= []).push(e.codepoint);
      }
  return idx;
}

export interface Suggestion {
  codepoint: Codepoints;
  keyword: string;
}

export function search(idx: SynonymIndex, query: string, opts: { legacyKeys?: boolean } = {}): Suggestion[] {
  const q = query.trim().toLowerCase();
  if (q.length < MIN_QUERY) return [];
  const hit: Record<string, string> = {};
  for (const key of Object.keys(idx)) {
    const word = opts.legacyKeys ? key : key.slice(0, -SUFFIX.length);
    if (!word.includes(q)) continue;
    for (const cp of idx[key]) {
      const k = cpKey(cp);
      if (!(k in hit)) hit[k] = word;
    }
  }
  const keys = Object.keys(hit);
  keys.sort((a, b) => {
    const wa = hit[a];
    const wb = hit[b];
    if (wa === q && wb !== q) return -1;
    if (wb === q && wa !== q) return 1;
    const pa = wa.indexOf(q) === 0;
    const pb = wb.indexOf(q) === 0;
    if (pa && !pb) return -1;
    if (pb && !pa) return 1;
    return wa.length - wb.length;
  });
  return keys.slice(0, MAX_SUGGESTIONS).map((k) => ({ codepoint: k.split('_').map(Number), keyword: hit[k] }));
}

export function pushRecent(recent: Codepoints[], cp: Codepoints, max: number): Codepoints[] {
  const k = cpKey(cp);
  return [cp, ...recent.filter((x) => cpKey(x) !== k)].slice(0, max);
}

/** Chỉ số danh mục cần nạp để lấp kín lưới; dừng khi hết danh mục (bản gốc thì không). */
export function initialCategories(categories: Category[], cols: number, rows: number): number[] {
  const out: number[] = [];
  let count = 0;
  for (let i = 0; i < categories.length && count <= cols * rows; i++) {
    out.push(i);
    count += categories[i].emoji.length;
  }
  return out;
}

export function selectCategory(loaded: number[], index: number): number[] {
  return loaded.includes(index) ? loaded : [...loaded, index];
}
