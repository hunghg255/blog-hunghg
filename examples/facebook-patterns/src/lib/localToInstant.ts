/**
 * Đổi "giờ trên đồng hồ" (giờ địa phương, không kèm múi) ra một thời điểm, và ngược lại,
 * dựa trên danh sách lần đổi giờ của múi giờ.
 *
 * - Một lần đổi giờ là { start, offset }: từ giây UTC `start`, giờ địa phương = UTC + offset.
 *   Danh sách xếp tăng dần và kết thúc bằng một mốc canh (start = Infinity).
 * - Thời điểm → giờ đồng hồ luôn có đúng một đáp án: tìm lần đổi cuối cùng có start ≤ t.
 * - Giờ đồng hồ → thời điểm có ba trường hợp:
 *     bình thường: đúng một lần đổi khớp;
 *     chỗ hở (đồng hồ nhảy tới, ví dụ 2:00 → 3:00): không lần đổi nào khớp;
 *     chỗ chồng (đồng hồ lùi lại, ví dụ 3:00 → 2:00): hai lần đổi liền nhau cùng khớp.
 * - Bản gốc chọn: chỗ hở → đúng thời điểm đổi giờ (2:30 thành 3:00), chỗ chồng → lần sớm hơn.
 *   Temporal ('compatible') cũng lấy lần sớm hơn ở chỗ chồng, nhưng ở chỗ hở thì đẩy tới
 *   đúng độ dài chỗ hở (2:30 thành 3:30). Hàm `wallToInstant` cho chọn cả bốn kiểu.
 * - Giờ đồng hồ biểu diễn bằng "giây như thể UTC": Date.UTC(năm, tháng, ngày, giờ, phút, giây) / 1000.
 *   Cộng giờ trên giá trị này là cộng trên mặt đồng hồ, nên có thể rơi vào chỗ hở.
 *
 * Ý tưởng từ Instant (getParallelUsingTransitions, getControllingTransitionsOfParallel) và
 * LocalDateTime của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface Transition {
  /** giây UTC bắt đầu áp dụng */
  start: number;
  /** giây cộng vào UTC để ra giờ địa phương */
  offset: number;
}

export type WallMatch =
  | { kind: 'normal'; transition: Transition }
  | { kind: 'gap'; before: Transition; after: Transition }
  | { kind: 'overlap'; earlier: Transition; later: Transition };

export type Disambiguation = 'compatible' | 'earlier' | 'later' | 'reject';

/** Lần đổi giờ đang có hiệu lực tại thời điểm `utc` (tìm nhị phân cận dưới lớn nhất). */
export function transitionAt(utc: number, list: Transition[]): Transition {
  let lo = 0;
  let hi = list.length - 1;
  if (!(list[0].start <= utc)) throw new RangeError('thời điểm trước lần đổi đầu tiên');
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid].start <= utc) lo = mid;
    else hi = mid - 1;
  }
  if (lo === list.length - 1) throw new RangeError('thời điểm sau mốc canh cuối');
  return list[lo];
}

export function instantToWall(utc: number, list: Transition[]): number {
  return utc + transitionAt(utc, list).offset;
}

/** Lần đổi i "khớp" với giờ đồng hồ W nếu W − offset_i rơi trong [start_i, start_{i+1}). */
function fits(wall: number, list: Transition[], i: number): boolean {
  const t = wall - list[i].offset;
  return list[i].start <= t && t < list[i + 1].start;
}

/** Phân loại một giờ đồng hồ: bình thường, chỗ hở hay chỗ chồng. */
export function matchWall(wall: number, list: Transition[]): WallMatch {
  for (let i = 0; i < list.length - 1; i++) {
    if (!fits(wall, list, i)) continue;
    if (i + 1 < list.length - 1 && fits(wall, list, i + 1)) {
      return { kind: 'overlap', earlier: list[i], later: list[i + 1] };
    }
    return { kind: 'normal', transition: list[i] };
  }
  // không lần nào khớp: tìm lần đổi bị "nhảy qua" (W − offset của nó vẫn trước start của nó)
  for (let i = 1; i < list.length - 1; i++) {
    if (wall - list[i].offset < list[i].start && wall - list[i - 1].offset >= list[i].start) {
      return { kind: 'gap', before: list[i - 1], after: list[i] };
    }
  }
  throw new RangeError('giờ đồng hồ nằm ngoài danh sách lần đổi');
}

/** Như bản gốc: chỗ hở trả đúng thời điểm đổi giờ, chỗ chồng lấy offset của lần đổi trước (thời điểm sớm hơn). */
export function wallToInstantLikeOriginal(wall: number, list: Transition[]): number {
  const m = matchWall(wall, list);
  if (m.kind === 'gap') return m.after.start;
  if (m.kind === 'overlap') return wall - m.earlier.offset;
  return wall - m.transition.offset;
}

/** Bốn kiểu chọn như Temporal. 'reject' ném lỗi ở cả chỗ hở lẫn chỗ chồng. */
export function wallToInstant(wall: number, list: Transition[], mode: Disambiguation = 'compatible'): number {
  const m = matchWall(wall, list);
  if (m.kind === 'normal') return wall - m.transition.offset;
  if (mode === 'reject') throw new RangeError(m.kind === 'gap' ? 'giờ này không tồn tại' : 'giờ này có hai lần');
  if (m.kind === 'overlap') return wall - (mode === 'later' ? m.later.offset : m.earlier.offset);
  // chỗ hở: dùng offset cũ thì ra thời điểm sau lần đổi (đẩy tới), offset mới thì ra trước lần đổi (lùi lại)
  if (mode === 'earlier') return wall - m.after.offset;
  return wall - m.before.offset; // 'compatible' và 'later'
}

// ---------- giờ đồng hồ dạng "giây như thể UTC" ----------

export function wallOf(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  return Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
}

export function formatWall(wall: number): string {
  return new Date(wall * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

export function formatUtc(utc: number): string {
  return new Date(utc * 1000).toISOString().slice(0, 19).replace('T', ' ') + 'Z';
}

export function formatOffset(sec: number): string {
  const sign = sec < 0 ? '−' : '+';
  const a = Math.abs(sec);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Cộng trên mặt đồng hồ (như LocalDateTime.add): tháng/năm kẹp về cuối tháng, giờ/phút cộng thẳng. */
export function addWall(wall: number, p: { year?: number; month?: number; day?: number; hour?: number; minute?: number }): number {
  const d = new Date(wall * 1000);
  if (p.month || p.year) {
    const target = d.getUTCMonth() + (p.month ?? 0) + (p.year ?? 0) * 12;
    d.setUTCMonth(target);
    // tháng tràn (31/1 + 1 tháng thành 3/3) thì lùi về ngày cuối của tháng đích
    if (d.getUTCMonth() !== ((target % 12) + 12) % 12) d.setUTCDate(0);
  }
  if (p.day) d.setUTCDate(d.getUTCDate() + p.day);
  if (p.hour) d.setUTCHours(d.getUTCHours() + p.hour);
  if (p.minute) d.setUTCMinutes(d.getUTCMinutes() + p.minute);
  return d.getTime() / 1000;
}

// ---------- lấy danh sách lần đổi giờ thật từ Intl ----------

function offsetFromIntl(fmt: Intl.DateTimeFormat, utc: number): number {
  const parts = fmt.formatToParts(new Date(utc * 1000));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const h = get('hour') % 24; // một số môi trường in 24 cho nửa đêm
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second')) / 1000;
  return wall - utc;
}

/** Quét [from, to) theo bước `step` giây, thấy offset khác thì tìm nhị phân tới đúng giây đổi. */
export function transitionsFromIntl(timeZone: string, from: number, to: number, step = 6 * 3600): Transition[] {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const out: Transition[] = [{ start: -Infinity, offset: offsetFromIntl(fmt, from) }];
  let prev = out[0].offset;
  for (let t = from; t < to; t += step) {
    const next = Math.min(t + step, to);
    const o = offsetFromIntl(fmt, next);
    if (o === prev) continue;
    let lo = t;
    let hi = next; // offset(lo) = prev, offset(hi) = o
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (offsetFromIntl(fmt, mid) === prev) lo = mid;
      else hi = mid;
    }
    out.push({ start: hi, offset: o });
    prev = o;
  }
  out.push({ start: Infinity, offset: NaN });
  return out;
}
