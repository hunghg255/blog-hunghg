/**
 * Lấy ảnh thu nhỏ từ video ngay trên trình duyệt, chọn khung "đẹp nhất"
 * theo kích thước JPEG (khung đen nén rất nhỏ).
 *
 * Viết lại từ ý tưởng của generateVideoThumbnails + VideoFrameBuffer trong
 * code Facebook, nhưng sửa lỗi cache URL dùng chung canvas.
 */

export type FitMode = 'contain' | 'cover';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Tính hình chữ nhật vẽ video vào canvas theo contain/cover.
 *
 * Mẹo của Facebook: với cover, đổi dấu cả hai tỉ lệ khung rồi dùng lại đúng
 * nhánh so sánh của contain. Kết quả có thể là chiều rộng hoặc chiều cao âm;
 * drawImage chuẩn hoá hình chữ nhật âm nên ảnh vẫn nằm giữa, không bị lật.
 * Hàm này trả cả bản "thô" (có thể âm) lẫn bản đã chuẩn hoá.
 */
export function fitRect(boxW: number, boxH: number, videoW: number, videoH: number, mode: FitMode): { raw: Rect; normalized: Rect } {
  let w = boxW;
  let h = boxH;
  let boxRatio = boxW / boxH;
  let videoRatio = videoW / videoH;
  if (mode === 'cover') {
    boxRatio = -boxRatio;
    videoRatio = -videoRatio;
  }
  if (boxRatio > videoRatio) w = h * videoRatio;
  else if (boxRatio < videoRatio) h = w / videoRatio;
  const raw = { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
  return { raw, normalized: normalizeRect(raw) };
}

export function normalizeRect(r: Rect): Rect {
  return {
    x: r.w < 0 ? r.x + r.w : r.x,
    y: r.h < 0 ? r.y + r.h : r.y,
    w: Math.abs(r.w),
    h: Math.abs(r.h),
  };
}

/**
 * Các mốc thời gian cần tua tới: start, start + step, ... (không bao giờ chạm
 * cuối video, vì khung cuối thường là màn đen hoặc logo kết).
 */
export function sampleTimes(duration: number, count: number, startOffset = 0, maxSpan: number | null = null): number[] {
  if (!(duration > 0) || count <= 0) return [];
  let span = Math.max(0, duration - startOffset);
  if (maxSpan != null) span = Math.min(span, maxSpan);
  const step = span / count;
  return Array.from({ length: count }, (_, i) => startOffset + i * step);
}

/** Vùng cắt cho video 360: stereo trái-phải lấy nửa trái, cubemap lấy 1 ô. */
export interface SphericalInfo {
  spherical: boolean;
  stereoMode?: 'left-right' | 'top-bottom' | 'mono';
  projectionType?: 'equirectangular' | 'cubemap';
}

export function sphericalCrop(info: SphericalInfo | null, videoW: number, videoH: number): Rect | null {
  if (!info?.spherical) return null;
  let w = videoW;
  let h = videoH;
  let x = 0;
  let y = 0;
  if (info.projectionType === 'cubemap') {
    // lưới 3×2, lấy ô giữa hàng dưới như FB (sx = w/3, sy = h/2)
    w = videoW / 3;
    h = videoH / 2;
    x = videoW / 3;
    y = videoH / 2;
  } else if (info.stereoMode === 'left-right') {
    w = videoW / 2;
  } else if (info.stereoMode === 'top-bottom') {
    h = videoH / 2;
  } else {
    return null;
  }
  return { x, y, w, h };
}

/** Nguồn khung hình trừu tượng, để chạy được cả với <video> lẫn nguồn giả. */
export interface FrameSource {
  duration: number;
  width: number;
  height: number;
  seek(time: number): Promise<void>;
  draw(ctx: CanvasRenderingContext2D, dest: Rect, crop: Rect | null): void;
}

export interface Thumbnail {
  index: number;
  time: number;
  url: string;
  /** độ dài data URL, dùng làm điểm "nhiều chi tiết" */
  score: number;
}

export interface ThumbnailOptions {
  count: number;
  width?: number;
  height?: number;
  mode?: FitMode;
  startOffset?: number;
  maxSpan?: number | null;
  crop?: Rect | null;
  quality?: number;
  createCanvas?: () => HTMLCanvasElement;
  signal?: AbortSignal;
}

export function pickBest<T extends { score: number }>(items: T[]): T | null {
  let best: T | null = null;
  for (const it of items) if (!best || it.score > best.score) best = it;
  return best;
}

/**
 * Lấy `count` ảnh thu nhỏ. Khác bản gốc: mã hoá JPEG ngay sau mỗi lần vẽ,
 * nên mỗi ảnh mang đúng khung của nó.
 */
export async function generateThumbnails(src: FrameSource, opts: ThumbnailOptions): Promise<{ thumbnails: Thumbnail[]; selected: Thumbnail | null }> {
  if (!src.width || !src.height) throw new Error('video chưa có kích thước (videoWidth = 0)');
  const width = opts.width ?? opts.crop?.w ?? src.width;
  const height = opts.height ?? opts.crop?.h ?? src.height;
  const canvas = (opts.createCanvas ?? (() => document.createElement('canvas')))();
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('không lấy được context 2d');

  const times = sampleTimes(src.duration, opts.count, opts.startOffset ?? 0, opts.maxSpan ?? null);
  const thumbnails: Thumbnail[] = [];
  for (let i = 0; i < times.length; i++) {
    if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    await src.seek(times[i]);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const dest = opts.crop ? { x: 0, y: 0, w: canvas.width, h: canvas.height } : fitRect(canvas.width, canvas.height, src.width, src.height, opts.mode ?? 'contain').normalized;
    src.draw(ctx, dest, opts.crop ?? null);
    const url = canvas.toDataURL('image/jpeg', opts.quality ?? 0.8);
    thumbnails.push({ index: i, time: times[i], url, score: url.length });
  }
  return { thumbnails, selected: pickBest(thumbnails) };
}

/** Bọc <video> thành FrameSource: chờ "seeked", rồi chờ có dữ liệu khung. */
export function fromVideoElement(video: HTMLVideoElement, timeoutMs = 5000): FrameSource {
  const HAVE_CURRENT_DATA = 2;
  const waitFor = (type: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        video.removeEventListener(type, done);
        reject(new Error(`hết giờ chờ "${type}"`));
      }, timeoutMs);
      function done() {
        clearTimeout(timer);
        resolve();
      }
      video.addEventListener(type, done, { once: true });
    });
  return {
    get duration() {
      return video.duration;
    },
    get width() {
      return video.videoWidth;
    },
    get height() {
      return video.videoHeight;
    },
    async seek(time: number) {
      const seeked = waitFor('seeked');
      // gán currentTime luôn chạy thuật toán seek, kể cả khi giá trị không đổi
      video.currentTime = time;
      await seeked;
      if (video.readyState < HAVE_CURRENT_DATA) await waitFor('loadeddata');
    },
    draw(ctx, dest, crop) {
      if (crop) ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, dest.x, dest.y, dest.w, dest.h);
      else ctx.drawImage(video, dest.x, dest.y, dest.w, dest.h);
    },
  };
}

/**
 * Mô phỏng lỗi của bản gốc: mọi thumbnail dùng chung một canvas, URL chỉ được
 * mã hoá lần đầu gọi getURL(). Vòng chọn "tốt nhất" bỏ qua getURL() của
 * thumbnail đầu (vì `!best ||` ngắt mạch), nên lần đầu nó bị mã hoá là ở vòng 2,
 * khi canvas đã vẽ khung 2.
 *
 * Đầu vào: điểm (độ dài JPEG) của từng khung thật. Đầu ra: mỗi thumbnail
 * cuối cùng mang ảnh của khung nào, và thumbnail nào được chọn.
 */
export function simulateSharedCanvasBug(frameScores: number[]): { imageOf: number[]; selected: number } {
  const n = frameScores.length;
  const cached: (number | null)[] = Array(n).fill(null);
  let canvasFrame = -1;
  const getURL = (i: number) => {
    if (cached[i] == null) cached[i] = canvasFrame;
    return frameScores[cached[i] as number];
  };
  let best = -1;
  for (let i = 0; i < n; i++) {
    canvasFrame = i; // updateFrameBuffer vẽ khung i lên canvas dùng chung
    if (best < 0 || getURL(i) > getURL(best)) best = i;
  }
  // ai gọi getURL() sau vòng lặp sẽ nhận khung cuối nếu chưa có cache
  const imageOf = cached.map((c) => (c == null ? n - 1 : c));
  return { imageOf, selected: best };
}
