/**
 * Viết lại ý tưởng của `SphericalPhotoPartialLimits` và `SphericalPhotoUtils.calculatePartialLimits`
 * (ảnh 360 của facebook.com): ảnh toàn cảnh KHÔNG trọn vòng (chụp 200°, hay thiếu trời và đất) chỉ phủ
 * một phần mặt cầu; trình xem phải chặn góc nhìn để không quay ra vùng đen.
 * - từ các trường GPano (`FullPanoWidthPixels`, `CroppedAreaLeftPixels`...) tính bốn giới hạn theo độ:
 *   trái, phải (theo yaw, 0° là giữa ảnh đầy đủ), trên, dưới (theo pitch, 0° là đường chân trời);
 * - kẹp góc nhìn vào giới hạn; một bản kẹp tâm nhìn, một bản trừ thêm nửa góc nhìn (fov) để mép khung
 *   không lố ra ngoài.
 * Bản gốc có hai hàm tính, khác nhau: một hàm kiểm tra vùng cắt nằm trong ảnh đầy đủ, hàm kia bỏ giới hạn
 * khi ảnh phủ từ 350° hoặc phần trên/dưới vượt 87,5°. Bản kẹp có trừ fov coi giới hạn 0° là "không giới
 * hạn" (kiểm tra bằng truthy).
 * Khác bản gốc: giới hạn là `number | null` rõ ràng; `clampView` coi 0° là giới hạn thật, đặt tâm vào giữa
 * khi khoảng cho phép hẹp hơn khung nhìn, và nhận fov ngang, dọc riêng.
 */

export interface GPanoCrop {
  fullWidth: number;
  fullHeight: number;
  cropWidth: number;
  cropHeight: number;
  cropLeft: number;
  cropTop: number;
}

export interface PartialLimits {
  left: number | null;
  right: number | null;
  top: number | null;
  bottom: number | null;
}

export interface View {
  yaw: number;
  pitch: number;
  fov: number;
}

const NONE: PartialLimits = { left: null, right: null, top: null, bottom: null };

/** Như `SphericalPhotoPartialLimits.getPartialLimits`: có kiểm tra vùng cắt nằm trong ảnh. */
export function getPartialLimits(c: GPanoCrop): PartialLimits {
  const out = { ...NONE };
  const { fullWidth: W, fullHeight: H, cropWidth: w, cropHeight: h, cropLeft: x, cropTop: y } = c;
  if (w !== 0 && w !== W && w + x <= W) {
    const coverage = (360 * w) / W;
    out.left = 180 * (1 - (2 * x) / W);
    out.right = coverage - out.left;
  }
  if (h !== 0 && h !== H && h + y <= H) {
    if (y !== 0) out.top = 90 * (1 - (2 * y) / H);
    if (y + h !== H) out.bottom = (180 * (y + h - H / 2)) / H;
  }
  return out;
}

/** Như `SphericalPhotoUtils.calculatePartialLimits`: bỏ giới hạn khi phủ ≥ 350° hoặc trên/dưới ≥ 87,5°. */
export function getPartialLimitsWithThresholds(c: GPanoCrop): PartialLimits {
  const out = { ...NONE };
  const { fullWidth: W, fullHeight: H, cropWidth: w, cropHeight: h, cropLeft: x, cropTop: y } = c;
  let left: number | undefined, right: number | undefined, top: number | undefined, bottom: number | undefined;
  if (w !== 0 && w !== W) {
    const coverage = (360 * w) / W;
    if (coverage < 350) {
      left = 180 * (1 - (2 * x) / W);
      right = coverage - left;
    }
  }
  if (h !== 0 && h !== H) {
    if (y !== 0) top = 90 * (1 - (2 * y) / H);
    if (y + h !== H) bottom = (180 * (y + h - H / 2)) / H;
  }
  // bản gốc kiểm tra bằng truthy: giá trị 0 bị bỏ
  if (top && top < 87.5) out.top = top;
  if (bottom && bottom < 87.5) out.bottom = bottom;
  if (left) out.left = left;
  if (right) out.right = right;
  return out;
}

/** Như `normalizeViewWithPartialLimits`: trừ nửa fov, nhưng giới hạn 0° bị coi là không có. */
export function clampViewLikeOriginal(view: View, l: PartialLimits): View {
  const v = { ...view };
  if (l.left) v.yaw = Math.max(v.yaw, -(l.left - v.fov / 2));
  if (l.right) v.yaw = Math.min(v.yaw, l.right - v.fov / 2);
  if (l.top) v.pitch = Math.min(v.pitch, l.top - v.fov / 2);
  if (l.bottom) v.pitch = Math.max(v.pitch, -(l.bottom - v.fov / 2));
  return v;
}

/** Như `normalizePhotoRendererViewWithPartialLimits`: kẹp tâm nhìn, không tính fov. */
export function clampCenterLikeOriginal(view: View, l: PartialLimits): View {
  const v = { ...view };
  if (l.left != null) v.yaw = Math.max(v.yaw, -l.left);
  if (l.right != null) v.yaw = Math.min(v.yaw, l.right);
  const hasTop = l.top != null;
  const hasBottom = l.bottom != null;
  const top = l.top ?? 0;
  const bottom = -(l.bottom ?? 0);
  if (hasTop && v.pitch > top) v.pitch = top;
  if (hasBottom && v.pitch < bottom) v.pitch = bottom;
  if (hasTop && hasBottom) {
    if (top < 0 && top < bottom) v.pitch = bottom;
    else if (bottom > 0 && top < bottom) v.pitch = top;
  }
  return v;
}

function clampRange(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2; // khoảng hẹp hơn khung nhìn: đặt giữa
  return Math.min(max, Math.max(min, value));
}

/** Bản viết lại: 0° là giới hạn thật, fov ngang và dọc riêng, khoảng hẹp thì đặt giữa. */
export function clampView(view: View, l: PartialLimits, aspect = 1): View {
  const vFov = view.fov;
  const hFov = (2 * Math.atan(Math.tan((vFov * Math.PI) / 360) * aspect) * 180) / Math.PI;
  const minYaw = l.left != null ? -l.left + hFov / 2 : -Infinity;
  const maxYaw = l.right != null ? l.right - hFov / 2 : Infinity;
  const maxPitch = l.top != null ? l.top - vFov / 2 : 90;
  const minPitch = l.bottom != null ? -l.bottom + vFov / 2 : -90;
  return { yaw: clampRange(view.yaw, minYaw, maxYaw), pitch: clampRange(view.pitch, minPitch, maxPitch), fov: view.fov };
}

/** Phần mặt cầu ảnh phủ, theo độ: [yawMin, yawMax] × [pitchMin, pitchMax]. */
export function coverage(c: GPanoCrop): { yawMin: number; yawMax: number; pitchMin: number; pitchMax: number } {
  const yawMin = -180 + (360 * c.cropLeft) / c.fullWidth;
  const yawMax = yawMin + (360 * c.cropWidth) / c.fullWidth;
  const pitchMax = 90 - (180 * c.cropTop) / c.fullHeight;
  const pitchMin = pitchMax - (180 * c.cropHeight) / c.fullHeight;
  return { yawMin, yawMax, pitchMin, pitchMax };
}
