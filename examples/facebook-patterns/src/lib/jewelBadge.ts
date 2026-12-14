/**
 * Con số đỏ trên biểu tượng thông báo (jewel): ghi lịch sử số đếm để biết người dùng đã thấy số nào
 * lúc bấm, giữ mốc bấm đầu tiên kể cả khi JS chưa tải xong, và nhận số đếm tới trước khi component
 * kịp dựng.
 *
 * - `CountHistory` ghi mỗi lần số đổi kèm thời điểm (tối đa 1000 bản ghi mỗi biểu tượng), và
 *   `countAt(name, t)` trả số đang hiện ở thời điểm `t`. Log lượt bấm dùng số này thay vì số hiện
 *   tại, vì số có thể đã đổi giữa lúc bấm và lúc code xử lý chạy.
 * - `FirstClickStore` giữ mốc bấm đầu tiên theo phần tử, chỉ ghi một lần. Một trình nghe bấm chạy rất
 *   sớm ghi mốc, component tải sau đọc lại.
 * - `normalizeEventTimestamp` đổi mốc sự kiện kiểu epoch (trình duyệt cũ) về mốc tính từ lúc điều
 *   hướng, cùng hệ với `performance.now()`.
 * - `BadgeSideLoader`: số đếm tới trước khi component dựng thì cập nhật thẳng phần tử huy hiệu và
 *   cất lại; component dựng xong thì lấy phần cất. Dựng rồi thì chuyển thẳng cho component.
 * - `JewelModel`: số âm thành 0, `NaN` vẫn tính là "có mới", mở ra thì đánh dấu đã xem và báo cho các
 *   tab khác về 0, tải phần nội dung một lần duy nhất.
 *
 * Ý tưởng từ JewelBase, JewelBadgeCountRecorder, firstClickTimestamp, JewelCountSideLoader và
 * normalizedEventTimestamp của Facebook. Đây là bản viết lại.
 */

export interface CountEntry {
  t: number;
  count: number;
}

export interface CountHistoryOptions {
  limit?: number;
  now?: () => number;
}

export class CountHistory {
  private entries = new Map<string, CountEntry[]>();
  private limit: number;
  private now: () => number;

  constructor(options: CountHistoryOptions = {}) {
    this.limit = options.limit ?? 1000;
    this.now = options.now ?? (() => performance.now());
  }

  record(name: string, count: number, t = this.now()) {
    const list = this.entries.get(name) ?? [];
    list.push({ t, count });
    if (list.length > this.limit) list.shift();
    this.entries.set(name, list);
  }

  /**
   * Số đang hiện ở thời điểm `t`: bản ghi cuối cùng có mốc <= t. Trước bản ghi đầu tiên thì trả số
   * của bản ghi đầu (thường là số ban đầu, ghi lúc dựng). Bản gốc dùng so sánh chặt nên `t` trùng
   * đúng một mốc thì không tìm thấy gì.
   */
  countAt(name: string, t: number): number | undefined {
    const list = this.entries.get(name);
    if (!list || list.length === 0) return undefined;
    let found = list[0];
    for (const e of list) {
      if (e.t <= t) found = e;
      else break;
    }
    return found.count;
  }

  size(name: string) {
    return this.entries.get(name)?.length ?? 0;
  }
}

export class FirstClickStore<K extends object = object> {
  private map = new WeakMap<K, number>();

  setIfFirst(el: K, t: number) {
    if (!this.map.has(el)) this.map.set(el, t);
  }

  get(el: K): number | undefined {
    return this.map.get(el);
  }
}

export function normalizeEventTimestamp(
  ts: number | null | undefined,
  env: { navigationStart?: number; now?: () => number } = {},
): number | null {
  if (ts != null) {
    const nav = env.navigationStart;
    return nav && ts > nav ? ts - nav : ts;
  }
  return env.now ? env.now() : null;
}

export interface BadgeShell {
  setCount(count: number): void;
  setHasNew(on: boolean): void;
}

export interface BadgeConsumer {
  name: string;
  updateCountAndArgs(args: Record<string, unknown>, count: number): void;
}

export class BadgeSideLoader {
  private shells = new Map<string, BadgeShell>();
  private live = new Map<string, BadgeConsumer>();
  private overwrites = new Map<string, { count: number; args: Record<string, unknown> }>();

  queueShell(name: string, shell: BadgeShell) {
    this.shells.set(name, shell);
  }

  /** Số đếm từ server, có thể tới trước khi component kịp dựng. */
  push(name: string, count: number, args: Record<string, unknown> = {}) {
    const consumer = this.live.get(name);
    if (consumer) return consumer.updateCountAndArgs(args, count);
    const shell = this.shells.get(name);
    if (!shell) throw new Error('Chưa có phần tử huy hiệu cho ' + name);
    this.overwrites.set(name, { count, args });
    shell.setHasNew(!!count);
    shell.setCount(count);
  }

  /** Component gọi khi dựng: lấy phần đã cất, hoặc đăng ký để lần sau nhận thẳng. */
  claim(consumer: BadgeConsumer) {
    const o = this.overwrites.get(consumer.name);
    if (o) return o;
    this.live.set(consumer.name, consumer);
    return null;
  }
}

export interface JewelModelOptions {
  name: string;
  initialCount?: number;
  history?: CountHistory;
  /** Báo các tab khác (BroadcastChannel, storage event...). */
  broadcast?: (msg: { jewel: string; count: number }) => void;
  /** Tải phần nội dung của menu thả xuống. */
  loadFlyout?: () => Promise<void>;
}

export function normalizeCount(n: number) {
  return typeof n === 'number' && n < 0 ? 0 : n;
}

export function hasNewFor(n: number) {
  return Number.isNaN(n) || n > 0;
}

export class JewelModel {
  readonly name: string;
  readonly initialCount: number;
  count: number;
  hasNew: boolean;
  open = false;
  clickCount = 0;
  private history?: CountHistory;
  private broadcast?: (msg: { jewel: string; count: number }) => void;
  private loadFlyout?: () => Promise<void>;
  private loading: Promise<void> | null = null;

  constructor(options: JewelModelOptions) {
    this.name = options.name;
    this.initialCount = options.initialCount ?? 0;
    this.count = this.initialCount;
    this.hasNew = hasNewFor(this.count);
    this.history = options.history;
    this.broadcast = options.broadcast;
    this.loadFlyout = options.loadFlyout;
    this.history?.record(this.name, this.initialCount);
  }

  /** Số mới từ server, từ tab khác hoặc từ chính lần đánh dấu đã xem. */
  update(count: number) {
    this.count = normalizeCount(count);
    this.hasNew = hasNewFor(this.count);
    this.history?.record(this.name, this.count);
  }

  /** Về 0 ở tab này và báo các tab khác; tab khác chỉ gọi update(0), không báo lại. */
  markSeen() {
    this.update(0);
    this.broadcast?.({ jewel: this.name, count: 0 });
  }

  /** Mở menu: ghi lượt bấm với số đã thấy lúc bấm, đánh dấu đã xem, tải nội dung một lần. */
  toggleOpen(clickT: number) {
    this.open = !this.open;
    if (!this.open) {
      // Số mới tới trong lúc menu mở thì người dùng đã thấy nội dung: đóng cũng đánh dấu đã xem.
      if (this.hasNew) this.markSeen();
      return { seenCount: undefined, load: Promise.resolve() };
    }
    this.clickCount++;
    const seenCount = this.history?.countAt(this.name, clickT) ?? this.count;
    if (this.hasNew) this.markSeen();
    return { seenCount, load: this.ensureLoaded() };
  }

  ensureLoaded() {
    if (!this.loadFlyout) return Promise.resolve();
    if (!this.loading) this.loading = this.loadFlyout();
    return this.loading;
  }
}
