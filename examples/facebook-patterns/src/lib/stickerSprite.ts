/**
 * Sticker động bằng sprite sheet, viết lại theo ý tưởng của `Sticker.react` (Messenger web).
 *
 * - Một ảnh tĩnh (frame đầu) hiển thị ngay; sprite sheet chỉ được tải khi cần chạy.
 * - Mỗi frame là một ô trong lưới `framesPerRow × framesPerCol`; chạy bằng cách đổi
 *   `background-position`, không cần <canvas> hay GIF.
 * - Chỉ dừng ở frame 0, sau khi đã chạy đủ `animationTime`, để sticker không đứng hình giữa động tác.
 * - Bản "padded": mỗi frame có viền trong suốt, tránh frame bên cạnh lem vào khi thu nhỏ.
 */

export type AnimationTrigger = 'click' | 'hover' | 'load_and_hover' | 'animate_forever';

export interface SpriteSpec {
  /** Kích thước gốc của một frame (px). */
  width: number;
  height: number;
  frameCount: number;
  framesPerRow: number;
  framesPerCol: number;
  /** ms mỗi frame; Facebook mặc định 83ms (~12 fps). */
  frameMs?: number;
  /** Viền trong suốt quanh mỗi frame trong sprite padded, tính theo frame 240px. */
  spritePadding?: number;
  /** Kích thước cạnh nhỏ nhất mà sprite padded được sinh ra (Facebook: 240). */
  paddedBase?: number;
}

export const DEFAULT_FRAME_MS = 83;
export const DEFAULT_ANIMATION_TIME = 5000;

/** Padding (px trên màn hình) của mỗi frame sau khi thu nhỏ từ bản 240px. */
export function scaledPadding(spec: SpriteSpec, scale = 1): number {
  if (!spec.spritePadding) return 0;
  const w = spec.width * scale;
  const h = spec.height * scale;
  const ratio = (spec.paddedBase ?? 240) / Math.min(w, h);
  return Math.floor(spec.spritePadding / ratio);
}

/** Style cho frame thứ `index` (index tăng mãi, lấy modulo bên trong). */
export function frameStyle(spec: SpriteSpec, index: number, scale = 1, padded = false) {
  const w = spec.width * scale;
  const h = spec.height * scale;
  const pad = padded ? scaledPadding(spec, scale) : 0;
  const frame = index % spec.frameCount;
  const col = frame % spec.framesPerRow;
  const row = Math.floor(frame / spec.framesPerRow);
  const x = col * (w + pad * 2) + pad;
  const y = row * (h + pad * 2) + pad;
  return {
    width: w,
    height: h,
    backgroundSize: `${(w + pad * 2) * spec.framesPerRow}px ${(h + pad * 2) * spec.framesPerCol}px`,
    backgroundPosition: `${-x}px ${-y}px`,
  };
}

/**
 * Luật dừng của bản gốc: chỉ xét dừng khi đang ở frame 0 và đã chạy quá `animationTime`.
 * `click` thì dừng luôn; `hover`/`load_and_hover` thì chạy tiếp nếu chuột còn ở trên.
 */
export function shouldStop(opts: {
  index: number;
  frameCount: number;
  frameMs: number;
  animationTime: number;
  trigger: AnimationTrigger;
  hovered: boolean;
}): boolean {
  const { index, frameCount, frameMs, animationTime, trigger, hovered } = opts;
  if (!frameCount) return true;
  if (trigger === 'animate_forever') return false;
  const atLoopStart = index % frameCount === 0;
  if (!(atLoopStart && index * frameMs > animationTime)) return false;
  return trigger === 'click' ? true : !hovered;
}

/** Tải ảnh, resolve khi tải xong (reject nếu lỗi). */
export function preloadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không tải được ${src.slice(0, 40)}`));
    img.src = src;
  });
}

// ---------------------------------------------------------------------------
// Phát hiện WebP động: giải mã một ảnh WebP động 1×1 nhúng dạng data URI.
// Kết quả lưu localStorage để lần sau trả lời đồng bộ; lần đầu trả về Promise.
// ---------------------------------------------------------------------------

/** WebP động 1×1 (cùng ảnh thử mà Modernizr dùng). */
export const ANIMATED_WEBP_PROBE =
  'data:image/webp;base64,UklGRlIAAABXRUJQVlA4WAoAAAASAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GJgAAAAAAAAAAAAAAAAAAAGQAAABWUDhMDQAAAC8AAAAQBxAREYiI/gcA';

const WEBP_KEY = 'imageFormatSupport/webP/animated';
let webpResult: boolean | Promise<boolean> | null = null;

export function isAnimatedWebPSupported(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeLocalStorage()): boolean | Promise<boolean> {
  if (webpResult != null) return webpResult;
  const cached = storage?.getItem(WEBP_KEY);
  if (cached != null) {
    webpResult = cached === '1';
    return webpResult;
  }
  const pending = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(false);
    img.onload = () => resolve(img.width === 1);
    img.src = ANIMATED_WEBP_PROBE;
  });
  webpResult = pending;
  pending.then((ok) => {
    webpResult = ok;
    try {
      storage?.setItem(WEBP_KEY, ok ? '1' : '0');
    } catch {
      /* quota đầy hoặc chế độ riêng tư: bỏ qua, lần sau thử lại */
    }
  });
  return pending;
}

/** Bản "đoán": khi kết quả còn đang chờ, đoán theo trình duyệt thay vì chặn render. */
export function isAnimatedWebPProbablySupported(guess: () => boolean): boolean {
  const r = isAnimatedWebPSupported();
  return typeof r === 'boolean' ? r : guess();
}

/** Chỉ dùng trong demo/test: quên kết quả đã nhớ trong bộ nhớ. */
export function resetWebPCache(storage: Pick<Storage, 'removeItem'> | null = safeLocalStorage()) {
  webpResult = null;
  try {
    storage?.removeItem(WEBP_KEY);
  } catch {
    /* bỏ qua */
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Sinh sprite sheet bằng canvas cho demo (không cần file ảnh).
// ---------------------------------------------------------------------------

export function drawSpriteSheet(
  spec: SpriteSpec,
  drawFrame: (ctx: CanvasRenderingContext2D, frame: number, w: number, h: number) => void,
  opts: { padded?: boolean; scaleToBase?: boolean } = {},
): string {
  // Sprite padded được sinh ở cạnh nhỏ nhất = paddedBase, viền = spritePadding.
  const base = opts.padded ? (spec.paddedBase ?? 240) / Math.min(spec.width, spec.height) : 1;
  const w = Math.round(spec.width * base);
  const h = Math.round(spec.height * base);
  const pad = opts.padded ? (spec.spritePadding ?? 0) : 0;
  const canvas = document.createElement('canvas');
  canvas.width = (w + pad * 2) * spec.framesPerRow;
  canvas.height = (h + pad * 2) * spec.framesPerCol;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  for (let f = 0; f < spec.frameCount; f++) {
    const col = f % spec.framesPerRow;
    const row = Math.floor(f / spec.framesPerRow);
    ctx.save();
    ctx.translate(col * (w + pad * 2) + pad, row * (h + pad * 2) + pad);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    drawFrame(ctx, f, w, h);
    ctx.restore();
  }
  return canvas.toDataURL('image/png');
}
