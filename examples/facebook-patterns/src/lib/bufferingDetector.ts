/**
 * Phát hiện video đang buffer bằng máy trạng thái ba trạng thái và hai ngưỡng
 * (hysteresis), thay vì tin vào sự kiện "waiting"/"playing" của trình duyệt.
 *
 * Viết lại từ ý tưởng của OzBufferingDetector + OzBufferingDetectorStates +
 * OzBufferingUtils trong player Oz của Facebook.
 */

export type Range = readonly [start: number, end: number];

export interface MediaSnapshot {
  paused: boolean;
  ended: boolean;
  currentTime: number;
  buffered: readonly Range[];
}

export interface BufferingConfig {
  /** Lúc bắt đầu hoặc bỏ tạm dừng: cần hơn chừng này giây phía trước mới coi là chạy. */
  startUnderflow: number;
  /** Đang chạy mà còn ít hơn hoặc bằng chừng này giây thì coi là kẹt. */
  inPlayUnderflow: number;
  /** Kẹt giữa chừng thì phải tích được hơn chừng này giây mới thoát. */
  inPlayOverflow: number;
  /** Có tin sự kiện "waiting" để vào buffering không (mặc định FB: không). */
  bufferWhenWaiting: boolean;
  /** Chỉ coi là "tới cuối" khi media đã ended. */
  reachEndOnlyWhenEnded: boolean;
  /** Sai số khi so với điểm cuối, giây. */
  endFudge: number;
}

export const DEFAULT_CONFIG: BufferingConfig = {
  startUnderflow: 0.1,
  inPlayUnderflow: 0.1,
  inPlayOverflow: 1,
  bufferWhenWaiting: false,
  reachEndOnlyWhenEnded: false,
  endFudge: 0.2,
};

/** Cuối của đoạn đã tải chứa currentTime, hoặc 0 nếu không có đoạn nào chứa nó. */
export function containingRangeEnd(t: number, ranges: readonly Range[]): number {
  for (const [s, e] of ranges) if (s <= t && e >= t) return e;
  return 0;
}

export function bufferAhead(snap: MediaSnapshot): number {
  const end = containingRangeEnd(snap.currentTime, snap.buffered);
  return end === 0 ? 0 : end - snap.currentTime;
}

/**
 * Đã tải tới cuối, hoặc playhead đã ở cuối. endTime = duration với video
 * thường, Infinity với live (nên live không bao giờ "tới cuối").
 */
export function reachedEnd(snap: MediaSnapshot, endTime: number, cfg: BufferingConfig): boolean {
  if (cfg.reachEndOnlyWhenEnded && !snap.ended) return false;
  const end = containingRangeEnd(snap.currentTime, snap.buffered);
  return Math.abs(end - endTime) <= cfg.endFudge || Math.abs(snap.currentTime - endTime) <= cfg.endFudge;
}

export function hasEnoughBuffer(snap: MediaSnapshot, threshold: number, endTime: number, cfg: BufferingConfig): boolean {
  if (reachedEnd(snap, endTime, cfg)) return true;
  // FB dùng "lớn hơn hẳn": đúng bằng ngưỡng vẫn là thiếu
  return containingRangeEnd(snap.currentTime, snap.buffered) - snap.currentTime > threshold;
}

export type DetectorState = { kind: 'paused' } | { kind: 'playing' } | { kind: 'buffering'; from: 'playing' | 'paused' | null };

export type MediaEventType = 'play' | 'playing' | 'pause' | 'waiting' | 'progress' | 'timeupdate' | 'seeking' | 'seeked' | 'canplay' | 'canplaythrough';

export function initialState(snap: MediaSnapshot, endTime: number, cfg: BufferingConfig): DetectorState {
  if (snap.paused) return { kind: 'paused' };
  return hasEnoughBuffer(snap, cfg.inPlayUnderflow, endTime, cfg) ? { kind: 'playing' } : { kind: 'buffering', from: null };
}

/** Một bước của máy trạng thái. Trả về chính `state` nếu không đổi. */
export function transition(state: DetectorState, event: MediaEventType, snap: MediaSnapshot, endTime: number, cfg: BufferingConfig): DetectorState {
  switch (state.kind) {
    case 'buffering': {
      if (event === 'pause' || snap.paused) return { kind: 'paused' };
      // kẹt giữa chừng thì đòi nhiều hơn (1 giây) mới thoát, tránh nhấp nháy
      const need = state.from === 'playing' ? cfg.inPlayOverflow : cfg.startUnderflow;
      return hasEnoughBuffer(snap, need, endTime, cfg) ? { kind: 'playing' } : state;
    }
    case 'paused': {
      if (event === 'play' || event === 'playing' || !snap.paused) {
        return hasEnoughBuffer(snap, cfg.startUnderflow, endTime, cfg) ? { kind: 'playing' } : { kind: 'buffering', from: 'paused' };
      }
      return state;
    }
    case 'playing': {
      if (event === 'pause' || snap.paused) return { kind: 'paused' };
      const waiting = cfg.bufferWhenWaiting && event === 'waiting';
      if (waiting || !hasEnoughBuffer(snap, cfg.inPlayUnderflow, endTime, cfg)) return { kind: 'buffering', from: 'playing' };
      return state;
    }
  }
}

export type BufferingSignal = { type: 'enter'; reason: 'in_play' | 'start/unpause' } | { type: 'leave' };

/** So hai trạng thái, ra tín hiệu vào/ra buffering (hoặc null). */
export function signalFor(prev: DetectorState, next: DetectorState): BufferingSignal | null {
  if (prev === next) return null;
  if (next.kind === 'buffering' && prev.kind !== 'buffering') return { type: 'enter', reason: prev.kind === 'playing' ? 'in_play' : 'start/unpause' };
  if (prev.kind === 'buffering' && next.kind !== 'buffering') return { type: 'leave' };
  return null;
}

/** Bộ máy thuần, không DOM: đưa sự kiện + ảnh chụp media vào, nhận tín hiệu ra. */
export function createBufferingMachine(first: MediaSnapshot, endTime: () => number, cfg: BufferingConfig = DEFAULT_CONFIG) {
  let state = initialState(first, endTime(), cfg);
  return {
    get state() {
      return state;
    },
    handle(event: MediaEventType, snap: MediaSnapshot): BufferingSignal | null {
      const next = transition(state, event, snap, endTime(), cfg);
      const sig = signalFor(state, next);
      state = next;
      return sig;
    },
  };
}

export function snapshotOf(media: HTMLMediaElement): MediaSnapshot {
  const buffered: Range[] = [];
  for (let i = 0; i < media.buffered.length; i++) buffered.push([media.buffered.start(i), media.buffered.end(i)]);
  return { paused: media.paused, ended: media.ended, currentTime: media.currentTime, buffered };
}

function throttle<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;
  return (...a: A) => {
    const now = Date.now();
    if (now - last >= ms) {
      last = now;
      fn(...a);
      return;
    }
    pending = a;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      last = Date.now();
      if (pending) fn(...pending);
      pending = null;
    }, ms - (now - last));
  };
}

export interface DetectorOptions {
  config?: Partial<BufferingConfig>;
  /** duration với video thường, Infinity với live */
  endTime?: () => number;
  /** Giấu sự kiện "playing" khỏi các listener khác khi máy vẫn coi là buffering. */
  suppressPlayingWhileBuffering?: boolean;
  onEnter?: (reason: 'in_play' | 'start/unpause') => void;
  onLeave?: () => void;
}

/** Gắn máy trạng thái vào một <video>/<audio> thật. Trả về hàm gỡ. */
export function attachBufferingDetector(media: HTMLMediaElement, opts: DetectorOptions = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...opts.config };
  const endTime = opts.endTime ?? (() => media.duration);
  const machine = createBufferingMachine(snapshotOf(media), endTime, cfg);
  let heldPlaying: Event | null = null;

  const run = (type: MediaEventType) => {
    const sig = machine.handle(type, snapshotOf(media));
    if (sig?.type === 'enter') opts.onEnter?.(sig.reason);
    if (sig?.type === 'leave') opts.onLeave?.();
    if (sig && machine.state.kind === 'playing' && heldPlaying) {
      // máy đã thật sự sang playing: phát lại "playing" đã giấu
      const ev = heldPlaying;
      heldPlaying = null;
      media.dispatchEvent(new Event(ev.type));
    }
    return machine.state;
  };
  const onEvent = (e: Event) => run(e.type as MediaEventType);
  const throttled = throttle(onEvent, 150);

  const cleanups: (() => void)[] = [];
  const on = (type: string, fn: (e: Event) => void) => {
    media.addEventListener(type, fn);
    cleanups.push(() => media.removeEventListener(type, fn));
  };
  on('pause', onEvent);
  on('play', onEvent);
  on('seeking', onEvent);
  on('seeked', onEvent);
  on('waiting', onEvent);
  on('progress', throttled);
  on('timeupdate', throttled);

  const parent = media.parentNode;
  if (opts.suppressPlayingWhileBuffering && parent) {
    // pha capture ở phần tử cha chạy trước listener gắn trên chính <video>,
    // kể cả với sự kiện không nổi bọt như "playing"
    const capture = (e: Event) => {
      if (e.target !== media || !e.isTrusted) return;
      if (run('playing').kind === 'buffering') {
        e.stopPropagation();
        heldPlaying = e;
      }
    };
    parent.addEventListener('playing', capture, true);
    cleanups.push(() => parent.removeEventListener('playing', capture, true));
  } else {
    on('playing', onEvent);
  }

  return {
    get state() {
      return machine.state;
    },
    destroy() {
      cleanups.forEach((c) => c());
    },
  };
}

/**
 * Mô phỏng một trình phát đơn giản để so sánh: mạng tải `downloadRate` giây
 * media mỗi giây thực, phát tiêu 1 giây/giây. "Trình duyệt" bắn waiting khi
 * hết buffer và playing khi có lại >= `resumeAt` giây.
 */
export interface SimTick {
  t: number;
  currentTime: number;
  bufferedEnd: number;
  nativeWaiting: boolean;
  detector: DetectorState['kind'];
}

export function simulate(downloadRates: number[], dt: number, duration: number, cfg: BufferingConfig = DEFAULT_CONFIG, resumeAt = 0.05) {
  let currentTime = 0;
  let bufferedEnd = 0;
  let nativeWaiting = true;
  const snap = (): MediaSnapshot => ({ paused: false, ended: currentTime >= duration, currentTime, buffered: bufferedEnd > 0 ? [[0, bufferedEnd]] : [] });
  const machine = createBufferingMachine({ ...snap(), paused: true }, () => duration, cfg);
  machine.handle('play', snap());
  const ticks: SimTick[] = [];
  let nativeToggles = 0;
  let detectorToggles = 0;
  let prevDetectorBuffering = machine.state.kind === 'buffering';
  for (let i = 0; i < downloadRates.length; i++) {
    bufferedEnd = Math.min(duration, bufferedEnd + downloadRates[i] * dt);
    let ev: MediaEventType = 'timeupdate';
    if (nativeWaiting && bufferedEnd - currentTime >= resumeAt) {
      nativeWaiting = false;
      nativeToggles++;
      ev = 'playing';
    }
    if (!nativeWaiting) {
      currentTime = Math.min(bufferedEnd, currentTime + dt);
      if (bufferedEnd - currentTime <= 1e-9 && currentTime < duration) {
        nativeWaiting = true;
        nativeToggles++;
        ev = 'waiting';
      }
    }
    machine.handle(ev, snap());
    const b = machine.state.kind === 'buffering';
    if (b !== prevDetectorBuffering) detectorToggles++;
    prevDetectorBuffering = b;
    ticks.push({ t: (i + 1) * dt, currentTime, bufferedEnd, nativeWaiting, detector: machine.state.kind });
  }
  return { ticks, nativeToggles, detectorToggles };
}
