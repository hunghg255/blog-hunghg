/**
 * Viết lại ý tưởng của `ViewportBounds` + `DOMScroll` (facebook.com):
 * - một sổ ghi các thanh cố định ở bốn cạnh màn hình (thanh xanh trên cùng, thanh chat dưới đáy…),
 *   mỗi cạnh lấy kích thước LỚN NHẤT trong các thanh đã đăng ký;
 * - thanh "theo trang" bị gỡ khi chuyển trang mềm, thanh "bền" thì ở lại;
 * - tính vị trí cuộn để một phần tử hiện đủ, chừa chỗ cho thanh cố định và một khoảng đệm;
 * - đo độ rộng thanh cuộn bằng một khối ẩn.
 * Phần tính toán là hàm thuần để test được không cần DOM.
 */

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Bound {
  readonly side: Side;
  readonly persistent: boolean;
  getSize(): number;
  remove(): void;
}

export interface ViewportBounds {
  add(side: Side, size: number | (() => number), opts?: { persistent?: boolean }): Bound;
  get(side: Side): number;
  /** Gỡ mọi thanh không bền. Gọi khi chuyển trang mềm. */
  clearPage(): void;
  count(side?: Side): number;
}

export function createViewportBounds(onChange?: () => void): ViewportBounds {
  const lists: Record<Side, Bound[]> = { top: [], right: [], bottom: [], left: [] };
  const changed = () => onChange?.();

  return {
    add(side, size, opts = {}) {
      const bound: Bound = {
        side,
        persistent: !!opts.persistent,
        getSize: () => (typeof size === 'function' ? size() : size),
        remove() {
          const list = lists[side];
          const i = list.indexOf(bound);
          if (i !== -1) {
            list.splice(i, 1);
            changed();
          }
        },
      };
      lists[side].push(bound);
      changed();
      return bound;
    },
    get(side) {
      // Lớn nhất, không phải tổng: hai thanh cùng cạnh được coi là chồng lên nhau.
      return lists[side].reduce((m, b) => Math.max(m, b.getSize()), 0);
    },
    clearPage() {
      for (const side of ['top', 'right', 'bottom', 'left'] as Side[]) {
        const list = lists[side];
        for (let i = list.length - 1; i >= 0; i--) if (!list[i].persistent) list[i].remove();
      }
    },
    count(side) {
      return side ? lists[side].length : lists.top.length + lists.right.length + lists.bottom.length + lists.left.length;
    },
  };
}

/** Toạ độ theo tài liệu (document), đơn vị px. */
export interface ScrollGeometry {
  scrollY: number;
  viewportHeight: number;
  elementTop: number;
  elementHeight: number;
}

export interface Band {
  viewTop: number;
  viewBottom: number;
  /** Đỉnh cần thấy: đỉnh phần tử trừ thanh cố định trên và khoảng đệm. */
  wantTop: number;
  /** Đáy cần thấy: đáy phần tử cộng khoảng đệm. */
  wantBottom: number;
}

export function visibleBand(g: ScrollGeometry, topInset: number, margin = 10): Band {
  return {
    viewTop: g.scrollY,
    viewBottom: g.scrollY + g.viewportHeight,
    wantTop: g.elementTop - topInset - margin,
    wantBottom: g.elementTop + g.elementHeight + margin,
  };
}

export function isFullyVisible(g: ScrollGeometry, topInset: number, margin = 10): boolean {
  const b = visibleBand(g, topInset, margin);
  return b.wantTop >= b.viewTop && b.wantBottom <= b.viewBottom;
}

export type EnsureResult = { scrollY: number; align: 'top' | 'bottom' } | null;

/**
 * Vị trí cuộn mới để phần tử hiện đủ, hoặc `null` nếu đã hiện đủ.
 * - phần trên bị che: đưa đỉnh lên (chừa thanh cố định);
 * - phần dưới bị khuất: đưa đáy xuống sát đáy màn hình, trừ khi làm vậy thì đỉnh lại bị che
 *   (phần tử cao hơn màn hình): khi đó ưu tiên đỉnh.
 */
export function ensureVisible(g: ScrollGeometry, topInset: number, margin = 10): EnsureResult {
  const b = visibleBand(g, topInset, margin);
  if (b.wantTop < b.viewTop) return { scrollY: b.wantTop, align: 'top' };
  if (b.wantBottom > b.viewBottom) {
    const shift = b.wantBottom - b.viewBottom;
    if (b.wantTop - shift < b.viewTop) return { scrollY: b.wantTop, align: 'top' };
    return { scrollY: b.wantBottom - g.viewportHeight, align: 'bottom' };
  }
  return null;
}

/** Vị trí cuộn để "nhảy tới" một phần tử: đỉnh phần tử nằm dưới thanh cố định, hoặc ở giữa màn hình. */
export function scrollTargetFor(
  elementTop: number,
  viewportHeight: number,
  topInset: number,
  opts: { center?: boolean; extraOffset?: number } = {},
): number {
  let y = elementTop - (opts.center ? topInset / 2 : topInset);
  if (opts.center) y -= viewportHeight / 2;
  if (opts.extraOffset) y -= opts.extraOffset;
  return Math.max(0, y);
}

/**
 * Độ rộng thanh cuộn từ hai lần đo: bề rộng nội dung khi `overflow: hidden` và khi `overflow: scroll`.
 * Hai số bằng nhau (trình duyệt cũ không co phần tử con) thì dùng `clientWidth` của khối chứa.
 * Thanh cuộn kiểu "nổi" (macOS, điện thoại) cho ra 0.
 */
export function scrollbarWidth(widthHidden: number, widthScroll: number, containerClientWidth: number): number {
  const inner = widthHidden === widthScroll ? containerClientWidth : widthScroll;
  return Math.max(0, widthHidden - inner);
}

let cachedScrollbar: number | null = null;

export function measureScrollbar(doc: Document = document): number {
  if (cachedScrollbar != null) return cachedScrollbar;
  const outer = doc.createElement('div');
  const inner = doc.createElement('p');
  Object.assign(outer.style, { position: 'absolute', top: '0', left: '0', visibility: 'hidden', width: '200px', height: '150px', overflow: 'hidden' });
  Object.assign(inner.style, { width: '100%', height: '200px', margin: '0' });
  outer.appendChild(inner);
  doc.body.appendChild(outer);
  const hidden = inner.offsetWidth;
  outer.style.overflow = 'scroll';
  const scroll = inner.offsetWidth;
  const client = outer.clientWidth;
  outer.remove();
  cachedScrollbar = scrollbarWidth(hidden, scroll, client);
  return cachedScrollbar;
}
