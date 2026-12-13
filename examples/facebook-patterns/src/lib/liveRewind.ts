/**
 * Tua lại video đang phát trực tiếp (live rewind / DVR).
 *
 * - Trình phát chỉ cho tua trong "cửa sổ tua": từ đầu khoảng seekable đầu tiên tới cuối khoảng
 *   seekable cuối cùng. Khi buổi phát còn chạy, mép cuối (mép trực tiếp) tiến theo thời gian thực;
 *   với cửa sổ có giới hạn độ dài, mép đầu cũng trượt theo.
 * - Một cờ `rewind` cho biết người xem đang ở phía sau mép trực tiếp: lùi 10 giây, về đầu, xem lại
 *   hay tạm dừng thì bật; về trực tiếp thì tắt; tới 10 giây hay kéo thanh thì chỉ tắt khi điểm đích
 *   *đúng bằng* mép trực tiếp.
 * - Tạm dừng một buổi phát trực tiếp cũng tính là đang xem lại, vì lúc chạy tiếp người xem đã chậm hơn.
 * - Bản gốc so sánh bằng `===`. Tham số `tolerance` (giây) cho phép coi "đủ gần mép" là trực tiếp;
 *   để 0 là đúng như bản gốc.
 *
 * Ý tưởng từ useLiveRewindUtils của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface LiveState {
  /** mép đầu cửa sổ tua (giây) */
  start: number;
  /** mép trực tiếp (giây) */
  end: number;
  playhead: number;
  playing: boolean;
  rewind: boolean;
}

export type LiveEvent = 'forward_button' | 'back_button' | 'go_to_live' | 'go_to_beginning' | 'play' | 'pause' | 'replay' | 'scrub';

export interface Step {
  state: LiveState;
  event: LiveEvent;
  /** bản gốc có ghi log cho thao tác này không (xem lại và kéo thanh thì không) */
  logged: boolean;
}

export interface RewindOptions {
  step?: number;
  tolerance?: number;
}

const STEP = 10;

/** Cửa sổ tua từ danh sách khoảng seekable: đầu khoảng đầu, cuối khoảng cuối, bỏ qua lỗ ở giữa. */
export function windowOf(ranges: [number, number][]): { start: number; end: number } {
  if (ranges.length === 0) return { start: 0, end: 0 };
  return { start: ranges[0][0], end: ranges[ranges.length - 1][1] };
}

function atLive(t: number, s: LiveState, tolerance: number): boolean {
  return tolerance > 0 ? s.end - t <= tolerance : t === s.end;
}

export function forward(s: LiveState, o: RewindOptions = {}): Step {
  const target = Math.min(s.playhead + (o.step ?? STEP), s.end);
  const live = atLive(target, s, o.tolerance ?? 0);
  const state = live ? { ...s, playhead: s.end, rewind: false } : { ...s, playhead: target };
  return { state, event: 'forward_button', logged: true };
}

export function back(s: LiveState, o: RewindOptions = {}): Step {
  const target = Math.max(s.playhead - (o.step ?? STEP), s.start);
  return { state: { ...s, playhead: target, rewind: true }, event: 'back_button', logged: true };
}

export function goLive(s: LiveState): Step {
  return { state: { ...s, playhead: s.end, playing: true, rewind: false }, event: 'go_to_live', logged: true };
}

export function goStart(s: LiveState): Step {
  return { state: { ...s, playhead: s.start, rewind: true }, event: 'go_to_beginning', logged: true };
}

export function play(s: LiveState): Step {
  return { state: { ...s, playing: true }, event: 'play', logged: true };
}

export function pause(s: LiveState): Step {
  return { state: { ...s, playing: false, rewind: true }, event: 'pause', logged: true };
}

export function replay(s: LiveState): Step {
  return { state: { ...s, playhead: s.start, playing: true, rewind: true }, event: 'replay', logged: false };
}

/** Kéo thanh: vị trí tính từ mép đầu cửa sổ. */
export function scrub(s: LiveState, fromStart: number, o: RewindOptions = {}): Step {
  const target = Math.min(s.start + fromStart, s.end);
  const live = atLive(target, s, o.tolerance ?? 0);
  return { state: { ...s, playhead: live && o.tolerance ? s.end : target, rewind: !live }, event: 'scrub', logged: false };
}

/**
 * Thời gian trôi `dt` giây: mép trực tiếp tiến, mép đầu trượt nếu cửa sổ có giới hạn.
 * Đang phát mà không xem lại thì bám mép trực tiếp. Đầu phát rơi ra khỏi cửa sổ thì kéo về mép đầu
 * (đây là giả định của demo; mỗi trình phát xử lý chỗ này một kiểu).
 */
export function tick(s: LiveState, dt: number, windowLength = Infinity): LiveState {
  const end = s.end + dt;
  const start = Math.max(s.start, end - windowLength);
  let playhead = s.playing ? s.playhead + dt : s.playhead;
  if (s.playing && !s.rewind) playhead = end;
  playhead = Math.min(Math.max(playhead, start), end);
  return { ...s, start, end, playhead };
}

export function behindLive(s: LiveState): number {
  return s.end - s.playhead;
}

export function initialLive(windowSeconds = 0): LiveState {
  return { start: 0, end: windowSeconds, playhead: windowSeconds, playing: true, rewind: false };
}
