/**
 * Gọi lại khi một phần tử được gắn vào document, dùng chung MỘT MutationObserver cho mọi lời chờ.
 *
 * - Phần tử đã nằm trong document thì gọi ngay, trả về `remove()` rỗng.
 * - Chưa thì ghi vào Map phần tử → danh sách callback. Lời chờ đầu tiên mới bật observer
 *   (`childList` + `subtree` trên cả document); lời chờ cuối cùng được gọi hoặc huỷ thì tắt nó.
 * - Mỗi lô thay đổi: với từng nút vừa thêm, phần tử nào nằm trong nút đó thì gỡ lời chờ và gọi callback
 *   (lỗi trong một callback không chặn các callback khác).
 * - Bản gốc gỡ từng callback khỏi mảng trong lúc đang duyệt chính mảng đó bằng `forEach`, nên phần tử có
 *   hai lời chờ chỉ được gọi lời thứ nhất; lời thứ hai nằm lại và giữ observer chạy. Ở đây chụp mảng
 *   trước khi gọi. `legacySpliceBug: true` giữ cách gốc để xem.
 * - Phần DOM được bơm vào (`contains`, `isAttached`, `observe`) để chạy được trong test không có DOM.
 *
 * Ý tưởng từ onAttachedToDOM của Facebook. Đây là bản viết lại.
 */

export interface AttachDeps<N> {
  isAttached: (el: N) => boolean;
  contains: (ancestor: N, el: N) => boolean;
  /** Bật theo dõi; `onAdded` nhận các nút vừa thêm của mỗi lô. Trả hàm tắt. */
  observe: (onAdded: (nodes: N[]) => void) => () => void;
  onError?: (e: unknown) => void;
}

export function createAttachWatcher<N>(deps: AttachDeps<N>, o: { legacySpliceBug?: boolean } = {}) {
  const waiting = new Map<N, Array<() => void>>();
  let stop: (() => void) | null = null;

  const drop = (el: N, cb: () => void) => {
    const list = waiting.get(el);
    if (!list) return;
    const i = list.indexOf(cb);
    if (i !== -1) list.splice(i, 1);
    if (list.length === 0) waiting.delete(el);
    if (waiting.size === 0 && stop) {
      stop();
      stop = null;
    }
  };
  const call = (cb: () => void) => {
    try {
      cb();
    } catch (e) {
      deps.onError?.(e);
    }
  };
  const onAdded = (nodes: N[]) => {
    for (const node of nodes) {
      waiting.forEach((list, el) => {
        if (!deps.contains(node, el)) return;
        const cbs = o.legacySpliceBug ? list : list.slice();
        cbs.forEach((cb) => (drop(el, cb), call(cb)));
      });
      if (waiting.size === 0) return;
    }
  };

  function onAttached(el: N, cb: () => void): { remove: () => void } {
    if (deps.isAttached(el)) {
      cb();
      return { remove: () => {} };
    }
    if (waiting.size === 0) stop = deps.observe(onAdded);
    const list = waiting.get(el) ?? [];
    waiting.set(el, list);
    list.push(cb);
    let removed = false;
    return {
      remove: () => {
        if (removed) return;
        removed = true;
        drop(el, cb);
      },
    };
  }

  return {
    onAttached,
    get pending() {
      let n = 0;
      waiting.forEach((l) => (n += l.length));
      return n;
    },
    get observing() {
      return stop !== null;
    },
  };
}

/** Bản dùng DOM thật. Trả null khi không có MutationObserver (SSR, trình duyệt rất cũ). */
export function domAttachWatcher(o: { legacySpliceBug?: boolean } = {}) {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return null;
  return createAttachWatcher<Node>(
    {
      isAttached: (el) => document.documentElement.contains(el),
      contains: (a, el) => a.contains(el),
      observe: (onAdded) => {
        const mo = new MutationObserver((records) => onAdded(records.flatMap((r) => Array.from(r.addedNodes))));
        mo.observe(document, { childList: true, subtree: true });
        return () => mo.disconnect();
      },
    },
    o,
  );
}
