/**
 * Viết lại ý tưởng của `EmoticonsList` + `replaceEmoticonsWithEntitiesInEditorState` (facebook.com):
 * đổi ":)" thành emoji, nhưng chỉ khi nó đứng riêng như một "từ".
 * - Biên trái: đầu chuỗi hoặc khoảng trắng, nháy, dấu chấm, mở ngoặc;
 *   biên phải: khoảng trắng, nháy, dấu câu, đóng ngoặc hoặc cuối chuỗi;
 * - mặt cười kết thúc bằng ")" không được theo sau bởi ")" nữa, nên ":))" giữ nguyên;
 * - trong ô soạn thảo: không đổi khi đang chọn một đoạn, khi con trỏ nằm trong hoặc sát
 *   mặt cười (người dùng có thể đang gõ dở ":-" thành ":-P"), hay khi chữ đã thuộc một entity.
 * Khác bản gốc: biên hai bên là lookbehind/lookahead nên không "ăn" ký tự biên
 * (bản gốc ăn biên phải nên ":) :)" chỉ đổi được mặt cười đầu), danh sách ngắn hơn,
 * mẫu dài thử trước, và chèn thẳng emoji thay vì ký tự giữ chỗ U+3000 kèm entity.
 */

export interface EmoticonDef {
  name: string;
  emoji: string;
  codes: string[];
}

export const EMOTICONS: EmoticonDef[] = [
  { name: 'smile', emoji: '🙂', codes: [':)', ':-)', ':]', '(:'] },
  { name: 'grin', emoji: '😀', codes: [':D', ':-D', '=D'] },
  { name: 'frown', emoji: '🙁', codes: [':(', ':-(', ':[', '=('] },
  { name: 'wink', emoji: '😉', codes: [';)', ';-)'] },
  { name: 'tongue', emoji: '😛', codes: [':P', ':-P', ':p', ':-p'] },
  { name: 'gasp', emoji: '😮', codes: [':o', ':O', ':-o', ':-O'] },
  { name: 'cry', emoji: '😢', codes: [":'(", ":'-("] },
  { name: 'heart', emoji: '❤️', codes: ['<3'] },
  { name: 'kiss', emoji: '😘', codes: [':*', ':-*'] },
  { name: 'unsure', emoji: '😕', codes: [':/', ':-/'] },
  { name: 'grumpy', emoji: '😠', codes: ['>:(', '>:-('] },
  { name: 'angel', emoji: '😇', codes: ['O:)', 'O:-)'] },
  { name: 'devil', emoji: '😈', codes: ['3:)', '3:-)'] },
  { name: 'like', emoji: '👍', codes: ['(y)', '(Y)'] },
  { name: 'sunglasses', emoji: '😎', codes: ['B-)', '8-)'] },
  { name: 'squint', emoji: '😑', codes: ['-_-'] },
  { name: 'kiki', emoji: '😊', codes: ['^_^'] },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

export interface EmoticonTable {
  regexp: RegExp;
  lookup: Map<string, EmoticonDef>;
}

export function buildTable(defs: EmoticonDef[] = EMOTICONS): EmoticonTable {
  const lookup = new Map<string, EmoticonDef>();
  for (const d of defs) for (const c of d.codes) lookup.set(c, d);
  // mẫu dài thử trước: ">:(" phải thắng ":(" khi cả hai cùng khớp ở một vị trí
  const codes = [...lookup.keys()].sort((a, b) => b.length - a.length);
  const alts = codes.map((c) => escape(c) + (c.endsWith(')') ? '(?!\\))' : ''));
  const regexp = new RegExp(`(?<=^|[\\s'".(])(?:${alts.join('|')})(?=[\\s'".,!?)]|$)`, 'g');
  return { regexp, lookup };
}

const defaultTable = buildTable();

export interface EmoticonMatch {
  start: number;
  end: number;
  code: string;
  def: EmoticonDef;
}

export function findEmoticons(text: string, table: EmoticonTable = defaultTable): EmoticonMatch[] {
  const out: EmoticonMatch[] = [];
  table.regexp.lastIndex = 0;
  for (const m of text.matchAll(table.regexp)) {
    const code = m[0];
    out.push({ start: m.index!, end: m.index! + code.length, code, def: table.lookup.get(code)! });
  }
  return out;
}

/** Đổi mọi mặt cười đứng riêng (dùng khi hiển thị tin nhắn đã gửi). */
export function renderEmoticons(text: string, table: EmoticonTable = defaultTable): string {
  let out = '';
  let last = 0;
  for (const m of findEmoticons(text, table)) {
    out += text.slice(last, m.start) + m.def.emoji;
    last = m.end;
  }
  return out + text.slice(last);
}

export interface EditorInput {
  text: string;
  /** Vị trí con trỏ khi không chọn gì; selectionStart !== selectionEnd nghĩa là đang chọn. */
  selectionStart: number;
  selectionEnd: number;
  /** Các khoảng đã là entity (mention, link...): không đổi chữ nằm trong đó. */
  entities?: Array<[number, number]>;
}

export interface SkipReason {
  code: string;
  start: number;
  reason: 'caret' | 'entity';
}

export interface EditorResult {
  text: string;
  caret: number;
  replaced: EmoticonMatch[];
  skipped: SkipReason[];
  changed: boolean;
}

/** Chạy sau mỗi lần gõ trong ô soạn thảo: đổi mặt cười đã "gõ xong", giữ con trỏ đúng chỗ. */
export function replaceWhileTyping(input: EditorInput, table: EmoticonTable = defaultTable): EditorResult {
  const { text, selectionStart, selectionEnd } = input;
  const base: EditorResult = { text, caret: selectionEnd, replaced: [], skipped: [], changed: false };
  if (selectionStart !== selectionEnd) return base; // đang chọn một đoạn: không đụng vào
  const caret = selectionStart;
  const entities = input.entities ?? [];
  let out = '';
  let last = 0;
  let newCaret = caret;
  for (const m of findEmoticons(text, table)) {
    if (caret >= m.start && caret <= m.end) {
      base.skipped.push({ code: m.code, start: m.start, reason: 'caret' });
      continue;
    }
    if (entities.some(([s, e]) => m.start < e && m.end > s)) {
      base.skipped.push({ code: m.code, start: m.start, reason: 'entity' });
      continue;
    }
    out += text.slice(last, m.start) + m.def.emoji;
    last = m.end;
    if (m.end <= caret) newCaret += m.def.emoji.length - m.code.length;
    base.replaced.push(m);
  }
  if (!base.replaced.length) return base;
  return { ...base, text: out + text.slice(last), caret: newCaret, changed: true };
}
