/**
 * Một canvas cho cả danh sách dài: canvas chỉ cao bằng ba màn hình và tự dời theo khi cuộn gần tới mép. Ý tưởng
 * từ Telegram Web A (hooks/useCoordsInSharedCanvas.ts). Viết lại từ đầu.
 *
 * Canvas nằm TRONG khung cuộn, nên lúc cuộn bình thường trình duyệt tự trượt nó, không phải vẽ lại.
 */
export interface WindowInput {
  contentHeight: number;
  viewportHeight: number;
  scrollTop: number;
  /** vị trí hiện tại của canvas trong nội dung */
  currentTop: number;
  /** canvas cao bằng mấy màn hình */
  screens?: number;
  /** còn cách mép canvas ít hơn chừng này màn hình thì dời */
  edge?: number;
}

export interface CanvasWindow {
  top: number;
  height: number;
  moved: boolean;
}

export function placeCanvas({
  contentHeight,
  viewportHeight,
  scrollTop,
  currentTop,
  screens = 3,
  edge = 0.5,
}: WindowInput): CanvasWindow {
  const height = Math.min(contentHeight, Math.ceil(viewportHeight * screens));
  const maxTop = contentHeight - height;
  const threshold = viewportHeight * edge;
  const roomAbove = scrollTop - currentTop;
  const roomBelow = currentTop + height - (scrollTop + viewportHeight);
  const covered =
    currentTop <= maxTop &&
    // chạm đầu hoặc cuối nội dung thì hết chỗ dời, không tính là thiếu
    (currentTop === 0 || roomAbove >= threshold) &&
    (currentTop === maxTop || roomBelow >= threshold);
  if (covered) return { top: currentTop, height, moved: false };

  const centered = Math.round(scrollTop - (height - viewportHeight) / 2);
  const top = Math.max(0, Math.min(centered, maxTop));
  return { top, height, moved: top !== currentTop };
}

/** Hàng nào nằm trong canvas, để chỉ vẽ những hàng đó. */
export function rowsInside({ top, height }: Pick<CanvasWindow, 'top' | 'height'>, rowHeight: number, rowCount: number) {
  return {
    first: Math.max(0, Math.floor(top / rowHeight)),
    last: Math.min(rowCount - 1, Math.ceil((top + height) / rowHeight) - 1),
  };
}

/**
 * Dời hình đã vẽ theo khi canvas đổi chỗ. Thiếu bước này, mọi hình nhảy đi một đoạn trong đúng một khung
 * hình, cho tới lần vẽ kế tiếp.
 */
export function shiftPixels(context: CanvasRenderingContext2D, shiftPx: number, scratch: HTMLCanvasElement) {
  const { canvas } = context;
  scratch.width = canvas.width;
  scratch.height = canvas.height;
  scratch.getContext('2d')?.drawImage(canvas, 0, 0);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(scratch, 0, shiftPx);
  context.restore();
  scratch.width = 0; // trả bộ nhớ của bản chép ngay
  scratch.height = 0;
}
