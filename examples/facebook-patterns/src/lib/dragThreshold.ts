/**
 * Phân biệt "bấm" và "kéo" bằng một ngưỡng khoảng cách, tách khỏi DOM để test được.
 *
 * - `down` ghi điểm bắt đầu. Ngưỡng 0 thì bắt đầu kéo ngay; ngưỡng lớn hơn 0 thì chờ con trỏ đi đủ xa.
 * - `move` chưa đủ ngưỡng thì bỏ qua; vừa đủ thì gọi `onStart` một lần, sau đó mọi `move` đi vào `onUpdate`.
 * - `up` gọi `onEnd` nếu đã kéo, gọi `onClick` nếu chưa kéo.
 * - `onStart` trả `false` để từ chối: cử chỉ chuyển sang `rejected`, không hỏi lại, thả ra không thành click.
 * - Chỉ nút chính (button 0) mới bắt đầu; `cancel()` (pointercancel, Escape, mất focus) kết thúc với `cancelled`.
 *
 * `legacy: true` tái hiện bản gốc: nút nào cũng bắt đầu, `onStart` bị từ chối thì mỗi lần `move` sau đó hỏi lại,
 * thả ra lại thành click, và không có `cancel`.
 *
 * Ý tưởng từ SimpleDrag của Facebook. Đây là bản viết lại.
 */

export interface GesturePoint {
  x: number;
  y: number;
  button?: number;
}

export type GestureState = 'idle' | 'pending' | 'dragging' | 'rejected';

export interface DragGestureOptions {
  /** khoảng cách tối thiểu (px) trước khi coi là kéo; 0 là kéo ngay khi nhấn */
  minDistance?: number;
  onPress?: (p: GesturePoint) => void;
  /** trả `false` để từ chối cử chỉ này */
  onStart?: (p: GesturePoint, origin: GesturePoint) => boolean | void;
  onUpdate?: (p: GesturePoint, delta: { dx: number; dy: number }) => void;
  onEnd?: (p: GesturePoint | null, info: { cancelled: boolean }) => void;
  onClick?: (p: GesturePoint) => void;
  legacy?: boolean;
}

export interface DragGesture {
  down(p: GesturePoint): boolean;
  move(p: GesturePoint): void;
  up(p: GesturePoint): void;
  cancel(): void;
  readonly state: GestureState;
  readonly startCalls: number;
  setMinDistance(px: number): void;
}

export function createDragGesture(options: DragGestureOptions = {}): DragGesture {
  const legacy = !!options.legacy;
  let minDistance = Math.max(0, options.minDistance ?? 0);
  let state: GestureState = 'idle';
  let origin: GesturePoint | null = null;
  let startCalls = 0;

  const askStart = (p: GesturePoint): boolean => {
    startCalls++;
    return options.onStart?.(p, origin!) !== false;
  };

  const reset = () => {
    state = 'idle';
    origin = null;
  };

  return {
    down(p) {
      if (state !== 'idle') return false;
      if (!legacy && (p.button ?? 0) !== 0) return false;
      origin = { x: p.x, y: p.y };
      options.onPress?.(p);
      if (minDistance === 0) {
        if (askStart(p)) state = 'dragging';
        else if (legacy) {
          // bản gốc: start bị từ chối ngay lúc nhấn thì bỏ hẳn, không nghe move/up
          origin = null;
          return false;
        } else state = 'rejected';
      } else state = 'pending';
      return true;
    },
    move(p) {
      if (!origin) return;
      if (state === 'rejected' && !legacy) return;
      if (state === 'pending' || (legacy && state === 'rejected')) {
        if (Math.hypot(p.x - origin.x, p.y - origin.y) < minDistance) return;
        if (!askStart(p)) {
          state = legacy ? 'pending' : 'rejected';
          return;
        }
        state = 'dragging';
      }
      if (state === 'dragging') options.onUpdate?.(p, { dx: p.x - origin.x, dy: p.y - origin.y });
    },
    up(p) {
      if (!origin) return;
      const s = state;
      reset();
      if (s === 'dragging') options.onEnd?.(p, { cancelled: false });
      else if (s === 'pending' || (legacy && s === 'rejected')) options.onClick?.(p);
    },
    cancel() {
      if (legacy || !origin) return;
      const s = state;
      reset();
      if (s === 'dragging') options.onEnd?.(null, { cancelled: true });
    },
    get state() {
      return state;
    },
    get startCalls() {
      return startCalls;
    },
    setMinDistance(px) {
      minDistance = Math.max(0, px);
    },
  };
}

/**
 * Gắn cử chỉ vào một phần tử bằng Pointer Events: pointer capture để không mất `up` khi con trỏ ra khỏi phần tử,
 * `pointercancel` và Escape gọi `cancel()`. Trả về hàm gỡ.
 */
export function attachDragGesture(el: HTMLElement, gesture: DragGesture): () => void {
  let pointerId = -1;
  const pt = (e: PointerEvent): GesturePoint => ({ x: e.clientX, y: e.clientY, button: e.button });
  const onDown = (e: PointerEvent) => {
    if (pointerId !== -1 || !gesture.down(pt(e))) return;
    pointerId = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerId === pointerId) gesture.move(pt(e));
  };
  const finish = (e: PointerEvent, cancelled: boolean) => {
    if (e.pointerId !== pointerId) return;
    pointerId = -1;
    if (cancelled) gesture.cancel();
    else gesture.up(pt(e));
  };
  const onUp = (e: PointerEvent) => finish(e, false);
  const onCancel = (e: PointerEvent) => finish(e, true);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && pointerId !== -1) {
      pointerId = -1;
      gesture.cancel();
    }
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey);
  };
}
