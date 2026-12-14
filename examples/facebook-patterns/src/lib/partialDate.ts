/**
 * Bộ chọn ngày ba ô (năm, tháng, ngày) cho phép điền dần: chỉ năm, năm và tháng, hoặc đủ cả ba. Giá
 * trị 0 nghĩa là ô đó chưa chọn.
 *
 * - `clampPartialDate` giữ ngày trong [min, max] theo từng tầng: năm ≤ năm min thì kéo lên năm min,
 *   rồi mới xét tháng, rồi ngày; tương tự với max. Ngày lớn hơn số ngày của tháng thì kéo về ngày
 *   cuối tháng. Chưa có tháng thì xoá ngày; chưa có năm thì xoá cả tháng lẫn ngày.
 * - `toDate`: thiếu ngày mà có năm thì lấy mùng 1; thiếu tháng thì lấy tháng 1.
 * - `upperBound`: mốc lớn nhất mà ngày điền dở có thể là. Đây là chỗ bản gốc không nhất quán: chỉ có
 *   năm thì trả mùng 1 tháng 1 năm sau (mốc loại trừ), có năm và tháng thì trả 0 giờ ngày cuối tháng
 *   (mốc bao gồm, thiếu gần trọn một ngày). Bản viết lại giữ hành vi gốc trong `upperBoundLegacy` và
 *   đưa thêm `endExclusive` trả mốc loại trừ cho cả hai trường hợp.
 * - `fieldNames(prefix)`: tên ô form `day`/`month`/`year`, có tiền tố thì `prefix_day`...
 * - `monthOptions`/`dayOptions` (phần tôi thêm): danh sách lựa chọn bị cắt khi đang ở năm/tháng min
 *   hoặc max.
 *
 * Ý tưởng từ ProgressiveDatepickerMixin của Facebook. Đây là bản viết lại, dùng Date theo giờ địa
 * phương như bản gốc.
 */

export interface PartialDate {
  year: number;
  /** 1–12, 0 là chưa chọn. */
  month: number;
  /** 1–31, 0 là chưa chọn. */
  day: number;
}

export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

export function clampPartialDate(d: PartialDate, min: Date, max: Date): PartialDate {
  let { year, month, day } = d;
  if (!year) return { year: 0, month: 0, day: 0 };
  if (year <= min.getFullYear()) {
    year = min.getFullYear();
    if (month && month <= min.getMonth() + 1) {
      month = min.getMonth() + 1;
      if (day && day < min.getDate()) day = min.getDate();
    }
  } else if (year >= max.getFullYear()) {
    year = max.getFullYear();
    if (month && month >= max.getMonth() + 1) {
      month = max.getMonth() + 1;
      if (day && day > max.getDate()) day = max.getDate();
    }
  }
  if (!month) day = 0;
  else if (day && day > daysInMonth(year, month)) day = daysInMonth(year, month);
  return { year, month, day };
}

/**
 * Lưu ý: `new Date(0, ...)` là năm 1900, nên ngày chưa có năm không đổi được thành mốc có nghĩa.
 * Trả `null` thay vì một ngày năm 1900.
 */
export function toDate(d: PartialDate): Date | null {
  if (!d.year) return null;
  return new Date(d.year, d.month ? d.month - 1 : 0, d.day || 1);
}

/** Hành vi gốc (giây): năm → mùng 1/1 năm sau, năm + tháng → 0 giờ ngày cuối tháng. */
export function upperBoundLegacy(d: PartialDate): number | null {
  if (!d.year) return null;
  let { year, month, day } = d;
  if (!day) {
    if (month) month += 1;
    else {
      year += 1;
      day = 1;
    }
  }
  return new Date(year, month ? month - 1 : 0, day).getTime() / 1000;
}

/** Mốc loại trừ ngay sau khoảng mà ngày điền dở có thể là (giây). */
export function endExclusive(d: PartialDate): number | null {
  if (!d.year) return null;
  if (!d.month) return new Date(d.year + 1, 0, 1).getTime() / 1000;
  if (!d.day) return new Date(d.year, d.month, 1).getTime() / 1000;
  return new Date(d.year, d.month - 1, d.day + 1).getTime() / 1000;
}

/** Đã chọn đủ ba ô chưa (bản gốc trả mốc của `new Date(0, 0, 0)` khi thiếu ô). */
export const isComplete = (d: PartialDate) => d.year !== 0 && d.month !== 0 && d.day !== 0;

export function fieldNames(prefix = '', overrides: Partial<Record<'day' | 'month' | 'year', string>> = {}) {
  const name = (k: 'day' | 'month' | 'year') => overrides[k] ?? (prefix === '' ? k : prefix + '_' + k);
  return { day: name('day'), month: name('month'), year: name('year') };
}

export function yearOptions(min: Date, max: Date, descending = false) {
  const out: number[] = [];
  for (let y = min.getFullYear(); y <= max.getFullYear(); y++) out.push(y);
  return descending ? out.reverse() : out;
}

export function monthOptions(year: number, min: Date, max: Date) {
  if (!year) return [];
  const from = year === min.getFullYear() ? min.getMonth() + 1 : 1;
  const to = year === max.getFullYear() ? max.getMonth() + 1 : 12;
  const out: number[] = [];
  for (let m = from; m <= to; m++) out.push(m);
  return out;
}

export function dayOptions(year: number, month: number, min: Date, max: Date) {
  if (!year || !month) return [];
  const atMin = year === min.getFullYear() && month === min.getMonth() + 1;
  const atMax = year === max.getFullYear() && month === max.getMonth() + 1;
  const from = atMin ? min.getDate() : 1;
  const to = atMax ? max.getDate() : daysInMonth(year, month);
  const out: number[] = [];
  for (let d = from; d <= to; d++) out.push(d);
  return out;
}
