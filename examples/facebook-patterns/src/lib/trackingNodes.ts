/**
 * Viết lại ý tưởng của `TrackingNodes` + `encodeTrackingNode` (facebook.com, log click đời cũ):
 * mỗi vùng bấm được của một bài viết (tên, ảnh, nút Thích...) có một số loại, và đường đi từ chỗ bấm
 * lên tới bài viết được ghi thành một chuỗi rất ngắn, không cần dấu phân cách.
 * - Mỗi mã là một ký tự ASCII trong dải 58..126 (69 giá trị), số loại lớn hơn 69 thêm một ký tự tiền tố
 *   trong dải 42..47, nên tối đa 69 × 7 = 483 loại;
 * - theo sau có thể có thứ tự (1..100): 1..10 là một chữ số 0..9, 11..100 là '#' và hai chữ số;
 * - bốn lớp ký tự (tiền tố, mã, chữ số, '#') không chồng lên nhau, nên chuỗi tự tách được khi đọc.
 * Khác bản gốc: giải mã trả về null thay vì mảng [0], có hàm ghép và hàm gắn mã vào JSON của thuộc tính.
 */

export const BASE_START = 58; // ':'
export const BASE_END = 126; // '~'
export const BASE_SIZE = BASE_END - BASE_START + 1; // 69
export const PREFIX_START = 42; // '*'
export const PREFIX_END = 47; // '/'
export const PREFIX_SIZE = PREFIX_END - PREFIX_START + 1; // 6
export const INDEX_MAX = 100;
export const MAX_NODE = BASE_SIZE * (PREFIX_SIZE + 1); // 483

export interface TrackingNode {
  /** Số loại, 1..483 */
  type: number;
  /** Thứ tự trong nhóm (ảnh thứ mấy, bình luận thứ mấy), 1..100, có thể không có */
  index?: number;
}

/** Một vài loại có thật trong bảng hằng số của bản gốc, đủ cho demo. */
export const NODE_TYPES = {
  HEADLINE: 1,
  USER_NAME: 2,
  ACTOR_PHOTO: 3,
  LIKE_LINK: 5,
  PHOTO: 12,
  ATTACHMENT: 15,
  SHARE_LINK: 17,
  COMMENT: 25,
  COMMENT_LINK: 26,
  UFI: 36,
  SEE_MORE: 44,
  STORY: 301,
  ATTACHED_STORY: 340,
} as const;

export function encodeNode(type: number, index?: number): string {
  if (!Number.isInteger(type) || type < 1 || type > MAX_NODE) {
    throw new RangeError(`Mã tracking không hợp lệ: ${type}`);
  }
  const base = (type - 1) % BASE_SIZE;
  const prefix = Math.floor((type - 1) / BASE_SIZE);
  let out = '';
  if (prefix > 0) out += String.fromCharCode(PREFIX_START + prefix - 1);
  out += String.fromCharCode(BASE_START + base);
  if (index !== undefined && index > 0) {
    const n = Math.min(Math.floor(index), INDEX_MAX) - 1; // 0..99
    out += n >= 10 ? `#${n}` : String(n);
  }
  return out;
}

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/** Đọc một mã ở đầu chuỗi. Trả về số ký tự đã đọc, hoặc null nếu đầu chuỗi không phải một mã hợp lệ. */
export function decodeNode(s: string, from = 0): { node: TrackingNode; length: number } | null {
  if (from >= s.length) return null;
  let i = from;
  let prefix = 0;
  const first = s.charCodeAt(i);
  if (first >= PREFIX_START && first <= PREFIX_END) {
    prefix = first - PREFIX_START + 1;
    i++;
    if (i >= s.length) return null;
  }
  const code = s.charCodeAt(i);
  if (code < BASE_START || code > BASE_END) return null;
  i++;
  const type = prefix * BASE_SIZE + (code - BASE_START) + 1;
  if (s[i] === '#' && isDigit(s[i + 1]) && isDigit(s[i + 2])) {
    return { node: { type, index: Number(s.slice(i + 1, i + 3)) + 1 }, length: i + 3 - from };
  }
  if (isDigit(s[i])) return { node: { type, index: Number(s[i]) + 1 }, length: i + 1 - from };
  return { node: { type }, length: i - from };
}

export function encodePath(nodes: TrackingNode[]): string {
  return nodes.map((n) => encodeNode(n.type, n.index)).join('');
}

/** Cả chuỗi phải đọc hết được; một mã hỏng thì trả về null (bản gốc trả về mảng rỗng). */
export function parsePath(s: string): TrackingNode[] | null {
  const out: TrackingNode[] = [];
  let i = 0;
  while (i < s.length) {
    const r = decodeNode(s, i);
    if (!r) return null;
    out.push(r.node);
    i += r.length;
  }
  return out;
}

/** Thứ tự đầu tiên gắn với một loại trong đường đi, giống cách bản gốc tìm "câu chuyện thứ mấy trong nhóm". */
export function indexOfType(path: string, type: number): number {
  for (const n of parsePath(path) ?? []) if (n.type === type && n.index !== undefined) return n.index;
  return 0;
}

/**
 * Gắn mã vào JSON nằm trong một thuộc tính (kiểu `data-ft`). JSON hỏng thì để nguyên;
 * mã không đổi thì không ghi lại (tránh đụng DOM vô ích). Trả về chuỗi mới, hoặc null nếu không đổi.
 */
export function withTrackingCode(json: string | null | undefined, type: number, index?: number): string | null {
  const tn = encodeNode(type, index);
  let obj: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(json || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (obj.tn === tn) return null;
  return JSON.stringify({ ...obj, tn });
}

/** So kích thước với cách ghi "dễ đọc" bằng JSON, để thấy lợi ích. */
export function compareSizes(nodes: TrackingNode[]): { compact: number; json: number } {
  return {
    compact: encodePath(nodes).length,
    json: JSON.stringify(nodes.map((n) => (n.index ? [n.type, n.index] : [n.type]))).length,
  };
}
