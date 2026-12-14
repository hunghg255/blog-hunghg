/**
 * Quản lý thông báo desktop đang hiện theo `tag`: bản viết lại ý tưởng của
 * MessengerDesktopNotifications (Facebook). Viết lại từ đầu.
 * Có một "trung tâm thông báo" giả để test: thông báo mới cùng tag thay thông báo cũ, và có thể bắn
 * sự kiện close cho thông báo cũ như đặc tả mô tả (tuỳ trình duyệt).
 */

export interface NoteLike {
  readonly title: string;
  readonly tag: string;
  onclick: (() => void) | null;
  onclose: (() => void) | null;
  close(): void;
}

export interface NoteOptions {
  title: string;
  body?: string;
  tag: string;
  silent?: boolean;
  /** Bao lâu thì tự đóng. Bản gốc: 5000 ms. */
  closeTime?: number;
  /** Giữ đến khi người dùng tự đóng, không hẹn giờ. */
  requireInteraction?: boolean;
  onClick?: () => void;
  onShow?: () => void;
}

export interface Timers {
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
}

/**
 * Trung tâm thông báo giả: giữ danh sách đang hiện, thay theo tag. Sự kiện close tới sau, như trình
 * duyệt bắn sự kiện ở một task riêng; gọi `flush()` để giao các sự kiện đang chờ.
 */
export class FakeNotificationCenter {
  readonly visible: FakeNote[] = [];
  /** Có bắn close cho thông báo bị thay không. */
  closeOnReplace: boolean;
  private queue: FakeNote[] = [];

  constructor(closeOnReplace = true) {
    this.closeOnReplace = closeOnReplace;
  }

  show(title: string, tag: string): FakeNote {
    const n = new FakeNote(this, title, tag);
    const i = this.visible.findIndex((v) => v.tag === tag);
    if (i >= 0) {
      const old = this.visible[i];
      this.visible.splice(i, 1, n);
      old.gone = true;
      if (this.closeOnReplace) this.queue.push(old);
    } else {
      this.visible.push(n);
    }
    return n;
  }

  /** Người dùng bấm vào thông báo đang hiện. */
  click(tag: string): void {
    this.visible.find((v) => v.tag === tag)?.onclick?.();
  }

  /** @internal */
  queueClose(n: FakeNote): void {
    this.queue.push(n);
  }

  /** Giao các sự kiện close đang chờ. */
  flush(): void {
    const q = this.queue;
    this.queue = [];
    for (const n of q) n.onclose?.();
  }
}

export class FakeNote implements NoteLike {
  onclick: (() => void) | null = null;
  onclose: (() => void) | null = null;
  gone = false;
  readonly title: string;
  readonly tag: string;
  private readonly center: FakeNotificationCenter;

  constructor(center: FakeNotificationCenter, title: string, tag: string) {
    this.center = center;
    this.title = title;
    this.tag = tag;
  }

  close(): void {
    if (this.gone) return;
    this.gone = true;
    const i = this.center.visible.indexOf(this);
    if (i >= 0) this.center.visible.splice(i, 1);
    this.center.queueClose(this);
  }
}

export type Create = (o: NoteOptions) => NoteLike;

/* ---------------- Mô phỏng bản gốc ---------------- */

/**
 * Bảng tag → thông báo; `onclose` xoá theo tag mà không kiểm đúng thông báo; một biến hẹn giờ chung
 * bị ghi đè; hẹn giờ tự đóng không bị huỷ khi thông báo đã đóng.
 */
export class LegacyNotifier {
  readonly byTag = new Map<string, NoteLike>();
  closeTimer: unknown = null;
  private readonly create: Create;
  private readonly timers: Timers;

  constructor(create: Create, timers: Timers) {
    this.create = create;
    this.timers = timers;
  }

  show(o: NoteOptions): NoteLike {
    const n = this.create(o);
    this.byTag.set(o.tag, n);
    o.onShow?.();
    n.onclick = () => o.onClick!();
    n.onclose = () => {
      this.byTag.delete(o.tag);
    };
    this.closeTimer = this.timers.setTimer(() => n.close(), o.closeTime || 5000);
    return n;
  }

  remove(tag: string): void {
    this.byTag.get(tag)?.close();
  }

  closeAll(): void {
    this.byTag.forEach((n) => n.close());
  }
}

/* ---------------- Bản viết lại ---------------- */

interface Entry {
  note: NoteLike;
  timer: unknown;
}

export class Notifier {
  private readonly byTag = new Map<string, Entry>();
  private readonly create: Create;
  private readonly timers: Timers;

  constructor(create: Create, timers: Timers) {
    this.create = create;
    this.timers = timers;
  }

  show(o: NoteOptions): NoteLike | null {
    let note: NoteLike;
    try {
      note = this.create(o);
    } catch {
      // Ví dụ Chrome trên Android không cho `new Notification()` ở trang thường.
      return null;
    }
    const old = this.byTag.get(o.tag);
    if (old) this.timers.clearTimer(old.timer);
    const entry: Entry = { note, timer: null };
    this.byTag.set(o.tag, entry);
    note.onclick = () => o.onClick?.();
    note.onclose = () => {
      if (this.byTag.get(o.tag) === entry) {
        this.timers.clearTimer(entry.timer);
        this.byTag.delete(o.tag);
      }
    };
    if (!o.requireInteraction) entry.timer = this.timers.setTimer(() => note.close(), o.closeTime ?? 5000);
    o.onShow?.();
    return note;
  }

  remove(tag: string): boolean {
    const e = this.byTag.get(tag);
    if (!e) return false;
    e.note.close();
    return true;
  }

  closeAll(): void {
    for (const e of [...this.byTag.values()]) e.note.close();
  }

  tags(): string[] {
    return [...this.byTag.keys()];
  }
}

/** Đồng hồ giả: `advance(ms)` chạy các hẹn giờ tới hạn theo thứ tự. */
export function fakeTimers(): Timers & { advance(ms: number): void; now(): number; pending(): number } {
  let t = 0;
  let seq = 0;
  const jobs = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    pending: () => jobs.size,
    setTimer(fn, ms) {
      const id = ++seq;
      jobs.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer(id) {
      jobs.delete(id as number);
    },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | null = null;
        for (const e of jobs) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
        if (!next) break;
        jobs.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
  };
}

/** Tạo thông báo thật trong trình duyệt (dùng ngoài demo). */
export const browserCreate: Create = (o) =>
  new Notification(o.title, { body: o.body, tag: o.tag, silent: o.silent, requireInteraction: o.requireInteraction }) as unknown as NoteLike;
