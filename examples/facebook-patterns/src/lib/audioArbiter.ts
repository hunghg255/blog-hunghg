/**
 * Điều phối âm thanh giữa nhiều video/audio trên một trang, viết lại từ ý tưởng của
 * CometAudioManager.react và CometAudioManagerUtils trong bundle Facebook.
 *
 * Luật chính:
 * 1. Tại một thời điểm chỉ một NHÓM được phát ra tiếng (một video và quảng cáo chèn của nó là một nhóm).
 * 2. Nhóm mới có tiếng nhờ thao tác của NGƯỜI DÙNG (bấm bật tiếng, bấm play) thì giành tiếng:
 *    mọi nhóm khác bị tắt tiếng. Nhóm có tiếng do tự phát (autoplay, loop…) thì tự tắt tiếng chính nó.
 * 3. Mỗi lần tắt tiếng đều ghi lý do. Bộ điều phối chỉ bật lại tiếng cho những gì CHÍNH NÓ đã tắt,
 *    không bao giờ bật lại thứ người dùng tự tắt.
 * 4. Lựa chọn "có tiếng hay không" và âm lượng của người dùng được nhớ ở một scope chung,
 *    video tiếp theo khởi động theo đó.
 * 5. Các lệnh dồn lại trong một lượt được sắp theo độ ưu tiên của lý do, mỗi video chỉ nhận lệnh đầu tiên.
 */

export type Reason =
  | 'user_initiated'
  | 'audio_manager_initiated'
  | 'autoplay_initiated'
  | 'loop_initiated'
  | 'product_initiated'
  | 'other_user_initiated';

/** Số nhỏ = ưu tiên cao (cùng thứ tự với bảng lý do trong bản gốc, rút gọn). */
export const REASON_PRIORITY: Record<Reason, number> = {
  user_initiated: 0,
  audio_manager_initiated: 3,
  autoplay_initiated: 5,
  loop_initiated: 7,
  product_initiated: 8,
  other_user_initiated: 10,
};

export interface AudioController {
  setMuted(muted: boolean, reason: Reason): void;
  setVolume(volume: number): void;
}

export interface AudioUnitState {
  id: string;
  groupId: string;
  muted: boolean;
  paused: boolean;
  volume: number;
  lastMuteReason: Reason | null;
  lastPlayReason: Reason | null;
}

interface Unit {
  state: AudioUnitState;
  controller: AudioController;
}

type Action =
  | { type: 'mute'; id: string; muted: boolean; reason: Reason }
  | { type: 'volume'; id: string; volume: number; reason: Reason };

export interface ArbiterEvent {
  text: string;
  tone?: 'ok' | 'warn' | 'err' | 'muted';
}

export interface ArbiterOptions {
  /** true: lần đầu người dùng bật tiếng thì video sau cũng có tiếng (nhớ ở scope) */
  rememberChoice?: boolean;
  /** true: bật lại tiếng cho video bị bộ điều phối tắt khi video đó dừng (lần sau play sẽ có tiếng) */
  restoreOnPause?: boolean;
}

export class AudioArbiter {
  private units = new Map<string, Unit>();
  private audibleGroups = new Set<string>();
  private actions: Action[] = [];
  private queue: AudioUnitState[] = [];
  private running = false;
  private listeners = new Set<() => void>();
  private readonly opts: Required<ArbiterOptions>;
  /** "scope" chung: người dùng đang muốn nghe tiếng hay không, và ở âm lượng nào */
  scope = { muted: true, volume: 1 };
  onEvent?: (e: ArbiterEvent) => void;

  constructor(opts: ArbiterOptions = {}) {
    this.opts = { rememberChoice: true, restoreOnPause: true, ...opts };
  }

  /** Trạng thái tắt tiếng mà một video mới nên khởi động cùng. */
  initialMuted() {
    return this.scope.muted;
  }

  register(state: AudioUnitState, controller: AudioController) {
    this.units.set(state.id, { state, controller });
    this.emit();
    return {
      dispose: () => {
        this.units.delete(state.id);
        const g = state.groupId;
        if (![...this.units.values()].some((u) => u.state.groupId === g)) this.audibleGroups.delete(g);
        this.emit();
      },
    };
  }

  /** Video báo trạng thái mới. Gọi lồng nhau (controller gọi lại update) được xếp hàng, không đệ quy. */
  update(state: AudioUnitState) {
    this.queue.push(state);
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) this.process(this.queue.shift()!);
    } finally {
      this.running = false;
    }
    this.emit();
  }

  getAudibleGroups(): ReadonlySet<string> {
    return this.audibleGroups;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private log(text: string, tone?: ArbiterEvent['tone']) {
    this.onEvent?.({ text, tone });
  }

  private process(next: AudioUnitState) {
    const unit = this.units.get(next.id);
    if (!unit) {
      this.log(`bỏ qua cập nhật của ${next.id}: chưa đăng ký`, 'warn');
      return;
    }
    const prev = unit.state;
    unit.state = next;

    this.arbitrate(next);
    this.rememberScope(prev, next);
    if (this.opts.restoreOnPause) this.restoreIfPaused(next);
    this.flushActions();
  }

  /** Luật 1 và 2. */
  private arbitrate(s: AudioUnitState) {
    const audible = !s.muted && !s.paused;
    const g = s.groupId;
    if (audible && !this.audibleGroups.has(g)) {
      if (this.audibleGroups.size === 0) {
        this.audibleGroups.add(g);
        this.log(`${g} có tiếng`, 'ok');
        return;
      }
      const byUser = s.lastMuteReason === 'user_initiated' || s.lastPlayReason === 'user_initiated';
      if (byUser) {
        for (const other of this.audibleGroups) {
          for (const u of this.units.values()) {
            if (u.state.groupId === other && !u.state.muted) {
              this.actions.push({ type: 'mute', id: u.state.id, muted: true, reason: 'audio_manager_initiated' });
            }
          }
          this.log(`${other} bị tắt tiếng: người dùng chọn ${g}`, 'warn');
        }
        this.audibleGroups.clear();
        this.audibleGroups.add(g);
      } else {
        this.actions.push({ type: 'mute', id: s.id, muted: true, reason: 'audio_manager_initiated' });
        this.log(`${g} tự phát (${s.lastPlayReason ?? 'không rõ'}) nên tự tắt tiếng, nhường nhóm đang có tiếng`, 'muted');
      }
    } else if (!audible && this.audibleGroups.has(g)) {
      const stillAudible = [...this.units.values()].some((u) => u.state.groupId === g && !u.state.muted && !u.state.paused);
      if (!stillAudible) {
        this.audibleGroups.delete(g);
        this.log(`${g} hết tiếng (${s.paused ? 'dừng' : 'tắt tiếng'})`, 'muted');
      }
    }
  }

  /** Luật 4: chỉ thao tác của người dùng mới đổi scope. */
  private rememberScope(prev: AudioUnitState, s: AudioUnitState) {
    if (!this.opts.rememberChoice) return;
    if (s.lastMuteReason === 'user_initiated' && prev.muted !== s.muted) {
      if (s.muted && this.audibleGroups.size === 0 && !this.scope.muted) {
        this.scope.muted = true;
        this.log('nhớ: người dùng muốn im lặng, video sau khởi động không tiếng');
      } else if (!s.muted && this.scope.muted) {
        this.scope.muted = false;
        this.log('nhớ: người dùng muốn nghe tiếng, video sau khởi động có tiếng');
      }
    }
    if (prev.volume !== s.volume && this.scope.volume !== s.volume) {
      this.scope.volume = s.volume;
      // đồng bộ âm lượng cho mọi video khác (xếp hàng, chạy chung ở flushActions)
      for (const u of this.units.values()) {
        if (u.state.id !== s.id && u.state.volume !== s.volume) {
          this.actions.push({ type: 'volume', id: u.state.id, volume: s.volume, reason: 'audio_manager_initiated' });
        }
      }
    }
  }

  /** Luật 3: video bị bộ điều phối tắt tiếng, giờ đang dừng → trả lại tiếng để lần play sau có tiếng. */
  private restoreIfPaused(s: AudioUnitState) {
    if (s.paused && s.muted && s.lastMuteReason === 'audio_manager_initiated') {
      this.actions.push({ type: 'mute', id: s.id, muted: false, reason: 'audio_manager_initiated' });
      this.log(`${s.groupId} đang dừng: trả lại tiếng mà bộ điều phối đã tắt`, 'muted');
    }
  }

  /** Luật 5: sắp theo ưu tiên lý do, mỗi video (theo loại lệnh) chỉ nhận lệnh đầu tiên. */
  private flushActions() {
    if (!this.actions.length) return;
    const list = this.actions.splice(0).sort((a, b) => REASON_PRIORITY[a.reason] - REASON_PRIORITY[b.reason]);
    const seen = new Set<string>();
    for (const a of list) {
      const key = `${a.type}:${a.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const u = this.units.get(a.id);
      if (!u) continue;
      if (a.type === 'mute') u.controller.setMuted(a.muted, a.reason);
      else u.controller.setVolume(a.volume);
    }
  }
}

/** AudioContext dùng chung cho cả trang (mỗi trang chỉ nên có một). Bị đóng thì tạo lại. */
let sharedCtx: AudioContext | null = null;
export function getAudioContext(): AudioContext | null {
  const Ctor: typeof AudioContext | undefined =
    typeof window === 'undefined' ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new Ctor();
  return sharedCtx;
}
