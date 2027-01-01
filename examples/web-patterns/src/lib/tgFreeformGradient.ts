/**
 * Nền chuyển màu "loang" nhiều điểm như nền chat Telegram, tính trên ảnh 50×50 rồi để CSS kéo giãn.
 * Ý tưởng từ Telegram Web K (helpers/freeformGradient.ts, components/chat/gradientRenderer.ts).
 * Công thức ở đây tự viết: trung bình có trọng số theo khoảng cách, không dùng hằng số hay toạ độ của bản gốc.
 */
export type Rgb = readonly [number, number, number];
export interface Point {
  x: number;
  y: number;
}

export const GRADIENT_SIZE = 50;
export const PHASES = 8;

export const parseHex = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

/** Các điểm màu đứng cách đều nhau trên một hình bầu dục nghiêng; mỗi pha là xoay đi một phần tám vòng. */
export function pointsAt(phase: number, count: number): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = ((phase / PHASES + i / count) % 1) * Math.PI * 2;
    const x = Math.cos(angle) * 0.38;
    const y = Math.sin(angle) * 0.34;
    return { x: 0.5 + x * 0.9 - y * 0.25, y: 0.5 + y * 0.9 + x * 0.25 };
  });
}

/** Trọng số của một điểm màu với một điểm ảnh: gần thì lớn, xa quá tầm thì bằng 0. */
export function weightAt(distance: number, reach = 1) {
  const near = Math.max(0, 1 - distance / reach);
  return near * near * near;
}

/**
 * Tô từng điểm ảnh. `phase` là số thực, nên đi từ pha này sang pha kia chỉ là tăng dần con số.
 */
export function renderGradient(
  colors: readonly Rgb[],
  phase: number,
  size = GRADIENT_SIZE,
  out = new Uint8ClampedArray(size * size * 4),
) {
  const points = pointsAt(phase, colors.length);
  let offset = 0;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      // vặn nhẹ quanh tâm, càng ra rìa vặn càng nhiều, cho ranh giới màu cong tự nhiên
      const dx = (column + 0.5) / size - 0.5;
      const dy = (row + 0.5) / size - 0.5;
      const twist = (dx * dx + dy * dy) * 1.6;
      const x = 0.5 + dx * Math.cos(twist) - dy * Math.sin(twist);
      const y = 0.5 + dx * Math.sin(twist) + dy * Math.cos(twist);

      let total = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < colors.length; i++) {
        const weight = weightAt(Math.hypot(x - points[i].x, y - points[i].y)) + 1e-6; // không bao giờ chia cho 0
        total += weight;
        r += colors[i][0] * weight;
        g += colors[i][1] * weight;
        b += colors[i][2] * weight;
      }
      out[offset++] = r / total;
      out[offset++] = g / total;
      out[offset++] = b / total;
      out[offset++] = 255;
    }
  }
  return out;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Giữ pha hiện tại và trượt sang pha kế tiếp mỗi khi được gọi, ví dụ khi gửi tin. */
export function createGradientPlayer(canvas: HTMLCanvasElement, colors: readonly Rgb[], durationMs = 600) {
  canvas.width = canvas.height = GRADIENT_SIZE;
  const context = canvas.getContext('2d', { alpha: false });
  const image = new ImageData(GRADIENT_SIZE, GRADIENT_SIZE);
  let phase = 0;
  let target = 0;
  let raf = 0;
  const draw = () => {
    renderGradient(colors, phase, GRADIENT_SIZE, image.data);
    context?.putImageData(image, 0, 0);
  };
  // GPU bị mất (máy ngủ dậy, cập nhật driver) thì canvas thành đen: vẽ lại khi có lại
  canvas.addEventListener('contextrestored', draw);
  draw();
  return {
    next() {
      cancelAnimationFrame(raf);
      const from = phase;
      target += 1; // bấm dồn thì đích xa dần, chuyển động nối tiếp chứ không giật lại
      const startedAt = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, Math.max(0, now - startedAt) / durationMs);
        phase = from + (target - from) * easeOut(progress);
        draw();
        if (progress < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
    dispose() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('contextrestored', draw);
    },
  };
}
