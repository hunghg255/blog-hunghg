/**
 * "Đã xem trọn" cho phần tử có thể cao hơn khung nhìn: bản viết lại ý tưởng của
 * useFullViewImpression (Facebook). Viết lại từ đầu.
 * Ý chính: không đòi phần tử nằm trọn trong khung cùng lúc. Chỉ cần góc trên trái và góc dưới phải
 * lần lượt đã vào khung (mỗi góc ít nhất một lần) trong cùng một lượt hiện.
 */

export interface Rect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export interface Sample {
  visible: boolean;
  ratio: number;
  rect: Rect;
  /** Khung gốc. IntersectionObserver trả null với iframe khác origin. */
  root: Rect | null;
}

export interface Corners {
  topLeft: boolean;
  bottomRight: boolean;
  fired: boolean;
}

export const EMPTY: Corners = { topLeft: false, bottomRight: false, fired: false };

export interface StepResult {
  corners: Corners;
  /** true đúng ở lần cập nhật làm phần tử thành "đã xem trọn". */
  fire: boolean;
}

/**
 * Mô phỏng bản gốc: ẩn đi chỉ xoá trạng thái nếu đã bắn, so sánh mép chính xác tới từng pixel,
 * và đọc `root` không kiểm null.
 */
export function legacyStep(c: Corners, s: Sample): StepResult {
  if (!s.visible && c.fired) return { corners: EMPTY, fire: false };
  if (!s.visible || c.fired) return { corners: c, fire: false };
  const next = { ...c };
  if (s.ratio === 1) {
    next.topLeft = next.bottomRight = true;
  } else {
    const root = s.root as Rect; // bản gốc không kiểm, root null thì ném lỗi
    next.bottomRight ||= s.rect.bottom <= root.bottom && s.rect.right <= root.right;
    next.topLeft ||= s.rect.top >= root.top && s.rect.left >= root.left;
  }
  if (next.topLeft && next.bottomRight) return { corners: { ...next, fired: true }, fire: true };
  return { corners: next, fire: false };
}

export interface StepOptions {
  /** Dung sai pixel, cho bố cục có toạ độ lẻ (0.5px) làm mép "gần chạm" mà không chạm. Mặc định 1. */
  epsilon?: number;
}

/**
 * Bản mới: ẩn đi là xoá hết (lượt hiện mới bắt đầu lại), có dung sai, và khi không biết khung gốc
 * thì chỉ tin `ratio === 1` thay vì ném lỗi.
 */
export function nextCorners(c: Corners, s: Sample, options: StepOptions = {}): StepResult {
  const eps = options.epsilon ?? 1;
  if (!s.visible) return { corners: EMPTY, fire: false };
  if (c.fired) return { corners: c, fire: false };
  const next = { ...c };
  if (s.ratio >= 0.999) {
    next.topLeft = next.bottomRight = true;
  } else if (s.root) {
    const r = s.root;
    next.bottomRight ||= s.rect.bottom <= r.bottom + eps && s.rect.right <= r.right + eps;
    next.topLeft ||= s.rect.top >= r.top - eps && s.rect.left >= r.left - eps;
  }
  if (next.topLeft && next.bottomRight) return { corners: { ...next, fired: true }, fire: true };
  return { corners: next, fire: false };
}

/** Danh sách threshold đều nhau: 0, 1/n, …, 1. */
export function denseThresholds(n = 20): number[] {
  return Array.from({ length: n + 1 }, (_, i) => i / n);
}

/**
 * Threshold cho phần tử cao hơn khung: ratio của nó không bao giờ vượt `khung / phần tử`, nên mọi
 * threshold lớn hơn mức đó vô dụng. Chia đều đoạn [0, mức trần] thành `steps` phần, cộng thêm 1.
 */
export function thresholdsFor(elementHeight: number, viewportHeight: number, steps = 10): number[] {
  const cap = Math.min(1, viewportHeight / elementHeight);
  const list = Array.from({ length: steps + 1 }, (_, i) => Math.round((i * cap * 1e4) / steps) / 1e4);
  if (cap < 1) list.push(1);
  return list;
}

/**
 * Bắt chước cách IntersectionObserver quyết định có gọi callback hay không: chỉ khi trạng thái giao
 * đổi, hoặc ratio đi qua một threshold. Trả về hàm nhận ratio mới, trả true nếu callback sẽ chạy.
 */
export function crossingGate(thresholds: readonly number[]): (ratio: number, visible: boolean) => boolean {
  const sorted = [...thresholds].sort((a, b) => a - b);
  let lastIndex = -2;
  let lastVisible: boolean | null = null;
  return (ratio, visible) => {
    let index = -1;
    for (let i = 0; i < sorted.length; i++) if (ratio >= sorted[i]) index = i;
    const changed = visible !== lastVisible || index !== lastIndex;
    lastIndex = index;
    lastVisible = visible;
    return changed;
  };
}

export interface Layout {
  /** Vị trí và kích thước phần tử trong tài liệu. */
  top: number;
  left: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Độ lệch lẻ của bố cục, ví dụ 0.5. */
  fraction?: number;
}

/** Dựng Sample cho phần tử ở vị trí cuộn `scrollY` (chỉ cuộn dọc). */
export function sampleAt(layout: Layout, scrollY: number): Sample {
  const f = layout.fraction ?? 0;
  const rect = {
    top: layout.top - scrollY + f,
    bottom: layout.top + layout.height - scrollY + f,
    left: layout.left,
    right: layout.left + layout.width,
  };
  const root = { top: 0, left: 0, bottom: layout.viewportHeight, right: layout.viewportWidth };
  const h = Math.max(0, Math.min(rect.bottom, root.bottom) - Math.max(rect.top, root.top));
  const w = Math.max(0, Math.min(rect.right, root.right) - Math.max(rect.left, root.left));
  const ratio = (h * w) / (layout.height * layout.width);
  return { visible: h > 0 && w > 0, ratio, rect, root };
}

/** Theo dõi một phần tử thật. Trả về hàm huỷ. */
export function observeFullView(
  el: Element,
  onFullView: (at: number) => void,
  options: { root?: Element | null; thresholds?: number[]; epsilon?: number } = {},
): () => void {
  let corners = EMPTY;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const r = e.rootBounds;
        const { corners: next, fire } = nextCorners(
          corners,
          { visible: e.isIntersecting, ratio: e.intersectionRatio, rect: e.boundingClientRect, root: r },
          { epsilon: options.epsilon },
        );
        corners = next;
        if (fire) onFullView(Date.now());
      }
    },
    { root: options.root ?? null, threshold: options.thresholds ?? denseThresholds(20) },
  );
  io.observe(el);
  return () => io.disconnect();
}
