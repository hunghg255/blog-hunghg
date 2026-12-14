/**
 * Đóng popover khi khung cuộn chứa nút mở bị cuộn đi: bản viết lại ý tưởng của hai behavior
 * ContextualLayerHideOnScrollOut và ContextualLayerHideOnScrollToBorder (Facebook). Viết lại từ đầu.
 * Hai hàm `legacy*` mô phỏng điều kiện của bản gốc: chúng đo khung của chính popover, không đo nút mở.
 */

export interface Rect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** Bản gốc "scroll out": popover nằm hẳn ngoài khung cuộn theo một trục thì đóng. */
export function legacyOut(content: Rect, parent: Rect): boolean {
  const vertical = content.bottom <= parent.top || content.top >= parent.bottom;
  const horizontal = content.right <= parent.left || content.left >= parent.right;
  return vertical || horizontal;
}

/** Bản gốc "scroll to border": popover chạm hoặc vượt một mép của khung cuộn thì đóng (so sánh có dấu bằng). */
export function legacyBorder(content: Rect, parent: Rect): boolean {
  const vertical = content.bottom >= parent.bottom || content.top <= parent.top;
  const horizontal = content.left <= parent.left || content.right >= parent.right;
  return vertical || horizontal;
}

/** Giao của nhiều hình chữ nhật, null nếu rỗng. Dùng để cắt nút mở qua mọi khung cuộn lồng nhau. */
export function intersect(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let r = { ...rects[0] };
  for (const x of rects.slice(1)) {
    r = { top: Math.max(r.top, x.top), left: Math.max(r.left, x.left), bottom: Math.min(r.bottom, x.bottom), right: Math.min(r.right, x.right) };
  }
  return r.bottom > r.top && r.right > r.left ? r : null;
}

export type Policy = 'out' | 'clipped';

export interface HideOptions {
  /** `out`: đóng khi nút mở khuất hẳn. `clipped`: đóng khi nút mở bị che một phần quá `tolerance`. */
  policy?: Policy;
  /** Số pixel nút mở được phép bị che trước khi tính là "bị cắt". Mặc định 2. */
  tolerance?: number;
}

/**
 * Quyết định theo nút mở chứ không theo popover: popover có thể được portal ra ngoài khung cuộn và
 * tràn ra khỏi nó ngay từ đầu, còn nút mở mới là thứ người dùng đang nhìn.
 * `parents` là các khung cuộn từ trong ra ngoài (có thể nhiều hơn một).
 */
export function shouldHide(anchor: Rect, parents: readonly Rect[], options: HideOptions = {}): boolean {
  const { policy = 'out', tolerance = 2 } = options;
  const seen = intersect([anchor, ...parents]);
  if (!seen) return true;
  if (policy === 'out') return false;
  const h = anchor.bottom - anchor.top;
  const w = anchor.right - anchor.left;
  return seen.bottom - seen.top < h - tolerance || seen.right - seen.left < w - tolerance;
}

/** Các phần tử tổ tiên có thể cuộn, từ trong ra ngoài, không gồm window. */
export function scrollParents(el: Element): Element[] {
  const out: Element[] = [];
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll|overlay)/.test(s.overflowY + s.overflowX)) out.push(p);
  }
  return out;
}

const toRect = (r: DOMRect): Rect => ({ top: r.top, left: r.left, bottom: r.bottom, right: r.right });

/**
 * Gắn vào một popover đang mở. Nghe scroll trên mọi khung cuộn tổ tiên, gom về một lần đo mỗi khung
 * hình, gọi `onHide` một lần rồi tự gỡ. Trả về hàm gỡ.
 */
export function hideOnScroll(anchor: Element, onHide: () => void, options: HideOptions = {}): () => void {
  const parents = scrollParents(anchor);
  if (parents.length === 0) return () => {};
  let frame = 0;
  let done = false;
  const check = () => {
    frame = 0;
    const hide = shouldHide(
      toRect(anchor.getBoundingClientRect()),
      parents.map((p) => toRect(p.getBoundingClientRect())),
      options,
    );
    if (hide && !done) {
      done = true;
      stop();
      onHide();
    }
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  for (const p of parents) p.addEventListener('scroll', onScroll, { passive: true });
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    for (const p of parents) p.removeEventListener('scroll', onScroll);
  }
  return stop;
}
