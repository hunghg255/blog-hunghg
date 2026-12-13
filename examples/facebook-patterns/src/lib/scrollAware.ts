/**
 * Viết lại ý tưởng của `ScrollAwareDOM` (facebook.com): bọc các thao tác sửa DOM (chèn, thay, xoá,
 * đặt nội dung) để khi phần bị sửa nằm PHÍA TRÊN chỗ người dùng đang đọc, trang tự cuộn bù đúng phần
 * chiều cao vừa đổi, chữ đang đọc không bị đẩy đi. Cách làm: đo chiều cao tài liệu trước và sau thao
 * tác, rồi cuộn thêm đúng phần chênh. Chỉ bù khi:
 * - phần tử đang hiển thị (có offsetParent), mép trên của nó không nằm dưới thanh cố định ở đầu trang,
 *   và mép dưới chưa chạm tới đáy khung nhìn (tức là phần tử nằm hẳn phía trên chỗ đang đọc); hoặc
 * - phần tử trước đó chưa hiển thị (vừa được chèn), sau thao tác thì hiển thị và nằm phía trên.
 * Nơi nghe sự kiện "scroll" được quyền từ chối bằng cách trả về false. Trên Safari đời Mac OS X 10.8
 * trở lên (cuộn bất đồng bộ) thì bỏ qua, chỉ chạy thao tác.
 * Khác bản gốc: phép đo đi qua một `env` truyền vào, nên chạy được trong một khung cuộn bất kỳ chứ
 * không chỉ cả trang; bù theo chiều dọc (bản gốc cuộn theo cả hai chiều).
 */

export interface ScrollEnv<E> {
  /** true thì không bù (bản gốc: Safari cuộn bất đồng bộ) */
  isAsyncScroll(): boolean;
  /** chiều cao toàn bộ nội dung cuộn được */
  contentHeight(): number;
  scrollBy(dy: number): void;
  /** toạ độ mép trên so với đỉnh khung nhìn */
  top(el: E): number;
  height(el: E): number;
  viewportHeight(): number;
  /** phần bị thanh cố định che ở đầu và ở đáy */
  boundsTop(): number;
  boundsBottom(): number;
  /** phần tử đang được hiển thị (bản gốc: có offsetParent) */
  isRendered(el: E): boolean;
}

export interface ScrollInfo<E> {
  delta: number;
  target: E;
}

export function startsBelowTop<E>(el: E, env: ScrollEnv<E>): boolean {
  return env.top(el) > env.boundsTop();
}

export function reachesBottom<E>(el: E, env: ScrollEnv<E>): boolean {
  return env.top(el) + env.height(el) >= env.viewportHeight() - env.boundsBottom();
}

export function createScrollAware<E>(env: ScrollEnv<E>, onScroll?: (info: ScrollInfo<E>) => boolean | void) {
  function monitor<T>(target: E | null, mutate: () => T): T {
    if (env.isAsyncScroll() || target == null) return mutate();
    const wasRendered = env.isRendered(target);
    if (wasRendered && (startsBelowTop(target, env) || reachesBottom(target, env))) return mutate();
    const before = env.contentHeight();
    const result = mutate();
    if (wasRendered || (env.isRendered(target) && !startsBelowTop(target, env))) {
      const delta = env.contentHeight() - before;
      if (onScroll?.({ delta, target }) !== false && delta !== 0) env.scrollBy(delta);
    }
    return result;
  }

  return {
    monitor,
    /** thao tác có nội dung mới: theo dõi nội dung mới (giống prependContent, insertBefore...) */
    insert<T>(content: E, mutate: () => T): T {
      return monitor(content, mutate);
    },
    /** thao tác trên phần tử có sẵn: theo dõi chính nó (giống setContent, remove, empty) */
    change<T>(el: E, mutate: () => T): T {
      return monitor(el, mutate);
    },
    /** thay phần tử cũ bằng mới: theo dõi phần tử mới nếu nó hiển thị, không thì theo dõi phần tử cũ */
    replace<T>(oldEl: E, newEl: E | null, isHidden: (el: E) => boolean, mutate: () => T): T {
      const watch = newEl == null || isHidden(newEl) ? oldEl : newEl;
      return monitor(watch, mutate);
    },
  };
}

/** env cho một khung cuộn thật trên trang */
export function elementScrollEnv(scroller: HTMLElement, opts: { boundsTop?: number; boundsBottom?: number; asyncScroll?: boolean } = {}): ScrollEnv<HTMLElement> {
  return {
    isAsyncScroll: () => opts.asyncScroll ?? false,
    contentHeight: () => scroller.scrollHeight,
    // 'instant': bỏ qua scroll-behavior: smooth của CSS, phép bù phải tức thì
    scrollBy: (dy) => scroller.scrollBy({ top: dy, behavior: 'instant' }),
    top: (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
    height: (el) => el.getBoundingClientRect().height,
    viewportHeight: () => scroller.clientHeight,
    boundsTop: () => opts.boundsTop ?? 0,
    boundsBottom: () => opts.boundsBottom ?? 0,
    isRendered: (el) => el.isConnected && el.offsetParent !== null,
  };
}
