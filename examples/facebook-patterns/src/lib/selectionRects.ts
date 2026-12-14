/**
 * Lấy khung của vùng chọn văn bản để đặt thanh công cụ nổi (in đậm, nghiêng, link).
 *
 * Viết lại từ ý tưởng của getRangeBoundingClientRect, getVisibleSelectionRect và
 * expandRangeToStartOfLine trong Draft.js. Ba việc khó:
 * 1. range.getClientRects() trả về nhiều hình chữ nhật, có cái rộng 0 (chỗ xuống
 *    dòng, đầu dòng mới) làm khung tổng bị kéo sai.
 * 2. Chọn xong rồi bỏ chọn, khung toàn số 0: phải coi là "không có vùng chọn".
 * 3. Thanh công cụ phải lật xuống dưới khi vùng chọn sát mép trên, và không tràn
 *    ra ngoài hai bên.
 */

export interface Box {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export const EMPTY_BOX: Box = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };

const toBox = (r: Pick<Box, 'top' | 'left' | 'right' | 'bottom'>): Box => ({
  top: r.top,
  left: r.left,
  right: r.right,
  bottom: r.bottom,
  width: r.right - r.left,
  height: r.bottom - r.top,
});

/**
 * Hợp các hình chữ nhật của một range, bỏ qua cái rộng hoặc cao bằng 0.
 * Cùng quy tắc với getRangeBoundingClientRect: nếu có hơn một hình và hình đầu
 * rộng 0 (vùng chọn bắt đầu ở cuối dòng trước), lấy hình thứ hai làm gốc.
 */
export function unionRects(rects: ArrayLike<Pick<Box, 'top' | 'left' | 'right' | 'bottom' | 'width' | 'height'>>): Box {
  if (rects.length === 0) return EMPTY_BOX;
  let start = 0;
  if (rects.length > 1 && rects[0].width === 0) start = 1;
  let { top, left, right, bottom } = rects[start];
  for (let i = start + 1; i < rects.length; i++) {
    const r = rects[i];
    if (r.width === 0 || r.height === 0) continue;
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return toBox({ top, left, right, bottom });
}

/** Khung toàn số 0 nghĩa là vùng chọn đã biến mất (getVisibleSelectionRect trả null). */
export function isEmptyBox(b: Box): boolean {
  return b.top === 0 && b.left === 0 && b.right === 0 && b.bottom === 0 && b.width === 0 && b.height === 0;
}

/**
 * Các hình có nằm trên cùng một dòng không. Ý tưởng lấy từ expandRangeToStartOfLine:
 * bỏ hình rộng 0 hoặc 1 (con trỏ, dấu xuống dòng), rồi kiểm tra đáy nhỏ nhất vẫn ở
 * dưới đỉnh lớn nhất và độ lệch đỉnh, lệch đáy đều nhỏ hơn một dòng.
 */
export function isSingleLine(rects: ArrayLike<Box>, lineHeight: number): boolean {
  let minTop = Infinity;
  let maxTop = -Infinity;
  let minBottom = Infinity;
  let maxBottom = -Infinity;
  let count = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.width === 0 || r.width === 1) continue;
    count++;
    minTop = Math.min(minTop, r.top);
    maxTop = Math.max(maxTop, r.top);
    minBottom = Math.min(minBottom, r.bottom);
    maxBottom = Math.max(maxBottom, r.bottom);
  }
  if (count === 0) return true;
  return maxTop <= minBottom && maxTop - minTop < lineHeight && maxBottom - minBottom < lineHeight;
}

export interface Placement {
  top: number;
  left: number;
  side: 'above' | 'below';
}

/**
 * Đặt thanh công cụ rộng w, cao h, căn giữa trên vùng chọn. Không đủ chỗ phía trên
 * thì lật xuống dưới; kẹp hai bên trong khung nhìn với lề margin.
 */
export function placeToolbar(
  sel: Box,
  size: { w: number; h: number },
  viewport: { width: number; height: number },
  gap = 8,
  margin = 8,
): Placement {
  const center = sel.left + sel.width / 2;
  const maxLeft = Math.max(margin, viewport.width - size.w - margin);
  const left = Math.min(Math.max(center - size.w / 2, margin), maxLeft);
  const above = sel.top - gap - size.h;
  if (above >= margin) return { top: above, left, side: 'above' };
  return { top: sel.bottom + gap, left, side: 'below' };
}

/** Khung vùng chọn hiện tại trong cửa sổ, hoặc null khi không có gì được chọn. */
export function getVisibleSelectionBox(win: Window = window): Box | null {
  const sel = win.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const box = unionRects(sel.getRangeAt(0).getClientRects());
  return isEmptyBox(box) ? null : box;
}

/**
 * Các hình của range, kèm cách bản gốc xử lý riêng cho Chrome: đi từ endContainer
 * ngược lên tổ tiên chung, lấy getClientRects từng đoạn rồi ghép lại, vì Chrome
 * từng trả thiếu hình khi range vắt qua nhiều phần tử lồng nhau. Ngày nay
 * range.getClientRects() là đủ; hàm này để so sánh trong demo.
 */
export function rectsBySegments(range: Range): Box[] {
  const r = range.cloneRange();
  const out: Box[][] = [];
  for (let node: Node | null = r.endContainer; node != null; node = node.parentNode) {
    const atCommon = node === r.commonAncestorContainer;
    if (atCommon) r.setStart(r.startContainer, r.startOffset);
    else r.setStart(r.endContainer, 0);
    out.push(Array.from(r.getClientRects(), toBox));
    if (atCommon) break;
    r.setEndBefore(node);
  }
  return out.reverse().flat();
}
