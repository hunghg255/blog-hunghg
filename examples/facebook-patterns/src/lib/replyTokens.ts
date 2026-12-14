/**
 * Câu trả lời mẫu có ô điền tên, kiểu "Chào {{ten_khach}}, đơn {{ma_don}} đã gửi đi".
 *
 * - `parseTokens(text)`: tìm các ô `{{khoá}}`, trả về text và danh sách range (offset, length, key) để trình soạn
 *   thảo biến mỗi ô thành một khối không sửa được từng chữ. Ô nằm ở đầu hoặc cuối text thì thêm một dấu cách ở
 *   phía đó, để con trỏ có chỗ đứng ngoài ô.
 * - `fillTokens(text, values)`: thay mỗi ô bằng giá trị trước khi gửi. Bản sửa thay trong một lượt bằng hàm, chỉ
 *   nhận khoá là thuộc tính riêng của `values`, giữ nguyên `{{khoá}}` khi thiếu giá trị và trả về danh sách khoá
 *   thiếu.
 *
 * Bản gốc (`legacy: true`) thay từng ô bằng `String.replace(chuỗi, chuỗi)`: ký hiệu `$&`, `$$`... trong giá trị
 * bị hiểu là mẫu thay thế; lần thay sau có thể trúng chữ `{{...}}` nằm trong giá trị vừa chèn; khoá như
 * `constructor` có sẵn trên mọi object nên thành chữ "undefined"; ô thiếu giá trị bị bỏ ngoặc, chỉ còn tên khoá.
 *
 * Ý tưởng từ SavedResponsesTokensUtils của Facebook. Đây là bản viết lại.
 */

export interface TokenRange {
  offset: number;
  length: number;
  key: string;
}

const LEGACY_TOKEN = /{{(.*?)}}/g;
const TOKEN = /\{\{\s*([\p{L}\p{N}_.-]+)\s*\}\}/gu;

export function parseTokens(text: string, o: { legacy?: boolean } = {}): { text: string; ranges: TokenRange[] } {
  const re = new RegExp(o.legacy ? LEGACY_TOKEN : TOKEN);
  const ranges: TokenRange[] = [];
  for (const m of text.matchAll(re)) {
    ranges.push({ offset: m.index ?? 0, length: m[0].length, key: m[1] });
  }
  let out = text;
  if (ranges.length > 0) {
    if (ranges[0].offset === 0) {
      out = ' ' + out;
      for (const r of ranges) r.offset++;
    }
    const last = ranges[ranges.length - 1];
    if (last.offset + last.length === out.length) out += ' ';
  }
  return { text: out, ranges };
}

export type TokenValues = Record<string, { value: string } | undefined>;

export function fillTokens(
  text: string,
  values: TokenValues,
  o: { legacy?: boolean } = {},
): { text: string; missing: string[] } {
  if (o.legacy) {
    let out = text;
    const matches = text.match(LEGACY_TOKEN);
    matches?.forEach((token) => {
      const key = token.replace('{{', '').replace('}}', '');
      // `in` nhìn cả prototype; replace với chuỗi hiểu `$&`, `$$`...; chỉ thay chỗ đầu tiên tìm thấy.
      const v = key in values ? String((values as Record<string, { value: string }>)[key].value) : key;
      out = out.replace(token, v);
    });
    return { text: out, missing: [] };
  }
  const missing: string[] = [];
  const out = text.replace(new RegExp(TOKEN), (whole, key: string) => {
    const entry = Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
    if (!entry || typeof entry.value !== 'string') {
      if (!missing.includes(key)) missing.push(key);
      return whole;
    }
    return entry.value;
  });
  return { text: out, missing };
}
