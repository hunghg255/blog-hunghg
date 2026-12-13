/**
 * Viết lại ý tưởng của `ChatQuietLinks` (facebook.com, thanh chat dưới đáy trang): khi rê chuột lên
 * một thẻ `<a href>`, trình duyệt hiện địa chỉ ở góc dưới màn hình. Trong thanh chat, khung đó che
 * đúng chỗ người dùng đang nhìn.
 * - `removeEmptyHrefs`: gỡ `href` rỗng hoặc `"#"` (link chỉ để bắt click bằng JS), thêm `tabindex=0`
 *   để vẫn Tab tới được;
 * - `silenceLinks` (bản gốc chỉ làm kiểu này trên Chrome): link có địa chỉ thật thì cất `href` đi khi
 *   chuột vào, trả lại khi chuột ra. Khi nhấn chuột kèm Ctrl/Cmd/Shift/Alt, nhấn chuột giữa hay chuột
 *   phải (người dùng muốn hành vi của trình duyệt: mở tab mới, menu chuột phải), `href` được trả lại
 *   ngay. Click trái thường thì không: JS của trang tự xử lý;
 * - mỗi vùng gốc chỉ được gắn một lần.
 * Khác bản gốc: không dò trình duyệt; dùng WeakMap/WeakSet thay vì DataStore và id DOM; trả hàm gỡ;
 * thêm `role="button"` cho link đã gỡ href (bản gốc chỉ thêm tabindex).
 */

/** Phần của Element mà file này dùng; Element thật thoả kiểu này. */
export interface LinkLike {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  hasAttribute(name: string): boolean;
}

export interface RootLike {
  querySelectorAll(sel: string): ArrayLike<LinkLike>;
  addEventListener(type: string, fn: (e: QuietEvent) => void): void;
  removeEventListener(type: string, fn: (e: QuietEvent) => void): void;
}

export interface QuietEvent {
  /** thẻ <a> gần nhất chứa đích sự kiện, hoặc null */
  link: LinkLike | null;
  /** có phím bổ trợ, chuột giữa hoặc chuột phải: `isDefaultRequested` của bản gốc */
  wantsDefault: boolean;
}

export function wantsBrowserDefault(e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; button: number }): boolean {
  return e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button === 1 || e.button === 2;
}

export const isRealHref = (href: string | null): href is string => !!href && href !== '#';

/** Gỡ href khỏi các link khớp điều kiện. Trả số link đã sửa. */
export function removeHrefs(root: RootLike, keep: (href: string | null) => boolean = () => false): number {
  let n = 0;
  for (const a of Array.from(root.querySelectorAll('a'))) {
    const href = a.getAttribute('href');
    if (href == null || keep(href)) continue;
    a.removeAttribute('href');
    if (!a.hasAttribute('tabindex')) a.setAttribute('tabindex', '0');
    if (!a.hasAttribute('role')) a.setAttribute('role', 'button');
    n++;
  }
  return n;
}

export const removeEmptyHrefs = (root: RootLike) => removeHrefs(root, isRealHref);
export const removeAllHrefs = (root: RootLike) => removeHrefs(root);

const attached = new WeakSet<RootLike>();
const stash = new WeakMap<LinkLike, string>();

/** Đọc href đã cất (để test và demo). */
export const stashedHref = (a: LinkLike) => stash.get(a) ?? null;

export function silenceLinks(root: RootLike): () => void {
  if (attached.has(root)) return () => {};
  attached.add(root);
  const over = (e: QuietEvent) => {
    const a = e.link;
    if (!a) return;
    const href = a.getAttribute('href');
    if (isRealHref(href)) {
      stash.set(a, href);
      a.removeAttribute('href');
    }
  };
  const restore = (a: LinkLike | null) => {
    if (!a) return;
    const href = stash.get(a);
    if (href != null) {
      stash.delete(a);
      a.setAttribute('href', href);
    }
  };
  const out = (e: QuietEvent) => restore(e.link);
  const down = (e: QuietEvent) => {
    if (e.wantsDefault) restore(e.link);
  };
  root.addEventListener('mouseover', over);
  root.addEventListener('mouseout', out);
  root.addEventListener('mousedown', down);
  return () => {
    root.removeEventListener('mouseover', over);
    root.removeEventListener('mouseout', out);
    root.removeEventListener('mousedown', down);
    attached.delete(root);
  };
}

const roots = new WeakMap<HTMLElement, RootLike>();

/** Bọc một phần tử DOM thật thành RootLike (sự kiện được đổi sang QuietEvent). Cùng phần tử, cùng đối tượng. */
export function domRoot(el: HTMLElement): RootLike {
  const cached = roots.get(el);
  if (cached) return cached;
  const wrapped = new Map<(e: QuietEvent) => void, (e: Event) => void>();
  const root: RootLike = {
    querySelectorAll: (sel) => el.querySelectorAll(sel),
    addEventListener: (type, fn) => {
      const h = (e: Event) =>
        fn({
          link: (e.target as Element | null)?.closest?.('a') ?? null,
          wantsDefault: e instanceof MouseEvent && wantsBrowserDefault(e),
        });
      wrapped.set(fn, h);
      el.addEventListener(type, h);
    },
    removeEventListener: (type, fn) => {
      const h = wrapped.get(fn);
      if (h) el.removeEventListener(type, h);
    },
  };
  roots.set(el, root);
  return root;
}
