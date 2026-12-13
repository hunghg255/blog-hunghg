/**
 * Viết lại ý tưởng của `TimeOfDay` (facebook.com, ô chọn giờ, lịch Pages): một giờ trong ngày
 * (giờ, phút, giây) không gắn với ngày hay múi giờ.
 * - so sánh bằng số giây kể từ 0 giờ; min, max, equals...;
 * - cộng, trừ bằng cách đặt giờ đó lên một ngày bất kỳ theo UTC (bản gốc dùng 1/1/2016) rồi để `Date`
 *   tự tràn: 23:30 + 1 giờ = 00:30, 00:10 − 20 phút = 23:50; dùng UTC nên không dính giờ mùa hè;
 * - set kiểm tra phạm vi; floor/ceil theo giờ, phút; chuỗi ISO `HH:mm:ss`;
 * - đổi từ một thời điểm sang giờ trong ngày theo múi giờ: cộng độ lệch của múi giờ tại thời điểm đó.
 * Khác bản gốc: cộng trừ bằng phép modulo trên số giây (cùng kết quả, không tạo `Date`);
 * `fromSecondOfDay` luôn đưa về [0, 86400) (bản gốc không, 90000 giây thành 25:00:00);
 * `fromJSON` là hàm tĩnh (bản gốc gắn vào prototype nên `TimeOfDay.fromJSON` không tồn tại).
 */

export const SECONDS_IN_DAY = 86_400;
export type TimeUnit = 'hour' | 'minute' | 'second';

const mod = (n: number, m: number) => ((n % m) + m) % m;
const pad2 = (n: number) => String(n).padStart(2, '0');

export class TimeOfDay {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;

  constructor(hour = 0, minute = 0, second = 0) {
    this.hour = hour;
    this.minute = minute;
    this.second = second;
  }

  static of(hour = 0, minute = 0, second = 0): TimeOfDay {
    return new TimeOfDay(hour, minute, second);
  }

  toSecondOfDay(): number {
    return 3600 * this.hour + 60 * this.minute + this.second;
  }

  static fromSecondOfDay(s: number): TimeOfDay {
    const t = mod(Math.trunc(s), SECONDS_IN_DAY);
    return new TimeOfDay(Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60);
  }

  /** Như bản gốc: không đưa về trong ngày. */
  static fromSecondOfDayLikeOriginal(s: number): TimeOfDay {
    let b = s;
    const sec = b % 60;
    b = (b - sec) / 60;
    const min = b % 60;
    b = (b - min) / 60;
    return new TimeOfDay(b, min, sec);
  }

  compare(o: TimeOfDay): number {
    return this.toSecondOfDay() - o.toSecondOfDay();
  }
  equals(o: TimeOfDay) { return this.compare(o) === 0; }
  isBefore(o: TimeOfDay) { return this.compare(o) < 0; }
  isAfter(o: TimeOfDay) { return this.compare(o) > 0; }
  min(o: TimeOfDay) { return this.isBefore(o) ? this : o; }
  max(o: TimeOfDay) { return this.isBefore(o) ? o : this; }
  valueOf() { return this.toSecondOfDay(); }

  set(f: Partial<Record<TimeUnit, number>>): TimeOfDay {
    if (f.hour != null && !(f.hour >= 0 && f.hour <= 23)) throw new RangeError('giờ phải từ 0 tới 23');
    if (f.minute != null && !(f.minute >= 0 && f.minute <= 59)) throw new RangeError('phút phải từ 0 tới 59');
    if (f.second != null && !(f.second >= 0 && f.second <= 59)) throw new RangeError('giây phải từ 0 tới 59');
    return new TimeOfDay(f.hour ?? this.hour, f.minute ?? this.minute, f.second ?? this.second);
  }

  add(f: Partial<Record<TimeUnit, number>>): TimeOfDay {
    const d = 3600 * (f.hour ?? 0) + 60 * (f.minute ?? 0) + (f.second ?? 0);
    return TimeOfDay.fromSecondOfDay(this.toSecondOfDay() + d);
  }

  subtract(f: Partial<Record<TimeUnit, number>>): TimeOfDay {
    return this.add({ hour: -(f.hour ?? 0), minute: -(f.minute ?? 0), second: -(f.second ?? 0) });
  }

  /** Cách của bản gốc: đặt lên 1/1/2016 UTC, để Date tự tràn. Dùng để so trong test. */
  addViaDate(f: Partial<Record<TimeUnit, number>>): TimeOfDay {
    const d = new Date(Date.UTC(2016, 0, 1, this.hour, this.minute, this.second));
    if (f.hour) d.setUTCHours(d.getUTCHours() + f.hour);
    if (f.minute) d.setUTCMinutes(d.getUTCMinutes() + f.minute);
    if (f.second) d.setUTCSeconds(d.getUTCSeconds() + f.second);
    return new TimeOfDay(d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
  }

  floor(unit: TimeUnit): TimeOfDay {
    if (unit === 'hour') return this.set({ minute: 0, second: 0 });
    if (unit === 'minute') return this.set({ second: 0 });
    return this;
  }

  /** ceil(23:10, 'hour') = 00:00 (tràn sang ngày sau, vì không có ngày để tràn vào). */
  ceil(unit: TimeUnit): TimeOfDay {
    const f = this.floor(unit);
    return this.equals(f) ? f : f.add({ [unit]: 1 });
  }

  /** Số giây đi tới `o` theo chiều kim đồng hồ (qua nửa đêm nếu cần). */
  secondsUntil(o: TimeOfDay): number {
    return mod(o.toSecondOfDay() - this.toSecondOfDay(), SECONDS_IN_DAY);
  }

  toISOString(): string {
    return `${pad2(this.hour)}:${pad2(this.minute)}:${pad2(this.second)}`;
  }
  toString() { return this.toISOString(); }
  toJSON() { return this.toISOString(); }

  static fromISOString(s: string): TimeOfDay {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
    if (!m) throw new RangeError(`không đọc được giờ: ${s}`);
    return TimeOfDay.of(0).set({ hour: +m[1], minute: +m[2], second: m[3] ? +m[3] : 0 });
  }
  static fromJSON(s: string) { return TimeOfDay.fromISOString(s); }

  /** Giờ trong ngày của một thời điểm (ms) tại múi giờ IANA. */
  static fromInstant(epochMs: number, timeZone: string): TimeOfDay {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(epochMs));
    const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    return new TimeOfDay(get('hour'), get('minute'), get('second'));
  }
}

/** Khoảng giờ trong ngày, có thể vắt qua nửa đêm (22:00–02:00). Nửa mở [start, end). */
export function inTimeRange(t: TimeOfDay, start: TimeOfDay, end: TimeOfDay): boolean {
  if (start.equals(end)) return false;
  return start.secondsUntil(t) < start.secondsUntil(end);
}
