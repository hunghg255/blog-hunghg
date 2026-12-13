/**
 * Viết lại ý tưởng của `LeftNavFitToHeight` (facebook.com, thanh điều hướng bên trái):
 * thanh bên đứng yên (position: fixed) nên không được cao hơn màn hình. Hai danh sách
 * (lối tắt và khám phá) được cắt bớt mục cho vừa, mỗi danh sách từ MIN tới MAX mục;
 * không đủ chỗ cho cả MIN thì thôi cắt, chuyển sang cho thanh bên tự cuộn.
 */

export const MIN_ITEMS = 1;
export const MAX_ITEMS = 5;
export const TOP_MARGIN = 43;
export const BOTTOM_MARGIN = 78;

export interface FitInput {
  viewportHeight: number;
  /** Chiều cao cả thanh bên lúc đang hiện. */
  navHeight: number;
  /** Tổng chiều cao các danh sách co giãn được (nằm trong navHeight). */
  listsHeight: number;
  /** Chiều cao một mục; 0 nghĩa là không đo được. */
  itemHeight: number;
  /** Số mục hiện có của từng danh sách; `null` khi danh sách không có trên trang. */
  counts: [number | null, number | null];
  min?: number;
  max?: number;
  topMargin?: number;
  bottomMargin?: number;
}

export interface FitResult {
  slots: number;
  show: [number, number];
  /** Không đủ chỗ: nên để thanh bên tự cuộn. */
  needsScroll: boolean;
}

/** Số mục còn chứa được: phần cố định của thanh bên giữ nguyên, phần danh sách chia theo chiều cao một mục. */
export function availableSlots(i: Pick<FitInput, 'viewportHeight' | 'navHeight' | 'listsHeight' | 'itemHeight' | 'topMargin' | 'bottomMargin'>): number {
  if (i.itemHeight <= 0) return 0;
  const fixedPart = i.navHeight - i.listsHeight;
  const room = i.viewportHeight - fixedPart - ((i.topMargin ?? TOP_MARGIN) + (i.bottomMargin ?? BOTTOM_MARGIN));
  return Math.max(0, Math.floor(room / i.itemHeight));
}

/**
 * Chia `slots` cho hai danh sách: danh sách đầu lấy một nửa (ít nhất min, nhiều nhất max và không quá số mục nó có),
 * danh sách sau lấy phần còn lại với cùng giới hạn. Danh sách đầu ngắn thì phần dư chảy sang danh sách sau.
 */
export function splitSlots(slots: number, countA: number, countB: number, min = MIN_ITEMS, max = MAX_ITEMS): [number, number] {
  let a = Math.max(Math.floor(slots / 2), min);
  a = Math.min(a, countA, max);
  let b = Math.max(slots - a, min);
  b = Math.min(b, countB, max);
  return [a, b];
}

export function fitLists(i: FitInput): FitResult {
  const min = i.min ?? MIN_ITEMS;
  const max = i.max ?? MAX_ITEMS;
  const present = i.counts.filter((c) => c != null).length;
  const slots = availableSlots(i);
  const [a, b] = splitSlots(slots, i.counts[0] ?? 0, i.counts[1] ?? 0, min, max);
  return { slots, show: [a, b], needsScroll: i.itemHeight <= 0 || slots < min * present };
}
