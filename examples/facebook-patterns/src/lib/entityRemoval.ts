/**
 * Xoá chữ trong trình soạn thảo có "thực thể" (entity): link, @nhắc tên, ảnh nhúng.
 * Mỗi thực thể có một kiểu thay đổi (mutability):
 * - MUTABLE: sửa thoải mái như chữ thường (link);
 * - IMMUTABLE: chạm vào là xoá cả cục (một thẻ không sửa được);
 * - SEGMENTED: xoá từng từ một (tên được nhắc: "Nguyễn Văn An" xoá lùi còn "Nguyễn Văn").
 * Nhát cắt chỉ chạm mép thực thể không sửa được thì thực thể đó thành chữ thường.
 * Ý tưởng từ DraftModifier.removeRange, getCharacterRemovalRange, DraftEntitySegments,
 * removeEntitiesAtEdges và getEntityKeyForSelection của Draft.js (mã nguồn mở, MIT).
 * Đây là bản viết lại gọn cho một khối văn bản, không phải mã gốc.
 */

export type Mutability = 'MUTABLE' | 'IMMUTABLE' | 'SEGMENTED';

export interface Entity {
  type: string;
  mutability: Mutability;
}

export type EntityMap = Readonly<Record<string, Entity>>;

/** Một khối văn bản: mỗi ký tự (đơn vị UTF-16) có thể gắn một khoá thực thể. */
export interface Block {
  text: string;
  entities: readonly (string | null)[];
}

/** Vùng chọn trong khối, start <= end. */
export interface Range {
  start: number;
  end: number;
}

export type Direction = 'backward' | 'forward';

export function makeBlock(parts: readonly (string | [text: string, key: string])[]): Block {
  let text = '';
  const entities: (string | null)[] = [];
  for (const p of parts) {
    const [t, key] = typeof p === 'string' ? [p, null] : p;
    text += t;
    for (let i = 0; i < t.length; i++) entities.push(key);
  }
  return { text, entities };
}

/** Các đoạn liền nhau mang khoá `key`. */
export function entityRanges(block: Block, key: string): Range[] {
  const out: Range[] = [];
  let start = -1;
  for (let i = 0; i <= block.entities.length; i++) {
    const on = i < block.entities.length && block.entities[i] === key;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      out.push({ start, end: i });
      start = -1;
    }
  }
  return out;
}

function rangeContaining(block: Block, key: string, offset: number): Range {
  const hits = entityRanges(block, key).filter((r) => offset >= r.start && offset <= r.end);
  if (hits.length !== 1) throw new Error(`cần đúng một đoạn của thực thể ${key} chứa vị trí ${offset}`);
  return hits[0];
}

/**
 * Vùng xoá cho thực thể SEGMENTED, theo DraftEntitySegments.getRemovalRange:
 * tách chữ của thực thể theo dấu cách, gắn dấu cách vào từ (xoá lùi: sau từ, xoá tới: trước từ),
 * lấy mọi từ chạm vùng chọn; nếu chỉ chạm một đầu thực thể thì lấy thêm một ký tự
 * để không để lại dấu cách thừa.
 */
export function segmentRemovalRange(selStart: number, selEnd: number, entityText: string, entityStart: number, direction: Direction): Range {
  const words = entityText.split(' ');
  const pieces = words.map((w, i) => {
    if (direction === 'forward') return i > 0 ? ` ${w}` : w;
    return i < words.length - 1 ? `${w} ` : w;
  });
  let pos = entityStart;
  let start: number | null = null;
  let end: number | null = null;
  for (const piece of pieces) {
    const pieceEnd = pos + piece.length;
    if (selStart < pieceEnd && pos < selEnd) {
      if (start === null) start = pos;
      end = pieceEnd;
    } else if (start !== null) break;
    pos = pieceEnd;
  }
  if (start === null || end === null) return { start: selStart, end: selEnd };
  const entityEnd = entityStart + entityText.length;
  const atStart = start === entityStart;
  const atEnd = end === entityEnd;
  if (atStart !== atEnd) {
    if (direction === 'forward') {
      if (end !== entityEnd) end++;
    } else if (start !== entityStart) start--;
  }
  return { start, end };
}

/** Vùng thật sự bị xoá khi cả vùng chọn nằm trong một thực thể. */
export function removalRangeWithinEntity(block: Block, sel: Range, direction: Direction, map: EntityMap, key: string): Range {
  const mutability = map[key]?.mutability ?? 'MUTABLE';
  if (mutability === 'MUTABLE') return sel;
  const r = rangeContaining(block, key, sel.start);
  if (mutability === 'IMMUTABLE') return r;
  return segmentRemovalRange(sel.start, sel.end, block.text.slice(r.start, r.end), r.start, direction);
}

/**
 * Nếu vị trí `offset` nằm hẳn bên trong một thực thể không phải MUTABLE (ký tự trước và sau
 * cùng khoá), gỡ khoá khỏi cả đoạn đó: chữ còn, nhưng không còn là thực thể.
 */
export function stripEntityAt(block: Block, offset: number, map: EntityMap): Block {
  const before = offset > 0 ? block.entities[offset - 1] : null;
  const after = offset < block.entities.length ? block.entities[offset] : null;
  if (!after || after !== before || map[after]?.mutability === 'MUTABLE') return block;
  const r = rangeContaining(block, after, offset);
  const entities = block.entities.slice();
  for (let i = r.start; i < r.end; i++) entities[i] = null;
  return { text: block.text, entities };
}

function cut(block: Block, r: Range): Block {
  return {
    text: block.text.slice(0, r.start) + block.text.slice(r.end),
    entities: [...block.entities.slice(0, r.start), ...block.entities.slice(r.end)],
  };
}

export interface RemovalResult {
  block: Block;
  removed: Range;
  caret: number;
  /** Cách đã dùng, để demo hiển thị. */
  rule: Mutability | 'plain' | 'edges';
}

/**
 * Xoá vùng chọn, như DraftModifier.removeRange cho một khối:
 * - đầu và cuối vùng chọn cùng một thực thể: theo kiểu thay đổi của thực thể;
 * - còn lại: gỡ thực thể không sửa được bị cắt ở hai mép, rồi xoá đúng vùng chọn.
 */
export function removeRange(block: Block, sel: Range, direction: Direction, map: EntityMap): RemovalResult {
  const s = Math.min(sel.start, sel.end);
  const e = Math.max(sel.start, sel.end);
  if (s === e) return { block, removed: { start: s, end: e }, caret: s, rule: 'plain' };
  const first = block.entities[s];
  const last = block.entities[e - 1];
  if (first && first === last) {
    const removed = removalRangeWithinEntity(block, { start: s, end: e }, direction, map, first);
    return { block: cut(block, removed), removed, caret: removed.start, rule: map[first]?.mutability ?? 'MUTABLE' };
  }
  const touched = first || last;
  let b = stripEntityAt(block, s, map);
  b = stripEntityAt(b, e, map);
  return { block: cut(b, { start: s, end: e }), removed: { start: s, end: e }, caret: s, rule: touched ? 'edges' : 'plain' };
}

/** Backspace với con trỏ (không xét cụm ký tự ghép; xem bài về xoá theo grapheme). */
export function backspace(block: Block, caret: number, map: EntityMap): RemovalResult {
  if (caret <= 0) return { block, removed: { start: 0, end: 0 }, caret: 0, rule: 'plain' };
  return removeRange(block, { start: caret - 1, end: caret }, 'backward', map);
}

export function deleteForward(block: Block, caret: number, map: EntityMap): RemovalResult {
  if (caret >= block.text.length) return { block, removed: { start: caret, end: caret }, caret, rule: 'plain' };
  return removeRange(block, { start: caret, end: caret + 1 }, 'forward', map);
}

/**
 * Chữ gõ vào có mang thực thể không, như getEntityKeyForSelection:
 * chỉ khi con trỏ nằm giữa hai ký tự cùng một thực thể MUTABLE.
 * Gõ ở mép link hay giữa một tên được nhắc thì ra chữ thường.
 */
export function entityForInsertion(block: Block, sel: Range, map: EntityMap): string | null {
  let key: string | null;
  if (sel.start === sel.end) {
    if (sel.start === 0) return null;
    const before = block.entities[sel.start - 1];
    key = before !== (block.entities[sel.start] ?? null) ? null : before;
  } else {
    key = sel.start === block.text.length ? null : block.entities[sel.start];
  }
  return key && map[key]?.mutability === 'MUTABLE' ? key : null;
}

export function insertText(block: Block, sel: Range, text: string, map: EntityMap): { block: Block; caret: number } {
  const key = entityForInsertion(block, sel, map);
  // Gõ đè lên vùng chọn: như replaceText, chỉ gỡ thực thể bị cắt ở mép rồi xoá đúng vùng chọn,
  // không áp quy tắc IMMUTABLE/SEGMENTED.
  const base = sel.start === sel.end ? block : cut(stripEntityAt(stripEntityAt(block, sel.start, map), sel.end, map), sel);
  const at = sel.start;
  return {
    block: {
      text: base.text.slice(0, at) + text + base.text.slice(at),
      entities: [...base.entities.slice(0, at), ...Array.from({ length: text.length }, () => key), ...base.entities.slice(at)],
    },
    caret: at + text.length,
  };
}
