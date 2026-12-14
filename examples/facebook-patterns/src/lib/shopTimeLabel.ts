/**
 * Nhãn giờ hẹn khi cửa hàng và người xem ở hai múi giờ khác nhau.
 *
 * Viết lại từ ServicesDateTimeUtils (đặt lịch dịch vụ của Trang Facebook).
 * `legacy: true` giữ cách cũ: chữ "Hôm nay/Ngày mai" tính theo múi của cửa hàng
 * nhưng giờ lại in theo múi của trình duyệt; so múi bằng tên viết tắt;
 * "15 phút kế tiếp" luôn nhảy qua mốc gần nhất; "cùng giờ, ngày gần nhất" cộng đúng
 * 86400 giây mỗi ngày.
 */

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface WallParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string) {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** Ngày giờ treo tường tại `timeZone` của thời điểm `ms`. */
export function wallParts(ms: number, timeZone: string): WallParts {
  const out: Record<string, number> = {};
  for (const p of fmt(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute };
}

/** Độ lệch so với UTC (phút) của `timeZone` tại thời điểm `ms`. */
export function offsetMinutes(ms: number, timeZone: string): number {
  const w = wallParts(ms, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  return Math.round((asUtc - Math.floor(ms / MINUTE) * MINUTE) / MINUTE);
}

/** Giờ treo tường tại `timeZone` → thời điểm. Giờ không tồn tại (lúc đổi giờ) bị đẩy lên. */
export function wallToInstant(w: WallParts, timeZone: string): number {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  let t = guess - offsetMinutes(guess, timeZone) * MINUTE;
  t = guess - offsetMinutes(t, timeZone) * MINUTE;
  return t;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (w: WallParts) => w.year * 10000 + w.month * 100 + w.day;

function shiftDay(w: WallParts, days: number): WallParts {
  const d = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  return { ...w, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export type RelativeDay = 'Hôm qua' | 'Hôm nay' | 'Ngày mai';

/** "Hôm qua / Hôm nay / Ngày mai" theo lịch của `timeZone`, ngoài ba ngày đó thì null. */
export function relativeDay(ms: number, now: number, timeZone: string): RelativeDay | null {
  const target = dayKey(wallParts(ms, timeZone));
  const today = wallParts(now, timeZone);
  if (target === dayKey(today)) return 'Hôm nay';
  if (target === dayKey(shiftDay(today, -1))) return 'Hôm qua';
  if (target === dayKey(shiftDay(today, 1))) return 'Ngày mai';
  return null;
}

/**
 * Tên viết tắt theo tzdata cho vài múi dùng trong demo: [giờ chuẩn, giờ mùa hè].
 * Bản gốc tra một bảng đầy đủ; ở đây chỉ cần đủ để thấy chỗ sai của việc so tên.
 */
export const TZ_ABBR: Record<string, [string, string]> = {
  'Asia/Ho_Chi_Minh': ['+07', '+07'],
  'Asia/Bangkok': ['+07', '+07'],
  'Asia/Jakarta': ['WIB', 'WIB'],
  'Asia/Shanghai': ['CST', 'CST'],
  'America/Chicago': ['CST', 'CDT'],
  'America/New_York': ['EST', 'EDT'],
  'Europe/London': ['GMT', 'BST'],
  UTC: ['UTC', 'UTC'],
};

export function abbreviation(ms: number, timeZone: string): string {
  const pair = TZ_ABBR[timeZone];
  const off = offsetMinutes(ms, timeZone);
  if (!pair) {
    const sign = off < 0 ? '-' : '+';
    const a = Math.abs(off);
    return `${sign}${pad(Math.floor(a / 60))}${a % 60 ? pad(a % 60) : ''}`;
  }
  const year = new Date(ms).getUTCFullYear();
  const std = Math.min(offsetMinutes(Date.UTC(year, 0, 1), timeZone), offsetMinutes(Date.UTC(year, 6, 1), timeZone));
  return off === std ? pair[0] : pair[1];
}

/** Nhãn độ lệch không nhập nhằng, ví dụ "UTC+7", "UTC-5", "UTC+5:30". */
export function offsetLabel(ms: number, timeZone: string): string {
  const off = offsetMinutes(ms, timeZone);
  const a = Math.abs(off);
  return `UTC${off < 0 ? '-' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + pad(a % 60) : ''}`;
}

/** Bản cũ: tên viết tắt, tên dạng số thì thêm chữ "UTC " phía trước. */
export function legacyZoneLabel(ms: number, timeZone: string): string {
  const a = abbreviation(ms, timeZone);
  return a[0] === '+' || a[0] === '-' ? 'UTC ' + a : a;
}

/** Có cần ghi chú múi giờ không? Bản mới so độ lệch tại đúng thời điểm của lịch hẹn. */
export function zoneDiffers(shopZone: string, viewerZone: string, at: number, opts: { legacy?: boolean; now?: number } = {}): boolean {
  if (opts.legacy) {
    const now = opts.now ?? at;
    return abbreviation(now, shopZone) !== abbreviation(now, viewerZone);
  }
  return offsetMinutes(at, shopZone) !== offsetMinutes(at, viewerZone);
}

export interface LabelOptions {
  shopZone: string;
  viewerZone: string;
  now: number;
  legacy?: boolean;
}

export interface AppointmentLabel {
  day: string;
  time: string;
  /** Múi của cửa hàng khi khác múi người xem, ngược lại rỗng. */
  zone: string;
  text: string;
}

export function appointmentLabel(ms: number, o: LabelOptions): AppointmentLabel {
  // Bản cũ: ngày tương đối theo múi cửa hàng, nhưng ngày dự phòng và giờ theo trình duyệt.
  const clockZone = o.legacy ? o.viewerZone : o.shopZone;
  const rel = relativeDay(ms, o.now, o.shopZone);
  const w = wallParts(ms, clockZone);
  const day = rel ?? `${pad(w.day)}/${pad(w.month)}`;
  const time = `${pad(w.hour)}:${pad(w.minute)}`;
  const differs = zoneDiffers(o.shopZone, o.viewerZone, ms, { legacy: o.legacy, now: o.now });
  // "CST" là giờ Chicago hay giờ Trung Quốc? Bản mới ghi độ lệch cho chắc.
  const zone = !differs ? '' : o.legacy ? legacyZoneLabel(o.now, o.shopZone) : offsetLabel(ms, o.shopZone);
  return { day, time, zone, text: `${day}, ${time}${zone ? ` (${zone})` : ''}` };
}

/**
 * Mốc đặt lịch đầu tiên chia hết cho `step` phút, cách bây giờ ít nhất `leadMinutes`.
 * Mọi múi giờ đang dùng đều lệch UTC bội số của 15 phút, nên làm trên thời điểm là đủ.
 * Bản cũ: luôn cộng 15 + (15 − phút % 15), nên 10:00 thành 10:30 và 10:14 cũng thành 10:30.
 */
export function nextSlot(now: number, opts: { step?: number; leadMinutes?: number; legacy?: boolean } = {}): number {
  const m = Math.floor(now / MINUTE);
  if (opts.legacy) return (m + 15 + (15 - (m % 15))) * MINUTE;
  const step = opts.step ?? 15;
  const lead = opts.leadMinutes ?? 0;
  const from = Math.ceil((now + lead * MINUTE) / MINUTE);
  return Math.ceil(from / step) * step * MINUTE;
}

/**
 * Lịch hẹn đã qua thì dời tới ngày gần nhất còn ở tương lai, giữ nguyên giờ treo tường tại `timeZone`.
 * Bản cũ cộng n × 86400 giây, nên qua ngày đổi giờ thì giờ hẹn lệch một tiếng.
 */
export function nextSameTime(target: number, now: number, timeZone: string, opts: { legacy?: boolean } = {}): number {
  const nowMin = Math.floor(now / MINUTE) * MINUTE;
  if (target > nowMin) return target;
  if (opts.legacy) return target + Math.ceil((nowMin - target) / DAY) * DAY;
  const w = wallParts(target, timeZone);
  let days = Math.max(1, Math.floor((nowMin - target) / DAY));
  let t = wallToInstant(shiftDay(w, days), timeZone);
  while (t <= nowMin) {
    days++;
    t = wallToInstant(shiftDay(w, days), timeZone);
  }
  return t;
}

export function formatInZone(ms: number, timeZone: string): string {
  const w = wallParts(ms, timeZone);
  return `${pad(w.day)}/${pad(w.month)} ${pad(w.hour)}:${pad(w.minute)}`;
}
