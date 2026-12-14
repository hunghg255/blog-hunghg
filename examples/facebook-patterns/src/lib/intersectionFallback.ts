/**
 * IntersectionObserver dự phòng cho trình duyệt không có bản gốc.
 * Ý tưởng từ IntersectionObserverFallback của Facebook (một bản chuyển thể
 * polyfill của W3C): nghe scroll/resize ở pha capture, thêm MutationObserver
 * cho cả document, gom lại bằng throttle 100 ms, rồi tự tính hình giao bằng
 * cách đi ngược lên cây cha và cắt theo từng khung có overflow khác visible.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export interface Rect {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
}

export interface MarginPart {
  value: number;
  unit: 'px' | '%';
}

export const EMPTY_RECT: Rect = { top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0 };

/** Phần giao của hai hình chữ nhật; undefined nếu không chạm nhau. Chạm mép vẫn tính là giao (rộng hoặc cao bằng 0). */
export function intersectRect(a: Rect, b: Rect): Rect | undefined {
  const top = Math.max(a.top, b.top);
  const bottom = Math.min(a.bottom, b.bottom);
  const left = Math.max(a.left, b.left);
  const right = Math.min(a.right, b.right);
  const width = right - left;
  const height = bottom - top;
  return width >= 0 && height >= 0 ? { top, bottom, left, right, width, height } : undefined;
}

/**
 * Đọc rootMargin kiểu CSS: 1 tới 4 giá trị, mỗi giá trị là px hoặc %.
 * Khác bản của Facebook (gặp đơn vị lạ thì vỡ vì exec trả null), bản này báo lỗi rõ ràng.
 */
export function parseRootMargin(input = '0px'): MarginPart[] {
  const raw = input.trim() === '' ? ['0px'] : input.trim().split(/\s+/);
  if (raw.length > 4) throw new SyntaxError(`rootMargin có nhiều hơn 4 giá trị: "${input}"`);
  const parts = raw.map((token) => {
    const m = /^(-?\d*\.?\d+)(px|%)$/.exec(token);
    if (!m) throw new SyntaxError(`rootMargin phải dùng px hoặc %: "${token}"`);
    return { value: parseFloat(m[1]), unit: m[2] as 'px' | '%' };
  });
  // Mở rộng như margin trong CSS: top, right, bottom, left.
  parts[1] = parts[1] ?? parts[0];
  parts[2] = parts[2] ?? parts[0];
  parts[3] = parts[3] ?? parts[1];
  return parts;
}

export function formatRootMargin(parts: readonly MarginPart[]): string {
  return parts.map((p) => `${p.value}${p.unit}`).join(' ');
}

/**
 * Chuẩn hoá threshold: luôn là mảng, sắp tăng dần, bỏ trùng.
 * Bản của Facebook dùng .sort() không đối số (so như chuỗi) nên 1e-7 sẽ đứng sau 0.5;
 * bản này so theo số và kiểm tra khoảng [0, 1] như bản gốc của trình duyệt.
 */
export function normalizeThresholds(input: number | readonly number[] = [0]): number[] {
  const list = Array.isArray(input) ? [...input] : [input as number];
  for (const t of list) {
    if (typeof t !== 'number' || Number.isNaN(t) || t < 0 || t > 1) {
      throw new RangeError(`threshold phải nằm trong [0, 1], nhận được ${t}`);
    }
  }
  return list.sort((a, b) => a - b).filter((t, i, arr) => t !== arr[i - 1]);
}

/** Nới (hoặc thu, nếu âm) khung gốc theo rootMargin. % của top/bottom tính theo chiều cao, của left/right theo chiều rộng. */
export function expandRoot(root: Rect, margin: readonly MarginPart[]): Rect {
  const px = margin.map((m, i) => (m.unit === 'px' ? m.value : (m.value * (i % 2 ? root.width : root.height)) / 100));
  const top = root.top - px[0];
  const right = root.right + px[1];
  const bottom = root.bottom + px[2];
  const left = root.left - px[3];
  return { top, right, bottom, left, width: right - left, height: bottom - top };
}

/**
 * Tỉ lệ đang thấy: -1 khi không giao, còn lại là diện tích giao / diện tích phần tử.
 * Phần tử rộng hoặc cao bằng 0 mà vẫn giao thì tính là 1.
 * Làm tròn 4 chữ số như bản của Facebook để tránh nhiễu số thực.
 */
export function ratioOf(target: Rect, hit: Rect | undefined): number {
  if (!hit) return -1;
  const area = target.width * target.height;
  if (!area) return 1;
  return Number(((hit.width * hit.height) / area).toFixed(4));
}

/**
 * Có vượt qua ngưỡng nào giữa hai lần đo không.
 * Đứng đúng trên ngưỡng ở một trong hai lần cũng tính, nên mép 0 khi vừa chạm vẫn báo.
 */
export function crossedThreshold(prev: number, next: number, thresholds: readonly number[]): boolean {
  if (prev === next) return false;
  return thresholds.some((t) => t === prev || t === next || t < prev !== t < next);
}

/** Một bậc trên đường đi từ phần tử lên gốc. */
export interface Ancestor {
  /** Khung của bậc này; null nếu không cắt (overflow visible, body, html). */
  clip: Rect | null;
  hidden: boolean;
}

/**
 * Hình giao của phần tử với gốc, sau khi đã cắt qua từng khung cha.
 * Bất kỳ bậc nào display:none thì không giao. Gốc là bậc cuối, luôn cắt.
 */
export function clipThroughAncestors(target: Rect, targetHidden: boolean, chain: readonly Ancestor[], root: Rect): Rect | undefined {
  if (targetHidden) return undefined;
  let rect: Rect | undefined = target;
  for (const step of chain) {
    if (step.hidden) return undefined;
    if (step.clip) {
      rect = intersectRect(step.clip, rect);
      if (!rect) return undefined;
    }
  }
  return intersectRect(root, rect);
}

export interface FallbackEntry {
  time: number;
  target: Element;
  rootBounds: Rect;
  boundingClientRect: Rect;
  intersectionRect: Rect;
  isIntersecting: boolean;
  intersectionRatio: number;
}

export interface FallbackOptions {
  root?: Element | null;
  rootMargin?: string;
  threshold?: number | number[];
  /** Mặc định 100 ms như Facebook. */
  throttleMs?: number;
  /** Nếu có, dùng setInterval thay cho lắng nghe sự kiện. */
  pollIntervalMs?: number | null;
}

function toRect(r: DOMRect): Rect {
  return { top: r.top, left: r.left, bottom: r.bottom, right: r.right, width: r.width, height: r.height };
}

/** throttle có gọi ở cuối: lần gọi trong lúc chờ sẽ chạy một lần khi hết khoảng nghỉ. */
export function throttle(fn: () => void, ms: number): { run: () => void; cancel: () => void } {
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => {
    timer = undefined;
    last = Date.now();
    fn();
  };
  return {
    run() {
      const wait = last + ms - Date.now();
      if (wait <= 0 && timer === undefined) fire();
      else if (timer === undefined) timer = setTimeout(fire, Math.max(0, wait));
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}

type Callback = (entries: FallbackEntry[], observer: FallbackIntersectionObserver) => void;

export class FallbackIntersectionObserver {
  readonly root: Element | null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];
  /** Số lần đã tự tính lại (để demo thấy chi phí). */
  checks = 0;

  private margin: MarginPart[];
  private items: { element: Element; entry: FallbackEntry | null }[] = [];
  private queue: FallbackEntry[] = [];
  private listening = false;
  private mutation?: MutationObserver;
  private poll?: ReturnType<typeof setInterval>;
  private check: { run: () => void; cancel: () => void };
  private callback: Callback;
  private pollMs: number | null;

  constructor(callback: Callback, options: FallbackOptions = {}) {
    this.callback = callback;
    this.margin = parseRootMargin(options.rootMargin);
    this.thresholds = normalizeThresholds(options.threshold);
    this.root = options.root ?? null;
    this.rootMargin = formatRootMargin(this.margin);
    this.pollMs = options.pollIntervalMs ?? null;
    this.check = throttle(() => this.measure(), options.throttleMs ?? 100);
  }

  observe(element: Element): void {
    if (this.items.some((it) => it.element === element)) return;
    this.items.push({ element, entry: null });
    this.listen();
    this.check.run();
  }

  unobserve(element: Element): void {
    this.items = this.items.filter((it) => it.element !== element);
    if (!this.items.length) this.unlisten();
  }

  disconnect(): void {
    this.items = [];
    this.unlisten();
  }

  takeRecords(): FallbackEntry[] {
    const out = this.queue;
    this.queue = [];
    return out;
  }

  /** Đo ngay, không chờ throttle (dùng trong demo và kiểm thử). */
  measureNow(): void {
    this.measure();
  }

  private readonly onEvent = () => this.check.run();

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    if (this.pollMs) {
      this.poll = setInterval(this.onEvent, this.pollMs);
      return;
    }
    // capture: true để bắt cả scroll của các khung con, vì scroll không nổi bọt.
    window.addEventListener('resize', this.onEvent, true);
    document.addEventListener('scroll', this.onEvent, true);
    if ('MutationObserver' in window) {
      this.mutation = new MutationObserver(this.onEvent);
      this.mutation.observe(document, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  }

  private unlisten(): void {
    if (!this.listening) return;
    this.listening = false;
    this.check.cancel();
    if (this.poll !== undefined) clearInterval(this.poll);
    this.poll = undefined;
    window.removeEventListener('resize', this.onEvent, true);
    document.removeEventListener('scroll', this.onEvent, true);
    this.mutation?.disconnect();
    this.mutation = undefined;
  }

  private rootRect(): Rect {
    if (this.root) return expandRoot(toRect(this.root.getBoundingClientRect()), this.margin);
    const html = document.documentElement;
    const w = html.clientWidth || document.body.clientWidth;
    const h = html.clientHeight || document.body.clientHeight;
    return expandRoot({ top: 0, left: 0, right: w, bottom: h, width: w, height: h }, this.margin);
  }

  private chainOf(element: Element): Ancestor[] {
    const chain: Ancestor[] = [];
    for (let node = element.parentElement; node && node !== this.root; node = node.parentElement) {
      const style = getComputedStyle(node);
      const skip = node === document.body || node === document.documentElement || style.overflow === 'visible';
      chain.push({ hidden: style.display === 'none', clip: skip ? null : toRect(node.getBoundingClientRect()) });
    }
    if (this.root) chain.push({ hidden: getComputedStyle(this.root).display === 'none', clip: null });
    return chain;
  }

  private measure(): void {
    this.checks++;
    const rootAlive = !this.root || document.documentElement.contains(this.root);
    const rootBounds = rootAlive ? this.rootRect() : EMPTY_RECT;
    const container = this.root ?? document.documentElement;
    for (const item of this.items) {
      const el = item.element;
      const box = toRect(el.getBoundingClientRect());
      const inside = rootAlive && container.contains(el);
      const hit = inside ? clipThroughAncestors(box, getComputedStyle(el).display === 'none', this.chainOf(el), rootBounds) : undefined;
      const prev = item.entry;
      const ratio = ratioOf(box, hit);
      const entry: FallbackEntry = {
        time: performance.now(),
        target: el,
        rootBounds,
        boundingClientRect: box,
        intersectionRect: hit ?? EMPTY_RECT,
        isIntersecting: !!hit,
        intersectionRatio: Math.max(0, ratio),
      };
      item.entry = entry;
      const prevRatio = prev ? (prev.isIntersecting ? prev.intersectionRatio : -1) : null;
      // Lần đầu luôn báo, để người dùng biết trạng thái ban đầu.
      // Đang giao mà mất hẳn (bị gỡ khỏi gốc, display:none) thì cũng luôn báo, như Facebook.
      const lost = prevRatio !== null && prevRatio >= 0 && ratio === -1;
      if (prevRatio === null || lost || crossedThreshold(prevRatio, ratio, this.thresholds)) this.queue.push(entry);
    }
    if (this.queue.length) this.callback(this.takeRecords(), this);
  }
}
