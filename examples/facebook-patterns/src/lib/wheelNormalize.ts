/**
 * Chuẩn hoá sự kiện cuộn chuột, viết lại theo `normalizeWheel` và `ReactWheelHandler` của Facebook.
 *
 * Vấn đề: mỗi trình duyệt (và mỗi thời kỳ) báo lượng cuộn theo một kiểu:
 * - `DOMMouseScroll` (Firefox cũ): `detail` = số DÒNG, dương là xuống, `axis` cho biết trục.
 * - `mousewheel` (IE, Chrome/Safari cũ): `wheelDelta` = 120 mỗi nấc, ÂM là xuống.
 * - `wheel` (chuẩn): `deltaX/deltaY` kèm `deltaMode` (0 = pixel, 1 = dòng, 2 = trang).
 * Hàm chuẩn hoá trả về hai thứ: `spin` (số nấc, có dấu) và `pixel` (số pixel, có dấu, dương là xuống/phải).
 */

/** Đủ trường để mô phỏng cả ba đời sự kiện. Trường nào vắng mặt thì đúng là trình duyệt không có. */
export interface WheelLike {
  detail?: number;
  wheelDelta?: number;
  wheelDeltaX?: number;
  wheelDeltaY?: number;
  axis?: number;
  HORIZONTAL_AXIS?: number;
  deltaX?: number;
  deltaY?: number;
  deltaMode?: number;
}

export interface NormalizedWheel {
  spinX: number;
  spinY: number;
  pixelX: number;
  pixelY: number;
}

export const PIXEL_STEP = 10;
export const LINE_HEIGHT = 40;
export const PAGE_HEIGHT = 800;

/**
 * Bản chép lại đúng logic gốc, kể cả lỗi: `spin = pixel < 1 ? -1 : 1`.
 * Với 0 < pixel < 1 (cuộn rất nhẹ, khi không có trường legacy nào cho spin) kết quả là -1: ngược chiều.
 */
export function normalizeWheelLegacy(ev: WheelLike): NormalizedWheel {
  let sX = 0;
  let sY = 0;
  if ('detail' in ev) sY = ev.detail ?? 0;
  if ('wheelDelta' in ev) sY = -(ev.wheelDelta ?? 0) / 120;
  if ('wheelDeltaY' in ev) sY = -(ev.wheelDeltaY ?? 0) / 120;
  if ('wheelDeltaX' in ev) sX = -(ev.wheelDeltaX ?? 0) / 120;
  // Firefox cũ: cuộn ngang vẫn báo qua `detail`, phải đọc `axis` để đổi trục.
  if ('axis' in ev && ev.axis === ev.HORIZONTAL_AXIS) {
    sX = sY;
    sY = 0;
  }
  let pX = sX * PIXEL_STEP;
  let pY = sY * PIXEL_STEP;
  if ('deltaY' in ev) pY = ev.deltaY ?? 0;
  if ('deltaX' in ev) pX = ev.deltaX ?? 0;
  if ((pX || pY) && ev.deltaMode) {
    const k = ev.deltaMode === 1 ? LINE_HEIGHT : PAGE_HEIGHT;
    pX *= k;
    pY *= k;
  }
  if (pX && !sX) sX = pX < 1 ? -1 : 1;
  if (pY && !sY) sY = pY < 1 ? -1 : 1;
  return { spinX: sX, spinY: sY, pixelX: pX, pixelY: pY };
}

export interface NormalizeOptions {
  /** Chiều cao một dòng thật của vùng cuộn (px). Mặc định 40 như bản gốc. */
  lineHeight?: number;
  /** Chiều cao một "trang" (px), nên là chiều cao vùng cuộn. Mặc định 800. */
  pageHeight?: number;
}

/**
 * Bản sửa: dấu của spin lấy bằng `Math.sign`, và cho truyền chiều cao dòng/trang thật
 * thay vì hằng số 40/800.
 */
export function normalizeWheel(ev: WheelLike, opts: NormalizeOptions = {}): NormalizedWheel {
  const out = normalizeWheelLegacy({ ...ev, deltaMode: 0 });
  let { pixelX, pixelY } = out;
  if ((pixelX || pixelY) && ev.deltaMode) {
    const k = ev.deltaMode === 1 ? (opts.lineHeight ?? LINE_HEIGHT) : (opts.pageHeight ?? PAGE_HEIGHT);
    pixelX *= k;
    pixelY *= k;
  }
  // spin legacy (từ detail/wheelDelta) vẫn giữ; chỉ tính lại khi phải suy từ pixel.
  const spinFromLegacy = normalizeWheelLegacy({ ...ev, deltaX: undefined, deltaY: undefined, deltaMode: 0 });
  const sX = spinFromLegacy.spinX || Math.sign(pixelX);
  const sY = spinFromLegacy.spinY || Math.sign(pixelY);
  return { spinX: sX, spinY: sY, pixelX, pixelY };
}

/** Các sự kiện mẫu để so sánh (giá trị điển hình, không phải số đo chính xác của từng máy). */
export const SAMPLE_EVENTS: Array<{ id: string; label: string; ev: WheelLike }> = [
  { id: 'chrome-notch', label: 'Chrome, chuột có nấc, cuộn xuống 1 nấc', ev: { detail: 0, wheelDelta: -120, wheelDeltaX: 0, wheelDeltaY: -120, deltaX: 0, deltaY: 100, deltaMode: 0 } },
  { id: 'ff-line', label: 'Firefox, chuột có nấc (deltaMode = 1, đơn vị dòng)', ev: { detail: 0, deltaX: 0, deltaY: 3, deltaMode: 1 } },
  { id: 'ff-old', label: 'Firefox rất cũ, DOMMouseScroll (detail = 3 dòng)', ev: { detail: 3, axis: 2, HORIZONTAL_AXIS: 1 } },
  { id: 'ff-old-h', label: 'Firefox rất cũ, cuộn ngang (axis = HORIZONTAL_AXIS)', ev: { detail: -3, axis: 1, HORIZONTAL_AXIS: 1 } },
  { id: 'ie-mousewheel', label: 'IE/Chrome cũ, mousewheel (chỉ có wheelDelta)', ev: { detail: 0, wheelDelta: -120 } },
  { id: 'trackpad', label: 'Trackpad, cuộn xuống rất nhẹ, wheelDelta làm tròn về 0', ev: { detail: 0, wheelDelta: 0, wheelDeltaX: 0, wheelDeltaY: 0, deltaX: 0, deltaY: 0.5, deltaMode: 0 } },
  { id: 'synthetic', label: 'new WheelEvent("wheel", { deltaY: 0.4 })', ev: { detail: 0, wheelDelta: 0, wheelDeltaX: 0, wheelDeltaY: 0, deltaX: 0, deltaY: 0.4, deltaMode: 0 } },
  { id: 'page', label: 'deltaMode = 2 (trang), ví dụ phím cấu hình "cuộn một trang"', ev: { detail: 0, deltaX: 0, deltaY: 1, deltaMode: 2 } },
];

/** Đọc các trường liên quan từ một sự kiện thật (chỉ lấy trường trình duyệt thực sự có). */
export function snapshotWheel(e: WheelEvent): WheelLike {
  const keys = ['detail', 'wheelDelta', 'wheelDeltaX', 'wheelDeltaY', 'axis', 'HORIZONTAL_AXIS', 'deltaX', 'deltaY', 'deltaMode'] as const;
  const out: Record<string, number> = {};
  for (const k of keys) if (k in e) out[k] = (e as unknown as Record<string, number>)[k];
  return out as WheelLike;
}

// --- ReactWheelHandler: gom delta theo khung hình ------------------------------------------

export interface WheelBatcherOptions {
  /** Có xử lý trục ngang không, nhận delta ĐÃ cộng dồn (để biết đã chạm mép chưa). */
  shouldHandleX: (dx: number, dy: number) => boolean;
  shouldHandleY: (dy: number, dx: number) => boolean;
  /** Có chặn sự kiện nổi lên cha không (ví dụ vùng cuộn lồng nhau). */
  stopPropagation?: () => boolean;
  /** Gọi tối đa một lần mỗi khung hình với tổng delta. */
  onWheel: (dx: number, dy: number) => void;
  raf?: (cb: () => void) => number;
  normalize?: (ev: WheelLike) => NormalizedWheel;
}

export interface WheelEventLike extends WheelLike {
  preventDefault(): void;
  stopPropagation(): void;
}

/**
 * Nhận rất nhiều sự kiện wheel (trackpad bắn 60–120 sự kiện mỗi giây), chỉ đẩy ra một lần mỗi khung hình.
 * Chỉ gọi `preventDefault` khi thật sự xử lý trục đó, để trang cha vẫn cuộn được khi vùng con chạm mép.
 */
export function createWheelBatcher(opts: WheelBatcherOptions) {
  const raf = opts.raf ?? ((cb: () => void) => requestAnimationFrame(cb));
  const normalize = opts.normalize ?? normalizeWheelLegacy;
  let frame: number | null = null;
  let dx = 0;
  let dy = 0;
  const stats = { events: 0, handled: 0, flushes: 0 };

  const flush = () => {
    frame = null;
    stats.flushes++;
    opts.onWheel(dx, dy);
    dx = 0;
    dy = 0;
  };

  const onWheel = (ev: WheelEventLike) => {
    stats.events++;
    const n = normalize(ev);
    const nextX = dx + n.pixelX;
    const nextY = dy + n.pixelY;
    const handleX = opts.shouldHandleX(nextX, nextY);
    const handleY = opts.shouldHandleY(nextY, nextX);
    if (!handleX && !handleY) return; // để trình duyệt cuộn trang cha như bình thường
    dx += handleX ? n.pixelX : 0;
    dy += handleY ? n.pixelY : 0;
    ev.preventDefault();
    stats.handled++;
    if (dx !== 0 || dy !== 0) {
      if (opts.stopPropagation?.()) ev.stopPropagation();
      if (frame === null) frame = raf(flush);
    }
  };

  return { onWheel, stats };
}
