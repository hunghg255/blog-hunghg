/**
 * Bộ điều khiển "video ngắn tự phát lại khi hết", có giới hạn số lần phát.
 *
 * - Mỗi lần video phát hết, `onFinish()` quyết định có phát lại không. Không phát lại khi: đã tắt lặp, video không
 *   còn trong vùng tự phát, đang ở chế độ xem-và-cuộn (cửa sổ nhỏ), đang trong một kênh video, hoặc đã đủ số lần.
 * - `maxPlays` là tổng số lần phát, tính cả lần đầu. `null` là không giới hạn.
 * - Lệnh phát được hẹn qua `schedule` (mặc định `queueMicrotask`) để không gọi `play` ngay trong lúc player đang
 *   phát sự kiện "hết".
 *
 * Bản sửa: `maxPlays = 0` nghĩa là không phát lại; `setLooping(false)` thật sự dừng lặp; `isLooping()` tính từ
 * trạng thái thật. Bản gốc (`legacy: true`): giới hạn 0 bị coi như không giới hạn (vì kiểm `!max`), cờ isLooping
 * chỉ để đọc, không ai kiểm khi quyết định phát lại, và nó tắt ở lần đếm `max - 1` nên có lúc tắt sớm, có lúc
 * không bao giờ tắt.
 *
 * `PlayerOptions` là sổ tuỳ chọn theo cặp (nhóm, tên) mà các plugin của trình phát dùng để đọc trạng thái của nhau
 * mà không cần giữ tham chiếu tới nhau; `attach` đăng ký hai tuỳ chọn `Looping/isLooping` và `Looping/disabled`.
 *
 * Ý tưởng từ VideoWithLoopingPlayback của Facebook. Đây là bản viết lại.
 */

type OptionEntry = { get: () => unknown; set?: (v: unknown) => void };

export class PlayerOptions {
  private readonly entries = new Map<string, OptionEntry>();

  private k(group: string, name: string): string {
    return group + '/' + name;
  }

  register(group: string, name: string, get: () => unknown, set?: (v: unknown) => void): () => void {
    const key = this.k(group, name);
    if (this.entries.has(key)) throw new Error(`Tuỳ chọn ${key} đã có người đăng ký`);
    const entry = { get, set };
    this.entries.set(key, entry);
    return () => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    };
  }

  has(group: string, name: string): boolean {
    return this.entries.has(this.k(group, name));
  }

  /** Không ai đăng ký thì trả `undefined`, giống bản gốc. */
  get(group: string, name: string): unknown {
    return this.entries.get(this.k(group, name))?.get();
  }

  set(group: string, name: string, v: unknown): boolean {
    const e = this.entries.get(this.k(group, name));
    if (!e?.set) return false;
    e.set(v);
    return true;
  }
}

export interface LoopEnv {
  /** Còn trong vùng tự phát của feed. `undefined` là không có thông tin (bản gốc coi như còn). */
  visibleForAutoplay?: boolean;
  watchAndScroll?: boolean;
  inChannel?: boolean;
}

export type LoopBlock = 'disabled' | 'not-looping' | 'not-visible' | 'watch-and-scroll' | 'in-channel' | 'max-reached';

export interface LoopOptions {
  play: (reason: 'loop_initiated') => void;
  env: () => LoopEnv;
  maxPlays?: number | null;
  schedule?: (fn: () => void) => void;
  legacy?: boolean;
}

export class LoopController {
  private playCount = 1;
  private max: number | null;
  private looping = true;
  private disabled = false;
  private readonly o: LoopOptions;

  constructor(o: LoopOptions) {
    this.o = o;
    this.max = this.normalizeMax(o.maxPlays);
  }

  private normalizeMax(v: number | null | undefined): number | null {
    if (v == null || v < 0) return null;
    return v;
  }

  /** Lý do không phát lại, hoặc `null` nếu sẽ phát lại. */
  blockReason(): LoopBlock | null {
    const env = this.o.env();
    if (this.disabled) return 'disabled';
    if (!this.o.legacy && !this.looping) return 'not-looping';
    if (env.visibleForAutoplay === false) return 'not-visible';
    if (env.watchAndScroll) return 'watch-and-scroll';
    if (env.inChannel) return 'in-channel';
    if (this.o.legacy) {
      // Bản gốc: `!max || count < max`, nên max = 0 cũng qua.
      if (this.max && this.playCount >= this.max) return 'max-reached';
    } else if (this.max != null && this.playCount >= this.max) return 'max-reached';
    return null;
  }

  /** Gọi khi video phát hết. Trả `true` nếu đã hẹn phát lại. */
  onFinish(): boolean {
    if (this.blockReason() != null) return false;
    const schedule = this.o.schedule ?? queueMicrotask;
    schedule(() => this.o.play('loop_initiated'));
    this.playCount++;
    if (this.o.legacy && this.max && this.playCount === this.max - 1) this.looping = false;
    return true;
  }

  /** Người dùng bấm phát lại từ đầu hoặc đổi sang video khác: đếm lại. */
  reset(): void {
    this.playCount = 1;
    if (!this.o.legacy) this.looping = true;
  }

  isLooping(): boolean {
    if (this.o.legacy) return this.looping;
    return !this.disabled && this.looping && (this.max == null || this.playCount < this.max);
  }

  setLooping(v: boolean): void {
    this.looping = v;
  }

  setDisabled(v: boolean): void {
    this.disabled = v;
  }

  /** Đăng ký `Looping/isLooping` và `Looping/disabled` vào sổ tuỳ chọn. Trả hàm gỡ. */
  attach(options: PlayerOptions): () => void {
    const offs = [
      options.register('Looping', 'isLooping', () => this.isLooping(), (v) => this.setLooping(Boolean(v))),
      options.register('Looping', 'disabled', () => this.disabled, (v) => this.setDisabled(Boolean(v))),
    ];
    return () => offs.forEach((off) => off());
  }

  getPlayCount(): number {
    return this.playCount;
  }

  getMaxPlays(): number | null {
    return this.max;
  }

  setMaxPlays(v: number | null): void {
    this.max = this.normalizeMax(v);
  }
}
