/**
 * Biết khi nào vị trí các phần tử CÓ THỂ đã đổi, để vòng lặp animation không phải đo lại mỗi khung.
 * Theo ý tưởng customEmoji/layoutWatch.ts của Telegram Web K. Viết lại từ đầu.
 */
const MUTATIONS: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  // không có aria-* và data-*: chúng đổi suốt mà chẳng làm gì nhúc nhích
  attributeFilter: ['class', 'style', 'hidden', 'dir', 'src', 'width', 'height', 'open'],
};
/** transition trên các thuộc tính này thì phần tử mới di chuyển; color hay opacity thì không */
const MOVES = /^(transform|translate|scale|rotate|width|height|m(in|ax)-|inset|top|left|right|bottom|margin|padding|font-size|line-height|flex|grid|gap)/;

export class LayoutWatch {
  private changed = true;
  private moving = new Map<EventTarget, number>();
  private measuredAt = 0;
  private observer = new MutationObserver(() => (this.changed = true));
  private abort = new AbortController();
  private root: HTMLElement;
  private maxAge: number;

  /**
   * maxAge: quá lâu thì đo lại dù không thấy gì đổi, cho những thứ lọt lưới (ảnh vừa tải, font vừa tới).
   * maxMotion: một chuyển động tối đa kéo dài bao lâu, phòng khi sự kiện kết thúc không bao giờ tới.
   */
  constructor(root: HTMLElement, { maxAge = 1000, maxMotion = 1000 } = {}) {
    this.root = root;
    this.maxAge = maxAge;
    const on = <E extends Event>(target: EventTarget, types: string, handler: (event: E) => void) => {
      const options = { capture: true, passive: true, signal: this.abort.signal };
      for (const type of types.split(' ')) target.addEventListener(type, handler as EventListener, options);
    };
    const touch = () => (this.changed = true);
    on(document, 'scroll', touch); // capture: bắt được cả cuộn trong khung con
    on(window, 'resize', touch);
    on<TransitionEvent>(root, 'transitionrun', ({ target, propertyName }) => {
      if (target && MOVES.test(propertyName)) this.moving.set(target, performance.now() + maxMotion);
    });
    on(root, 'animationstart', ({ target }) => void (target && this.moving.set(target, performance.now() + maxMotion)));
    on(root, 'transitionend transitioncancel animationend animationcancel', ({ target }) => {
      if (target && this.moving.delete(target)) this.changed = true; // vị trí cuối cùng
    });
    this.observer.observe(root, MUTATIONS);
  }

  /** Chạy hàm đo nếu cần. Trả về true nếu đã đo. Gọi ở đầu khung hình. */
  measure(read: () => void) {
    const now = performance.now();
    for (const [target, until] of this.moving) if (until <= now) this.moving.delete(target);
    if (!this.changed && !this.moving.size && now - this.measuredAt < this.maxAge) return false;
    // những gì chính hàm đo gây ra không tính là thay đổi
    this.observer.disconnect();
    read();
    this.observer.observe(this.root, MUTATIONS);
    this.changed = false;
    this.measuredAt = now;
    return true;
  }

  stop() {
    this.observer.disconnect();
    this.abort.abort();
  }
}
