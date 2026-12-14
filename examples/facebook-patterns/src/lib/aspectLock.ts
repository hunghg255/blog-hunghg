/**
 * Kích thước có khoá tỉ lệ cho canvas, video hay ảnh động: đặt một chiều thì chiều kia tự tính
 * theo tỉ lệ gốc, rồi đổi ra số điểm ảnh thật theo devicePixelRatio.
 *
 * Viết lại từ KeyframesDimensions của Facebook (trình phát hoạt hình Keyframes). Bản gốc:
 * - đọc devicePixelRatio một lần lúc nạp module;
 * - tỉ lệ = rộng / cao, cao bằng 0 thì tỉ lệ là 0 và đặt một chiều làm chiều kia thành 0;
 * - đặt cả hai chiều thì cả hai "bị ghi đè", hình bị kéo méo mà không báo;
 * - số điểm ảnh thật = Math.floor(logic × dpr), nên 66,666… × 1,5 = 99,999… thành 99.
 * `LegacyDimensions` giữ đúng các hành vi đó để so.
 */

export interface Size {
  width: number;
  height: number;
}

export interface SizeOverrides {
  width?: number;
  height?: number;
}

export interface ResolvedSize {
  /** Kích thước CSS (điểm ảnh logic). */
  width: number;
  height: number;
  /** Kích thước bộ đệm canvas (điểm ảnh thật). */
  physicalWidth: number;
  physicalHeight: number;
  /** Hệ số nhân từ toạ độ gốc ra điểm ảnh thật, dùng cho ctx.setTransform. */
  scaleX: number;
  scaleY: number;
  /** Đặt cả hai chiều khác tỉ lệ gốc: hình bị kéo méo. */
  distorted: boolean;
}

function checkLength(v: number, what: string) {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(`${what} phải là số dương, nhận ${v}`);
}

/** Đặt chiều rộng. `lock` (mặc định): bỏ ghi đè chiều cao để chiều cao đi theo tỉ lệ. */
export function withWidth(o: SizeOverrides, width: number, lock = true): SizeOverrides {
  checkLength(width, 'Chiều rộng');
  return lock ? { width } : { ...o, width };
}

export function withHeight(o: SizeOverrides, height: number, lock = true): SizeOverrides {
  checkLength(height, 'Chiều cao');
  return lock ? { height } : { ...o, height };
}

/** Làm tròn ra số nguyên gần nhất, chịu sai số dấu phẩy động, và không bao giờ về 0 khi giá trị dương. */
export function toDevicePixels(logical: number, dpr: number): number {
  const raw = logical * dpr;
  return raw > 0 ? Math.max(1, Math.round(raw)) : 0;
}

/**
 * Tính kích thước cuối. Chỉ đặt một chiều thì chiều kia theo tỉ lệ gốc; kích thước gốc có chiều
 * bằng 0 thì không có tỉ lệ, chiều kia giữ giá trị gốc thay vì sụp về 0.
 */
export function resolveSize(intrinsic: Size, overrides: SizeOverrides, dpr: number): ResolvedSize {
  if (!Number.isFinite(dpr) || dpr <= 0) throw new RangeError(`devicePixelRatio không hợp lệ: ${dpr}`);
  const hasRatio = intrinsic.width > 0 && intrinsic.height > 0;
  const ratio = hasRatio ? intrinsic.width / intrinsic.height : NaN;
  let width = overrides.width ?? intrinsic.width;
  let height = overrides.height ?? intrinsic.height;
  if (overrides.width !== undefined && overrides.height === undefined && hasRatio) height = width / ratio;
  if (overrides.height !== undefined && overrides.width === undefined && hasRatio) width = height * ratio;
  const physicalWidth = toDevicePixels(width, dpr);
  const physicalHeight = toDevicePixels(height, dpr);
  const distorted = hasRatio && Math.abs(width / height - ratio) > 1e-6 * ratio;
  // Không méo thì dùng một hệ số chung: hai chiều làm tròn riêng sẽ lệch nhau một chút.
  const sx = intrinsic.width > 0 ? physicalWidth / intrinsic.width : 0;
  const sy = intrinsic.height > 0 ? physicalHeight / intrinsic.height : 0;
  const uniform = Math.min(sx || sy, sy || sx);
  return {
    width,
    height,
    physicalWidth,
    physicalHeight,
    scaleX: distorted ? sx : uniform,
    scaleY: distorted ? sy : uniform,
    distorted,
  };
}

/**
 * Theo dõi devicePixelRatio đổi (phóng to trang, kéo cửa sổ sang màn hình khác).
 * Mỗi lần đổi phải đăng ký lại media query với giá trị mới. Trả hàm gỡ.
 */
export function watchDevicePixelRatio(onChange: (dpr: number) => void, win: Window = window): () => void {
  let mql: MediaQueryList | null = null;
  const listener = () => {
    arm();
    onChange(win.devicePixelRatio);
  };
  function arm() {
    mql?.removeEventListener('change', listener);
    mql = win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`);
    mql.addEventListener('change', listener);
  }
  arm();
  return () => mql?.removeEventListener('change', listener);
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

class LegacyDimension {
  intrinsic: number;
  logical = 0;
  physical = 0;
  overridden = false;
  private readonly dpr: number;

  constructor(intrinsic: number, dpr: number) {
    this.intrinsic = intrinsic;
    this.dpr = dpr;
    this.set(intrinsic);
  }

  private set(v: number) {
    this.logical = v;
    this.physical = Math.floor(this.logical * this.dpr);
  }

  scale(v: number, factor: number) {
    if (this.overridden) throw new Error('invariant: không scale chiều đã bị ghi đè');
    this.set(v * factor);
  }

  override(v: number) {
    this.overridden = true;
    this.set(v);
  }

  reset() {
    this.overridden = false;
    this.set(this.intrinsic);
  }

  physicalChangeRatio() {
    return this.physical / this.intrinsic;
  }
}

export class LegacyDimensions {
  ratio: number;
  width: LegacyDimension;
  height: LegacyDimension;

  /** `dpr` là giá trị đọc lúc nạp module ở bản gốc; ở đây truyền vào để demo. */
  constructor(width: number, height: number, dpr: number) {
    this.ratio = height ? width / height : 0;
    this.width = new LegacyDimension(width, dpr);
    this.height = new LegacyDimension(height, dpr);
  }

  setWidth(w: number) {
    this.width.override(w);
    if (!this.height.overridden) this.height.scale(w, this.ratio ? 1 / this.ratio : 0);
  }

  setHeight(h: number) {
    this.height.override(h);
    if (!this.width.overridden) this.width.scale(h, this.ratio);
  }

  reset() {
    this.height.reset();
    this.width.reset();
  }
}
