/**
 * Tính độ dịch của carousel trượt bằng margin/transform:
 * - đưa thẻ thứ i về đầu khung, hoặc về giữa khung nếu bật căn giữa;
 * - nếu bật "căn đầu cuối", thẻ đầu sát mép trái, thẻ cuối sát mép phải, không để khoảng trống;
 * - biết khi nào còn cần mũi tên "tiếp", thẻ nào đang lọt hẳn trong khung;
 * - nhớ kích thước đã đo, nhưng không nhớ khi phần tử đang ẩn (đo ra 0).
 * Ý tưởng từ XUICarouselAnimator của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface CarouselItem {
  /** Bề ngang thẻ, không tính margin. */
  size: number;
  marginStart: number;
  marginEnd: number;
}

export interface CarouselLayout {
  /** Bề ngang khung nhìn, tính cả viền. */
  viewport: number;
  /** Tổng viền hai bên khung nhìn. */
  viewportBorder?: number;
  items: CarouselItem[];
  centered?: boolean;
  /** Thẻ đầu và thẻ cuối sát mép, không căn giữa, không để hở. */
  edgesAligned?: boolean;
  /**
   * Khi tổng các thẻ ngắn hơn khung, Facebook vẫn tính ra độ dịch dương và đẩy cả dải sang phải.
   * Bật cờ này để giữ dải ở mép trái.
   */
  keepShortStripAtStart?: boolean;
}

export const outer = (it: CarouselItem) => it.size + it.marginStart + it.marginEnd;

export const stripLength = (items: CarouselItem[]) => items.reduce((sum, it) => sum + outer(it), 0);

/** Vị trí mép trái của thẻ i trong dải (cộng margin trước của chính nó). */
export function itemStart(items: CarouselItem[], index: number): number {
  let x = 0;
  for (let i = 0; i < index; i++) x += outer(items[i]);
  const it = items[index];
  return it ? x + it.marginStart : x;
}

/** Khoảng cần chừa phía trước thẻ để thẻ nằm giữa khung. */
export function centerPad(layout: CarouselLayout, index: number): number {
  const { items, viewport, centered, edgesAligned } = layout;
  if (edgesAligned && (index === 0 || index === items.length - 1)) return 0;
  if (centered && items[index]) return (viewport - items[index].size) / 2;
  return 0;
}

/** Độ dịch lớn nhất được phép, chỉ có khi căn đầu cuối. */
export function maxScroll(layout: CarouselLayout): number {
  if (!layout.edgesAligned) return Infinity;
  const inner = layout.viewport - (layout.viewportBorder ?? 0);
  const max = stripLength(layout.items) - inner;
  return layout.keepShortStripAtStart ? Math.max(0, max) : max;
}

/** Độ dịch của dải (số âm là kéo sang trái) để hiện thẻ index. */
export function offsetFor(layout: CarouselLayout, index: number): number {
  const wanted = itemStart(layout.items, index) - centerPad(layout, index);
  // `|| 0` để không trả về -0.
  return -Math.min(maxScroll(layout), wanted) || 0;
}

/** Còn nội dung thò ra bên phải sau khi dịch tới index không. */
export function needsNextArrow(layout: CarouselLayout, index: number): boolean {
  const strip = stripLength(layout.items);
  if (strip === 0 && layout.viewport === 0) return true;
  return strip + offsetFor(layout, index) > layout.viewport;
}

/** Thẻ i có lọt hẳn trong khung khi dải đang dịch một đoạn offset không. */
export function isItemVisible(layout: CarouselLayout, offset: number, index: number): boolean {
  const it = layout.items[index];
  if (!it) return false;
  const left = itemStart(layout.items, index) + offset;
  return left >= 0 && left + it.size <= layout.viewport;
}

export function isLastItemVisible(layout: CarouselLayout, offset: number, index: number): boolean {
  const last = layout.items.length - 1;
  return index === last || (isItemVisible(layout, offset, last) && !!layout.edgesAligned);
}

/** Thuộc tính CSS dùng để dịch: theo chiều chữ. */
export const startProperty = (rtl: boolean) => (rtl ? 'margin-right' : 'margin-left');

/**
 * Bộ nhớ kích thước theo phần tử. Phần tử đang ẩn (không có offsetParent) thì luôn đo lại,
 * vì kích thước 0 lúc ẩn không phải kích thước thật.
 */
export function createMeasureCache<E extends object>(isHidden: (el: E) => boolean) {
  let store = new WeakMap<E, Map<string, number>>();
  return {
    get(el: E, key: string, measure: () => number): number {
      if (isHidden(el)) return measure();
      let m = store.get(el);
      if (!m) {
        m = new Map();
        store.set(el, m);
      }
      const hit = m.get(key);
      if (hit !== undefined) return hit;
      const v = measure();
      m.set(key, v);
      return v;
    },
    clear() {
      store = new WeakMap();
    },
  };
}
