/**
 * "Nút B đang sáng hay tắt?": kiểu chữ hiện tại tại con trỏ hoặc vùng chọn, cộng "kiểu chờ"
 * (override) khi bấm B lúc chưa chọn gì. Viết lại sát logic của Draft.js
 * (EditorState.getCurrentInlineStyle, RichTextEditorUtil.toggleInlineStyle, EditorState.push;
 * Draft.js © Meta Platforms, Inc., giấy phép MIT), trên một mô hình dữ liệu nhỏ hơn.
 *
 * Quy tắc của Draft.js:
 *  - con trỏ (vùng chọn rỗng): lấy kiểu của ký tự NGAY TRƯỚC con trỏ; ở đầu block thì lấy ký tự đầu;
 *    block rỗng thì đi ngược lên block không rỗng gần nhất và lấy ký tự cuối của nó;
 *  - vùng chọn: lấy kiểu của ký tự ĐẦU vùng chọn (không xét phần còn lại);
 *  - bấm B lúc con trỏ: không sửa nội dung, chỉ đặt override; chữ gõ tiếp nhận override;
 *  - override sống qua Enter (split-block), đổi loại block, đổi độ sâu; mất khi có thay đổi khác
 *    (gõ chữ, xoá...) hoặc khi con trỏ di chuyển;
 *  - bấm B lúc có vùng chọn: nếu kiểu hiện tại (ký tự đầu) có B thì bỏ B khỏi CẢ vùng, không thì
 *    thêm B cho cả vùng.
 * Phần thêm (không có trong Draft.js): `rangeState` trả 'all' | 'some' | 'none' để nút hiện trạng thái
 * "lẫn lộn", và `toggleByMajority` chọn thêm/bỏ theo cả vùng thay vì ký tự đầu.
 */

export type Style = 'BOLD' | 'ITALIC' | 'UNDERLINE';

export interface Char {
  ch: string;
  styles: ReadonlySet<Style>;
}

export interface Block {
  key: string;
  chars: Char[];
}

/** Điểm đầu và cuối đã sắp theo thứ tự tài liệu. offset tính theo ký tự trong `chars`. */
export interface Selection {
  startBlock: number;
  startOffset: number;
  endBlock: number;
  endOffset: number;
}

export type ChangeType = 'insert-characters' | 'split-block' | 'change-block-type' | 'adjust-depth' | 'change-inline-style' | 'backspace-character';

export interface EditorState {
  blocks: Block[];
  selection: Selection;
  override: ReadonlySet<Style> | null;
  lastChange: ChangeType | null;
}

const EMPTY: ReadonlySet<Style> = new Set();

export const isCollapsed = (s: Selection) => s.startBlock === s.endBlock && s.startOffset === s.endOffset;
export const caret = (block: number, offset: number): Selection => ({ startBlock: block, startOffset: offset, endBlock: block, endOffset: offset });

export function fromText(lines: Array<Array<[string, Style[]]>>): Block[] {
  return lines.map((parts, i) => ({
    key: `b${i}`,
    chars: parts.flatMap(([text, styles]) => Array.from(text).map((ch) => ({ ch, styles: new Set(styles) }))),
  }));
}

export function createState(blocks: Block[], selection: Selection = caret(0, 0)): EditorState {
  return { blocks, selection, override: null, lastChange: null };
}

/** Block không rỗng gần nhất phía trên, lấy kiểu ký tự cuối. */
function styleBeforeBlock(blocks: Block[], index: number): ReadonlySet<Style> {
  for (let i = index - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.chars.length > 0) return b.chars[b.chars.length - 1].styles;
  }
  return EMPTY;
}

export function styleAtCaret(blocks: Block[], sel: Selection): ReadonlySet<Style> {
  const block = blocks[sel.startBlock];
  if (sel.startOffset > 0) return block.chars[sel.startOffset - 1].styles;
  return block.chars.length > 0 ? block.chars[0].styles : styleBeforeBlock(blocks, sel.startBlock);
}

export function styleAtRangeStart(blocks: Block[], sel: Selection): ReadonlySet<Style> {
  const block = blocks[sel.startBlock];
  if (sel.startOffset < block.chars.length) return block.chars[sel.startOffset].styles;
  return sel.startOffset > 0 ? block.chars[sel.startOffset - 1].styles : styleBeforeBlock(blocks, sel.startBlock);
}

export function currentStyle(state: EditorState): ReadonlySet<Style> {
  if (state.override != null) return state.override;
  return isCollapsed(state.selection) ? styleAtCaret(state.blocks, state.selection) : styleAtRangeStart(state.blocks, state.selection);
}

/** Các ký tự nằm trong vùng chọn. */
function forEachSelected(state: EditorState, fn: (c: Char, block: number, offset: number) => void) {
  const s = state.selection;
  for (let b = s.startBlock; b <= s.endBlock; b++) {
    const chars = state.blocks[b].chars;
    const from = b === s.startBlock ? s.startOffset : 0;
    const to = b === s.endBlock ? s.endOffset : chars.length;
    for (let i = from; i < to; i++) fn(chars[i], b, i);
  }
}

function withStyle(styles: ReadonlySet<Style>, style: Style, on: boolean): ReadonlySet<Style> {
  const next = new Set(styles);
  if (on) next.add(style);
  else next.delete(style);
  return next;
}

function setRangeStyle(state: EditorState, style: Style, on: boolean): Block[] {
  const blocks = state.blocks.map((b) => ({ ...b, chars: b.chars.slice() }));
  forEachSelected(state, (c, b, i) => {
    blocks[b].chars[i] = { ch: c.ch, styles: withStyle(c.styles, style, on) };
  });
  return blocks;
}

/** Override chỉ sống qua ba loại thay đổi này (theo EditorState.push). */
const KEEPS_OVERRIDE: ChangeType[] = ['adjust-depth', 'change-block-type', 'split-block'];

function push(state: EditorState, blocks: Block[], selection: Selection, change: ChangeType): EditorState {
  return {
    blocks,
    selection,
    lastChange: change,
    override: KEEPS_OVERRIDE.includes(change) ? state.override : null,
  };
}

/** Hành vi Draft.js. */
export function toggleInlineStyle(state: EditorState, style: Style): EditorState {
  const cur = currentStyle(state);
  if (isCollapsed(state.selection)) return { ...state, override: withStyle(cur, style, !cur.has(style)) };
  return push(state, setRangeStyle(state, style, !cur.has(style)), state.selection, 'change-inline-style');
}

export type RangeState = 'all' | 'some' | 'none';

/** Phần thêm: xét cả vùng chọn. */
export function rangeState(state: EditorState, style: Style): RangeState {
  if (isCollapsed(state.selection)) return currentStyle(state).has(style) ? 'all' : 'none';
  let yes = 0;
  let total = 0;
  forEachSelected(state, (c) => {
    total++;
    if (c.styles.has(style)) yes++;
  });
  if (total === 0 || yes === 0) return 'none';
  return yes === total ? 'all' : 'some';
}

/** Phần thêm: vùng lẫn lộn thì THÊM cho cả vùng (giống nhiều trình soạn thảo văn bản). */
export function toggleByMajority(state: EditorState, style: Style): EditorState {
  if (isCollapsed(state.selection)) return toggleInlineStyle(state, style);
  const on = rangeState(state, style) !== 'all';
  return push(state, setRangeStyle(state, style, on), state.selection, 'change-inline-style');
}

/** Gõ chữ tại con trỏ: dùng override nếu có, không thì kiểu tại con trỏ. */
export function insertText(state: EditorState, text: string): EditorState {
  if (!isCollapsed(state.selection)) throw new Error('demo này chỉ gõ khi con trỏ không chọn gì');
  const styles = currentStyle(state);
  const { startBlock: b, startOffset: o } = state.selection;
  const blocks = state.blocks.map((x, i) =>
    i === b ? { ...x, chars: [...x.chars.slice(0, o), ...Array.from(text).map((ch) => ({ ch, styles })), ...x.chars.slice(o)] } : x,
  );
  return push(state, blocks, caret(b, o + Array.from(text).length), 'insert-characters');
}

/** Enter: tách block tại con trỏ. */
export function splitBlock(state: EditorState): EditorState {
  const { startBlock: b, startOffset: o } = state.selection;
  const cur = state.blocks[b];
  const left = { key: cur.key, chars: cur.chars.slice(0, o) };
  const right = { key: `${cur.key}.${state.blocks.length}`, chars: cur.chars.slice(o) };
  const blocks = [...state.blocks.slice(0, b), left, right, ...state.blocks.slice(b + 1)];
  return push(state, blocks, caret(b + 1, 0), 'split-block');
}

/** Đổi vùng chọn (click, phím mũi tên): override mất. */
export function select(state: EditorState, selection: Selection): EditorState {
  return { ...state, selection, override: null };
}

export function plainText(state: EditorState): string {
  return state.blocks.map((b) => b.chars.map((c) => c.ch).join('')).join('\n');
}

/** Hiển thị kiểu chữ dạng markup ngắn: **đậm**, _nghiêng_ (chỉ để demo, không xử lý lồng nhau phức tạp). */
export function describe(blocks: Block[]): string[] {
  return blocks.map((b) => {
    let out = '';
    let prev = '';
    for (const c of b.chars) {
      const tag = `${c.styles.has('BOLD') ? 'B' : ''}${c.styles.has('ITALIC') ? 'I' : ''}${c.styles.has('UNDERLINE') ? 'U' : ''}`;
      if (tag !== prev) {
        if (prev) out += `]`;
        if (tag) out += `[${tag}:`;
        prev = tag;
      }
      out += c.ch;
    }
    if (prev) out += ']';
    return out || '(trống)';
  });
}
