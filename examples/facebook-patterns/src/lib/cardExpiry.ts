/**
 * Ô "MM/YY" của thẻ: định dạng khi gõ, kiểm hạn dùng, và mã số thuế đi kèm form thanh toán.
 *
 * Viết lại từ FBPaymentsNormalizers.formatCreditCardExpDate,
 * FBPaymentsValidators (isValidCreditCardExpDate, isTaxID) và
 * CommerceInputValidator.expirationSingleField.
 * `legacy: true` giữ đúng cách cũ.
 */

export interface FormatOptions {
  legacy?: boolean;
  /** Người dùng vừa xoá (Backspace/Delete). Bản cũ không có thông tin này. */
  deleting?: boolean;
}

/** Bản cũ, chép lại cách làm của formatCreditCardExpDate (rút gọn, tên đặt lại). */
export function legacyFormatExpiry(raw: string): string {
  let a = raw.replace(/[^0-9/]+/g, '');
  const [month, year] = a.split('/');
  if (year && year.length === 4) a = month + '/' + year.slice(-2);
  a = a.replace(/\D/g, '');
  if (/^\d$/.test(a) && a !== '0' && a !== '1') a = '0' + a + '/';
  else if (a.length >= 2 && a.indexOf('/') === -1) a = a.slice(0, 2) + '/' + a.slice(2, 4);
  return a;
}

/**
 * Định dạng khi gõ:
 * - "4" → "04/", "1" và "0" chờ chữ số thứ hai;
 * - "13" → "01/3" (tháng không thể là 13, chữ số sau là năm), "00" → "0";
 * - "04/2027" → "04/27", "4/27" → "04/27";
 * - khi đang xoá thì không tự thêm lại dấu "/", nên xoá được qua dấu gạch.
 */
export function formatExpiry(raw: string, opts: FormatOptions = {}): string {
  if (opts.legacy) return legacyFormatExpiry(raw);
  let s = raw.replace(/[^0-9/]/g, '');
  const slash = s.indexOf('/');
  let digits: string;
  if (slash !== -1) {
    let month = s.slice(0, slash).replace(/\D/g, '');
    let year = s.slice(slash + 1).replace(/\D/g, '');
    if (year.length === 4) year = year.slice(2);
    if (month.length === 1 && month !== '0') month = '0' + month;
    digits = month + year;
  } else {
    digits = s;
  }
  if (digits.length >= 1 && digits[0] > '1') digits = '0' + digits;
  if (digits.length >= 2) {
    const mm = digits.slice(0, 2);
    if (mm === '00') digits = '0' + digits.slice(2);
    else if (Number(mm) > 12) digits = '0' + digits;
  }
  digits = digits.slice(0, 4);
  if (digits.length < 2) return digits;
  if (digits.length === 2) return opts.deleting ? digits : digits + '/';
  return digits.slice(0, 2) + '/' + digits.slice(2);
}

export interface Expiry {
  month: number;
  year: number; // bốn chữ số
}

/** Đọc "MM/YY" hoặc "MM/YYYY". Năm hai chữ số lấy theo thế kỷ hiện tại, quá 50 năm trước thì sang thế kỷ sau. */
export function parseExpiry(text: string, now: Date = new Date()): Expiry | null {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s*$/.exec(text);
  if (!m) return null;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return null;
  let year = Number(m[2]);
  if (m[2].length === 2) {
    const century = Math.floor(now.getFullYear() / 100) * 100;
    year += century;
    if (year < now.getFullYear() - 50) year += 100;
  }
  return { month, year };
}

export interface ValidOptions {
  legacy?: boolean;
  /** Không nhận hạn xa hơn chừng này năm (thẻ thật hiếm khi quá 10 năm). */
  maxYearsAhead?: number;
}

/** Bản cũ: đúng 5 ký tự, so năm hai chữ số với hai chữ số cuối của năm nay. */
export function legacyIsExpiryValid(text: string, now: Date = new Date()): boolean {
  const parts = text.split('/');
  const yy = parseInt(now.getFullYear().toString().substring(2), 10);
  const mm = now.getMonth() + 1;
  const month = parseInt(parts[0], 10);
  const year = parseInt(parts[1], 10);
  if (text.length !== 5 || !month || !year || isNaN(month) || isNaN(year) || month < 1 || month > 12) return false;
  return year < yy || (year === yy && month < mm) ? false : true;
}

/** Thẻ dùng được tới hết ngày cuối của tháng in trên thẻ. */
export function isExpiryValid(text: string, now: Date = new Date(), opts: ValidOptions = {}): boolean {
  if (opts.legacy) return legacyIsExpiryValid(text, now);
  const e = parseExpiry(text, now);
  if (!e) return false;
  const firstOfNextMonth = new Date(e.year, e.month, 1);
  if (firstOfNextMonth.getTime() <= now.getTime()) return false;
  const max = opts.maxYearsAhead ?? 20;
  return e.year <= now.getFullYear() + max;
}

/**
 * Mã số thuế dạng RFC của Mexico (theo tôi biết): 3 chữ cái (doanh nghiệp) hoặc 4 (cá nhân),
 * 6 số ngày lập YYMMDD, 3 ký tự cuối. Cho phép một dấu cách hoặc gạch ngang giữa các phần.
 * Bản cũ viết `[ |\\-]`: trong lớp ký tự, `|` và `\` là ký tự thường, nên "ABC|900101\XYZ" cũng qua.
 */
export function isTaxId(text: string, opts: { legacy?: boolean } = {}): boolean {
  if (opts.legacy) return /^[A-Za-z]{3,4}[ |\\-]{0,1}[0-9]{6}[ |\\-]{0,1}[0-9A-Za-z]{3}$/.test(text);
  const m = /^([A-ZÑ&]{3,4})[ -]?(\d{2})(\d{2})(\d{2})[ -]?([A-Z0-9]{3})$/i.exec(text);
  if (!m) return false;
  const month = Number(m[3]);
  const day = Number(m[4]);
  if (month < 1 || month > 12 || day < 1) return false;
  // Năm hai chữ số không rõ thế kỷ, nên kiểm ngày theo năm nhuận 2000 (29/2 hợp lệ).
  return day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
}
