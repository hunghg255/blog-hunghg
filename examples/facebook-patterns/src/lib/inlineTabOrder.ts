/**
 * Cho một popover gắn ở cuối <body> (portal) đứng "trong dòng" thứ tự Tab,
 * ngay sau (hoặc ngay trước) nút mở nó.
 * Ý tưởng từ ContextualLayerInlineTabOrder của Facebook: tắt Tab của các phần tử
 * trong layer (tabindex=-1, nhớ giá trị cũ), gắn aria-owns lên nút mở, rồi tự
 * chuyển focus ở các mép. Đây là bản viết lại, không phải mã của Meta.
 */

export type Placement = 'after' | 'before';

/**
 * Thứ tự Tab "ảo": chèn danh sách phần tử của layer vào ngay sau
 * (hoặc ngay trước) nút mở trong thứ tự Tab của trang.
 * Generic để kiểm thử được bằng chuỗi thay cho phần tử DOM.
 */
export function virtualTabOrder<T>(page: readonly T[], trigger: T, layer: readonly T[], placement: Placement = 'after'): T[] {
  const i = page.indexOf(trigger);
  if (i === -1 || layer.length === 0) return page.slice();
  const at = placement === 'after' ? i + 1 : i;
  return [...page.slice(0, at), ...layer, ...page.slice(at)];
}

/** Phần tử kế tiếp (hoặc trước đó với Shift) trong thứ tự ảo; null nếu ra khỏi mép trang. */
export function nextInOrder<T>(order: readonly T[], current: T, shift: boolean): T | null {
  const i = order.indexOf(current);
  if (i === -1) return null;
  const j = shift ? i - 1 : i + 1;
  return j >= 0 && j < order.length ? order[j] : null;
}

/** Giá trị aria-owns mới sau khi thêm/bớt một id; giữ các id khác. */
export function updateOwns(current: string | null, id: string, add: boolean): string {
  const ids = (current ?? '').split(/\s+/).filter(Boolean);
  const without = ids.filter((x) => x !== id);
  return (add ? [...without, id] : without).join(' ');
}

const TABBABLE =
  'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

const MUTED = 'data-inline-tab-muted';

function isVisible(el: Element): boolean {
  return (el as HTMLElement).getClientRects().length > 0;
}

/** Các phần tử Tab tới được trong root, theo thứ tự DOM (bỏ qua tabindex dương cho đơn giản). */
export function findTabbables(root: ParentNode, opts: { includeMuted?: boolean } = {}): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    if (!isVisible(el)) return false;
    if (el.hasAttribute(MUTED)) return !!opts.includeMuted;
    return el.tabIndex >= 0;
  });
}

function mute(el: HTMLElement) {
  if (el.hasAttribute(MUTED)) return;
  el.setAttribute(MUTED, el.getAttribute('tabindex') ?? '');
  el.setAttribute('tabindex', '-1');
}

function unmute(el: HTMLElement) {
  const old = el.getAttribute(MUTED);
  if (old === null) return;
  if (old === '') el.removeAttribute('tabindex');
  else el.setAttribute('tabindex', old);
  el.removeAttribute(MUTED);
}

let idSeq = 0;

export interface InlineTabOrderOptions {
  trigger: HTMLElement;
  layer: HTMLElement;
  placement?: Placement;
  /** Gốc để tìm thứ tự Tab của trang, mặc định là document. */
  scope?: ParentNode;
  onMove?: (from: Element | null, to: HTMLElement) => void;
}

/**
 * Gọi khi layer vừa hiện. Trả về hàm dọn dẹp (gọi khi layer ẩn).
 * Trong lúc layer mở, phần tử của nó bị tắt Tab để trình duyệt không bao giờ
 * tự Tab vào chúng ở cuối trang; mọi bước Tab đi qua layer do ta tự xử lý.
 */
export function attachInlineTabOrder(opts: InlineTabOrderOptions): () => void {
  const { trigger, layer, placement = 'after', onMove } = opts;
  const scope = opts.scope ?? document;
  if (!layer.id) layer.id = `inline-layer-${++idSeq}`;
  const layerItems = () => {
    const items = findTabbables(layer, { includeMuted: true });
    // Layer không có gì để focus thì cho chính nó nhận focus, như bản gốc.
    if (items.length === 0) {
      if (!layer.hasAttribute('tabindex')) layer.setAttribute('tabindex', '-1');
      return [layer];
    }
    return items;
  };

  findTabbables(layer).forEach(mute);
  trigger.setAttribute('aria-owns', updateOwns(trigger.getAttribute('aria-owns'), layer.id, true));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const active = document.activeElement as HTMLElement | null;
    if (!active) return;
    // Nội dung layer có thể vừa render thêm: tắt Tab cho phần tử mới.
    findTabbables(layer).forEach(mute);
    const items = layerItems();
    const page = findTabbables(scope).filter((el) => !layer.contains(el));
    const order = virtualTabOrder<HTMLElement>(page, trigger, items, placement);
    const inLayer = layer.contains(active);
    // Chỉ can thiệp khi bước Tab ảo khác bước Tab mặc định của trình duyệt.
    const browserNext = inLayer ? undefined : nextInOrder(page, active, e.shiftKey);
    const target = nextInOrder(order, active, e.shiftKey);
    if (!inLayer && target === browserNext) return;
    // Ra khỏi mép trang: để trình duyệt đưa focus ra ngoài như thường.
    if (target === null) return;
    e.preventDefault();
    target.focus();
    onMove?.(active, target);
  };

  document.addEventListener('keydown', onKeyDown, true);

  return () => {
    document.removeEventListener('keydown', onKeyDown, true);
    findTabbables(layer, { includeMuted: true }).forEach(unmute);
    trigger.setAttribute('aria-owns', updateOwns(trigger.getAttribute('aria-owns'), layer.id, false));
    if (trigger.getAttribute('aria-owns') === '') trigger.removeAttribute('aria-owns');
  };
}
