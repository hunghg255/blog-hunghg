/**
 * Che mờ cả trang trừ một phần tử (hướng dẫn từng bước, giới thiệu tính năng mới): bốn tấm che
 * quanh một "lỗ", người dùng vẫn bấm được vào phần tử trong lỗ.
 *
 * Viết lại từ ContextualBlind của Facebook. Bản gốc tạo bốn thẻ div gắn vào body, toạ độ theo
 * document: tấm trên phủ hết chiều ngang tới mép trên phần tử, tấm dưới từ mép dưới tới cuối
 * trang, hai tấm hai bên chỉ cao bằng phần tử. Tính lại khi cửa sổ đổi cỡ hoặc có sự kiện
 * "reflow", không tính lại khi cuộn. Ba chỗ hụt mà bản này sửa:
 * - toạ độ lẻ (12,4 px) làm mép chung của hai tấm khử răng cưa hai lần, hiện một đường kẻ sáng;
 * - đệm lớn hơn khoảng cách tới mép trang cho chiều rộng âm, CSS bỏ qua giá trị âm, tấm che giữ
 *   chiều rộng cũ;
 * - phần tử `position: fixed` hay `sticky`, hoặc nằm trong khung cuộn riêng, trượt khỏi lỗ khi cuộn.
 * `legacyBlindRects` giữ đúng cách tính cũ.
 */

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Edges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Size {
  width: number;
  height: number;
}

export type Padding = number | Partial<Edges>;

function pad(p: Padding | undefined): Edges {
  if (typeof p === 'number') return { top: p, right: p, bottom: p, left: p };
  return { top: p?.top ?? 0, right: p?.right ?? 0, bottom: p?.bottom ?? 0, left: p?.left ?? 0 };
}

export interface Blinds {
  top: Box;
  right: Box;
  bottom: Box;
  left: Box;
  hole: Edges;
}

/**
 * Bốn tấm che theo toạ độ khung nhìn (dùng với `position: fixed`). Lỗ được kẹp trong khung nhìn
 * và mọi mép làm tròn theo lưới điểm ảnh thật, mỗi mép chung chỉ làm tròn một lần nên hai tấm
 * kề nhau khít tuyệt đối.
 */
export function blindRects(target: Edges, viewport: Size, options: { padding?: Padding; dpr?: number; minTop?: number } = {}): Blinds {
  const p = pad(options.padding);
  const dpr = options.dpr ?? 1;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const minTop = clamp(options.minTop ?? 0, 0, viewport.height);
  const W = snap(viewport.width);
  const H = snap(viewport.height);
  const T0 = snap(minTop);
  const t = snap(clamp(target.top - p.top, T0, H));
  const b = snap(clamp(target.bottom + p.bottom, t, H));
  const l = snap(clamp(target.left - p.left, 0, W));
  const r = snap(clamp(target.right + p.right, l, W));
  return {
    top: { top: T0, left: 0, width: W, height: t - T0 },
    right: { top: t, left: r, width: W - r, height: b - t },
    bottom: { top: b, left: 0, width: W, height: H - b },
    left: { top: t, left: 0, width: l, height: b - t },
    hole: { top: t, right: r, bottom: b, left: l },
  };
}

/**
 * Một lớp phủ duy nhất có lỗ: `clip-path: polygon(evenodd, …)` cắt hình chữ nhật trong khỏi hình
 * chữ nhật ngoài. Không có mép chung nào nên không có đường kẻ, và chỉ cần một phần tử.
 */
export function holeClipPath(hole: Edges, viewport: Size): string {
  const { width: W, height: H } = viewport;
  const pt = (x: number, y: number) => `${+x.toFixed(2)}px ${+y.toFixed(2)}px`;
  return `polygon(evenodd, ${[pt(0, 0), pt(W, 0), pt(W, H), pt(0, H), pt(0, 0), pt(hole.left, hole.top), pt(hole.right, hole.top), pt(hole.right, hole.bottom), pt(hole.left, hole.bottom), pt(hole.left, hole.top)].join(', ')})`;
}

/** Kiểm tra bốn tấm có phủ kín khung nhìn trừ lỗ không: không chồng, không hở, không kích thước âm. */
export function coverageReport(bl: Blinds | LegacyBlinds, area: Size): { negative: string[]; covered: number; expected: number } {
  const boxes = { top: bl.top, right: bl.right, bottom: bl.bottom, left: bl.left };
  const negative = Object.entries(boxes)
    .filter(([, b]) => b.width < 0 || b.height < 0)
    .map(([k]) => k);
  const covered = Object.values(boxes).reduce((s, b) => s + Math.max(0, b.width) * Math.max(0, b.height), 0);
  const h = bl.hole;
  const holeArea = Math.max(0, h.right - h.left) * Math.max(0, h.bottom - h.top);
  return { negative, covered, expected: area.width * area.height - holeArea };
}

export function boxToEdges(b: Box): Edges {
  return { top: b.top, left: b.left, right: b.left + b.width, bottom: b.top + b.height };
}

/** Trình duyệt bỏ qua width/height âm: tấm che giữ kích thước cũ. Hàm này mô phỏng điều đó. */
export function applyLikeCss(prev: Box, next: Box): Box {
  return { top: next.top, left: next.left, width: next.width < 0 ? prev.width : next.width, height: next.height < 0 ? prev.height : next.height };
}

/**
 * Theo dõi phần tử và gọi `onChange` với bốn tấm che mới khi cuộn (ở bất kỳ khung cuộn nào),
 * đổi cỡ cửa sổ hoặc đổi cỡ phần tử. Gom về một lần mỗi khung hình. Trả hàm gỡ.
 */
export function trackSpotlight(
  el: Element,
  onChange: (b: Blinds) => void,
  options: { padding?: Padding; minTop?: number; win?: Window } = {},
): () => void {
  const win = options.win ?? window;
  let frame = 0;
  const update = () => {
    frame = 0;
    const r = el.getBoundingClientRect();
    onChange(blindRects(r, { width: win.innerWidth, height: win.innerHeight }, { padding: options.padding, minTop: options.minTop, dpr: win.devicePixelRatio }));
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(update);
  };
  update();
  win.addEventListener('scroll', schedule, { capture: true, passive: true });
  win.addEventListener('resize', schedule);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
  ro?.observe(el);
  return () => {
    win.removeEventListener('scroll', schedule, { capture: true });
    win.removeEventListener('resize', schedule);
    ro?.disconnect();
    if (frame) win.cancelAnimationFrame(frame);
  };
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

export interface LegacyBlinds {
  top: Box;
  right: Box;
  bottom: Box;
  left: Box;
  hole: Edges;
}

/**
 * Toạ độ document. `target` là khung của phần tử theo document lúc gọi, `doc` là kích thước trang
 * (chiều rộng lấy từ scrollWidth, chiều cao từ chiều cao document), `topOffset` để chừa thanh trên.
 * Không kẹp, không làm tròn.
 */
export function legacyBlindRects(target: Edges, doc: Size, padding: Partial<Edges> = {}, topOffset = 0, scrollY = 0): LegacyBlinds {
  const c = {
    top: target.top - (padding.top ?? 0),
    right: target.right + (padding.right ?? 0),
    bottom: target.bottom + (padding.bottom ?? 0),
    left: target.left - (padding.left ?? 0),
  };
  const box = (t: number, r: number, b: number, l: number): Box => ({ top: t, left: l, width: r - l, height: b - t });
  const T = topOffset ? topOffset + scrollY : 0;
  return {
    top: box(T, doc.width, c.top, 0),
    right: box(c.top, doc.width, c.bottom, c.right),
    bottom: box(c.bottom, doc.width, doc.height, 0),
    left: box(c.top, c.left, c.bottom, 0),
    hole: c,
  };
}
