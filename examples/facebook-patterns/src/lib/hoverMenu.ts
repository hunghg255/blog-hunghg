/**
 * Menu mở khi rê chuột, nhưng nút mở vẫn bấm được: bản viết lại ý tưởng của
 * PopoverMenuShowOnHover (Facebook). Viết lại từ đầu.
 * Lõi là một máy trạng thái không đụng DOM, nhận đồng hồ và bộ hẹn giờ từ ngoài để test được.
 */

export type Zone = 'trigger' | 'menu';
export type PointerKind = 'mouse' | 'touch' | 'pen';

export interface HoverMenuOptions {
  /** Click tới trong khoảng này sau lần rê vào thì bị nuốt. Bản gốc: 250ms. */
  clickGuardMs?: number;
  /** Chờ bao lâu sau khi rời mới đóng, để chuột kịp đi qua khe giữa nút và menu. Bản gốc: 0. */
  closeDelayMs?: number;
  /** Có nuốt cả click trong menu không. Bản gốc: có (listener gắn lên cả menu). */
  guardMenuClicks?: boolean;
  /** Bỏ qua "rê vào" giả do chạm màn hình, để cú chạm đi đường click bình thường. Bản gốc: không phân biệt. */
  ignoreTouchHover?: boolean;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export type MenuEvent =
  | { type: 'open'; by: 'hover' | 'click' }
  | { type: 'close'; by: 'leave' | 'click' | 'select' }
  | { type: 'swallow'; zone: Zone; sinceEnterMs: number }
  | { type: 'select'; item: string };

export const LEGACY_OPTIONS: HoverMenuOptions = { clickGuardMs: 250, closeDelayMs: 0, guardMenuClicks: true, ignoreTouchHover: false };
export const FRESH_OPTIONS: HoverMenuOptions = { clickGuardMs: 250, closeDelayMs: 150, guardMenuClicks: false, ignoreTouchHover: true };

export class HoverMenu {
  open = false;
  private lastEnter: number | null = null;
  private closeTimer: unknown = null;
  private readonly o: Required<HoverMenuOptions>;
  private readonly emit: (e: MenuEvent) => void;

  constructor(options: HoverMenuOptions = {}, emit: (e: MenuEvent) => void = () => {}) {
    this.emit = emit;
    this.o = {
      clickGuardMs: 250,
      closeDelayMs: 0,
      guardMenuClicks: true,
      ignoreTouchHover: false,
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
      ...options,
    };
  }

  /** Con trỏ đi vào nút hoặc menu. */
  enter(zone: Zone, pointer: PointerKind = 'mouse'): void {
    if (pointer === 'touch' && this.o.ignoreTouchHover) return;
    this.cancelClose();
    this.lastEnter = this.o.now();
    if (zone === 'trigger' && !this.open) this.setOpen(true, 'hover');
  }

  /** Con trỏ rời một vùng. `to` là vùng nó đi tới (relatedTarget), null nếu ra ngoài cả hai. */
  leave(_from: Zone, to: Zone | null): void {
    if (to !== null || !this.open) return;
    if (this.o.closeDelayMs <= 0) {
      this.setOpen(false, 'leave');
      return;
    }
    this.cancelClose();
    this.closeTimer = this.o.setTimer(() => {
      this.closeTimer = null;
      if (this.open) this.setOpen(false, 'leave');
    }, this.o.closeDelayMs);
  }

  /** Click vào nút mở (`item` rỗng) hoặc vào một mục trong menu. Trả true nếu click bị nuốt. */
  click(zone: Zone, item?: string): boolean {
    const guarded = zone === 'trigger' || this.o.guardMenuClicks;
    if (guarded && this.lastEnter !== null) {
      const since = this.o.now() - this.lastEnter;
      if (since < this.o.clickGuardMs) {
        this.emit({ type: 'swallow', zone, sinceEnterMs: since });
        return true;
      }
    }
    if (zone === 'trigger') {
      this.setOpen(!this.open, 'click');
    } else if (item && this.open) {
      this.emit({ type: 'select', item });
      this.setOpen(false, 'select');
    }
    return false;
  }

  dispose(): void {
    this.cancelClose();
    this.lastEnter = null;
  }

  private cancelClose() {
    if (this.closeTimer !== null) {
      this.o.clearTimer(this.closeTimer);
      this.closeTimer = null;
    }
  }

  private setOpen(open: boolean, by: 'hover' | 'click' | 'leave' | 'select') {
    this.open = open;
    if (open) this.emit({ type: 'open', by: by as 'hover' | 'click' });
    else this.emit({ type: 'close', by: by as 'leave' | 'click' | 'select' });
  }
}

/** Đồng hồ giả cho test và demo: `advance(ms)` chạy các hẹn giờ tới hạn theo thứ tự. */
export function fakeClock() {
  let t = 0;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      const id = ++seq;
      timers.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (id: unknown) => {
      timers.delete(id as number);
    },
    advance(ms: number) {
      const end = t + ms;
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | null = null;
        for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
        if (!next) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
  };
}
