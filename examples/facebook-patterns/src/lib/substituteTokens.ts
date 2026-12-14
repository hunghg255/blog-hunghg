/**
 * Thay `{tên}` trong chuỗi đã dịch bằng giá trị, không để dấu câu bị lặp, và cho chèn phần tử (như React element).
 *
 * - Token được khớp cùng dấu câu đứng ngay sau nó: `{tên}.`, `{tên}!?`. Nếu giá trị là chuỗi đã kết thúc bằng
 *   dấu câu (có thể kèm ngoặc hay nháy đóng và khoảng trắng), dấu câu của mẫu bị bỏ: "…của Yahoo!" chứ không
 *   phải "…của Yahoo!.".
 * - Giá trị là object (phần tử) thì không thể biết chữ bên trong, nên dấu câu của mẫu được giữ; kết quả là mảng
 *   xen kẽ chuỗi và phần tử, bỏ chuỗi rỗng. Chỉ toàn chuỗi thì trả về một chuỗi.
 * - Giá trị `null` xoá token cùng dấu câu sau nó.
 * - Mỗi đoạn chữ (giữa các phần tử) được cho qua danh sách luật biến âm theo ngôn ngữ (`rules`), rồi bỏ ký tự
 *   đánh dấu `\u0001` mà luật có thể dùng làm ranh giới.
 * - Bản gốc ghi chữ "undefined" khi thiếu giá trị. Ở đây giữ nguyên `{tên}` cho dễ thấy (`missing: 'legacy'`
 *   để như cũ, `'throw'` để ném lỗi).
 *
 * Ý tưởng từ substituteTokens và IntlPunctuation trong fbt (MIT) của Facebook. Đây là bản viết lại.
 */

export const PUNCT_CHAR_CLASS = '[.!?。！？।…ຯ᠁ฯ．]';

const ENDS_IN_PUNCT = new RegExp(
  PUNCT_CHAR_CLASS +
    '[)"\'»༻༽’”›〉》」』】〕〗〙〛〞〟﴿＇）］\\s]*$',
);

export function endsInPunct(s: unknown): boolean {
  return typeof s === 'string' && ENDS_IN_PUNCT.test(s);
}

export type PhonologicalRule = [pattern: RegExp, replacement: string | ((match: string) => string)];

export interface SubstituteOptions {
  rules?: PhonologicalRule[];
  missing?: 'keep' | 'legacy' | 'throw';
}

const TOKEN = new RegExp('\\{([^}]+)\\}(' + PUNCT_CHAR_CLASS + '*)', 'g');
const MARK = '\u0017';

export function applyRules(text: string, rules: PhonologicalRule[] = []): string {
  let out = text;
  for (const [re, rep] of rules) out = out.replace(re, rep as string);
  return out.replace(/\u0001/g, '');
}

export function substituteTokens<T extends object>(
  template: string,
  args: Record<string, string | number | boolean | T | null | undefined> | null | undefined,
  o: SubstituteOptions = {},
): string | Array<string | T> {
  if (args == null) return template;
  const objects: T[] = [];
  const replaced = template.replace(TOKEN, (whole, name: string, punct: string) => {
    const v = args[name];
    if (v != null && typeof v === 'object') {
      objects.push(v as T);
      return MARK + punct;
    }
    if (v === null) return '';
    if (v === undefined) {
      if (o.missing === 'throw') throw new Error(`Thiếu giá trị cho {${name}}`);
      if (o.missing !== 'legacy') return whole;
    }
    const s = String(v);
    return s + (endsInPunct(s) ? '' : punct);
  });
  const parts = replaced.split(MARK).map((p) => applyRules(p, o.rules));
  if (parts.length === 1) return parts[0];
  const out: Array<string | T> = parts[0] !== '' ? [parts[0]] : [];
  objects.forEach((obj, i) => {
    out.push(obj);
    if (parts[i + 1] !== '') out.push(parts[i + 1]);
  });
  return out;
}
