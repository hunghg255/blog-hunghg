/**
 * Tự dò số kết nối và lượng dữ liệu chờ khi tải nhiều phần, theo ý tưởng của bộ tải trong Telegram Desktop
 * (storage/download_manager_mtproto.cpp). Viết lại từ đầu bằng TypeScript, rút gọn còn một máy chủ.
 *
 * Nới từ từ khi mọi thứ trôi chảy, bớt một kết nối khi quá chậm nhiều lần, và NHỚ là đã từng phải bớt:
 * càng bị bớt nhiều thì càng lâu mới được thử lại.
 */
export interface AdaptiveOptions {
  partSize?: number;
  /** mỗi kết nối bắt đầu với chừng này phần chờ, và nới tối đa tới đâu */
  startParts?: number;
  maxParts?: number;
  maxSessions?: number;
  /** số lần thành công của MỌI kết nối trước khi thử thêm một kết nối */
  successesToGrow?: number;
  /** mấy lần quá chậm thì bớt một kết nối */
  slowToShrink?: number;
  /** một phần tải lâu hơn mức này là quá chậm, dù cuối cùng vẫn tới */
  slowMs?: number;
  /** chờ tối thiểu sau khi bớt kết nối, nhân với số lần đã bớt */
  retryDelayMs?: number;
}

interface Session {
  requested: number;
  limit: number;
  successes: number;
}

export interface Ticket {
  session: number;
  requestedAtStart: number;
  startedAt: number;
}

export class AdaptiveBalancer {
  private options: Required<AdaptiveOptions>;
  private sessions: Session[];
  private slowCount = 0;
  private removals = 0;
  private removedSize = 0;
  private lastRemovalAt = -Infinity;

  constructor(options: AdaptiveOptions = {}) {
    this.options = {
      partSize: 128 * 1024,
      startParts: 4,
      maxParts: 16,
      maxSessions: 8,
      successesToGrow: 3,
      slowToShrink: 4,
      slowMs: 8000,
      retryDelayMs: 8000,
      ...options,
    };
    this.sessions = [this.newSession()];
  }

  /** Xin gửi một phần. Trả về undefined nếu mọi kết nối đã đầy. */
  acquire(now: number): Ticket | undefined {
    const { partSize } = this.options;
    let best = -1;
    this.sessions.forEach((session, index) => {
      if (session.requested + partSize > session.limit) return;
      if (best < 0 || session.requested < this.sessions[best].requested) best = index;
    });
    if (best < 0) return undefined;
    const session = this.sessions[best];
    session.requested += partSize;
    return { session: best, requestedAtStart: session.requested, startedAt: now };
  }

  /** Một phần đã tải xong. */
  done(ticket: Ticket, now: number) {
    const session = this.sessions[ticket.session];
    if (!session) return; // kết nối này đã bị bớt trong lúc chờ
    session.requested = Math.max(0, session.requested - this.options.partSize);
    // phần gửi trước lần bớt gần nhất nói về tình hình cũ, không tính
    if (ticket.startedAt <= this.lastRemovalAt) return;
    if (now - ticket.startedAt >= this.options.slowMs) {
      this.noteSlow(now);
      return;
    }

    const maxLimit = this.options.maxParts * this.options.partSize;
    // chỉ nới khi đã thật sự dùng hết hạn mức: dùng nửa chừng mà nhanh thì chưa chứng minh được gì
    if (ticket.requestedAtStart === session.limit) {
      session.limit = Math.min(session.limit + this.options.partSize, maxLimit);
    }

    session.successes++;
    const needed = (this.removals + 1) * this.options.successesToGrow;
    if (this.sessions.some((item) => item.successes < needed)) return;
    for (const item of this.sessions) item.successes = 0;
    if (this.slowCount > 0) {
      this.slowCount--; // xoá bớt lần chậm đã ghi, rồi mới nghĩ tới chuyện thêm
      return;
    }
    if (this.sessions.length >= this.options.maxSessions) return;
    if (now < this.lastRemovalAt + (this.removals + 1) * this.options.retryDelayMs) return;
    this.sessions.push(this.newSession());
  }

  private noteSlow(now: number) {
    for (const item of this.sessions) item.successes = 0;
    if (this.sessions.length === 1 || ++this.slowCount < this.options.slowToShrink) return;

    this.slowCount = 0;
    this.sessions.pop();
    // lại vấp đúng ở mức cũ thì tăng bậc phạt, vấp ở mức khác thì bắt đầu lại
    this.removals = this.removedSize === this.sessions.length ? this.removals + 1 : 1;
    this.removedSize = this.sessions.length;
    this.lastRemovalAt = now;
  }

  stats() {
    return {
      sessions: this.sessions.length,
      requested: this.sessions.reduce((sum, item) => sum + item.requested, 0),
      limit: this.sessions.reduce((sum, item) => sum + item.limit, 0),
      removals: this.removals,
    };
  }

  private newSession(): Session {
    return { requested: 0, limit: this.options.startParts * this.options.partSize, successes: 0 };
  }
}

// ---------------------------------------------------------------- Mạng giả lập cho demo và test

export interface NetworkModel {
  /** byte mỗi mili giây */
  bandwidth: number;
  latencyMs: number;
  /** mỗi kết nối một mình không vượt được mức này (giới hạn phía server) */
  perSession: number;
}

export interface SimPoint {
  time: number;
  sessions: number;
  limit: number;
  /** byte mỗi mili giây */
  throughput: number;
}

type Strategy = Pick<AdaptiveBalancer, 'acquire' | 'done' | 'stats'>;

/**
 * Mô phỏng theo bước 20ms: các phần đang tải chia nhau băng thông. Cùng một mạng, đổi chiến lược để so.
 * `averageWaitMs` là thời gian trung bình từ lúc xin tới lúc có một phần: file người dùng vừa bấm phải chờ chừng đó.
 */
export function simulateDownload(
  strategy: Strategy,
  network: (time: number) => NetworkModel,
  durationMs: number,
  { partSize = 128 * 1024, sampleMs = 500 } = {},
) {
  const STEP = 20;
  const active: { ticket: Ticket; left: number; readyAt: number }[] = [];
  const points: SimPoint[] = [];
  let received = 0;
  let waited = 0;
  let sampleBytes = 0;
  for (let time = 0; time < durationMs; time += STEP) {
    const model = network(time);
    for (let ticket = strategy.acquire(time); ticket; ticket = strategy.acquire(time)) {
      active.push({ ticket, left: partSize, readyAt: time + model.latencyMs });
    }
    const flowing = active.filter((item) => item.readyAt <= time);
    const perSession = new Map<number, number>();
    for (const { ticket } of flowing) perSession.set(ticket.session, (perSession.get(ticket.session) ?? 0) + 1);
    for (const item of flowing) {
      const fair = model.bandwidth / flowing.length;
      const capped = model.perSession / (perSession.get(item.ticket.session) ?? 1);
      item.left -= Math.min(fair, capped) * STEP;
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const item = active[i];
      if (item.left > 0) continue;
      active.splice(i, 1);
      received += partSize;
      sampleBytes += partSize;
      waited += time - item.ticket.startedAt;
      strategy.done(item.ticket, time);
    }
    if ((time + STEP) % sampleMs === 0) {
      const { sessions, limit } = strategy.stats();
      points.push({ time: time + STEP, sessions, limit, throughput: sampleBytes / sampleMs });
      sampleBytes = 0;
    }
  }
  const parts = received / partSize;
  return { points, received, averageWaitMs: parts ? waited / parts : 0 };
}

/** Hạn mức cố định, để so sánh. */
export function createFixedLimit(parallel: number, partSize = 128 * 1024): Strategy {
  let requested = 0;
  return {
    acquire(now) {
      if (requested >= parallel) return undefined;
      requested++;
      return { session: requested, requestedAtStart: 0, startedAt: now };
    },
    done: () => void requested--,
    stats: () => ({ sessions: 1, requested: requested * partSize, limit: parallel * partSize, removals: 0 }),
  };
}
