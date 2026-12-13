/**
 * Tìm hashtag trong văn bản nhiều ngôn ngữ: "#xinchào", "#Đà_Nẵng",
 * "＃全角", nhưng không bắt "a#b", "&#39;" hay "/#mục".
 *
 * Viết lại từ ý tưởng của getHashtagRegexStringChars, getHashtagRegexString,
 * getHashtagMatches và getHashtagRegexForTypeahead trong code Facebook.
 * Bản gốc liệt kê tay hàng trăm dải ký tự; ở đây dùng Unicode property
 * escapes (\p{L}, \p{M}, \p{Nd}) với cờ `u`.
 */

/** Chữ cái + dấu kết hợp (để tiếng Việt gõ kiểu NFD vẫn khớp). */
const ALPHA = String.raw`\p{L}\p{M}`;
/** Chữ, số thập phân của mọi hệ chữ, gạch dưới và ZWNJ (cần cho tiếng Ba Tư). */
const ALNUM = String.raw`\p{L}\p{M}\p{Nd}_\u200c`;
/** Dấu # thường và # toàn khổ của bàn phím CJK. */
const HASH = String.raw`#\uFF03`;

/**
 * Quy tắc giống bản gốc:
 * - trước dấu # là đầu chuỗi hoặc một ký tự KHÔNG phải chữ/số, "&" hay "/";
 *   "&" để bỏ "&#39;", "/" để bỏ "trang/#mục", chữ/số để bỏ "a#b";
 * - sau # có ít nhất một chữ cái: "#2024" không phải hashtag, "#2024vn" thì phải.
 *
 * Bản gốc ăn luôn ký tự đứng trước vào nhóm 1 rồi cộng độ dài để tính vị trí;
 * ở đây dùng lookbehind nên không phải cộng trừ gì.
 */
const BODY = `[${ALNUM}]*[${ALPHA}][${ALNUM}]*`;
/**
 * Ký tự đứng trước, bỏ qua các dấu kết hợp ở cuối. Bản gốc (và cách viết
 * ngây thơ `(?<![&/${ALNUM}])`) coi dấu kết hợp là "chữ", mà FE0F (biến thể
 * hiển thị emoji) lại thuộc nhóm dấu, nên "👍\uFE0F#tag" không ra hashtag.
 * Ở đây chỉ chặn khi trước các dấu đó là chữ/số thật.
 */
const LETTER_NUM = String.raw`\p{L}\p{Nd}_\u200c`;
const PREFIX = `(?<![&/${LETTER_NUM}]\\p{M}*)`;

export function hashtagRegex(): RegExp {
  // Tạo mới mỗi lần: regex cờ g có lastIndex, dùng chung giữa các lời gọi rất dễ hỏng.
  return new RegExp(`${PREFIX}[${HASH}](${BODY})`, 'gu');
}

export interface HashtagMatch {
  /** Chuỗi như người dùng gõ, kể cả dấu #. */
  text: string;
  /** Phần sau dấu #. */
  tag: string;
  /** Vị trí theo đơn vị UTF-16 (dùng cho slice/selection của DOM). */
  start: number;
  end: number;
  /** Vị trí theo code point (dùng khi server đếm theo code point). */
  cpStart: number;
  cpEnd: number;
}

const cpLength = (s: string) => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};

export function findHashtags(text: string): HashtagMatch[] {
  const out: HashtagMatch[] = [];
  let cpCursor = 0;
  let u16Cursor = 0;
  for (const m of text.matchAll(hashtagRegex())) {
    const start = m.index!;
    const end = start + m[0].length;
    cpCursor += cpLength(text.slice(u16Cursor, start));
    const cpStart = cpCursor;
    const cpEnd = cpStart + cpLength(m[0]);
    cpCursor = cpEnd;
    u16Cursor = end;
    out.push({ text: m[0], tag: m[1], start, end, cpStart, cpEnd });
  }
  return out;
}

/**
 * Dạng so sánh: chuẩn hoá NFC (macOS gõ tiếng Việt ra NFD) rồi viết thường.
 * "#ĐàNẵng" và "#đànẵng" là một tag.
 */
export function normalizeTag(tag: string): string {
  return tag.replace(/^[#\uFF03]/, '').normalize('NFC').toLowerCase();
}

/**
 * Cho typeahead: phần văn bản trước con trỏ có kết thúc bằng một hashtag
 * đang gõ dở không? Bản gốc lấy cùng chuỗi regex rồi thêm "$".
 * Trả về tag (không có #) hoặc null.
 */
export function hashtagBeforeCaret(textBeforeCaret: string): string | null {
  const m = new RegExp(`${PREFIX}[${HASH}](${BODY})$`, 'u').exec(textBeforeCaret);
  return m ? m[1] : null;
}

/**
 * Tái hiện lỗi của bản gốc ở phần chữ Hán mở rộng, để demo và test so sánh.
 *
 * Bản gốc viết `String.fromCharCode(173824) + "-" + String.fromCharCode(177983)`
 * với ý định thêm khối CJK Extension B/C/D (U+2A700–U+2B81F) và CJK
 * Compatibility Supplement (U+2F800–U+2FA1F). Nhưng fromCharCode chỉ giữ
 * 16 bit thấp: 0x2A700 thành 0xA700, 0x2F800 thành 0xF800. Kết quả:
 * - các dải mong muốn không có trong regex (và không có cờ `u` thì một
 *   ký tự ngoài BMP vốn là hai nửa surrogate, không lọt vào lớp ký tự);
 * - thay vào đó lớp ký tự nhận thêm U+A700–U+B81F và U+F800–U+FA1F, gồm
 *   cả vùng Private Use (U+F800–U+F8FF).
 */
export function legacyCjkHashtagRegex(): RegExp {
  const c = String.fromCharCode;
  const cjk = '\u30a1-\u30fa\u3041-\u3096\u3400-\u4dbf\u4e00-\u9fff' + c(173824) + '-' + c(177983) + c(177984) + '-' + c(178207) + c(194560) + '-' + c(195103);
  // Chỉ giữ phần Latin, dấu kết hợp, Hangul và CJK của bản gốc; đủ để thấy lỗi.
  const alpha = 'A-Za-z\u00c0-\u00ff\u0100-\u024f\u0300-\u036f\u1e00-\u1eff\uac00-\ud7af' + cjk;
  const alnum = alpha + '0-9_';
  return new RegExp(`(^|[^&/${alnum}])([#\\uFF03])([${alnum}]*[${alpha}][${alnum}]*)`, 'g');
}

export function legacyFindHashtags(text: string): string[] {
  return [...text.matchAll(legacyCjkHashtagRegex())].map((m) => m[2] + m[3]);
}
