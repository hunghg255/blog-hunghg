/**
 * Viết lại ý tưởng của `DayPartingUtils` (trình quản lý quảng cáo của Facebook): lịch chạy theo giờ
 * trong tuần lưu thành danh sách `{ start_minute, end_minute, days }` (phút tính từ 0 giờ, ngày 0–6).
 * normalizeDayparts làm hai việc:
 * 1. tách về từng ngày, sắp xếp, gộp các khoảng chồng hoặc chạm nhau (start <= end trước đó);
 * 2. gom ngày (mergeDays): lấy khoảng chưa dùng ở ngày nhỏ nhất, rồi đi qua các ngày sau, ngày nào có
 *    khoảng y hệt ĐANG ĐỨNG ĐẦU hàng chờ của ngày đó thì gom vào.
 * Bước 2 không phải lúc nào cũng gom tối đa: nếu ngày sau có thêm một khoảng sớm hơn, khoảng giống hệt
 * nằm ở vị trí khác nên không được gom. `groupByInterval` là cách gom tối đa (theo khoá start-end).
 * Khác bản gốc: hàm thuần, không đổi mảng đầu vào; tên trường camelCase; có thêm chuyển qua lại với lưới
 * 7×24 để demo.
 */

export interface Daypart {
  startMinute: number;
  endMinute: number;
  days: number[];
}

export interface Interval {
  startMinute: number;
  endMinute: number;
}

export const DAYS_IN_WEEK = 7;
export const MINUTES_IN_DAY = 24 * 60;

/** Bước 1: mỗi ngày một danh sách khoảng đã sắp xếp và gộp. */
export function mergePerDay(parts: Daypart[]): Interval[][] {
  const byDay: Interval[][] = Array.from({ length: DAYS_IN_WEEK }, () => []);
  for (const p of parts) {
    for (const d of p.days ?? []) byDay[d].push({ startMinute: p.startMinute, endMinute: p.endMinute });
  }
  return byDay.map((list) => {
    list.sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
    const out: Interval[] = [];
    for (const iv of list) {
      const cur = out[out.length - 1];
      if (cur && iv.startMinute <= cur.endMinute) cur.endMinute = Math.max(cur.endMinute, iv.endMinute);
      else out.push({ ...iv });
    }
    return out;
  });
}

/** Bước 2 như bản gốc: chỉ so với khoảng đang đứng đầu hàng chờ của từng ngày sau. */
export function mergeDaysLikeOriginal(perDay: Interval[][]): Daypart[] {
  if (perDay.length !== DAYS_IN_WEEK) throw new Error('cần đúng 7 ngày');
  const ptr = new Array<number>(DAYS_IN_WEEK).fill(0);
  const out: Daypart[] = [];
  for (;;) {
    let h = 0;
    let f: Interval | null = null;
    while (h < DAYS_IN_WEEK) {
      if (ptr[h] < perDay[h].length) {
        f = perDay[h][ptr[h]];
        ptr[h]++;
        break;
      }
      h++;
    }
    if (!f) break;
    const days = [h];
    // bản gốc bắt đầu quét lại từ chính ngày h (con trỏ của h đã tăng)
    for (; h < DAYS_IN_WEEK; h++) {
      if (ptr[h] < perDay[h].length) {
        const g = perDay[h][ptr[h]];
        if (g.startMinute === f.startMinute && g.endMinute === f.endMinute) {
          days.push(h);
          ptr[h]++;
        }
      }
    }
    out.push({ startMinute: f.startMinute, endMinute: f.endMinute, days });
  }
  return out;
}

/** Gom tối đa: mọi ngày có cùng khoảng vào một mục, theo thứ tự giờ bắt đầu. */
export function groupByInterval(perDay: Interval[][]): Daypart[] {
  const map = new Map<string, Daypart>();
  perDay.forEach((list, day) => {
    for (const iv of list) {
      const k = `${iv.startMinute}-${iv.endMinute}`;
      const e = map.get(k);
      if (e) e.days.push(day);
      else map.set(k, { startMinute: iv.startMinute, endMinute: iv.endMinute, days: [day] });
    }
  });
  return [...map.values()].sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute || a.days[0] - b.days[0]);
}

export function normalizeDayparts(parts: Daypart[], mode: 'original' | 'maximal' = 'original'): Daypart[] {
  if (!parts.length) return [];
  const perDay = mergePerDay(parts);
  return mode === 'original' ? mergeDaysLikeOriginal(perDay) : groupByInterval(perDay);
}

/** Lưới 7×24 (true = chạy giờ đó) thành danh sách khoảng theo giờ, mỗi giờ một mục chưa gộp. */
export function gridToRawDayparts(grid: boolean[][]): Daypart[] {
  const out: Daypart[] = [];
  grid.forEach((hours, day) =>
    hours.forEach((on, h) => {
      if (on) out.push({ startMinute: h * 60, endMinute: (h + 1) * 60, days: [day] });
    }),
  );
  return out;
}

/** Ngược lại: lịch thành lưới 7×24, giờ nào có phút nào nằm trong khoảng thì bật. */
export function daypartsToGrid(parts: Daypart[]): boolean[][] {
  const grid = Array.from({ length: DAYS_IN_WEEK }, () => new Array<boolean>(24).fill(false));
  for (const p of parts) {
    for (const d of p.days) {
      for (let h = 0; h < 24; h++) {
        if (h * 60 < p.endMinute && (h + 1) * 60 > p.startMinute) grid[d][h] = true;
      }
    }
  }
  return grid;
}

/** Lịch có đang chạy ở (ngày, phút) không; khoảng là nửa mở [start, end). */
export function isActiveAt(parts: Daypart[], day: number, minute: number): boolean {
  return parts.some((p) => p.days.includes(day) && minute >= p.startMinute && minute < p.endMinute);
}

const pad2 = (n: number) => String(n).padStart(2, '0');
export const formatMinute = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
