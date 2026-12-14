/**
 * Đọc, kiểm tra và chuẩn hoá mốc thời gian dạng đồng hồ: `5:00`, `1:02:03`.
 *
 * - `validate(s, partialLast)`: tách theo `:` hoặc `.`; phần đầu 0 tới 2 chữ số, các phần giữa đúng 2 chữ số, mỗi phần
 *   nhỏ hơn 60. `partialLast` cho phần cuối 0 tới 2 chữ số, để kiểm từng phím khi người dùng đang gõ (`5:`, `5:0`).
 * - `toSeconds(s)`: cộng dồn từ phải sang, mỗi bậc nhân 60.
 * - `format(giây)`: `0:00`, `m:ss`, hoặc `hh:mm:ss`. Giờ không bị cắt (bản gốc cắt còn 2 chữ số).
 * - `normalizeMinutes("5")` hiểu số lẻ là phút (`5:00`); `normalizeSeconds("5")` hiểu là giây (`0:05`).
 *
 * Bản gốc có vài chỗ không khớp nhau, `legacy: true` giữ lại:
 * - `validate` nhận cả `.` làm dấu phân cách nhưng `toSeconds` chỉ tách theo `:`, nên `1.30` hợp lệ mà ra 1 giây.
 * - Không giới hạn số phần: `1:02:03:04` hợp lệ và được tính như có thêm một bậc 60 nữa.
 * - Phần rỗng hợp lệ (`:30`, chuỗi rỗng), và giờ cũng bị giới hạn dưới 60.
 * - `normalizeMinutes("5::")` thành `05:00:00`, và `format` cắt giờ còn 2 chữ số.
 * Bản sửa: `.` và `:` như nhau ở mọi hàm, tối đa ba phần, phần rỗng chỉ được phép ở cuối khi đang gõ, giờ không giới
 * hạn 60.
 *
 * Ý tưởng từ ClockFormatConverter và VideoFormattingUtils của Facebook. Đây là bản viết lại.
 */

export interface ClockOptions {
  legacy?: boolean;
}

const TWO = /^\d\d$/;
const UP_TO_TWO = /^\d?\d?$/;

export function validate(s: string, partialLast = false, o: ClockOptions = {}): boolean {
  const parts = s.split(/[:.]/);
  if (!o.legacy && parts.length > 3) return false;
  for (let i = 0; i < parts.length; i++) {
    const last = i === parts.length - 1;
    const re = (partialLast && last) || i === 0 ? UP_TO_TWO : TWO;
    if (!re.test(parts[i])) return false;
    if (!o.legacy) {
      if (parts[i] === '' && !(partialLast && last)) return false;
      const isHours = parts.length === 3 && i === 0;
      if (!isHours && parseInt(parts[i], 10) >= 60) return false;
    } else if (parseInt(parts[i], 10) >= 60) return false;
  }
  return true;
}

export function toSeconds(s: string, o: ClockOptions = {}): number {
  if (!validate(s, false, o)) throw new Error(`Mốc thời gian không hợp lệ: ${s}`);
  if (o.legacy) {
    const parts = s.split(':');
    let total = 0;
    let unit = 1;
    let p: string | undefined;
    while ((p = parts.pop())) {
      total += parseInt(p, 10) * unit;
      unit *= 60;
    }
    return total;
  }
  return s.split(/[:.]/).reduce((sum, p) => sum * 60 + parseInt(p, 10), 0);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function format(seconds: number, o: ClockOptions = {}): string {
  const t = Math.round(seconds);
  if (t === 0) return '0:00';
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  // Bản gốc đệm giờ bằng ("0" + h).slice(-2), nên 100 giờ hiện thành "00".
  const hh = o.legacy ? ('0' + h).slice(-2) : pad(h);
  return (h > 0 ? hh + ':' + pad(m) : String(m)) + ':' + pad(sec);
}

export const normalize = (s: string, o: ClockOptions = {}) => format(toSeconds(s, o), o);

/** Số lẻ là phút; các phần sau phần đầu được thêm 0 cho đủ 2 chữ số. */
export function normalizeMinutes(s: string, o: ClockOptions = {}): string {
  if (!o.legacy) {
    // Bản sửa: ô trống giữ trống, và chỉ chuẩn hoá chuỗi gõ dở hợp lệ (bản gốc biến "5::" thành 5 giờ).
    if (s === '') return '';
    if (!validate(s, true)) throw new Error(`Mốc thời gian không hợp lệ: ${s}`);
  }
  const parts = s.split(o.legacy ? ':' : /[:.]/);
  if (parts.length === 1) parts.push('00');
  else for (let i = 1; i < parts.length; i++) parts[i] = ('00' + parts[i]).slice(-2);
  return normalize(parts.join(':'), o);
}

/** Số lẻ là giây; phần nào một chữ số thì thêm 0 đằng trước. */
export function normalizeSeconds(s: string, o: ClockOptions = {}): string {
  const parts = s.split(o.legacy ? ':' : /[:.]/).map((p) => (p.length === 1 ? '0' + p : p));
  return normalize(parts.join(':'), o);
}
