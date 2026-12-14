/**
 * Log luồng "đăng bài có video": từ lúc bấm Đăng tới khi bài lên, lỗi, bị huỷ, hoặc người dùng rời
 * trang giữa chừng.
 *
 * - Mỗi video có bốn cờ (`started`, `uploaded`, `failed`, `canceled`). Trạng thái gộp đọc theo thứ tự
 *   ưu tiên: huỷ > xong > lỗi > đang tải > mới yêu cầu. Video bị gỡ khỏi bài thì tính là huỷ dù đã
 *   tải xong.
 * - Logger thật chỉ được tạo khi bấm Đăng mà bài còn ít nhất một video không bị huỷ. Trước đó (và sau
 *   khi bài lên) là logger rỗng: gọi gì cũng không làm gì, nên chỗ gọi khỏi phải `if`.
 * - Mỗi sự kiện của luồng (bắt đầu, xong, lỗi, huỷ) ghi tối đa một lần cho mỗi logger. Bấm Đăng lại
 *   sau khi lỗi không sinh thêm "bắt đầu".
 * - Rời trang hay đóng tab mà luồng còn dở thì ghi "huỷ" kèm lý do. Lỗi hoặc xong rồi thì gỡ lắng
 *   nghe, rời trang sau đó không ghi gì.
 * - Bản gốc không tạo logger mới sau khi bài lên, nên lần đăng thứ hai từ cùng khung soạn không được
 *   ghi. Bản viết lại sửa chỗ này; `legacyNoSecondFlow: true` giữ hành vi gốc để so.
 *
 * Ý tưởng từ VideoUploadFlowNotifier của Facebook. Đây là bản viết lại.
 */

export type UploadStatus = 'requested' | 'started' | 'successful' | 'failed' | 'canceled';
export type UploadEvent = 'started' | 'finished' | 'failed' | 'canceled';

interface Flags {
  started: boolean;
  uploaded: boolean;
  failed: boolean;
  canceled: boolean;
}

export function statusOf(f: Flags): UploadStatus {
  if (f.canceled) return 'canceled';
  if (f.uploaded) return 'successful';
  if (f.failed) return 'failed';
  if (f.started) return 'started';
  return 'requested';
}

export interface UploadSummary {
  total: number;
  requested: number;
  started: number;
  successful: number;
  failed: number;
  canceled: number;
}

export class UploadTracker {
  private uploads = new Map<string, Flags>();

  register(id: string): void {
    if (!this.uploads.has(id)) this.uploads.set(id, { started: false, uploaded: false, failed: false, canceled: false });
  }

  /** Sự kiện từ bộ tải lên. Cờ chỉ bật, không tắt: lỗi rồi thử lại thành công thì cả hai cờ cùng bật. */
  mark(id: string, event: UploadEvent): void {
    const f = this.uploads.get(id);
    if (!f) return;
    if (event === 'started') f.started = true;
    else if (event === 'finished') f.uploaded = true;
    else if (event === 'failed') f.failed = true;
    else f.canceled = true;
  }

  /** Người dùng gỡ video khỏi bài. */
  remove(id: string): void {
    this.mark(id, 'canceled');
  }

  status(id: string): UploadStatus | undefined {
    const f = this.uploads.get(id);
    return f && statusOf(f);
  }

  ids(): string[] {
    return [...this.uploads.keys()];
  }

  anyIncluded(): boolean {
    for (const f of this.uploads.values()) if (statusOf(f) !== 'canceled') return true;
    return false;
  }

  summary(): UploadSummary {
    const s: UploadSummary = { total: 0, requested: 0, started: 0, successful: 0, failed: 0, canceled: 0 };
    for (const f of this.uploads.values()) {
      s.total++;
      s[statusOf(f)]++;
    }
    return s;
  }
}

export type FlowEvent = 'flow_started' | 'flow_finished' | 'flow_failed' | 'flow_canceled';
export type CancelReason = 'user' | 'leave' | 'shutdown';

export interface FlowLog {
  flowId: number;
  event: FlowEvent;
  reason?: CancelReason;
  summary: UploadSummary;
  /** Từ lúc ghi "bắt đầu"; null nếu chưa bắt đầu. */
  elapsedMs: number | null;
}

interface FlowLogger {
  started(): void;
  finished(): void;
  failed(): void;
  canceled(reason: CancelReason): void;
  release(): void;
}

const NOOP: FlowLogger = { started() {}, finished() {}, failed() {}, canceled() {}, release() {} };

export interface PostFlowOptions {
  tracker: UploadTracker;
  sink: (log: FlowLog) => void;
  now?: () => number;
  /** Đăng ký nghe rời trang / đóng tab; trả hàm gỡ. Bỏ trống thì không nghe. */
  onLeave?: (cb: (reason: CancelReason) => void) => () => void;
  legacyNoSecondFlow?: boolean;
}

export class PostFlowNotifier {
  private logger: FlowLogger = NOOP;
  private everCreated = false;
  private nextFlowId = 1;
  private readonly tracker: UploadTracker;
  private readonly sink: (log: FlowLog) => void;
  private readonly now: () => number;
  private readonly onLeave?: PostFlowOptions['onLeave'];
  private readonly legacy: boolean;

  constructor(opts: PostFlowOptions) {
    this.tracker = opts.tracker;
    this.sink = opts.sink;
    this.now = opts.now ?? Date.now;
    this.onLeave = opts.onLeave;
    this.legacy = !!opts.legacyNoSecondFlow;
  }

  /** Logger hiện tại có ghi thật không (để demo hiển thị). */
  get active(): boolean {
    return this.logger !== NOOP;
  }

  postRequested(): void {
    const canCreate = this.legacy ? !this.everCreated : this.logger === NOOP;
    if (canCreate && this.tracker.anyIncluded()) {
      this.logger = this.createLogger();
      this.everCreated = true;
    }
    this.logger.started();
  }

  postFailed(): void {
    this.logger.failed();
    this.logger.release();
  }

  postSucceeded(): void {
    this.logger.finished();
    this.logger.release();
    this.logger = NOOP;
  }

  postCanceled(): void {
    this.logger.canceled('user');
    this.logger.release();
  }

  private createLogger(): FlowLogger {
    const flowId = this.nextFlowId++;
    const logged = new Set<FlowEvent>();
    let startedAt: number | null = null;
    const emit = (event: FlowEvent, reason?: CancelReason) => {
      if (logged.has(event)) return;
      logged.add(event);
      this.sink({
        flowId,
        event,
        reason,
        summary: this.tracker.summary(),
        elapsedMs: startedAt == null ? null : this.now() - startedAt,
      });
      // Mốc bắt đầu đặt sau khi ghi, nên chính sự kiện "bắt đầu" có elapsedMs = null.
      if (event === 'flow_started') startedAt = this.now();
    };
    let unsubscribe: (() => void) | null = this.onLeave ? this.onLeave((r) => emit('flow_canceled', r)) : null;
    return {
      started: () => emit('flow_started'),
      finished: () => emit('flow_finished'),
      failed: () => emit('flow_failed'),
      canceled: (r) => emit('flow_canceled', r),
      release: () => {
        unsubscribe?.();
        unsubscribe = null;
      },
    };
  }
}
