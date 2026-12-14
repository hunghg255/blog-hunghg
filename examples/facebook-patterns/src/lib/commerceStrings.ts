/**
 * Kiểm tra chuỗi trong form bán hàng: rỗng, số nguyên, URL, email, mã chỉ gồm chữ số và gạch nối
 * (ý tưởng từ CommerceStringUtils của Facebook).
 *
 * Bản gốc dùng bốn regex. Chạy thử thì thấy:
 *  - URL: bắt buộc `http(s)://` viết thường, host phải có dấu chấm, phần đuôi chỉ nhận một tập ký tự
 *    cố định không có `%`, nên link đã mã hoá `%20` hay `%E1%BA%A1` bị từ chối; `localhost`, IPv6,
 *    tên miền tiếng Việt bị từ chối; nhưng `https://a..b.com/x` lại được nhận;
 *  - email: không nhận `a@b.c`, nhận `a@-x.com` (nhãn bắt đầu bằng gạch nối) và phần trước @ có dấu
 *    tiếng Việt; khoảng trắng đầu cuối thì từ chối thay vì cắt;
 *  - số nguyên: `^\d+$`, nhận `007`, không nhận số âm, không giới hạn độ dài.
 * Khác bản gốc: URL đi qua `new URL` rồi kiểm từng nhãn host; email kiểm theo nhãn và đổi tên miền
 * Unicode sang punycode; số nguyên có tuỳ chọn dấu, số 0 đứng đầu và giới hạn an toàn.
 */

/** Ba regex của bản gốc, viết lại cho dễ đọc (cùng hành vi khi chạy thử). */
export const LEGACY_EMAIL =
  /^(([^<>()[\].,;:\s@"]+(\.[^<>()[\].,;:\s@"]+)*)|(".+"))@(([^<>()[\].,;:\s@"]+\.)+[^<>()[\].,;:\s@"]{2,})$/;
export const LEGACY_URL = /^(?:https?:\/\/)[\w.-]+(?:\.[\w.-]+)+[\w\-._~:/?#[\]@!$&'()*+,;=]+$/;
export const LEGACY_INT = /^\d+$/;

export const legacy = {
  isEmpty: (s: string | null | undefined) => s == null || s.trim() === '',
  isInteger: (s: string | null | undefined) => s != null && LEGACY_INT.test(s),
  isValidUrl: (s: string | null | undefined) => s != null && LEGACY_URL.test(s),
  isValidEmail: (s: string | null | undefined) => s != null && LEGACY_EMAIL.test(s),
};

export interface IntOptions {
  allowSign?: boolean;
  allowLeadingZero?: boolean;
  /** Mặc định chặn số vượt Number.MAX_SAFE_INTEGER. */
  safe?: boolean;
}

export function isInteger(s: string | null | undefined, opts: IntOptions = {}): boolean {
  if (s == null) return false;
  const re = opts.allowLeadingZero ? /^[+-]?\d+$/ : /^[+-]?(0|[1-9]\d*)$/;
  if (!re.test(s)) return false;
  if (!opts.allowSign && /^[+-]/.test(s)) return false;
  if (opts.safe !== false && !Number.isSafeInteger(Number(s))) return false;
  return true;
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Kiểm tên miền đã ở dạng ASCII (punycode): nhãn không rỗng, không đầu/cuối gạch nối, TLD có chữ. */
export function isValidHostname(host: string): boolean {
  if (host.length === 0 || host.length > 253) return false;
  const labels = host.split('.');
  if (labels.length < 2) return false;
  if (!labels.every((l) => LABEL.test(l))) return false;
  const tld = labels[labels.length - 1];
  return /^[a-z]{2,63}$/.test(tld) || /^xn--[a-z0-9-]+$/.test(tld);
}

/** Đổi tên miền Unicode sang punycode bằng chính trình phân tích URL; hỏng thì null. */
export function toAsciiDomain(domain: string): string | null {
  if (domain.length === 0 || /[\s/?#@:[\]\\]/.test(domain)) return null;
  try {
    return new URL(`http://${domain}`).hostname;
  } catch {
    return null;
  }
}

export interface UrlOptions {
  allowLocalhost?: boolean;
  allowIp?: boolean;
}

export function isValidUrl(input: string | null | undefined, opts: UrlOptions = {}): boolean {
  if (input == null) return false;
  const s = input.trim();
  if (s === '' || /\s/.test(s)) return false;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname;
  if (host === 'localhost') return opts.allowLocalhost === true;
  if (host.startsWith('[')) return opts.allowIp === true; // IPv6
  if (/^\d+(\.\d+){3}$/.test(host)) return opts.allowIp === true;
  return isValidHostname(host);
}

export interface EmailOptions {
  /** Phần trước @ có ký tự ngoài ASCII (cần máy chủ hỗ trợ SMTPUTF8). Mặc định không nhận. */
  allowUnicodeLocal?: boolean;
}

export interface EmailCheck {
  ok: boolean;
  /** Dạng nên lưu: đã cắt khoảng trắng, tên miền viết thường và ở dạng punycode. */
  normalized?: string;
  reason?: string;
}

export function checkEmail(input: string | null | undefined, opts: EmailOptions = {}): EmailCheck {
  if (input == null) return { ok: false, reason: 'trống' };
  const s = input.trim();
  const at = s.lastIndexOf('@');
  if (at <= 0 || at === s.length - 1) return { ok: false, reason: 'thiếu phần trước hoặc sau @' };
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (local.includes('@')) return { ok: false, reason: 'có nhiều hơn một @' };
  if (local.length > 64) return { ok: false, reason: 'phần trước @ dài quá 64 ký tự' };
  if (/\s|[<>()[\]\\,;:"]/.test(local)) return { ok: false, reason: 'phần trước @ có ký tự không hợp lệ' };
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return { ok: false, reason: 'dấu chấm đặt sai chỗ' };
  if (!opts.allowUnicodeLocal && /[^\x20-\x7e]/.test(local)) return { ok: false, reason: 'phần trước @ có ký tự ngoài ASCII' };
  const ascii = toAsciiDomain(domain);
  if (ascii == null || !isValidHostname(ascii)) return { ok: false, reason: 'tên miền không hợp lệ' };
  return { ok: true, normalized: `${local}@${ascii}` };
}

export const isValidEmail = (s: string | null | undefined, opts?: EmailOptions) => checkEmail(s, opts).ok;

export const isEmpty = legacy.isEmpty;
export const isDigitAlphaDash = (s: string | null | undefined) => s != null && /^[0-9A-Za-z-]+$/.test(s);
