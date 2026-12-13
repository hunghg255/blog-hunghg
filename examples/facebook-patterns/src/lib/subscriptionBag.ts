/**
 * Viết lại ý tưởng của `SubscriptionsHandler` (facebook.com): một túi giữ mọi thứ cần huỷ đăng ký
 * của một component, rồi thả hết trong một lần gọi.
 * - nhận bất kỳ đối tượng nào có một trong các hàm remove, reset, unsubscribe, cancel, dispose
 *   (thứ tự ưu tiên đúng như bản gốc); không có hàm nào thì ném lỗi ngay lúc thêm;
 * - đã thả (release) mà còn thêm thì huỷ NGAY thứ vừa thêm, thay vì giữ lại: lời gọi về muộn
 *   sau khi component bị gỡ không để lại listener mồ côi;
 * - engage() mở lại túi sau khi thả; releaseOne() huỷ và bỏ một thứ.
 * Khác bản gốc: bản gốc đặt mảng về null khi releaseOne bỏ thứ cuối cùng, nên túi bị coi như đã thả
 * và lần thêm sau bị huỷ ngay. Bản này giữ cờ `released` riêng; `legacyEmptyMeansReleased` bật lại
 * hành vi cũ để demo.
 *
 * Kèm `fitHeightToScreen`, phép tính của `LayerFitHeightToScreen` (menu dài tự giới hạn chiều cao
 * tới đáy màn hình), nơi túi này được dùng: resize, show, reposition cùng vào một túi.
 */

export interface Removable { remove(): void }
export interface Resettable { reset(): void }
export interface Unsubscribable { unsubscribe(): void }
export interface Cancelable { cancel(): void }
export interface Disposable { dispose(): void }
export type Subscription = Removable | Resettable | Unsubscribable | Cancelable | Disposable;

const METHODS = ['remove', 'reset', 'unsubscribe', 'cancel', 'dispose'] as const;

/** Tên hàm huỷ của một đối tượng, theo thứ tự ưu tiên của bản gốc; null nếu không có. */
export function disposerName(sub: unknown): (typeof METHODS)[number] | null {
  if (sub == null || (typeof sub !== 'object' && typeof sub !== 'function')) return null;
  for (const m of METHODS) if (typeof (sub as Record<string, unknown>)[m] === 'function') return m;
  return null;
}

function disposeOne(sub: Subscription): void {
  const name = disposerName(sub)!;
  (sub as unknown as Record<string, () => void>)[name]();
}

export interface SubscriptionBagOptions {
  /** Giống bản gốc: releaseOne bỏ thứ cuối cùng thì túi coi như đã thả. */
  legacyEmptyMeansReleased?: boolean;
}

export class SubscriptionBag {
  private subs: Subscription[] = [];
  private releasedFlag = false;
  private readonly legacy: boolean;

  constructor(opts: SubscriptionBagOptions = {}) {
    this.legacy = opts.legacyEmptyMeansReleased ?? false;
  }

  get released(): boolean {
    return this.releasedFlag;
  }

  get size(): number {
    return this.subs.length;
  }

  /** Thêm; túi đã thả thì huỷ ngay. Trả về số thứ bị huỷ ngay (0 nếu được giữ lại). */
  add(...subs: Subscription[]): number {
    for (const s of subs) {
      if (!disposerName(s)) throw new TypeError('SubscriptionBag: đối tượng không có hàm huỷ nào');
    }
    if (this.releasedFlag) {
      subs.forEach(disposeOne);
      return subs.length;
    }
    this.subs.push(...subs);
    return 0;
  }

  /** Mở lại túi sau khi thả. */
  engage(): void {
    this.releasedFlag = false;
  }

  /** Huỷ hết và đánh dấu đã thả. Gọi hai lần không sao. Lỗi của một thứ không chặn thứ sau. */
  release(): void {
    if (this.releasedFlag) return;
    const subs = this.subs;
    this.subs = [];
    this.releasedFlag = true;
    const errors: unknown[] = [];
    for (const s of subs) {
      try {
        disposeOne(s);
      } catch (e) {
        errors.push(e);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'SubscriptionBag: có lỗi khi huỷ');
  }

  /** Huỷ và bỏ một thứ. Trả về true nếu thứ đó có trong túi. */
  releaseOne(sub: Subscription): boolean {
    if (this.releasedFlag) return false;
    const i = this.subs.indexOf(sub);
    if (i === -1) return false;
    this.subs.splice(i, 1);
    disposeOne(sub);
    if (this.legacy && this.subs.length === 0) this.releasedFlag = true;
    return true;
  }
}

/** Biến một hàm gỡ (kiểu `useEffect` cleanup) thành Subscription. */
export function fromCleanup(fn: () => void): Removable {
  let done = false;
  return {
    remove() {
      if (done) return;
      done = true;
      fn();
    },
  };
}

/** addEventListener trả về Subscription. */
export function listen<K extends keyof WindowEventMap>(
  target: Window,
  type: K,
  handler: (e: WindowEventMap[K]) => void,
): Removable;
export function listen(target: EventTarget, type: string, handler: EventListener): Removable;
export function listen(target: EventTarget, type: string, handler: EventListener): Removable {
  target.addEventListener(type, handler);
  return fromCleanup(() => target.removeEventListener(type, handler));
}

/** Khoảng cách tối thiểu tới đáy màn hình của `LayerFitHeightToScreen`. */
export const FIT_BOTTOM_GAP = 12;

/**
 * Chiều cao tối đa để phần tử (đỉnh ở `elementTopInPage`) không vượt đáy khung nhìn.
 * Bản gốc: viewportH - (elementY - scrollY) - 12.
 */
export function fitHeightToScreen(elementTopInPage: number, scrollY: number, viewportHeight: number, gap = FIT_BOTTOM_GAP): number {
  return viewportHeight - (elementTopInPage - scrollY) - gap;
}
