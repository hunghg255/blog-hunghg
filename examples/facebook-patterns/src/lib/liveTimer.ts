/**
 * Nhãn thời gian tương đối ("5 phút trước") tự cập nhật, mỗi nhãn tự báo khi nào nó sẽ đổi chữ.
 *
 * - `renderRelativeTime(now, then, opts)` trả `{ text, next }`: `text` là chữ cần hiện, `next`
 *   là số giây tới lần chữ đổi tiếp theo, hoặc -1 nếu nhãn này không cần cập nhật nữa.
 *   + dưới 1 phút: "vài giây trước" (đổi khi tròn phút), bản ngắn "Vừa xong" và bản gọn "1 phút"
 *     thì báo lại theo nhịp 20 giây;
 *   + dưới 1 giờ: "N phút trước", đổi khi tròn phút;
 *   + dưới 11 giờ: "N giờ trước", đổi khi tròn giờ;
 *   + từ 11 tới 24 giờ: vẫn ra chữ nhưng `next` là -1, nhãn đứng yên;
 *   + quá 1 ngày: chữ rỗng, giữ nguyên chữ server đã in, trừ khi `full` bật (dùng cho aria-label).
 * - `LiveTimer` giữ danh sách nhãn, chạy một hẹn giờ duy nhất. Mỗi vòng lấy `next` nhỏ nhất của
 *   mọi nhãn, rồi hẹn vòng sau sau `max(minDelayMs, next * 1000)`. Mặc định `minDelayMs` là 60 giây
 *   như bản gốc, nên nhịp 20 giây ở trên thực ra không bao giờ được dùng. Chỉ ghi chữ khi chữ đổi.
 *   Khi mọi nhãn đều trả -1, vòng lặp dừng hẳn cho tới khi có nhãn mới.
 *
 * Hai chỗ chỉnh so với bản gốc, bật/tắt được:
 * - `pruneDetached` (mặc định true): bỏ nhãn đã rời trang. Bản gốc không bao giờ dọn mảng nhãn.
 * - `minDelayMs`: hạ xuống 20000 để nhịp 20 giây có tác dụng.
 *
 * Ý tưởng từ LiveTimer của Facebook. Đây là bản viết lại, chữ tiếng Việt lấy theo bản dịch gốc.
 */

export interface RenderOptions {
  /** data-shorten: "Vừa xong", "5 phút". */
  short?: boolean;
  /** data-minimize: "1 phút", "5 phút", "3 tuần" (không có "trước"). */
  minimal?: boolean;
  /** Bỏ ngưỡng 1 ngày, luôn ra chữ đầy đủ. */
  full?: boolean;
}

export interface Rendered {
  text: string;
  /** Số giây tới lần chữ đổi, -1 nếu không cần hẹn nữa. */
  next: number;
}

const MIN = 60;
const HOUR = 3600;
const DAY = 86400;

export function renderRelativeTime(nowSec: number, thenSec: number, opts: RenderOptions = {}): Rendered {
  const { short = false, minimal = false, full = false } = opts;
  const out: Rendered = { text: '', next: -1 };
  const age = nowSec - thenSec;
  if (age > DAY && !full) return out;

  const minutes = Math.floor(age / MIN);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);
  const years = Math.floor(days / 365);

  if (minutes < 1) {
    if (minimal) return { text: '1 phút', next: 20 - (age % 20) };
    if (short) return { text: 'Vừa xong', next: 20 - (age % 20) };
    return { text: 'vài giây trước', next: MIN - (age % MIN) };
  }
  if (hours < 1) {
    out.next = MIN - (age % MIN);
    if (minimal || short) out.text = `${minutes} phút`;
    else out.text = minutes === 1 ? 'khoảng một phút trước' : `${minutes} phút trước`;
    return out;
  }
  // Từ giờ thứ 11 trở đi không hẹn nữa: nhãn đứng yên ở "11 giờ", "12 giờ"...
  if (hours < 11) out.next = HOUR - (age % HOUR);
  if (hours < 24) {
    if (minimal || short) out.text = `${hours} giờ`;
    else out.text = hours === 1 ? 'khoảng một giờ trước' : `${hours} giờ trước`;
    return out;
  }
  if (days < 7) {
    out.text = minimal ? `${days} ngày` : days === 1 ? 'một ngày trước' : `${days} ngày trước`;
    return out;
  }
  if (days < 365) {
    out.text = minimal ? `${weeks} tuần` : `${weeks} tuần trước`;
    return out;
  }
  out.text = minimal ? `${years} năm` : `${years} năm trước`;
  return out;
}

export interface TimerLabel {
  /** Thời điểm gốc, giây Unix (data-utime). */
  utime: number;
  short?: boolean;
  minimal?: boolean;
  /** Chữ đang hiện. */
  getText(): string;
  setText(text: string): void;
  setLabel?(text: string): void;
  /** false nếu nhãn đã rời trang. */
  isAlive?(): boolean;
}

export interface LiveTimerOptions {
  /** Giờ server, mili giây. Mặc định Date.now. */
  now?: () => number;
  minDelayMs?: number;
  pruneDetached?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  onLoop?: (info: { checked: number; written: number; nextDelayMs: number | null }) => void;
}

export class LiveTimer {
  private labels: TimerLabel[] = [];
  private timer: unknown = null;
  private now: () => number;
  private minDelayMs: number;
  private pruneDetached: boolean;
  private setTimer: (fn: () => void, ms: number) => unknown;
  private clearTimer: (id: unknown) => void;
  private onLoop?: LiveTimerOptions['onLoop'];
  /** Số lần đã ghi chữ vào nhãn, để demo đếm. */
  writes = 0;

  constructor(options: LiveTimerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.minDelayMs = options.minDelayMs ?? 60_000;
    this.pruneDetached = options.pruneDetached ?? true;
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
    this.onLoop = options.onLoop;
  }

  get size() {
    return this.labels.length;
  }

  get running() {
    return this.timer !== null;
  }

  /** Thêm nhãn và chạy một vòng ngay (như addTimeStamps). */
  add(...labels: TimerLabel[]) {
    this.labels.push(...labels);
    this.start(0);
  }

  remove(label: TimerLabel) {
    const i = this.labels.indexOf(label);
    if (i > -1) this.labels.splice(i, 1);
  }

  stop() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  start(delayMs: number) {
    this.stop();
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.tick();
    }, delayMs);
  }

  /** Một vòng: cập nhật mọi nhãn, hẹn vòng sau theo `next` nhỏ nhất. */
  tick() {
    if (this.pruneDetached) this.labels = this.labels.filter((l) => l.isAlive?.() !== false);
    const nowSec = Math.floor(this.now() / 1000);
    let next = -1;
    let written = 0;
    for (const label of this.labels) {
      const r = renderRelativeTime(nowSec, label.utime, label);
      if (r.text && label.getText() !== r.text) {
        label.setText(r.text);
        written++;
      }
      const aria = renderRelativeTime(nowSec, label.utime, { full: true });
      if (aria.text) label.setLabel?.(aria.text);
      if (r.next !== -1 && (next === -1 || r.next < next)) next = r.next;
    }
    this.writes += written;
    let nextDelayMs: number | null = null;
    if (next !== -1) {
      nextDelayMs = Math.max(this.minDelayMs, next * 1000);
      this.start(nextDelayMs);
    }
    this.onLoop?.({ checked: this.labels.length, written, nextDelayMs });
  }
}
