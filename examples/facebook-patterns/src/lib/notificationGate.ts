/**
 * Quyết định một tin nhắn mới có đáng làm phiền người dùng không, và làm phiền bằng gì.
 *
 * `decideAlert(message, ctx)` đi qua một chuỗi cổng theo đúng thứ tự, gặp cổng nào chặn thì
 * trả `{ kind: 'none', reason }` để biết vì sao im lặng:
 * 1. đang Không làm phiền;
 * 2. tin của chính mình;
 * 3. tin đã đọc;
 * 4. đang mở đúng cuộc trò chuyện đó và tab đang hiện;
 * 5. tin nằm ngoài Hộp thư và Lưu trữ (tin chờ, spam);
 * 6. (tuỳ chọn) nội dung có `@silent`, `#quiet`...: người gửi tự xin im lặng;
 * 7. cuộc trò chuyện đã tắt tiếng: chỉ qua khi chưa tắt nhắc tên và tin có nhắc tới mình;
 * 8. nhóm có người mình đã chặn.
 * Qua hết thì: tab đang ẩn và đã bật thông báo máy tính → `desktop`; không thì → `sound`, trừ tin
 * "rời nhóm" (không kêu) và log cuộc gọi đã nghe máy (không kêu).
 *
 * `ThreadAlertCap` giới hạn 3 thông báo máy tính cho mỗi cuộc trò chuyện. Bộ đếm về 0 khi cửa sổ
 * được focus lại, và cứ 10 phút một lần trong lúc cửa sổ mất focus.
 * `notificationTitle` dựng tiêu đề: biệt danh nếu có, nhóm thì "X đến <tên nhóm>".
 *
 * Ý tưởng từ MessengerBrowserAlerts của Facebook. Đây là bản viết lại, đã bỏ phần lấy ảnh, favicon
 * và nháy tiêu đề tab.
 */

export interface IncomingMessage {
  threadId: string;
  authorId: string;
  isUnread: boolean;
  folder: 'inbox' | 'archived' | 'pending' | 'spam' | 'other';
  body?: string;
  /** id những người được nhắc tên trong tin. */
  mentionIds?: string[];
  logType?: 'unsubscribe' | 'phone-call' | 'video-call' | 'other';
  callAnswered?: boolean;
}

export interface ThreadMeta {
  muted: boolean;
  mentionsMuted: boolean;
  /** Nhóm có thành viên mà mình đã chặn. */
  hasBlockedParticipant: boolean;
}

export interface AlertContext {
  viewerId: string;
  doNotDisturb: boolean;
  activeThreadId: string | null;
  tabVisible: boolean;
  desktopNotifsEnabled: boolean;
  soundEnabled: boolean;
  /** Bản gốc chỉ bật cho nhân viên dùng bản công việc. */
  honorQuietTags: boolean;
  thread: ThreadMeta;
}

export type AlertDecision =
  | { kind: 'none'; reason: string }
  | { kind: 'desktop'; playSound: boolean }
  | { kind: 'sound' };

export const QUIET_TAG = /(@|#)(silent|quiet|silence)([^\w]|$)+/i;

export function decideAlert(msg: IncomingMessage, ctx: AlertContext): AlertDecision {
  if (ctx.doNotDisturb) return { kind: 'none', reason: 'đang Không làm phiền' };
  if (msg.authorId === ctx.viewerId) return { kind: 'none', reason: 'tin của chính mình' };
  if (!msg.isUnread) return { kind: 'none', reason: 'tin đã đọc' };
  if (msg.threadId === ctx.activeThreadId && ctx.tabVisible) {
    return { kind: 'none', reason: 'đang xem đúng cuộc trò chuyện này' };
  }
  if (msg.folder !== 'inbox' && msg.folder !== 'archived') {
    return { kind: 'none', reason: `tin nằm trong thư mục ${msg.folder}` };
  }
  if (ctx.honorQuietTags && msg.body && QUIET_TAG.test(msg.body)) {
    return { kind: 'none', reason: 'người gửi đánh dấu im lặng' };
  }
  if (ctx.thread.muted) {
    if (ctx.thread.mentionsMuted) return { kind: 'none', reason: 'đã tắt tiếng cả nhắc tên' };
    if (!msg.mentionIds?.includes(ctx.viewerId)) {
      return { kind: 'none', reason: 'đã tắt tiếng và tin không nhắc tới mình' };
    }
  }
  if (ctx.thread.hasBlockedParticipant) return { kind: 'none', reason: 'nhóm có người đã chặn' };

  const answeredCall = (msg.logType === 'phone-call' || msg.logType === 'video-call') && !!msg.callAnswered;
  const soundAllowed = ctx.soundEnabled && !answeredCall;

  if (ctx.desktopNotifsEnabled && !ctx.tabVisible) return { kind: 'desktop', playSound: soundAllowed };
  if (msg.logType === 'unsubscribe') return { kind: 'none', reason: 'tin rời nhóm không phát tiếng' };
  if (!soundAllowed) return { kind: 'none', reason: ctx.soundEnabled ? 'cuộc gọi đã nghe máy' : 'đã tắt âm thanh' };
  return { kind: 'sound' };
}

export interface CapOptions {
  perThread?: number;
  resetEveryMs?: number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
}

export class ThreadAlertCap {
  private counts = new Map<string, number>();
  private interval: unknown = null;
  private perThread: number;
  private resetEveryMs: number;
  private setIntervalFn: (fn: () => void, ms: number) => unknown;
  private clearIntervalFn: (id: unknown) => void;

  constructor(options: CapOptions = {}) {
    this.perThread = options.perThread ?? 3;
    this.resetEveryMs = options.resetEveryMs ?? 10 * 60_000;
    this.setIntervalFn = options.setInterval ?? ((fn, ms) => setInterval(fn, ms));
    this.clearIntervalFn = options.clearInterval ?? ((id) => clearInterval(id as ReturnType<typeof setInterval>));
  }

  /** Trả true và tăng bộ đếm nếu cuộc trò chuyện còn lượt. */
  take(threadId: string): boolean {
    const n = this.counts.get(threadId) ?? 0;
    if (n >= this.perThread) return false;
    this.counts.set(threadId, n + 1);
    return true;
  }

  count(threadId: string) {
    return this.counts.get(threadId) ?? 0;
  }

  reset() {
    this.counts = new Map();
  }

  /** Cửa sổ có focus: xoá bộ đếm, ngừng hẹn giờ. */
  onFocus() {
    this.reset();
    this.stopInterval();
  }

  /**
   * Cửa sổ mất focus: hẹn xoá bộ đếm định kỳ. Bản gốc ghi đè biến hẹn giờ mỗi lần blur mà không xoá
   * cái cũ; ở đây xoá cái cũ trước.
   */
  onBlur() {
    this.stopInterval();
    this.interval = this.setIntervalFn(() => this.reset(), this.resetEveryMs);
  }

  dispose() {
    this.stopInterval();
  }

  private stopInterval() {
    if (this.interval !== null) this.clearIntervalFn(this.interval);
    this.interval = null;
  }
}

export interface TitleInput {
  senderShortName: string;
  senderFullName: string;
  nickname?: string;
  /** Cuộc trò chuyện hai người. */
  isOneToOne: boolean;
  groupName?: string;
}

export function notificationTitle(t: TitleInput): string {
  const short = t.nickname ?? t.senderShortName;
  if (t.isOneToOne) return t.nickname ?? t.senderFullName;
  return t.groupName ? `${short} đến ${t.groupName}` : `${short} đến nhóm của bạn`;
}
