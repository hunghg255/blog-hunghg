/**
 * Cắt một đoạn chữ có range (mention, link, hashtag...) thành hai phần mà không cắt ngang range nào.
 *
 * - Offset và độ dài tính theo code point (emoji ngoài BMP là một), giống cách Draft.js lưu entity.
 * - Nếu vị trí cắt nằm hẳn bên trong một range, lùi về đầu range đó. Range bắt đầu đúng tại vị trí cắt thuộc phần sau.
 * - Range ở phần sau được dời offset về gốc của phần sau.
 * - Bản gốc chỉ lùi một lần, theo range đầu tiên chứa vị trí cắt. Với range lồng nhau hoặc chồng nhau, chỗ lùi về
 *   có thể vẫn nằm trong một range khác, và range đó bị cắt đôi. Ở đây lùi lặp lại tới khi không còn range nào
 *   chứa vị trí cắt (`legacySingleSnap` giữ cách cũ).
 *
 * Thêm: `flattenBlocks` ghép nhiều khối thành một chuỗi (mỗi khối cách nhau một ký tự xuống dòng) và dời offset
 * của range trong từng khối, như cách tính vị trí trên toàn bài viết; `splitByLimit` chia chữ dài thành nhiều phần.
 *
 * Ý tưởng từ partitionTextAndRanges và getDelightRangesForContentState của Facebook. Đây là bản viết lại.
 */

export interface TextRange {
  offset: number;
  length: number;
}

export interface Part<R extends TextRange> {
  text: string;
  ranges: R[];
}

export const cpLength = (s: string) => Array.from(s).length;
const cpSlice = (s: string, start: number, end?: number) => Array.from(s).slice(start, end).join('');
const inside = (r: TextRange, at: number) => at > r.offset && at < r.offset + r.length;

export function snapCut(ranges: TextRange[], cut: number, o: { legacySingleSnap?: boolean } = {}): number {
  let at = cut;
  for (;;) {
    const hit = ranges.find((r) => inside(r, at));
    if (!hit) return at;
    at = hit.offset;
    if (o.legacySingleSnap) return at;
  }
}

export function partitionTextAndRanges<R extends TextRange>(
  text: string,
  ranges: R[],
  cut: number,
  o: { legacySingleSnap?: boolean } = {},
): { before: Part<R>; after: Part<R>; cut: number } {
  const at = snapCut(ranges, cut, o);
  const before: R[] = [];
  const after: R[] = [];
  for (const r of ranges) {
    if (r.offset < at) before.push(r);
    else after.push({ ...r, offset: r.offset - at });
  }
  return { before: { text: cpSlice(text, 0, at), ranges: before }, after: { text: cpSlice(text, at), ranges: after }, cut: at };
}

/** Range bị cắt đôi: bắt đầu trước vị trí cắt nhưng kết thúc sau nó. */
export function brokenRanges(ranges: TextRange[], at: number): TextRange[] {
  return ranges.filter((r) => r.offset < at && r.offset + r.length > at);
}

export function flattenBlocks<R extends TextRange>(blocks: { text: string; ranges: R[] }[]): { text: string; ranges: R[] } {
  let base = 0;
  const ranges: R[] = [];
  for (const b of blocks) {
    for (const r of b.ranges) ranges.push({ ...r, offset: r.offset + base });
    base += cpLength(b.text) + 1;
  }
  return { text: blocks.map((b) => b.text).join('\n'), ranges };
}

/**
 * Chia chữ thành các phần dài tối đa `limit` code point, không cắt ngang range. Nếu một range dài hơn `limit` bắt
 * đầu ngay đầu phần, phần đó được kéo tới hết range (vượt `limit`) thay vì lặp mãi ở vị trí 0.
 */
export function splitByLimit<R extends TextRange>(text: string, ranges: R[], limit: number): Part<R>[] {
  if (limit < 1) throw new RangeError('limit phải ≥ 1');
  const out: Part<R>[] = [];
  let rest: Part<R> = { text, ranges };
  while (cpLength(rest.text) > limit) {
    let at = snapCut(rest.ranges, limit);
    if (at === 0) {
      at = Math.max(...rest.ranges.filter((r) => r.offset === 0).map((r) => r.length));
    }
    const { before, after } = partitionTextAndRanges(rest.text, rest.ranges, at);
    out.push(before);
    rest = after;
  }
  if (rest.text) out.push(rest);
  return out;
}
