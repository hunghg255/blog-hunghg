/**
 * Viết lại ý tưởng của `VideoPlayerUserInteractionCounter` + `useVideoPlayerDefaultControlsVisibility`
 * (facebook.com): thanh điều khiển video tự ẩn sau vài giây, nhưng không được ẩn khi người dùng đang
 * kéo thanh tua, kéo âm lượng, mở menu cài đặt hay đang di chuột trên video. Thay vì mỗi nơi tự báo
 * "đừng ẩn", mỗi nơi báo "tương tác TÊN X bắt đầu / kết thúc", và bộ đếm giữ một Set các tên đang diễn ra:
 * - Set theo tên, nên báo "bắt đầu" hai lần cho cùng một tên vẫn chỉ tính một;
 * - hook của từng nơi chỉ báo khi cờ đổi giá trị; lần render đầu chỉ báo nếu cờ đang bật;
 * - tên không được đổi giữa các lần render (đổi tên sẽ để lại tên cũ trong Set mãi), nên đổi tên là lỗi;
 * - lúc unmount, nếu tương tác đang diễn ra thì báo "kết thúc" (menu bị gỡ khi đang mở vẫn được dọn);
 * - còn ít nhất một tương tác → thanh điều khiển hiện.
 * Khác bản gốc: tách phần đếm ra lớp thuần để test; hook lưu giá trị trước bằng ref của chính nó;
 * lúc unmount dùng callback mới nhất (bản gốc dùng callback lúc mount) và xoá giá trị trước, để khi
 * effect chạy lại (StrictMode) tương tác đang bật được báo lại.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export type InteractionType = 'started' | 'happening' | 'ended';

export interface InteractionEvent {
  name: string;
  type: InteractionType;
}

export type OnInteraction = (e: InteractionEvent) => void;

export class InteractionTracker {
  private readonly ongoing = new Set<string>();

  /** trả về số tương tác đang diễn ra sau sự kiện */
  handle(e: InteractionEvent): number {
    if (e.type === 'started' || e.type === 'happening') this.ongoing.add(e.name);
    else this.ongoing.delete(e.name);
    return this.ongoing.size;
  }

  get size(): number {
    return this.ongoing.size;
  }

  names(): string[] {
    return [...this.ongoing];
  }
}

export function useInteractionCounter(): { onInteraction: OnInteraction; ongoingCount: number; names: () => string[] } {
  const tracker = useRef<InteractionTracker | null>(null);
  if (tracker.current === null) tracker.current = new InteractionTracker();
  const [ongoingCount, setCount] = useState(0);
  const onInteraction = useCallback<OnInteraction>((e) => setCount(tracker.current!.handle(e)), []);
  const names = useCallback(() => tracker.current!.names(), []);
  return { onInteraction, ongoingCount, names };
}

/**
 * Báo một tương tác có tên cố định. `active` là cờ "đang tương tác" của nơi gọi, ví dụ đang kéo.
 */
export function useUserInteraction(name: string, active: boolean, onInteraction: OnInteraction | undefined): void {
  const nameRef = useRef(name);
  useEffect(() => {
    if (name !== nameRef.current) {
      throw new Error(`Tên tương tác không được đổi giữa các lần render ('${nameRef.current}' -> '${name}').`);
    }
  }, [name]);

  const cbRef = useRef(onInteraction);
  useEffect(() => {
    cbRef.current = onInteraction;
  }, [onInteraction]);

  const prev = useRef<boolean | null>(null);
  const reported = useRef(false);
  useEffect(() => {
    const cb = cbRef.current;
    const before = prev.current;
    prev.current = active;
    if (!cb || before === active) return;
    if (active) {
      reported.current = true;
      cb({ name: nameRef.current, type: 'started' });
    } else if (before !== null) {
      reported.current = false;
      cb({ name: nameRef.current, type: 'ended' });
    }
  }, [active]);

  useEffect(() => {
    return () => {
      const cb = cbRef.current;
      if (cb && reported.current) cb({ name: nameRef.current, type: 'ended' });
      reported.current = false;
      // để lần mount lại (StrictMode chạy effect hai lần) coi như lần render đầu và báo lại "bắt đầu"
      prev.current = null;
    };
  }, []);
}

export interface ControlsState {
  /** ép hiện hoặc ép ẩn; undefined là để tự quyết */
  forceVisible?: boolean;
  /** quảng cáo chèn giữa đang bắt đầu */
  adStarting: boolean;
  ongoingInteractions: number;
  /** vừa được bật hiện (ví dụ lúc mount), tự tắt sau 5 giây nếu video đang chạy */
  recentlyShown: boolean;
  paused: boolean;
  ended: boolean;
  /** hết cả danh sách phát, không còn video tiếp theo */
  playbackEnded: boolean;
}

export const CONTROLS_HIDE_MS = 5000;

export function controlsVisible(s: ControlsState): boolean {
  if (s.forceVisible === true || s.forceVisible === false) return s.forceVisible;
  if (s.adStarting) return false;
  if (s.ongoingInteractions > 0 || s.recentlyShown) return true;
  if (s.paused) return s.ended ? s.playbackEnded : true;
  return false;
}
