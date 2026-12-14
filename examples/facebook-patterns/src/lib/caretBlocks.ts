/**
 * Đổi vị trí con trỏ trong chuỗi phẳng (ô nhập thường) sang (khối, offset) của trình soạn thảo
 * dạng khối, và ngược lại: bản viết lại ý tưởng của getEditorStateFromContentEditableState
 * (Facebook). Viết lại từ đầu. Các hàm `legacy*` mô phỏng hành vi bản gốc để so sánh.
 */

export interface Block {
  key: string;
  text: string;
}

export interface BlockPoint {
  key: string;
  offset: number;
}

export interface FlatSelection {
  /** Điểm neo (nơi bắt đầu kéo chọn). Có thể lớn hơn `focus` khi chọn ngược. */
  anchor: number;
  focus: number;
}

export interface BlockSelection {
  anchor: BlockPoint;
  focus: BlockPoint;
  isBackward: boolean;
}

/** Bản gốc thay một cặp "\n\n" ở cuối bằng một "\n" trước khi tách khối. */
export function legacyBlocksFromText(text: string): Block[] {
  return text
    .replace(/\n\n$/, '\n')
    .split('\n')
    .map((t, i) => ({ key: `b${i}`, text: t }));
}

/**
 * Tách chuỗi thành khối theo "\n". `contentEditableTail`: bỏ đúng một "\n" thừa ở cuối, thứ mà
 * contenteditable hay để lại sau dòng trống cuối cùng. Ô nhập thường (textarea) không có thói quen
 * đó, nên mặc định giữ nguyên.
 */
export function blocksFromText(text: string, options: { contentEditableTail?: boolean } = {}): Block[] {
  const source = options.contentEditableTail && text.endsWith('\n\n') ? text.slice(0, -1) : text;
  return source.split('\n').map((t, i) => ({ key: `b${i}`, text: t }));
}

/**
 * Mô phỏng vòng lặp bản gốc: cộng dồn độ dài khối mà không cộng ký tự xuống dòng, và không dừng
 * khi đã tìm thấy, nên khối sau ghi đè khối trước nếu điều kiện vẫn đúng.
 */
export function legacySelection(blocks: readonly Block[], sel: { start: number; end: number }): BlockSelection | null {
  let start: BlockPoint | undefined;
  let end: BlockPoint | undefined;
  let backward: boolean | undefined;
  let total = 0;
  for (const b of blocks) {
    const before = total;
    total += b.text.length;
    if (total >= sel.start && sel.start - before >= 0) start = { key: b.key, offset: sel.start - before };
    if (total >= sel.end && sel.end - before >= 0) end = { key: b.key, offset: sel.end - before };
    if (backward === undefined) {
      if (end && !start) backward = true;
      else if (start && !end) backward = false;
      else if (start && end) backward = start.offset > end.offset;
    }
  }
  return start && end ? { anchor: start, focus: end, isBackward: Boolean(backward) } : null;
}

/** Offset phẳng → điểm trong khối. Mỗi khối chiếm `độ dài + 1` ký tự (ký tự xuống dòng), trừ khối cuối. */
export function pointAt(blocks: readonly Block[], offset: number): BlockPoint {
  if (blocks.length === 0) throw new RangeError('Cần ít nhất một khối');
  let rest = Math.max(0, offset);
  for (let i = 0; i < blocks.length; i++) {
    const len = blocks[i].text.length;
    if (rest <= len || i === blocks.length - 1) return { key: blocks[i].key, offset: Math.min(rest, len) };
    rest -= len + 1;
  }
  /* c8 ignore next */
  throw new Error('không tới được');
}

/** Điểm trong khối → offset phẳng. Ngược của `pointAt`. */
export function offsetOf(blocks: readonly Block[], point: BlockPoint): number {
  let total = 0;
  for (const b of blocks) {
    if (b.key === point.key) return total + Math.min(Math.max(0, point.offset), b.text.length);
    total += b.text.length + 1;
  }
  throw new RangeError(`Không có khối ${point.key}`);
}

/** Thứ tự tài liệu của hai điểm: âm nếu a đứng trước b. */
export function comparePoints(blocks: readonly Block[], a: BlockPoint, b: BlockPoint): number {
  return offsetOf(blocks, a) - offsetOf(blocks, b);
}

/** Vùng chọn phẳng → vùng chọn theo khối, giữ hướng chọn. */
export function toBlockSelection(blocks: readonly Block[], sel: FlatSelection): BlockSelection {
  const anchor = pointAt(blocks, sel.anchor);
  const focus = pointAt(blocks, sel.focus);
  return { anchor, focus, isBackward: comparePoints(blocks, anchor, focus) > 0 };
}

/** Vùng chọn theo khối → vùng chọn phẳng, cho chiều chuyển ngược (trình soạn thảo về ô nhập thường). */
export function toFlatSelection(blocks: readonly Block[], sel: BlockSelection): FlatSelection {
  return { anchor: offsetOf(blocks, sel.anchor), focus: offsetOf(blocks, sel.focus) };
}

/** Ghép khối lại thành chuỗi, chèn "|" ở vị trí điểm, để hiển thị và viết test dễ đọc. */
export function renderWithCaret(blocks: readonly Block[], point: BlockPoint): string {
  return blocks.map((b) => (b.key === point.key ? b.text.slice(0, point.offset) + '|' + b.text.slice(point.offset) : b.text)).join('\n');
}
