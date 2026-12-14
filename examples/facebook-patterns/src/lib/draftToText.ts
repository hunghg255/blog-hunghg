/**
 * Chuyển nội dung ô soạn kiểu Draft.js (các block, mỗi block chia thành đoạn có hoặc không có thực thể)
 * thành MỘT chuỗi + danh sách range thực thể tính theo code point, để gửi lên server
 * (ý tưởng từ transformDraftEditorStateToTextWithEntities của Facebook).
 *
 * Bản gốc:
 *  - đi qua từng đoạn; một "transformer" có thể thay đoạn đó bằng chữ khác và trả range riêng của nó;
 *  - offset của range = đầu block (code point) + vị trí đoạn trừ số cặp surrogate đứng trước nó
 *    + độ lệch dồn lại trong block, độ lệch này lại tính bằng `.length` (đơn vị UTF-16);
 *  - đoạn chữ thường được "thoát" markup mention bằng `.replace("@[", "@ [")`: replace với chuỗi chỉ
 *    thay LẦN ĐẦU, và ký tự dấu cách chèn thêm không được cộng vào độ lệch.
 * Hệ quả: gõ "@[" hai lần thì lần thứ hai lọt qua; mỗi lần thoát làm các range phía sau trong cùng
 * block lệch 1; chữ thay thế có emoji (cặp surrogate) cũng làm range phía sau lệch.
 * Khác bản gốc: offset luôn đo bằng code point của chính chuỗi đã ghép, thoát mọi lần xuất hiện.
 */

/** Một đoạn liền trong block. start/end theo đơn vị UTF-16 như chuỗi JS (giống Draft.js). */
export interface Segment {
  start: number;
  end: number;
  entity: string | null;
}

export interface Block {
  text: string;
  segments: Segment[];
}

/** offset, length theo code point. */
export interface EntityRange {
  offset: number;
  length: number;
  entity: string;
}

export interface Rendered {
  text: string;
  ranges: EntityRange[];
}

/** Trả null nếu không xử lý đoạn này. Range trong kết quả tính từ đầu `text` của chính nó. */
export type Transformer = (block: Block, segment: Segment) => Rendered | null;

/** Số code point (emoji ngoài BMP tính là 1). */
export function cpLen(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

/** Cắt theo code point. */
export function cpSlice(s: string, start: number, end: number): string {
  return Array.from(s).slice(start, end).join('');
}

/** Số cặp surrogate trong `text` trước vị trí UTF-16 `index`. */
export function surrogatesBefore(text: string, index: number): number {
  const head = text.slice(0, index);
  return head.length - cpLen(head);
}

/** Dựng block từ các mảnh: chuỗi là chữ thường, object là chữ gắn thực thể. */
export function makeBlock(parts: Array<string | { text: string; entity: string }>): Block {
  let text = '';
  const segments: Segment[] = [];
  for (const part of parts) {
    const piece = typeof part === 'string' ? part : part.text;
    const entity = typeof part === 'string' ? null : part.entity;
    if (!piece) continue;
    const last = segments[segments.length - 1];
    if (last && last.entity === entity) last.end += piece.length;
    else segments.push({ start: text.length, end: text.length + piece.length, entity });
    text += piece;
  }
  if (segments.length === 0) segments.push({ start: 0, end: 0, entity: null });
  return { text, segments };
}

/** Transformer đơn giản: đoạn có thực thể thì giữ chữ (hoặc đổi qua `rename`) và phát một range. */
export function entityTransformer(rename: (entity: string, text: string) => string = (_e, t) => t): Transformer {
  return (block, seg) => {
    if (seg.entity == null) return null;
    const text = rename(seg.entity, block.text.slice(seg.start, seg.end));
    return { text, ranges: [{ offset: 0, length: cpLen(text), entity: seg.entity }] };
  };
}

/** Bản phỏng theo bản gốc, giữ cả hai chỗ đếm lệch và chỗ thoát lần đầu. */
export function legacyToText(blocks: Block[], transformers: Transformer[] = []): Rendered {
  const ranges: EntityRange[] = [];
  const out: string[] = [];
  let blockStart = 0;
  for (const block of blocks) {
    let text = '';
    let delta = 0; // đơn vị UTF-16
    for (const seg of block.segments) {
      const handled = transformers.some((transform) => {
        const surrogates = surrogatesBefore(block.text, seg.start);
        const result = transform(block, seg);
        if (result == null) return false;
        const base = blockStart - surrogates + delta + seg.start;
        text += result.text;
        for (const r of result.ranges) ranges.push({ entity: r.entity, length: r.length, offset: r.offset + base });
        delta += result.text.length - (seg.end - seg.start);
        return true;
      });
      if (!handled) text += block.text.slice(seg.start, seg.end).replace('@[', '@ [');
    }
    blockStart += cpLen(text) + 1;
    out.push(text);
  }
  return { text: out.join('\n'), ranges };
}

/** Thoát MỌI lần xuất hiện của "@[" để server không đọc chữ thường thành mention. */
export function escapeMentionMarkup(s: string): string {
  return s.split('@[').join('@ [');
}

export function toText(blocks: Block[], transformers: Transformer[] = []): Rendered {
  const ranges: EntityRange[] = [];
  const out: string[] = [];
  let blockStart = 0;
  for (const block of blocks) {
    let text = '';
    for (const seg of block.segments) {
      const at = blockStart + cpLen(text); // đo trên chính chuỗi đã ghép
      let handled = false;
      for (const transform of transformers) {
        const result = transform(block, seg);
        if (result == null) continue;
        text += result.text;
        for (const r of result.ranges) ranges.push({ entity: r.entity, length: r.length, offset: r.offset + at });
        handled = true;
        break;
      }
      if (!handled) text += escapeMentionMarkup(block.text.slice(seg.start, seg.end));
    }
    blockStart += cpLen(text) + 1;
    out.push(text);
  }
  return { text: out.join('\n'), ranges };
}

/** Mỗi range đang trỏ vào chữ nào (để kiểm tra bằng mắt hoặc trong test). */
export function coveredTexts(rendered: Rendered): string[] {
  return rendered.ranges.map((r) => cpSlice(rendered.text, r.offset, r.offset + r.length));
}

/** Đếm số markup mention còn sống trong chữ thường, kiểu server đọc "@[id:tên]". */
export function liveMarkupCount(text: string): number {
  return (text.match(/@\[\d+:[^\]]*\]/g) ?? []).length;
}
