/**
 * Lịch sử ngôn ngữ đã chọn, lưu trong một cookie: bản viết lại ý tưởng của
 * IntlUtils.appendCookieLocaleHistory (Facebook). Viết lại từ đầu.
 * Hàm `legacyAppend` mô phỏng hành vi bản gốc để so sánh.
 */

/** Mã ngôn ngữ kiểu Facebook: "vi_VN", "en_US", "ja_JP". Chỉ chấp nhận đúng dạng này. */
export const LOCALE_TAG = /^[a-z]{2,3}_[A-Z]{2}$/;

export interface HistoryOptions {
  /** Giữ tối đa bao nhiêu mục. Mặc định 5. */
  max?: number;
  /** Ngân sách byte cho giá trị cookie. Mặc định 200, xa giới hạn 4096 của trình duyệt. */
  maxBytes?: number;
}

export interface ParsedHistory {
  list: string[];
  /** Những mảnh bị bỏ vì sai dạng (cookie bị sửa tay, phiên bản cũ ghi dạng khác…). */
  dropped: string[];
}

/** Đọc giá trị cookie thành danh sách sạch: bỏ mảnh rỗng, sai dạng và trùng (giữ lần mới nhất). */
export function parseHistory(raw: string | null | undefined): ParsedHistory {
  const dropped: string[] = [];
  const list: string[] = [];
  if (!raw) return { list, dropped };
  for (const piece of raw.split(',')) {
    const tag = piece.trim();
    if (tag === '') continue;
    if (!LOCALE_TAG.test(tag)) {
      dropped.push(tag);
      continue;
    }
    const at = list.indexOf(tag);
    if (at !== -1) list.splice(at, 1);
    list.push(tag);
  }
  return { list, dropped };
}

const byteLength = (s: string) => new TextEncoder().encode(s).length;

/**
 * Thêm một ngôn ngữ: xoá mọi lần xuất hiện cũ, đẩy vào cuối (cuối = mới nhất, giữ đúng thứ tự
 * của cookie cũ để server đọc không phải đổi), rồi cắt còn `max` mục mới nhất và vừa ngân sách byte.
 */
export function pushLocale(list: readonly string[], locale: string, options: HistoryOptions = {}): string[] {
  const { max = 5, maxBytes = 200 } = options;
  if (!LOCALE_TAG.test(locale)) throw new RangeError(`Mã ngôn ngữ không hợp lệ: ${JSON.stringify(locale)}`);
  const next = list.filter((x) => x !== locale);
  next.push(locale);
  let out = next.slice(-max);
  while (out.length > 1 && byteLength(out.join(',')) > maxBytes) out = out.slice(1);
  return out;
}

/** Mới nhất trước, để hiện "Gần đây: Tiếng Việt · English…". */
export const recentFirst = (list: readonly string[]) => [...list].reverse();

export interface CookieJar {
  get(name: string): string | null;
  /** Trả về false khi trình duyệt từ chối (quá lớn). */
  set(name: string, value: string): boolean;
}

/** Kho cookie trong bộ nhớ, từ chối giá trị quá 4096 byte như trình duyệt (tính cả tên). */
export function memoryJar(limit = 4096): CookieJar & { dump(): Record<string, string>; rejected: number } {
  const store = new Map<string, string>();
  const jar = {
    rejected: 0,
    get: (name: string) => store.get(name) ?? null,
    set(name: string, value: string) {
      if (byteLength(name) + 1 + byteLength(value) > limit) {
        jar.rejected++;
        return false;
      }
      store.set(name, value);
      return true;
    },
    dump: () => Object.fromEntries(store),
  };
  return jar;
}

/** Đọc, thêm, ghi lại. Trả về danh sách đã ghi và những mảnh đã bỏ khi đọc. */
export function recordLocale(jar: CookieJar, locale: string, options: HistoryOptions = {}, name = 'lh') {
  const { list, dropped } = parseHistory(jar.get(name));
  const next = pushLocale(list, locale, options);
  const saved = jar.set(name, next.join(','));
  return { list: next, dropped, saved };
}

// ---------- Mô phỏng bản gốc ----------

/**
 * Hành vi bản gốc (rút gọn): tách bằng dấu phẩy, push vào cuối, xoá trùng chỉ khi hai phần tử
 * KỀ NHAU, và vòng lặp vẫn tăng chỉ số sau splice nên bỏ sót phần tử kế. Dòng cắt bớt gọi
 * `slice` nhưng bỏ kết quả, nên danh sách không bao giờ ngắn lại.
 */
export function legacyAppend(raw: string | null, locale: string): string {
  let e: string[] = [];
  if (raw !== null && raw !== undefined && raw != '') {
    e = raw.split(',');
    e.push(locale);
    for (let d = 0; d < e.length - 1; d++) if (e[d] == e[d + 1]) e.splice(d, 1);
    if (e.length >= 5) e.slice(1, 5); // kết quả bị bỏ
  } else e.push(locale);
  return e.toString();
}

/** Ghi bằng hành vi bản gốc vào một kho cookie. */
export function legacyRecord(jar: CookieJar, locale: string, name = 'lh') {
  const value = legacyAppend(jar.get(name), locale);
  const saved = jar.set(name, value);
  return { value, saved };
}

/** Đếm trùng trong một giá trị cookie: số mục trừ số mục khác nhau. */
export function duplicateCount(raw: string | null) {
  if (!raw) return 0;
  const parts = raw.split(',');
  return parts.length - new Set(parts).size;
}
