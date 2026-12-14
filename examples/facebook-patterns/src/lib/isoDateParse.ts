/**
 * Đọc chuỗi ngày giờ ISO 8601 thành các thành phần, kiểm từng phần, không dùng số thực.
 *
 * Viết lại từ ISODateString + parseISODate trong bundle Facebook.
 * `legacy*` chép lại cách cũ: phần lẻ của giây tính bằng số thực, ngày tháng không kiểm,
 * thiếu múi giờ thì coi là UTC, dấu cách thay cho "T" làm mất phần giờ.
 */

export interface IsoParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  /** Độ lệch so với UTC tính bằng phút; null khi chuỗi không ghi múi giờ. */
  offsetMinutes: number | null;
}

// ---------- Bản cũ (rút gọn, tên đặt lại) ----------

export function legacyDateParts(s: string) {
  const digits = s.replace(/-|\+/g, '');
  const wide = digits.length === 10 ? 2 : 0; // năm 6 chữ số
  const sign = s.indexOf('-') === 0 ? -1 : 1;
  return {
    year: sign * Number(digits.substring(0, 4 + wide)),
    month: Number(digits.substring(4 + wide, 6 + wide)) || 1,
    day: Number(digits.substring(6 + wide, 8 + wide)) || 1,
  };
}

export function legacyTimeParts(s: string) {
  const t = s.replace(':', '').replace(':', '');
  const hour = +t.substring(0, 2) || 0;
  const minute = +t.substring(2, 4) || 0;
  const sec = parseFloat(t.substring(4)) || 0;
  const second = Math.floor(sec);
  return { hour, minute, second, millisecond: Math.floor(1000 * (sec - second)) };
}

/** Trả về giây lệch so với UTC, như bản cũ. */
export function legacyOffsetSeconds(s: string): number {
  if (!s || s === 'Z') return 0;
  const t = s.replace(':', '');
  const sign = t[0] === '+' ? 1 : -1;
  return sign * (3600 * (+t.substring(1, 3) || 0) + 60 * (+t.substring(3, 5) || 0));
}

export function legacyParseParts(s: string) {
  const ti = s.indexOf('T');
  const zi = ti !== -1 ? Math.max(s.indexOf('+', ti), s.indexOf('-', ti)) : -1;
  const date = ti !== -1 ? s.substring(0, ti) : s;
  const time = zi !== -1 ? s.substring(ti + 1, zi) : ti !== -1 ? s.substring(ti + 1) : '';
  const zone = zi !== -1 ? s.substring(zi) : '';
  return { ...legacyDateParts(date), ...legacyTimeParts(time), offset: legacyOffsetSeconds(zone) };
}

export function legacyParseIsoDate(s: string): Date {
  const p = legacyParseParts(s);
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, p.millisecond) - 1000 * p.offset);
}

// ---------- Bản mới ----------

const DATE_RE = /^([+-]\d{6}|\d{4})(?:-(\d{2})(?:-(\d{2}))?|(\d{2})(\d{2}))?$/;
const TIME_RE = /^(\d{2})(?::?(\d{2})(?::?(\d{2})(?:[.,](\d+))?)?)?$/;
const ZONE_RE = /^(?:Z|([+-])(\d{2})(?::?(\d{2}))?)$/;

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export interface ParseOptions {
  /** Cho phép dấu cách thay cho "T" (dạng RFC 3339 cho phép). Mặc định có. */
  allowSpace?: boolean;
}

/** Đọc chặt; sai ở đâu cũng trả null thay vì đoán. */
export function parseIso(text: string, opts: ParseOptions = {}): IsoParts | null {
  const s = text.trim();
  const sep = opts.allowSpace === false ? /T/ : /[T ]/;
  const m0 = sep.exec(s);
  const datePart = m0 ? s.slice(0, m0.index) : s;
  let rest = m0 ? s.slice(m0.index + 1) : '';

  const d = DATE_RE.exec(datePart);
  if (!d) return null;
  const year = Number(d[1]);
  const month = Number(d[2] ?? d[4] ?? 1);
  const day = Number(d[3] ?? d[5] ?? 1);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;

  let hour = 0;
  let minute = 0;
  let second = 0;
  let millisecond = 0;
  let offsetMinutes: number | null = null;
  if (m0) {
    const zi = rest.search(/[Z+-]/);
    const zone = zi === -1 ? '' : rest.slice(zi);
    rest = zi === -1 ? rest : rest.slice(0, zi);
    const t = TIME_RE.exec(rest);
    if (!t) return null;
    hour = Number(t[1]);
    minute = Number(t[2] ?? 0);
    second = Number(t[3] ?? 0);
    // Phần lẻ đọc như chuỗi: "13" → 130, "5" → 500, "123456" → 123. Không qua số thực.
    millisecond = t[4] ? Number((t[4] + '00').slice(0, 3)) : 0;
    const endOfDay = hour === 24 && minute === 0 && second === 0 && millisecond === 0;
    if ((hour > 23 && !endOfDay) || minute > 59 || second > 59) return null;
    if (zone) {
      const z = ZONE_RE.exec(zone);
      if (!z) return null;
      if (zone === 'Z') offsetMinutes = 0;
      else {
        const hh = Number(z[2]);
        const mm = Number(z[3] ?? 0);
        if (hh > 23 || mm > 59) return null;
        offsetMinutes = (z[1] === '-' ? -1 : 1) * (hh * 60 + mm);
      }
    }
  }
  return { year, month, day, hour, minute, second, millisecond, offsetMinutes };
}

export interface ToDateOptions {
  /** Khi chuỗi không ghi múi giờ: dùng độ lệch này (phút). Không đặt thì trả null để người gọi tự quyết. */
  assumeOffsetMinutes?: number;
}

/** Thành phần → Date. Chuỗi không có múi giờ mà không nói rõ giả định thì trả null. */
export function isoToDate(p: IsoParts, opts: ToDateOptions = {}): Date | null {
  const off = p.offsetMinutes ?? opts.assumeOffsetMinutes;
  if (off === undefined) return null;
  const utc = new Date(0);
  utc.setUTCFullYear(p.year, p.month - 1, p.day);
  utc.setUTCHours(p.hour, p.minute, p.second, p.millisecond);
  return new Date(utc.getTime() - off * 60_000);
}

export function parseIsoDate(text: string, opts: ParseOptions & ToDateOptions = {}): Date | null {
  const p = parseIso(text, opts);
  return p ? isoToDate(p, opts) : null;
}
