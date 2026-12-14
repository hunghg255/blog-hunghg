/**
 * Đo độ trễ của một sự kiện người dùng theo ba đoạn:
 * - chờ luồng chính: từ lúc trình duyệt ghi nhận sự kiện (`event.timeStamp`) tới lúc handler đầu tiên chạy;
 * - chạy handler: cộng dồn thời gian của mọi handler bọc cùng một sự kiện (khi sự kiện nổi bọt qua nhiều nút);
 * - chờ khung hình: từ lúc handler cuối xong tới khi `requestAnimationFrame` gọi lại, rồi thêm một
 *   nhịp nữa (rAF hoặc setTimeout 0, cái nào tới trước) để ước lượng lúc khung hình đã vẽ xong.
 * Có lấy mẫu theo trọng số: trọng số w nghĩa là giữ 1/w số sự kiện, và bản ghi mang theo w để cộng lại.
 * Ý tưởng từ EventProfilerImpl và EventProfilerSampler của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface ProfiledEvent {
  type: string;
  /** Mốc thời gian trình duyệt gắn cho sự kiện, cùng gốc với `now()`. */
  timeStamp?: number;
}

export interface EventReport {
  type: string;
  weight: number;
  eventStart: number;
  mainThreadWait: number;
  handlersRuntime: number;
  handlerCount: number;
  frameWait: number;
  afterFrameWait: number;
  /** Đo trọn từ timeStamp tới lúc ước lượng đã vẽ xong. */
  total: number;
  /** Sự kiện đầu tiên bắt đầu sau khi sự kiện được đo trước đó đã xong (không chồng lên nhau). */
  firstInFrame: boolean;
  target?: string;
}

export interface EventProfilerOptions {
  now: () => number;
  raf: (cb: () => void) => void;
  timeout: (cb: () => void, ms: number) => void;
  /** Trọng số theo loại sự kiện; loại không có trong bảng thì không đo. */
  weights: Record<string, number>;
  /** Số ngẫu nhiên trong [0, 1), thay được trong test. */
  random?: () => number;
  /** Chỉ những loại này mới tính "đầu tiên trong khung hình". */
  frameTypes?: Iterable<string>;
  onReport: (r: EventReport) => void;
  describeTarget?: (ev: ProfiledEvent) => string | undefined;
}

/** Trả về w nếu giữ mẫu này, 0 nếu bỏ. w < 1 được nâng lên 1. */
export function sampleWeight(w: number, random: () => number): number {
  if (w <= 0) return 0;
  const k = Math.round(Math.max(1, w));
  return random() * k < 1 ? k : 0;
}

interface Record_ {
  report: EventReport;
  lastEnd: number;
  scheduled: boolean;
}

export interface EventProfiler {
  /** Bọc một handler. Mọi handler bọc cùng một đối tượng sự kiện được gom vào một bản ghi. */
  wrap<E extends ProfiledEvent, R>(handler: (ev: E) => R): (ev: E) => R;
  /** Số sự kiện đang chờ báo cáo. */
  inFlight(): number;
}

export function createEventProfiler(opts: EventProfilerOptions): EventProfiler {
  const random = opts.random ?? Math.random;
  const frameTypes = new Set(opts.frameTypes ?? ['click', 'keydown', 'wheel', 'scroll']);
  const records = new WeakMap<object, Record_>();
  const decided = new WeakMap<object, number>();
  let open = 0;
  let frameBusy = false;
  let lastDoneAt = -Infinity;

  const weightOf = (ev: ProfiledEvent) => {
    let w = decided.get(ev);
    if (w === undefined) {
      w = ev.type in opts.weights ? sampleWeight(opts.weights[ev.type], random) : 0;
      decided.set(ev, w);
    }
    return w;
  };

  const schedule = (ev: ProfiledEvent, rec: Record_) => {
    rec.scheduled = true;
    opts.raf(() => {
      const frameAt = opts.now();
      rec.report.frameWait = Math.max(0, frameAt - rec.lastEnd);
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const t = opts.now();
        const r = rec.report;
        r.afterFrameWait = t - frameAt;
        r.total = t - r.eventStart;
        if (r.firstInFrame) {
          frameBusy = false;
          lastDoneAt = t;
        }
        records.delete(ev);
        open--;
        opts.onReport(r);
      };
      opts.raf(finish);
      opts.timeout(finish, 0);
    });
  };

  return {
    wrap(handler) {
      return (ev) => {
        const w = weightOf(ev);
        if (!w) return handler(ev);
        const start = opts.now();
        let rec = records.get(ev);
        if (!rec) {
          const ts = ev.timeStamp;
          const eventStart = ts != null && ts <= start ? ts : start;
          let firstInFrame = false;
          if (frameTypes.has(ev.type) && !frameBusy && lastDoneAt < eventStart) {
            frameBusy = true;
            firstInFrame = true;
          }
          rec = {
            report: {
              type: ev.type,
              weight: w,
              eventStart,
              mainThreadWait: Math.max(0, start - eventStart),
              handlersRuntime: 0,
              handlerCount: 0,
              frameWait: 0,
              afterFrameWait: 0,
              total: 0,
              firstInFrame,
              target: opts.describeTarget?.(ev),
            },
            lastEnd: start,
            scheduled: false,
          };
          records.set(ev, rec);
          open++;
        }
        try {
          return handler(ev);
        } finally {
          const end = opts.now();
          rec.report.handlersRuntime += end - start;
          rec.report.handlerCount++;
          rec.lastEnd = end;
          if (!rec.scheduled) schedule(ev, rec);
        }
      };
    },
    inFlight: () => open,
  };
}

/**
 * Xem `event.timeStamp` có cùng gốc với `performance.now()` không. Trình duyệt cũ dùng mốc epoch
 * (số rất lớn), trình duyệt mới dùng mốc đầu trang. Mẹo: tạo một sự kiện thử, nếu timeStamp của nó
 * không vượt quá `performance.now()` thì hai đồng hồ cùng gốc.
 */
export function sameClockAsPerformance(probeTimeStamp: number, perfNow: number): boolean {
  return probeTimeStamp > 0 && probeTimeStamp <= perfNow;
}

/** Mô tả đường đi từ gốc xuống phần tử, kiểu `:DIV#feed card > :A.like`, để biết sự kiện xảy ra ở đâu. */
export function describePath(el: { nodeName?: string; id?: string; className?: unknown; parentElement?: unknown } | null, max = 4): string {
  const parts: string[] = [];
  for (let n = el; n && parts.length < max; n = n.parentElement as typeof el) {
    const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean).join('.') : '';
    parts.unshift(`:${n.nodeName ?? '?'}${n.id ? '#' + n.id : ''}${cls ? '.' + cls : ''}`);
  }
  return parts.join(' > ');
}
