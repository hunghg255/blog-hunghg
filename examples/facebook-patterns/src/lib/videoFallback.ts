/**
 * Chế độ dự phòng cho trình phát video: hết giờ tải hoặc lỗi thì chuyển sang giao diện dự phòng
 * (ảnh bìa, nút mở video bằng cách khác), nhưng đừng kết luận vội khi tab đang ẩn.
 *
 * - Hết `timeoutMs` mà trình phát còn ở trạng thái `loading` thì dừng và vào dự phòng, lý do `timeout`.
 * - Lỗi phát: đang ở dự phòng thì bỏ qua; đang phát thì dừng; huỷ tải. Lỗi có lý do riêng thì vào dự
 *   phòng với lý do đó; không có thì lý do `player_error` và đánh dấu "chờ thử lại".
 * - Khi bật `deferWhenInactive`: tab đang ẩn hoặc mất focus thì không vào dự phòng (trình duyệt bóp
 *   timer và mạng ở tab nền, nên hết giờ ở đó chưa chắc là lỗi). Người dùng quay lại tab mà đang "chờ
 *   thử lại" thì phát lại một lần.
 * - Bản gốc khởi tạo cờ "tab đang hoạt động" là `false` và chỉ bật lên khi có sự kiện focus hoặc
 *   visible, nên tab mở sẵn ở tiền cảnh cũng bị coi là ẩn tới lần focus đầu tiên. Ở đây cờ nhận giá trị
 *   ban đầu từ ngoài (`active`); `legacyInitialInactive: true` giữ hành vi gốc.
 *
 * Ý tưởng từ VideoWithFallbackMode của Facebook. Đây là bản viết lại.
 */

export type PlayerState = 'loading' | 'playing' | 'paused' | 'fallback';

export interface Player {
  state: PlayerState;
  play(reason: string): void;
  pause(reason: string): void;
  abortLoading(): void;
  setState(s: PlayerState): void;
  log(event: string, data: Record<string, unknown>): void;
}

export interface FallbackOptions {
  timeoutMs?: number;
  deferWhenInactive?: boolean;
  active?: boolean;
  legacyInitialInactive?: boolean;
  unavailable?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export class VideoFallback {
  active: boolean;
  pendingRetry = false;
  private player: Player | null = null;
  private timer: unknown = null;
  private o: FallbackOptions;

  constructor(o: FallbackOptions = {}) {
    this.o = o;
    this.active = o.legacyInitialInactive ? false : (o.active ?? true);
  }

  enable(player: Player) {
    this.player = player;
    if (this.o.unavailable) {
      this.enter('unavailable');
      return;
    }
    if (this.o.timeoutMs) {
      const set = this.o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
      this.timer = set(() => this.onTimeout(), this.o.timeoutMs);
    }
  }

  disable() {
    if (this.timer != null) (this.o.clearTimer ?? ((id) => clearTimeout(id as number)))(this.timer);
    this.timer = null;
    this.player = null;
  }

  onTimeout() {
    const p = this.player;
    if (!p || p.state !== 'loading') return;
    p.pause('fallback_mode');
    this.enter('timeout');
    this.pendingRetry = true;
  }

  onError(reason?: string) {
    const p = this.player;
    if (!p || p.state === 'fallback') return;
    if (p.state === 'playing') p.pause('fallback_mode');
    p.abortLoading();
    if (reason) this.enter(reason);
    else {
      this.enter('player_error');
      this.pendingRetry = true;
    }
  }

  /** Gọi khi blur/hidden (`false`) hoặc focus/visible (`true`). */
  setActive(on: boolean) {
    this.active = on;
    if (on && this.o.deferWhenInactive && this.pendingRetry && this.player) {
      this.player.play('fallback_mode');
      this.pendingRetry = false;
    }
  }

  /** Trả về `true` nếu đã vào dự phòng, `false` nếu hoãn vì tab không hoạt động. */
  private enter(reason: string): boolean {
    const p = this.player;
    if (!p) return false;
    if (this.o.deferWhenInactive && !this.active) {
      p.log('fallback_deferred', { reason });
      return false;
    }
    p.setState('fallback');
    p.log('entered_fallback', { debug_reason: reason });
    return true;
  }
}

/** Trình phát giả cho demo và test. */
export class FakePlayer implements Player {
  state: PlayerState = 'loading';
  events: string[] = [];
  play(reason: string) {
    this.events.push(`play:${reason}`);
    this.state = 'loading';
  }
  pause(reason: string) {
    this.events.push(`pause:${reason}`);
    if (this.state !== 'fallback') this.state = 'paused';
  }
  abortLoading() {
    this.events.push('abort');
  }
  setState(s: PlayerState) {
    this.state = s;
  }
  log(event: string, data: Record<string, unknown>) {
    this.events.push(`${event}:${Object.values(data).join(',')}`);
  }
}
