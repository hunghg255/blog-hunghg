/**
 * Chỉ báo "đang nhập..." của chat, viết lại từ TypingDetector + TypingDetectorController của Facebook.
 *
 * Ba tầng:
 *   1. Detector: nghe phím, có ba trạng thái inactive / typing / quitting.
 *      Bộ hẹn giờ "lười": phím đầu tiên hẹn kiểm tra sau idleMs. Các phím sau chỉ ghi lại
 *      thời điểm, không đặt lại bộ hẹn giờ. Lúc kiểm tra, nếu phím cuối còn mới thì hẹn tiếp
 *      phần còn lại. Gõ 300 phím trong một phút chỉ tạo khoảng 10 bộ hẹn giờ, không phải 300.
 *   2. Notifier: chờ delayMs rồi mới gửi lên server, chỉ gửi khi trạng thái khác lần gửi trước.
 *      Gõ một chữ rồi xoá trong vòng một giây thì không gửi gì cả. quitting (đóng tab) gửi ngay.
 *   3. Roster (phần thêm, bản gốc để server lo): bên nhận giữ danh sách người đang nhập,
 *      tự xoá ai im lặng quá ttlMs, trả về theo thứ tự cố định.
 */

export type TypingState = 'inactive' | 'typing' | 'quitting';

export interface TimerApi {
  now(): number;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export const realTimers: TimerApi = {
  now: () => Date.now(),
  setTimeout: (cb, ms) => setTimeout(cb, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export interface DetectorOptions {
  /** Im lặng bao lâu thì coi là ngừng gõ. Bản gốc: 7000. */
  idleMs?: number;
  /** 'lazy' như bản gốc, 'reset' đặt lại bộ hẹn giờ mỗi phím (để so sánh). */
  strategy?: 'lazy' | 'reset';
  timers?: TimerApi;
  onChange?: (state: TypingState) => void;
}

export interface DetectorStats {
  keystrokes: number;
  timersArmed: number;
  timersCleared: number;
}

export function createTypingDetector(opts: DetectorOptions = {}) {
  const idleMs = opts.idleMs ?? 7000;
  const strategy = opts.strategy ?? 'lazy';
  const t = opts.timers ?? realTimers;
  let state: TypingState = 'inactive';
  let timer: unknown = null;
  let lastKeyAt = 0;
  const stats: DetectorStats = { keystrokes: 0, timersArmed: 0, timersCleared: 0 };

  function clear() {
    if (timer !== null) {
      t.clearTimeout(timer);
      stats.timersCleared++;
      timer = null;
    }
  }
  function arm(ms: number) {
    stats.timersArmed++;
    timer = t.setTimeout(check, ms);
  }
  function transition(next: TypingState) {
    clear();
    state = next;
    opts.onChange?.(next);
  }
  function check() {
    timer = null;
    const deadline = lastKeyAt + idleMs;
    const now = t.now();
    if (now >= deadline) transition('inactive');
    else arm(deadline - now); // có phím mới hơn: hẹn tiếp phần còn lại
  }
  function record() {
    lastKeyAt = t.now();
    if (strategy === 'reset') {
      clear();
      arm(idleMs);
    } else if (timer === null) {
      arm(idleMs);
    }
  }

  return {
    /** Gọi sau mỗi lần nội dung ô nhập đổi, truyền vào nội dung hiện tại. */
    input(text: string) {
      stats.keystrokes++;
      if (text.trim().length === 0) {
        // xoá hết chữ: ngừng ngay, không chờ hết idleMs
        if (state === 'typing') transition('inactive');
        return;
      }
      if (state === 'inactive') transition('typing');
      record();
    },
    /** Gửi tin xong: trở về inactive ngay. */
    sent() {
      if (state === 'typing') transition('inactive');
    },
    /** Tab sắp đóng: nếu đang gõ thì báo quitting. */
    unload() {
      if (state === 'typing') transition('quitting');
    },
    reset() {
      clear();
      state = 'inactive';
    },
    state: () => state,
    stats: () => ({ ...stats }),
    destroy: clear,
  };
}

export interface NotifierOptions {
  /** Chờ bao lâu trước khi báo lên server. Bản gốc: 1000. */
  delayMs?: number;
  /** Gửi lại "typing" mỗi heartbeatMs khi vẫn đang gõ, để bên nhận dùng TTL. 0 = tắt (như bản gốc). */
  heartbeatMs?: number;
  timers?: TimerApi;
  /** sync = true khi tab đang đóng: phải gửi kiểu không chờ (sendBeacon, keepalive). */
  send: (state: TypingState, info: { sync: boolean }) => void;
}

export function createTypingNotifier(opts: NotifierOptions) {
  const delayMs = opts.delayMs ?? 1000;
  const heartbeatMs = opts.heartbeatMs ?? 0;
  const t = opts.timers ?? realTimers;
  let remote: TypingState = 'inactive';
  let pending: unknown = null;
  let beat: unknown = null;
  let sentCount = 0;

  function stopBeat() {
    if (beat !== null) t.clearTimeout(beat);
    beat = null;
  }
  function scheduleBeat() {
    if (!heartbeatMs) return;
    beat = t.setTimeout(() => {
      beat = null;
      if (remote === 'typing') {
        sentCount++;
        opts.send('typing', { sync: false });
        scheduleBeat();
      }
    }, heartbeatMs);
  }
  function notify(state: TypingState, sync: boolean) {
    if (state === remote) return; // không gửi lại cùng một trạng thái
    remote = state;
    sentCount++;
    opts.send(state, { sync });
    stopBeat();
    if (state === 'typing') scheduleBeat();
  }

  return {
    /** Nối vào onChange của detector. */
    onChange(state: TypingState) {
      if (pending !== null) t.clearTimeout(pending);
      pending = null;
      if (state === 'quitting') {
        notify(state, true);
        return;
      }
      pending = t.setTimeout(() => {
        pending = null;
        notify(state, false);
      }, delayMs);
    },
    /** Đổi cuộc trò chuyện: báo inactive cho cuộc cũ ngay. */
    reset() {
      if (pending !== null) t.clearTimeout(pending);
      pending = null;
      notify('inactive', false);
    },
    remoteState: () => remote,
    sentCount: () => sentCount,
    destroy() {
      if (pending !== null) t.clearTimeout(pending);
      stopBeat();
    },
  };
}

/** Bên nhận: ai đang nhập. Không nhận được tín hiệu trong ttlMs thì tự xoá. */
export function createTypingRoster(opts: { ttlMs?: number; now?: () => number } = {}) {
  const ttlMs = opts.ttlMs ?? 15_000;
  const now = opts.now ?? Date.now;
  const seen = new Map<string, number>();

  return {
    receive(userId: string, state: TypingState) {
      if (state === 'typing') seen.set(userId, now());
      else seen.delete(userId);
    },
    /** Danh sách đang nhập, sắp xếp cố định để bong bóng không nhảy chỗ. */
    active(): string[] {
      const cutoff = now() - ttlMs;
      for (const [id, at] of seen) if (at < cutoff) seen.delete(id);
      return [...seen.keys()].sort();
    },
  };
}

/** "An đang nhập...", "An và Bình đang nhập...", "An, Bình và 2 người khác đang nhập..." */
export function typingLabel(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0]} đang nhập...`;
  if (names.length === 2) return `${names[0]} và ${names[1]} đang nhập...`;
  return `${names[0]}, ${names[1]} và ${names.length - 2} người khác đang nhập...`;
}
