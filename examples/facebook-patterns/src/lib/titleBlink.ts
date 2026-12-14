/**
 * Viết lại ý tưởng của `DocumentTitle` + `ChatTitleBarBlinker` (facebook.com): tiêu đề tab nhấp nháy
 * "Lan đã gửi tin nhắn" khi có tin mới, và thôi nhấp nháy ở MỌI tab khi người dùng đã thấy.
 * - Tiêu đề có hai lớp: tiêu đề gốc (trang đặt) và tiêu đề tạm (badge "(3) ..."). Đặt tạm không làm
 *   mất tiêu đề gốc;
 * - nhấp nháy là một hàng đợi thông điệp: cứ 1,5 giây xen kẽ một thông điệp rồi tới tiêu đề thường;
 *   gỡ một thông điệp giữa chừng phải chỉnh lại con trỏ vòng quay;
 * - mỗi lần nhấp nháy gắn với thời điểm của tin. Tab nào đã "xác nhận" tới thời điểm T thì không nhấp
 *   nháy cho tin cũ hơn T. Mốc T được lưu vào trạng thái dùng chung giữa các tab (bản gốc: cookie
 *   presence, mỗi tab đọc lại sau 2 giây, kèm số phiên bản `ut` để chỉ nhận bản mới hơn).
 */

export interface TitleTarget {
  title: string;
}

export interface IntervalScheduler {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

export const realIntervals: IntervalScheduler = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

export interface BlinkHandle {
  readonly text: string;
  stop(): void;
}

export class TitleController {
  private base: string;
  private temp: string | null = null;
  private queue: { text: string }[] = [];
  private cursor = 0;
  private showingBlink = false;
  private timer: unknown = null;
  private badgeCount = 0;
  readonly periodMs: number;
  private readonly target: TitleTarget;
  private readonly scheduler: IntervalScheduler;

  constructor(target: TitleTarget, scheduler: IntervalScheduler = realIntervals, periodMs = 1500) {
    this.target = target;
    this.scheduler = scheduler;
    this.periodMs = periodMs;
    this.base = target.title;
  }

  get(): string {
    return this.base;
  }

  /** temporary = true: chỉ đổi lớp tạm, tiêu đề gốc giữ nguyên để quay về. */
  set(title: string, temporary = false) {
    this.target.title = title;
    if (temporary) this.temp = title;
    else {
      this.base = title;
      this.temp = null;
    }
  }

  badge(count: number) {
    this.badgeCount = count;
    this.set(count ? `(${count}) ${this.base}` : this.base, true);
  }

  /** Đổi tiêu đề gốc mà vẫn giữ số badge. */
  setKeepingBadge(title: string) {
    this.set(title);
    this.badge(this.badgeCount);
  }

  blink(text: string): BlinkHandle {
    const item = { text };
    this.queue.push(item);
    if (this.timer === null) this.timer = this.scheduler.setInterval(() => this.tick(), this.periodMs);
    return { text, stop: () => this.remove(item) };
  }

  get blinking(): string[] {
    return this.queue.map((q) => q.text);
  }

  private restore() {
    this.target.title = this.temp ?? this.base;
    this.showingBlink = false;
  }

  /** Một nhịp: hiện thông điệp kế tiếp, hoặc trả lại tiêu đề thường. Hết thông điệp thì dừng hẹn giờ. */
  tick() {
    if (this.queue.length === 0) {
      if (this.timer !== null) this.scheduler.clearInterval(this.timer);
      this.timer = null;
      this.restore();
      return;
    }
    if (this.showingBlink) {
      this.restore();
      return;
    }
    this.target.title = this.queue[this.cursor].text;
    this.showingBlink = true;
    this.cursor = (this.cursor + 1) % this.queue.length;
  }

  private remove(item: { text: string }) {
    const i = this.queue.indexOf(item);
    if (i < 0) return;
    this.queue.splice(i, 1);
    // con trỏ trỏ vào phần tử SAU cái vừa gỡ thì lùi lại một; trỏ vào cuối mảng thì quay về đầu
    if (this.cursor > i) this.cursor--;
    else if (this.cursor === i && this.cursor === this.queue.length) this.cursor = 0;
  }

  get cursorIndex() {
    return this.cursor;
  }
}

/** Trạng thái dùng chung giữa các tab, có số phiên bản `ut` (thời điểm ghi). */
export interface SharedRecord {
  ut: number;
  /** Mốc tin mới nhất đã được xác nhận là đã thấy (bản gốc gọi là `sb2`) */
  ack: number;
}

export interface SharedStore {
  read(): SharedRecord | null;
  write(r: SharedRecord): void;
}

export function memoryStore(): SharedStore & { record: SharedRecord | null } {
  const s = {
    record: null as SharedRecord | null,
    read: () => s.record,
    write: (r: SharedRecord) => {
      s.record = { ...r };
    },
  };
  return s;
}

/** Một tab. Gọi `poll()` định kỳ (bản gốc: 2 giây) để nhận mốc từ tab khác. */
export class TabBlinker {
  private ack = 0;
  private current = 0;
  private handle: BlinkHandle | null = null;
  private seenVersion = 0;
  private now: () => number;
  readonly titles: TitleController;
  private readonly store: SharedStore;

  constructor(titles: TitleController, store: SharedStore, now: () => number = Date.now) {
    this.titles = titles;
    this.store = store;
    this.now = now;
    this.poll();
  }

  get acknowledgedUntil() {
    return this.ack;
  }

  get isBlinking() {
    return this.handle !== null;
  }

  /** Có tin lúc `ts`. Không nhấp nháy nếu đang nhấp nháy, hoặc tin không mới hơn mốc đã xác nhận. */
  notify(text: string, ts: number): boolean {
    if (this.handle || this.ack >= ts) return false;
    this.current = ts;
    this.handle = this.titles.blink(text);
    return true;
  }

  private stopLocal(): boolean {
    if (!this.handle) return false;
    this.handle.stop();
    this.handle = null;
    return true;
  }

  /** Người dùng đã thấy (hoạt động trong tab, hoặc đọc cuộc trò chuyện tới `ts`). */
  acknowledge(ts = this.current) {
    if (ts < this.ack) return;
    this.ack = ts;
    this.stopLocal();
    this.publish();
  }

  private publish() {
    const prev = this.store.read();
    if (prev && prev.ack >= this.ack) return;
    const rec = { ut: Math.max(this.now(), (prev?.ut ?? 0) + 1), ack: this.ack };
    this.seenVersion = rec.ut;
    this.store.write(rec);
  }

  /** Đọc trạng thái chung; chỉ nhận bản có phiên bản mới hơn bản đã thấy. */
  poll(): boolean {
    const rec = this.store.read();
    if (!rec || rec.ut <= this.seenVersion) return false;
    this.seenVersion = rec.ut;
    if (rec.ack > this.ack) {
      this.ack = rec.ack;
      if (this.current <= this.ack) this.stopLocal();
      return true;
    }
    return false;
  }
}
