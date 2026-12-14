/**
 * Hướng chữ theo đoạn (bidi), viết lại từ ý tưởng của UnicodeBidi / UnicodeBidiService /
 * EditorBidiService trong bundle Facebook.
 *
 * - Hướng của một đoạn = hướng của ký tự "mạnh" (strong) đầu tiên (quy tắc P2/P3 của UAX #9).
 * - Đoạn không có ký tự mạnh (chỉ có số, emoji, dấu câu) thì THỪA hướng của đoạn trước,
 *   thay vì quay về hướng mặc định. Một dòng "123" giữa hai đoạn tiếng Ả Rập vẫn căn phải.
 * - Chỉ ghi thuộc tính dir khi hướng khác hướng gốc của editor, để DOM gọn.
 * - Map hướng mới bằng Map cũ thì trả về chính Map cũ (giữ tham chiếu cho React).
 */

export type StrongDir = 'ltr' | 'rtl';
export type Dir = StrongDir | 'neutral';

/** Các hệ chữ viết từ phải sang trái (đủ cho văn bản thực tế; danh sách đầy đủ ở UAX #9). */
const RTL_SCRIPT =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}\p{Script=Mende_Kikakui}\p{Script=Old_Hungarian}\p{Script=Imperial_Aramaic}\p{Script=Phoenician}]/u;
const LETTER = /\p{L}/u;

const LRM = '‎';
const RLM = '‏';
const ALM = '؜';

/**
 * Hướng của một ký tự (một code point). Chữ cái của hệ RTL là 'rtl', chữ cái khác là 'ltr',
 * còn lại (số, dấu câu, khoảng trắng, emoji, dấu thanh) là 'neutral'.
 * Đây là xấp xỉ của bảng Bidi_Class: L ≈ chữ cái không thuộc hệ RTL, R/AL ≈ chữ cái hệ RTL.
 */
export function charDir(ch: string): Dir {
  if (ch === LRM) return 'ltr';
  if (ch === RLM || ch === ALM) return 'rtl';
  if (!LETTER.test(ch)) return 'neutral';
  return RTL_SCRIPT.test(ch) ? 'rtl' : 'ltr';
}

export interface FirstStrong {
  dir: Dir;
  /** vị trí (theo code unit UTF-16) của ký tự mạnh đầu tiên, -1 nếu không có */
  index: number;
  char: string | null;
}

/** Ký tự mạnh đầu tiên. Duyệt theo code point nên ký tự ngoài BMP (Adlam, 𝐀…) được xét đúng. */
export function firstStrong(text: string): FirstStrong {
  let index = 0;
  for (const ch of text) {
    const d = charDir(ch);
    if (d !== 'neutral') return { dir: d, index, char: ch };
    index += ch.length;
  }
  return { dir: 'neutral', index: -1, char: null };
}

/**
 * Bản mô phỏng cách bundle gốc so khớp: regex không có cờ `u`, bảng ký tự chỉ có BMP,
 * nên một ký tự ngoài BMP bị tách thành hai nửa surrogate và không khớp lớp nào.
 */
export function firstStrongBmpOnly(text: string): FirstStrong {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) continue; // nửa surrogate: không có trong bảng
    const ch = text[i];
    const d = charDir(ch);
    if (d !== 'neutral') return { dir: d, index: i, char: ch };
  }
  return { dir: 'neutral', index: -1, char: null };
}

/** Hướng của một đoạn; đoạn trung tính lấy `fallback`. */
export function resolveDir(text: string, fallback: StrongDir, find: (t: string) => FirstStrong = firstStrong): StrongDir {
  const d = find(text).dir;
  return d === 'neutral' ? fallback : d;
}

/**
 * Bộ nhớ hướng qua các đoạn liên tiếp (tương đương UnicodeBidiService):
 * đoạn trung tính thừa hướng của đoạn ngay trước nó.
 */
export class BidiTracker {
  private readonly base: StrongDir;
  private readonly find: (t: string) => FirstStrong;
  private last: StrongDir;

  constructor(base: StrongDir = 'ltr', find: (t: string) => FirstStrong = firstStrong) {
    this.base = base;
    this.find = find;
    this.last = base;
  }

  reset() {
    this.last = this.base;
  }

  getDirection(text: string): StrongDir {
    this.last = resolveDir(text, this.last, this.find);
    return this.last;
  }
}

/** Hướng cho từng đoạn, có thừa hướng. */
export function paragraphDirections(paragraphs: readonly string[], base: StrongDir = 'ltr'): StrongDir[] {
  const t = new BidiTracker(base);
  return paragraphs.map((p) => t.getDirection(p));
}

/** Hướng cho từng đoạn, KHÔNG thừa hướng: đoạn trung tính luôn về `base` (giống mỗi đoạn tự dùng dir="auto" trong ngữ cảnh base). */
export function independentDirections(paragraphs: readonly string[], base: StrongDir = 'ltr'): StrongDir[] {
  return paragraphs.map((p) => resolveDir(p, base));
}

export type DirectionMap = ReadonlyMap<string, StrongDir>;

/**
 * Map khoá đoạn → hướng (tương đương EditorBidiService.getDirectionMap).
 * Nếu kết quả giống hệt `prev` thì trả về chính `prev`, để memo/React.memo phía dưới không chạy lại.
 */
export function directionMap(
  blocks: ReadonlyArray<{ key: string; text: string }>,
  prev?: DirectionMap,
  base: StrongDir = 'ltr',
): DirectionMap {
  const t = new BidiTracker(base);
  const next = new Map<string, StrongDir>();
  for (const b of blocks) next.set(b.key, t.getDirection(b.text));
  if (prev && sameMap(prev, next)) return prev;
  return next;
}

function sameMap(a: DirectionMap, b: DirectionMap) {
  if (a.size !== b.size) return false;
  const ia = a.entries();
  for (const [k, v] of b) {
    const n = ia.next();
    // thứ tự cũng phải giống (OrderedMap của Immutable so sánh cả thứ tự)
    if (n.done || n.value[0] !== k || n.value[1] !== v) return false;
  }
  return true;
}

/** Chỉ trả về giá trị cho thuộc tính dir khi khác hướng gốc (tương đương getHTMLDirIfDifferent). */
export function htmlDirIfDifferent(dir: StrongDir, base: StrongDir): StrongDir | undefined {
  return dir === base ? undefined : dir;
}

/** text-align logic: đầu dòng theo hướng của đoạn (dùng cho CSS `text-align: start` khi phải tự tính). */
export function startAlign(dir: StrongDir): 'left' | 'right' {
  return dir === 'rtl' ? 'right' : 'left';
}
