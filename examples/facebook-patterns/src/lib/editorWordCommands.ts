/**
 * Các lệnh sửa chữ trong trình soạn thảo: xoá một ký tự, xoá một từ, đảo hai ký tự.
 *
 * Viết lại từ ý tưởng của keyCommandPlainBackspace, keyCommandBackspaceWord,
 * keyCommandTransposeCharacters và DraftRemovableWord trong Draft.js.
 *
 * Bản gốc đếm theo đơn vị UTF-16:
 * - Backspace xoá 1 đơn vị, hoặc 2 nếu đơn vị trước con trỏ là nửa cặp surrogate.
 *   Emoji đơn như 😀 xoá gọn, nhưng emoji ghép (gia đình, cờ, tông da) phải bấm nhiều lần.
 * - Ctrl+T (đảo ký tự) không xét surrogate: đảo hai đơn vị cuối, chẻ đôi emoji.
 * - Xoá từ dùng regex không cờ u với danh sách dấu câu viết tay.
 *
 * Bản này đếm theo cụm grapheme (Intl.Segmenter) và lớp Unicode \p{P}, \p{S}.
 */

export interface Edit {
  text: string;
  caret: number;
}

const isSurrogate = (code: number) => code >= 0xd800 && code <= 0xdfff;

/** Backspace kiểu Draft.js: nhìn đúng một đơn vị trước con trỏ. */
export function backspaceLegacy(text: string, caret: number): Edit {
  if (caret <= 0) return { text, caret };
  const n = isSurrogate(text.charCodeAt(caret - 1)) ? 2 : 1;
  const from = Math.max(0, caret - n);
  return { text: text.slice(0, from) + text.slice(caret), caret: from };
}

/**
 * Ctrl+T kiểu Draft.js (mô phỏng trên chuỗi): ở cuối dòng thì đảo hai đơn vị cuối,
 * con trỏ đứng yên; ở giữa thì đảo đơn vị trước và sau con trỏ, con trỏ tiến 1.
 */
export function transposeLegacy(text: string, caret: number): Edit {
  if (caret === 0 || text.length <= 1) return { text, caret };
  if (caret === text.length) {
    const a = text[caret - 2];
    const b = text[caret - 1];
    return { text: text.slice(0, caret - 2) + b + a, caret };
  }
  const a = text[caret - 1];
  const b = text[caret];
  return { text: text.slice(0, caret - 1) + b + a + text.slice(caret + 1), caret: caret + 1 };
}

type Seg = { segment: string; index: number };

/** Chia chuỗi thành cụm grapheme; trình duyệt cũ không có Segmenter thì chia theo code point. */
export function graphemes(text: string, locale?: string): Seg[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text), (s) => ({
      segment: s.segment,
      index: s.index,
    }));
  }
  const out: Seg[] = [];
  let i = 0;
  for (const ch of text) {
    out.push({ segment: ch, index: i });
    i += ch.length;
  }
  return out;
}

/** Cụm chứa vị trí ngay trước con trỏ, và cụm ngay sau. */
function around(segs: Seg[], caret: number) {
  let before = -1;
  for (let i = 0; i < segs.length; i++) {
    if (segs[i].index < caret) before = i;
    else break;
  }
  return { before, after: before + 1 < segs.length ? before + 1 : -1 };
}

/** Con trỏ rơi vào giữa một cụm (sau khi dán, sau bản cũ) thì kéo về đầu cụm. */
export function snapCaret(text: string, caret: number): number {
  for (const s of graphemes(text)) {
    if (caret > s.index && caret < s.index + s.segment.length) return s.index;
  }
  return caret;
}

export function backspaceGrapheme(text: string, caret: number): Edit {
  const segs = graphemes(text);
  const { before } = around(segs, caret);
  if (before < 0) return { text, caret };
  const from = segs[before].index;
  return { text: text.slice(0, from) + text.slice(caret), caret: from };
}

/** Ctrl+T theo cụm grapheme, cùng hành vi vị trí với bản gốc. */
export function transposeGrapheme(text: string, caret: number): Edit {
  const segs = graphemes(text);
  if (caret === 0 || segs.length <= 1) return { text, caret };
  const { before, after } = around(segs, caret);
  if (after < 0) {
    const a = segs[before - 1];
    const b = segs[before];
    if (!a) return { text, caret };
    return { text: text.slice(0, a.index) + b.segment + a.segment, caret };
  }
  const a = segs[before];
  const b = segs[after];
  const end = b.index + b.segment.length;
  return { text: text.slice(0, a.index) + b.segment + a.segment + text.slice(end), caret: end };
}

/**
 * Dấu phân cách từ: khoảng trắng, hoặc dấu câu và ký hiệu Unicode, trừ dấu gạch dưới
 * (để snake_case là một từ), dấu nháy đơn (để "don't", "it’s" là một từ) và emoji
 * (để emoji bị xoá như một chữ, không dính vào từ đứng trước).
 */
const SEP = String.raw`(?:\s|(?![_'‘’]|\p{Extended_Pictographic})[\p{P}\p{S}])`;
const APOS = String.raw`['‘’]`;
const WORD_BACKWARD = new RegExp(String.raw`(?:(?!${SEP}).)(?:${APOS}|(?!${SEP}).)*(?:${SEP})*$`, 'u');
const WORD_FORWARD = new RegExp(String.raw`^(?:${SEP})*(?:${APOS}|(?!${SEP}).)*(?:(?!${SEP}).)`, 'u');

/** Phần sẽ bị xoá khi bấm Option+Backspace (macOS) hoặc Ctrl+Backspace với chữ trước con trỏ. */
export function removableWordBackward(before: string): string {
  const m = WORD_BACKWARD.exec(before);
  return m ? m[0] : before;
}

export function removableWordForward(after: string): string {
  const m = WORD_FORWARD.exec(after);
  return m ? m[0] : after;
}

export function deleteWordBackward(text: string, caret: number): Edit {
  if (caret === 0) return { text, caret };
  const n = removableWordBackward(text.slice(0, caret)).length || 1;
  return { text: text.slice(0, caret - n) + text.slice(caret), caret: caret - n };
}

export function deleteWordForward(text: string, caret: number): Edit {
  if (caret === text.length) return { text, caret };
  const n = removableWordForward(text.slice(caret)).length || 1;
  return { text: text.slice(0, caret) + text.slice(caret + n), caret };
}

export type Command = 'backspace' | 'delete-word-backward' | 'delete-word-forward' | 'transpose';

/** Ánh xạ phím sang lệnh, giống getDefaultKeyBinding: macOS dùng Option, nơi khác dùng Ctrl. */
export function commandForKey(
  e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
  isMac: boolean,
): Command | null {
  const wordMod = isMac ? e.altKey : e.ctrlKey;
  if (e.key === 'Backspace') return wordMod ? 'delete-word-backward' : e.metaKey ? null : 'backspace';
  if (e.key === 'Delete' && wordMod) return 'delete-word-forward';
  if (isMac && e.ctrlKey && e.key.toLowerCase() === 't') return 'transpose';
  return null;
}
