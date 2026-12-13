/**
 * Viết lại ý tưởng của `VideoPlayerPointerDrag` + `VideoPlayerScrubber.react` (facebook.com):
 * thanh tua video kéo được bằng chuột, chạm và bàn phím.
 * - Trạng thái kéo là một reducer trả lại ĐÚNG object cũ khi không có gì đổi, nên
 *   mousemove dày đặc không gây render thừa;
 * - mỗi lần đổi ghi một "hiệu ứng cuối" (start / move / end / cancel), component
 *   phát callback từ đó thay vì gọi thẳng trong handler;
 * - toạ độ chuột đổi thành tỉ lệ [0, 1] theo hình chữ nhật của thanh, hình chữ nhật được
 *   cache và chỉ đo lại khi bắt đầu kéo, khi rê chuột vào, hoặc khi kích thước đổi;
 * - thả chuột xong, thanh vẫn hiện vị trí vừa kéo cho tới khi video báo currentTime mới
 *   (không thì thanh giật về chỗ cũ trong lúc video đang seek);
 * - phím: ← → lùi/tới 5 giây (10 giây với phát trực tiếp), Home/End, kẹp trong [0, duration − 0.01].
 * Khác bản gốc: dùng Pointer Events + setPointerCapture thay cho gắn mousemove/mouseup lên window.
 */

export type DragEffect = 'none' | 'start' | 'move' | 'end' | 'cancel';

export interface DragState {
  dragging: boolean;
  ratio: number | null;
  lastEffect: DragEffect;
  /** Đếm số lần đổi để effect phát callback đúng một lần cho mỗi thay đổi. */
  version: number;
}

export type DragAction =
  | { type: 'down'; ratio: number }
  | { type: 'move'; ratio: number }
  | { type: 'up'; ratio?: number }
  | { type: 'cancel' };

export const initialDrag: DragState = { dragging: false, ratio: null, lastEffect: 'none', version: 0 };

export function dragReducer(s: DragState, a: DragAction): DragState {
  switch (a.type) {
    case 'down':
      return { dragging: true, ratio: a.ratio, lastEffect: 'start', version: s.version + 1 };
    case 'move':
      // không kéo, hoặc tỉ lệ y hệt: trả lại object cũ, React bỏ qua render
      if (!s.dragging || s.ratio === a.ratio) return s;
      return { ...s, ratio: a.ratio, lastEffect: 'move', version: s.version + 1 };
    case 'up':
      if (!s.dragging) return s;
      return { dragging: false, ratio: a.ratio ?? s.ratio, lastEffect: 'end', version: s.version + 1 };
    case 'cancel':
      if (!s.dragging) return s;
      return { dragging: false, ratio: null, lastEffect: 'cancel', version: s.version + 1 };
  }
}

export interface RectLike {
  left: number;
  width: number;
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Toạ độ x của con trỏ thành tỉ lệ trên thanh; thanh rộng 0 trả 0 thay vì NaN. */
export function pointerRatio(clientX: number, rect: RectLike, rtl = false): number {
  if (rect.width <= 0) return 0;
  const r = clamp((clientX - rect.left) / rect.width, 0, 1);
  return rtl ? 1 - r : r;
}

/** Cache hình chữ nhật: đo một lần, đánh dấu cũ khi cần, đo lại ở lần đọc kế tiếp. */
export function createRectCache(measure: () => RectLike) {
  let rect: RectLike | null = null;
  let measures = 0;
  return {
    get(): RectLike {
      if (!rect) {
        rect = measure();
        measures++;
      }
      return rect;
    },
    invalidate() {
      rect = null;
    },
    get measures() {
      return measures;
    },
  };
}

export interface SeekKeyOptions {
  currentTime: number;
  duration: number;
  live?: boolean;
}

/** Thời điểm mới cho một phím, hoặc null nếu phím không thuộc thanh tua. */
export function keyToTime(key: string, o: SeekKeyOptions): number | null {
  const step = o.live ? 10 : 5;
  const max = Math.max(0, o.duration - 0.01); // seek đúng duration làm nhiều trình duyệt báo "ended"
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(o.currentTime + step, 0, max);
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(o.currentTime - step, 0, max);
    case 'Home':
      return 0;
    case 'End':
      return max;
    default:
      return null;
  }
}

/**
 * Tỉ lệ thanh nên hiện. Khi đang kéo: tỉ lệ kéo. Khi vừa thả và đang chờ seek: vẫn giữ tỉ lệ kéo
 * cho tới khi currentTime khác với giá trị lúc thả (video đã nhảy tới chỗ mới).
 */
export interface DisplayInput {
  drag: DragState;
  currentTime: number;
  duration: number;
  /** currentTime ghi lại đúng lúc thả chuột, null nếu không chờ seek. */
  timeAtRelease: number | null;
}

export function displayRatio(i: DisplayInput): number {
  const playing = i.duration > 0 ? clamp(i.currentTime / i.duration, 0, 1) : 0;
  if (i.drag.dragging && i.drag.ratio !== null) return i.drag.ratio;
  if (i.timeAtRelease !== null && i.currentTime === i.timeAtRelease && i.drag.ratio !== null) return i.drag.ratio;
  return playing;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Thuộc tính ARIA cho phần tử role="slider". */
export function sliderAria(currentTime: number, duration: number) {
  return {
    role: 'slider' as const,
    'aria-valuemin': 0,
    'aria-valuemax': Math.round(duration),
    'aria-valuenow': Math.round(currentTime),
    'aria-valuetext': `${formatTime(currentTime)} / ${formatTime(duration)}`,
  };
}
