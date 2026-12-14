/**
 * Biết khi một phần tử đổi kích thước, kể cả khi cửa sổ không đổi.
 *
 * Viết lại từ ý tưởng của ElementResizeEmitterX trong code Facebook: trước
 * ResizeObserver, mẹo là nhét một <iframe> vô hình phủ kín phần tử. Iframe có
 * window riêng, và window đó nhận sự kiện "resize" mỗi khi khung iframe đổi
 * cỡ, tức là mỗi khi phần tử chứa nó đổi cỡ. Mọi lần báo được gộp vào một
 * khung hình bằng requestAnimationFrame.
 */

export interface Size {
  width: number;
  height: number;
}

/**
 * Gộp nhiều lần gọi trong cùng một khung hình thành một lần. Bản gốc dùng một
 * cờ "đang chờ" và requestAnimationFrame y như vậy.
 */
export function coalesceToFrame(fn: () => void, raf: (cb: () => void) => unknown) {
  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    raf(() => {
      pending = false;
      fn();
    });
  };
  return schedule;
}

export type ResizeMode = 'observer' | 'iframe';

export interface ResizeEmitter {
  mode: ResizeMode;
  subscribe(cb: (size: Size) => void): () => void;
  /** Số lần sự kiện gốc bắn (trước khi gộp), để so hai cách. */
  rawCount(): number;
  destroy(): void;
}

function measure(el: HTMLElement): Size {
  return { width: el.clientWidth, height: el.clientHeight };
}

/**
 * mode 'observer': ResizeObserver (mặc định khi có).
 * mode 'iframe': mẹo của bản gốc. Phần tử phải có position khác static, vì
 * iframe dùng position: absolute với inset 0 để phủ kín; bản gốc kiểm tra
 * điều này bằng invariant ngay trong constructor.
 */
export function createResizeEmitter(el: HTMLElement, mode: ResizeMode = typeof ResizeObserver === 'function' ? 'observer' : 'iframe'): ResizeEmitter {
  const subs = new Set<(s: Size) => void>();
  let raw = 0;
  const fire = coalesceToFrame(() => {
    const s = measure(el);
    subs.forEach((cb) => cb(s));
  }, (cb) => requestAnimationFrame(cb));

  let teardown = () => {};

  if (mode === 'observer') {
    const ro = new ResizeObserver(() => {
      raw++;
      fire();
    });
    ro.observe(el);
    teardown = () => ro.disconnect();
  } else {
    if (getComputedStyle(el).position === 'static') {
      throw new Error('createResizeEmitter(iframe): phần tử cần position khác static');
    }
    const frame = el.ownerDocument.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.title = '';
    frame.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none;z-index:-1;visibility:hidden;';
    let win: Window | null = null;
    const onResize = () => {
      raw++;
      fire();
    };
    frame.onload = () => {
      fire();
      try {
        win = frame.contentWindow;
        // Đọc document để chắc là cùng origin; khác origin thì ném lỗi.
        void win?.document;
      } catch {
        win = null;
        return;
      }
      win?.addEventListener('resize', onResize);
    };
    el.appendChild(frame);
    teardown = () => {
      // Bản gốc kiểm tra `iframe.document !== undefined` trước khi gỡ listener.
      // Phần tử <iframe> không có thuộc tính `document` (chỉ có contentDocument),
      // nên điều kiện luôn sai và listener không bao giờ được gỡ chủ động; may
      // là gỡ iframe khỏi DOM thì window của nó cũng mất theo.
      win?.removeEventListener('resize', onResize);
      frame.remove();
    };
  }

  return {
    mode,
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    rawCount: () => raw,
    destroy: () => {
      subs.clear();
      teardown();
    },
  };
}
