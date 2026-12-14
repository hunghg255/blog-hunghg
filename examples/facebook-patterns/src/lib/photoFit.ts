/**
 * Viết lại ý tưởng của `PhotoViewerDimensions` (facebook.com, trình xem ảnh): tính khung "sân khấu"
 * cho một ảnh và chọn bản ảnh nào trong nhiều cỡ máy chủ có sẵn để tải.
 * - sân khấu lớn nhất = khung nhìn trừ lề (mặc định 60 ngang, 40 dọc), được nhớ lại và chỉ xoá khi
 *   cửa sổ đổi kích thước;
 * - sân khấu cho một ảnh = lấy min từng chiều với sân khấu lớn nhất, rồi co một chiều để giữ đúng tỉ lệ ảnh;
 * - ảnh lớn hơn khung thì thu nhỏ vừa khít theo chiều chật hơn; ảnh nhỏ hơn thì giữ nguyên (không phóng
 *   to ảnh mờ); bản "sân khấu tối đa" trừ thêm 88 điểm ảnh cho dải ảnh nhỏ ở đáy và luôn khớp đúng tỉ lệ;
 * - chọn bản ảnh: nhân khung cần hiển thị với devicePixelRatio, xếp các bản từ lớn tới nhỏ, rồi lấy
 *   bản NHỎ NHẤT vẫn đủ rộng HOẶC đủ cao; không bản nào đủ thì lấy bản lớn nhất.
 * Khác bản gốc: hàm thuần, không đọc window; hai loại sân khấu (có lề, không lề) có bộ nhớ riêng
 * (bản gốc dùng chung một biến, nên gọi loại nào trước thì loại kia trả về kết quả của nó);
 * có thêm tuỳ chọn đòi đủ cả hai chiều.
 */

export interface Size {
  x: number;
  y: number;
}

export interface ImageVariant {
  width: number;
  height: number;
  src: string;
}

export const DEFAULT_PADDING = { horizontal: 60, vertical: 40 };
export const PHOTO_STRIP_HEIGHT = 88;

/** khung cho một ảnh: không vượt sân khấu lớn nhất, đúng tỉ lệ của ảnh */
export function stageForImage(image: Size, maxStage: Size): Size {
  const stage = { x: Math.min(image.x, maxStage.x), y: Math.min(image.y, maxStage.y) };
  const stageRatio = stage.x / stage.y;
  const imageRatio = image.x / image.y;
  if (stageRatio < imageRatio) stage.y = Math.round(stage.x / imageRatio);
  else stage.x = Math.round(stage.y * imageRatio);
  return stage;
}

/** ảnh to hơn khung thì thu vừa khít; nhỏ hơn thì giữ nguyên */
export function fitImage(image: Size, stage: Size): Size {
  let { x, y } = image;
  if (x >= stage.x || y >= stage.y) {
    const imageRatio = x / y;
    const stageRatio = stage.x / stage.y;
    if (stageRatio < imageRatio) {
      x = stage.x;
      y = Math.round(stage.x / imageRatio);
    } else if (stageRatio > imageRatio) {
      x = Math.round(stage.y * imageRatio);
      y = stage.y;
    } else {
      x = stage.x;
      y = stage.y;
    }
  }
  return { x, y };
}

/**
 * Bản "sân khấu tối đa": trừ chỗ cho dải ảnh nhỏ, và luôn khớp tỉ lệ ảnh (kể cả ảnh nhỏ: khi đó
 * giữ chiều chật hơn của ảnh và tính lại chiều kia).
 */
export function fitImageForMaxStage(image: Size, maxStage: Size, stripHeight = PHOTO_STRIP_HEIGHT): Size {
  let { x, y } = image;
  const sx = maxStage.x;
  const sy = maxStage.y - stripHeight;
  const imageRatio = x / y;
  const stageRatio = sx / sy;
  if (x >= sx || y >= sy) {
    if (stageRatio < imageRatio) {
      x = sx;
      y = Math.round(sx / imageRatio);
    } else if (stageRatio > imageRatio) {
      x = Math.round(sy * imageRatio);
      y = sy;
    } else {
      x = sx;
      y = sy;
    }
  } else if (imageRatio < stageRatio) {
    x = Math.round(y * imageRatio);
  } else {
    y = Math.round(x / imageRatio);
  }
  return { x, y };
}

export function pickVariant(variants: ImageVariant[], display: Size, dpr = 1, needBoth = false): ImageVariant | null {
  const need = dpr > 1 ? { x: display.x * dpr, y: display.y * dpr } : display;
  const sorted = [...variants].sort((a, b) => b.width - a.width);
  let best: ImageVariant | null = null;
  for (const v of sorted) {
    const enough = needBoth ? v.width >= need.x && v.height >= need.y : v.width >= need.x || v.height >= need.y;
    if (!best || enough) best = v;
  }
  return best;
}

/** sân khấu lớn nhất, nhớ theo từng loại, xoá khi cửa sổ đổi kích thước */
export class StageCache {
  private padded: Size | null = null;
  private bare: Size | null = null;
  private readonly viewport: () => Size;
  private readonly padding: { horizontal: number; vertical: number };

  constructor(viewport: () => Size, padding = DEFAULT_PADDING) {
    this.viewport = viewport;
    this.padding = padding;
  }

  maxStage(): Size {
    if (!this.padded) {
      const v = this.viewport();
      this.padded = { x: v.x - this.padding.horizontal, y: v.y - this.padding.vertical };
    }
    return this.padded;
  }

  maxStageWithoutPadding(): Size {
    if (!this.bare) this.bare = { ...this.viewport() };
    return this.bare;
  }

  /** gọi khi cửa sổ đổi kích thước */
  reset(): void {
    this.padded = null;
    this.bare = null;
  }
}
