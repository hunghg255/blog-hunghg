/**
 * Xoay góc nhìn (yaw) của ảnh hoặc video 360 theo vị trí cuộn: khi khung video trôi từ dưới lên, góc nhìn lia từ
 * trái sang phải một khoảng nhỏ, tạo cảm giác chiều sâu.
 *
 * - `position` là vị trí của khung trong một dải `[start, end]` (ví dụ khoảng cách từ đỉnh khung tới giữa màn hình).
 *   Ra ngoài dải thì kẹp về hai đầu, nên góc không nhảy khi khung vừa vào hoặc vừa ra.
 * - Tại `anchor` góc bằng `baseYaw`; về phía `start` lia sang trái tới `baseYaw - left`, về phía `end` lia sang phải
 *   tới `baseYaw + right`. `left` và `right` chia `maxOffset` theo tỉ lệ vị trí của `anchor` trong dải.
 * - Với ảnh không đủ 360 độ (`extent`, ví dụ toàn cảnh 180 độ), mép khung nhìn (`halfFov`) không được vượt ra ngoài
 *   ảnh: `left` và `right` bị thu lại cho vừa, không bao giờ âm.
 * - Đường đi qua hàm ease-in-out (cosin) để đầu và cuối chậm lại.
 *
 * `legacyParallaxYaw` tái hiện bản gốc với dải cố định [-100, 200] và tối đa 45 độ, gồm cả cách nó thu hẹp theo mép
 * ảnh và việc trả `-left` (bỏ mất `baseYaw`) khi ra khỏi dải.
 *
 * Ý tưởng từ SphericalParallaxUtils của Facebook. Đây là bản viết lại.
 */

export const easeInOut = (t: number) => 0.5 - Math.cos(t * Math.PI) / 2;

export interface ParallaxOptions {
  start?: number;
  end?: number;
  anchor?: number;
  baseYaw?: number;
  maxOffset?: number;
  /** độ rộng theo chiều ngang của ảnh (độ); 360 hoặc bỏ trống là ảnh tròn đủ vòng */
  extent?: number;
  /** nửa góc nhìn ngang của khung (độ) */
  halfFov?: number;
}

export interface ParallaxResult {
  yaw: number;
  left: number;
  right: number;
  /** vị trí đã bị kẹp vào dải */
  clamped: boolean;
}

/** đưa góc về khoảng (-180, 180] */
export function normalizeYaw(deg: number): number {
  const r = (((deg + 180) % 360) + 360) % 360;
  return r === 0 ? 180 : r - 180;
}

export function parallaxRange(o: ParallaxOptions = {}): { left: number; right: number } {
  const start = o.start ?? -100;
  const end = o.end ?? 200;
  const anchor = o.anchor ?? 50;
  const max = o.maxOffset ?? 45;
  let left = (max * (anchor - start)) / (end - start);
  let right = (max * (end - anchor)) / (end - start);
  const extent = o.extent ?? 360;
  if (extent < 360) {
    const base = normalizeYaw(o.baseYaw ?? 0);
    const edge = extent / 2 - (o.halfFov ?? 0);
    left = Math.max(0, Math.min(left, base + edge));
    right = Math.max(0, Math.min(right, edge - base));
  }
  return { left, right };
}

export function parallaxYaw(position: number, o: ParallaxOptions = {}): ParallaxResult {
  const start = o.start ?? -100;
  const end = o.end ?? 200;
  const anchor = o.anchor ?? 50;
  const base = o.baseYaw ?? 0;
  const { left, right } = parallaxRange(o);
  const p = Math.min(end, Math.max(start, position));
  const eased = start + easeInOut((p - start) / (end - start)) * (end - start);
  const yaw =
    eased >= anchor
      ? base + (right * (eased - anchor)) / (end - anchor || 1)
      : base - left + (left * (eased - start)) / (anchor - start || 1);
  return { yaw: normalizeYaw(yaw), left, right, clamped: p !== position };
}

// ---- bản gốc ----

const L_START = -100;
const L_END = 200;
const L_SPAN = L_END - L_START;
const L_MAX = 45;

/** `leftLimit`/`rightLimit`: ảnh trải bao nhiêu độ về mỗi phía (0 là không giới hạn) — tên đặt lại theo suy luận */
export function legacyMinOffset(leftLimit: number, halfFov: number, anchor: number, baseYaw: number): number {
  const off = (L_MAX * (anchor - L_START)) / L_SPAN;
  if (!leftLimit) return off;
  const edge = -leftLimit + halfFov;
  if (baseYaw > 180) {
    const t = -(360 - baseYaw - off);
    return t > edge ? Math.abs(-(360 - baseYaw) - edge) : off;
  }
  return baseYaw - off < edge ? baseYaw + edge : off;
}

export function legacyMaxOffset(rightLimit: number, halfFov: number, anchor: number, baseYaw: number): number {
  const off = (L_MAX * (L_END - anchor)) / L_SPAN;
  if (!rightLimit || baseYaw > 180) return off;
  const edge = rightLimit - halfFov;
  if (baseYaw < 180) return off + baseYaw > edge ? edge - baseYaw : off;
  return baseYaw - 360 + off > edge ? edge - (baseYaw - 360) : off;
}

export function legacyParallaxYaw(
  position: number,
  anchor: number,
  baseYaw: number,
  leftLimit: number,
  rightLimit: number,
  halfFov: number,
): { yaw: number; success: boolean; left: number; right: number } {
  const left = legacyMinOffset(leftLimit, halfFov, anchor, baseYaw);
  const right = legacyMaxOffset(rightLimit, halfFov, anchor, baseYaw);
  if (position < L_START) return { yaw: -left, success: true, left, right };
  if (position > L_END) return { yaw: right, success: true, left, right };
  const e = easeInOut((position - L_START) / L_SPAN) * L_SPAN + L_START;
  if (e >= L_START && e <= L_END) {
    const yaw =
      e > anchor
        ? baseYaw + right * ((e - anchor) / (L_END - anchor))
        : baseYaw - left + (left * (e - L_START)) / (anchor - L_START);
    if (yaw <= baseYaw + right && yaw >= baseYaw - left) return { yaw, success: true, left, right };
  }
  return { yaw: 0, success: false, left, right };
}
