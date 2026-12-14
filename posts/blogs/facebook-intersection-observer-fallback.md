---
title: 'Học từ Facebook #152: IntersectionObserver dự phòng, tự đo hình giao khi trình duyệt không có bản gốc'
description: 'Facebook không gọi thẳng window.IntersectionObserver. Một module nhỏ kiểm tra trình duyệt có đủ IntersectionObserver và intersectionRatio không, thiếu thì trả về một bản dự phòng viết bằng JavaScript: nghe scroll và resize ở pha capture, theo dõi cả document bằng MutationObserver, gom lại bằng throttle 100 ms, rồi tự đi ngược lên cây cha để cắt hình giao qua từng khung overflow. Bài này đọc IntersectionObserverFallback, chỉ ra ba chỗ lệch (sort threshold như chuỗi, rootMargin sai đơn vị thì vỡ, một nhánh luôn false) và viết lại.'
date: '2026-12-14T02:00'
series: facebook
seriesOrder: 152
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-intersection-observer-fallback.png
tags: ['facebook', 'intersection-observer', 'polyfill', 'dom', 'performance']
---

Series này mở đầu bằng [#1](/blogs/facebook-shared-intersection-observer): dùng chung một `IntersectionObserver` cho cả bảng tin. Bài đó coi `IntersectionObserver` là có sẵn. Ở Facebook thì không hẳn: mọi chỗ dùng đều đi qua một module tên `IntersectionObserver`, và module đó chỉ trả về bản của trình duyệt khi trình duyệt có **đủ** ba thứ: `IntersectionObserver`, `IntersectionObserverEntry`, và thuộc tính `intersectionRatio` trên prototype của entry. Thiếu một trong ba thì nó trả về `IntersectionObserverFallback`, một bản viết bằng JavaScript.

Ngày nay hầu hết trình duyệt đều có `IntersectionObserver`, nên bản dự phòng ít khi chạy. Nhưng đọc nó là cách tốt để hiểu bản gốc **làm gì** khi tính "phần tử này đang thấy bao nhiêu phần trăm": rootMargin, threshold, cắt qua các khung `overflow`, và vì sao bản của trình duyệt rẻ hơn hẳn.

> [!TIP]
> **Tóm tắt**
> - **Chọn bản khi nạp module**: dùng bản của trình duyệt nếu có cả `IntersectionObserverEntry` và `intersectionRatio` (vài bản trình duyệt cũ có observer nhưng thiếu thuộc tính này), không thì dùng bản dự phòng. Nơi dùng không cần biết.
> - **Khi nào đo lại**: nghe `resize` và `scroll` ở pha capture (để bắt cả scroll của khung con, vì scroll không nổi bọt), cộng một `MutationObserver` cho cả document. Mọi thứ đi qua throttle 100 ms.
> - **Đo thế nào**: lấy khung của phần tử, đi ngược lên từng cha, cắt theo khung nào có `overflow` khác `visible`, gặp `display: none` thì coi như không thấy, cuối cùng cắt theo khung gốc đã nới bằng rootMargin.
> - **Khi nào báo**: lần đầu luôn báo; sau đó báo khi tỉ lệ vượt qua một threshold, hoặc khi đang thấy mà mất hẳn.
> - **Ba chỗ lệch** trong bản gốc: threshold sắp xếp bằng `.sort()` không đối số (so như chuỗi), rootMargin có đơn vị lạ thì ném lỗi khó hiểu, và một cờ trong khối `try {}` rỗng luôn bằng false.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/intersection-fallback" title="Demo intersection-fallback" loading="lazy" style="height: 1050px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/intersection-fallback" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/intersectionFallback.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/intersectionFallback.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo chạy hai observer song song trên cùng một khung cuộn: bản của trình duyệt và bản dự phòng. Mỗi ô ghi hai con số tỉ lệ. Đổi rootMargin hay threshold để xem hai bên vẫn khớp; ẩn ô số 3 bằng `display: none` để thấy cả hai báo "mất hẳn"; ô số 5 nằm trong một hộp `overflow: hidden` thấp hơn nó, nên tỉ lệ không bao giờ vượt quá một nửa. Bộ đếm bên dưới cho thấy bản dự phòng phải tự đo lại bao nhiêu lần.

## Facebook làm thế nào?

### Chọn bản ngay khi nạp

Module `IntersectionObserver` chỉ có vài dòng: kiểm tra `"IntersectionObserver" in window`, `"IntersectionObserverEntry" in window`, và `"intersectionRatio" in IntersectionObserverEntry.prototype`. Đủ thì xuất `window.IntersectionObserver`, không thì xuất bản dự phòng. Trong codebase, bản dự phòng chỉ có đúng một nơi phụ thuộc: chính module này. Mọi phần còn lại (đo thời gian xem, tải thêm khi cuộn, đếm lượt hiển thị) chỉ biết tới "IntersectionObserver", không biết mình đang chạy bản nào.

Kiểm tra `intersectionRatio` không thừa. Có một giai đoạn một số trình duyệt đã có `IntersectionObserver` nhưng entry chưa có `intersectionRatio` (hoặc chưa có `isIntersecting`), và polyfill của W3C cũng kiểm tra đúng điều này.

### Ghi nhận khi có gì đó có thể đã đổi

Trình duyệt biết khi nào bố cục đổi. JavaScript thì không, nên bản dự phòng phải đoán bằng sự kiện:

- `resize` trên `window` và `scroll` trên `document`, cả hai ở pha **capture**. Sự kiện scroll của một khung con không nổi bọt lên document, nhưng vẫn đi qua pha capture, nên nghe ở pha capture là bắt được mọi khung cuộn.
- Một `MutationObserver` trên cả document, theo dõi thuộc tính, danh sách con và nội dung chữ, cả cây. Đổi `class`, chèn một ảnh, đổi chữ: bất kỳ cái nào cũng có thể làm phần tử dịch chỗ.
- Có thể chọn đo theo chu kỳ (`POLL_INTERVAL`) thay cho sự kiện, nhưng mặc định là `null`, tức dùng sự kiện.

Mọi sự kiện đi qua một hàm throttle 100 ms. Bắt đầu nghe khi có phần tử đầu tiên được `observe`, thôi nghe khi không còn phần tử nào.

### Đo hình giao

Mỗi lần đo, với từng phần tử:

1. Lấy khung gốc: nếu có `root` thì là `getBoundingClientRect()` của nó, không thì là viewport với chiều rộng và chiều cao lấy từ `clientWidth`/`clientHeight` của `<html>` (hoặc `<body>` khi giá trị đầu bằng 0). Sau đó nới khung theo rootMargin: `px` cộng thẳng, `%` của cạnh trên và dưới tính theo chiều cao, của cạnh trái và phải tính theo chiều rộng.
2. Nếu phần tử không nằm trong gốc (đã bị gỡ khỏi DOM, hoặc không phải con của `root`), coi như không giao.
3. Đi ngược lên từ cha của phần tử cho tới gốc. Ở mỗi bậc: gặp `display: none` thì dừng, không giao; bậc nào có `overflow` khác `visible` thì cắt hình đang có theo khung của bậc đó. `<body>` và `<html>` không cắt.
4. Cắt lần cuối theo khung gốc. Phần còn lại là `intersectionRect`.
5. Tỉ lệ bằng diện tích giao chia diện tích phần tử, làm tròn 4 chữ số bằng `toFixed(4)`. Phần tử có diện tích 0 mà vẫn giao thì tỉ lệ là 1. Không giao thì giá trị nội bộ là −1, để phân biệt "chạm mép, tỉ lệ 0" với "không chạm".

Hàm giao hai hình chữ nhật dùng `>= 0`, nên hai hình chỉ chạm mép vẫn tính là giao (rộng hoặc cao bằng 0). Đây là điều bản gốc của trình duyệt cũng làm: một phần tử nằm sát mép viewport có `isIntersecting` là true với tỉ lệ 0.

### Báo khi nào

Một entry được đưa vào hàng chờ khi:

- Đây là lần đo đầu tiên của phần tử. Người dùng luôn nhận trạng thái ban đầu, đúng như bản của trình duyệt.
- Phần tử đang giao mà lần này không giao nữa.
- Tỉ lệ vượt qua một threshold. Phép thử là `t == cũ || t == mới || (t < cũ) !== (t < mới)`: hoặc đứng đúng trên ngưỡng ở một trong hai lần, hoặc hai lần nằm ở hai phía của ngưỡng.

Hết vòng đo, nếu hàng chờ có entry thì gọi callback với toàn bộ hàng chờ. `takeRecords()` lấy hàng chờ ra mà không gọi callback.

## Bên trong: ba chỗ lệch

Đọc kỹ thì có ba chỗ bản dự phòng khác bản của trình duyệt hoặc khác ý định của chính nó.

**Threshold sắp xếp như chuỗi.** Mảng threshold được chuẩn hoá bằng `.sort()` không đối số. JavaScript khi đó so sánh theo chuỗi, nên `[0.5, 1e-7]` vẫn giữ thứ tự `[0.5, 1e-7]` vì chuỗi `"0.5"` đứng trước `"1e-7"`. Với các threshold thường gặp (`0`, `0.25`, `0.5`, `1`) thì so chuỗi và so số cho cùng kết quả, nên lỗi không lộ ra. Phép thử vượt ngưỡng ở trên cũng không phụ thuộc thứ tự, nên ngay cả khi mảng sai thứ tự thì observer vẫn báo đúng. Chỗ lộ ra là thuộc tính `thresholds` mà người dùng đọc được. Thêm một chi tiết: `.sort()` sắp xếp tại chỗ, nên mảng mà người gọi truyền vào cũng bị đổi thứ tự. Bản viết lại sao chép mảng, sắp theo số, bỏ trùng, và ném `RangeError` khi giá trị nằm ngoài `[0, 1]` như trình duyệt.

**rootMargin có đơn vị lạ thì vỡ.** Mỗi phần của rootMargin được đọc bằng một biểu thức chính quy chỉ nhận `px` hoặc `%`. Kết quả `exec` được dùng ngay mà không kiểm tra `null`, nên `rootMargin: "1em"` gây lỗi kiểu "không đọc được thuộc tính của null" thay vì một thông báo nói rõ đơn vị sai. Bản của trình duyệt ném `SyntaxError` với thông báo về rootMargin. Bản viết lại làm như vậy, và báo lỗi khi có hơn 4 giá trị.

**Một nhánh không bao giờ chạy.** Có một cờ được khởi tạo là false rồi chỉ có cơ hội đổi thành true bên trong một khối `try {}` rỗng (rất có thể là đoạn kiểm tra đã bị công cụ build bỏ đi). Nhánh phụ thuộc vào cờ đó là mã chết. Không ảnh hưởng gì tới kết quả, nhưng là một ví dụ nhỏ của việc mã được sinh ra từ nhiều bước biến đổi.

Còn một điểm không phải lỗi mà là giới hạn: bản dự phòng không biết tới `transform` ở các bậc cha, không biết `clip-path`, và không biết phần tử bị một phần tử khác che (cái này bản của trình duyệt cũng không biết, trừ IntersectionObserver v2 với `trackVisibility`).

## Viết lại

::: spoiler `src/lib/intersectionFallback.ts`: giao hình, rootMargin, threshold, đi ngược cây cha, observer có throttle

```ts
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
```

:::

## Đi qua code

- **`intersectRect(a, b)`** trả phần giao hoặc `undefined`. Chạm mép vẫn tính.
- **`parseRootMargin`** đọc 1 tới 4 giá trị `px` hoặc `%`, mở rộng như `margin` trong CSS (trên, phải, dưới, trái), ném `SyntaxError` khi sai. **`formatRootMargin`** viết lại thành chuỗi đầy đủ bốn giá trị, giống thuộc tính `rootMargin` của bản trình duyệt.
- **`normalizeThresholds`** nhận số hoặc mảng, sắp theo số, bỏ trùng, kiểm tra khoảng.
- **`expandRoot(root, margin)`** nới hoặc thu khung gốc. `%` theo chiều cao cho cạnh trên và dưới, theo chiều rộng cho cạnh trái và phải.
- **`ratioOf(target, hit)`** trả −1 khi không giao, 1 khi phần tử không có diện tích, còn lại là tỉ lệ diện tích làm tròn 4 chữ số.
- **`crossedThreshold(prev, next, thresholds)`** dùng đúng phép thử của bản gốc. Vì −1 nhỏ hơn mọi threshold, chuyển từ "không giao" sang "chạm mép với tỉ lệ 0" vượt qua ngưỡng 0 và được báo.
- **`clipThroughAncestors(target, hidden, chain, root)`** là phần thuần của việc đi ngược cây: nhận danh sách bậc (mỗi bậc có khung cắt hoặc `null`, và cờ ẩn), nên kiểm thử được mà không cần DOM.
- **`throttle(fn, ms)`** có gọi ở cuối: lần gọi trong lúc nghỉ sẽ chạy một lần khi hết khoảng nghỉ, để lần cuộn cuối cùng không bị bỏ.
- **`FallbackIntersectionObserver`** có cùng hình dạng với bản trình duyệt (`observe`, `unobserve`, `disconnect`, `takeRecords`, `root`, `rootMargin`, `thresholds`), thêm `measureNow()` để đo ngay và bộ đếm `checks`. `chainOf` dựng danh sách bậc từ DOM: bỏ qua `<body>`, `<html>` và bậc `overflow: visible`.

## Tại sao không làm cách khác?

- **Chỉ nghe scroll của window.** Phần tử trong một khung cuộn riêng (danh sách bạn bè, khung chat) sẽ không bao giờ được đo lại. Nghe ở pha capture là cách rẻ nhất để bắt mọi khung cuộn.
- **Đo theo chu kỳ.** Đơn giản và bắt được mọi thay đổi, nhưng tốn pin khi trang đứng yên. Bản gốc giữ tuỳ chọn này nhưng tắt mặc định.
- **`requestAnimationFrame` thay cho throttle.** Đo mỗi khung hình là 60 lần một giây trong lúc cuộn, mỗi lần gọi `getBoundingClientRect` và `getComputedStyle` cho mọi phần tử và mọi bậc cha. 100 ms là mức đủ cho các việc như đếm lượt hiển thị và tải thêm.
- **Bỏ qua MutationObserver.** Phần tử có thể dịch chỗ mà không có scroll hay resize nào: ảnh phía trên tải xong, một bình luận được chèn vào. Không có MutationObserver thì những thay đổi đó bị lỡ cho tới lần cuộn sau.

## Edge case và cạm bẫy

- **Đo lại vì chính mình.** Callback cập nhật DOM (đổi chữ, thêm class) thì MutationObserver lại kích hoạt, và observer đo thêm một lần. Throttle giữ cho vòng lặp này không chạy liên tục, nhưng nó vẫn tốn. Demo cho thấy điều này: chỉ việc hiện con số tỉ lệ lên màn hình cũng làm bộ đếm tăng.
- **Layout thrashing.** Mỗi lần đo đọc `getBoundingClientRect` và `getComputedStyle`. Nếu callback ghi vào DOM rồi lần đo kế đọc lại, trình duyệt phải tính lại bố cục. Gom các thay đổi DOM trong callback lại và để chúng chạy sau.
- **`transform` và `position: fixed`.** `getBoundingClientRect` đã tính `transform` của chính phần tử, nhưng việc cắt theo khung cha chỉ dựa vào `overflow`. Một cha có `transform` mà không có `overflow: hidden` thì không cắt; phần tử `fixed` thì không thực sự bị cha cuộn cắt dù nằm trong cây của nó.
- **iframe.** Bản dự phòng chỉ nhìn trong document hiện tại. Phần tử trong một iframe bị cuộn khỏi trang cha vẫn có thể được báo là đang thấy.
- **Thời gian `time`.** Bản trình duyệt dùng thời điểm theo `performance.now()` lúc phát hiện giao; bản dự phòng lấy thời điểm lúc đo, tức có thể trễ tới 100 ms.

## Dùng trong dự án

Nếu bạn còn phải hỗ trợ trình duyệt không có `IntersectionObserver`, chọn bản một lần ở chỗ xuất:

```ts
import { FallbackIntersectionObserver } from './intersectionFallback';

const hasNative =
  typeof window !== 'undefined' &&
  'IntersectionObserver' in window &&
  'IntersectionObserverEntry' in window &&
  'intersectionRatio' in window.IntersectionObserverEntry.prototype;

export const Observer = (hasNative ? window.IntersectionObserver : FallbackIntersectionObserver) as unknown as typeof IntersectionObserver;

const io = new Observer(
  (entries) => {
    for (const e of entries) if (e.isIntersecting) loadMore();
  },
  { rootMargin: '0px 0px 600px 0px', threshold: 0 },
);
io.observe(sentinel);
```

Ngay cả khi không cần hỗ trợ trình duyệt cũ, các hàm thuần trong lib vẫn có ích: `expandRoot` và `ratioOf` để kiểm thử logic hiển thị mà không cần trình duyệt, `parseRootMargin` để kiểm tra cấu hình trước khi đưa cho observer.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { clipThroughAncestors, crossedThreshold, expandRoot, normalizeThresholds, parseRootMargin, ratioOf } from './intersectionFallback';

const R = (top: number, left: number, w: number, h: number) => ({ top, left, width: w, height: h, right: left + w, bottom: top + h });

test('rootMargin mở rộng như CSS và báo lỗi đơn vị', () => {
  expect(parseRootMargin('10px 5%').map((p) => p.value)).toEqual([10, 5, 10, 5]);
  expect(() => parseRootMargin('1em')).toThrow(SyntaxError);
});

test('threshold sắp theo số', () => {
  expect(normalizeThresholds([0.5, 1e-7, 0.5])).toEqual([1e-7, 0.5]);
});

test('% theo chiều cao cho cạnh trên dưới', () => {
  const r = expandRoot(R(0, 0, 200, 100), parseRootMargin('0px 0px -20px 0px'));
  expect(r.height).toBe(80);
});

test('cắt qua khung cha thấp hơn phần tử', () => {
  const hit = clipThroughAncestors(R(0, 0, 100, 100), false, [{ clip: R(0, 0, 100, 50), hidden: false }], R(0, 0, 500, 500));
  expect(ratioOf(R(0, 0, 100, 100), hit)).toBe(0.5);
});

test('từ không giao sang chạm mép vượt ngưỡng 0', () => {
  expect(crossedThreshold(-1, 0, [0])).toBe(true);
  expect(crossedThreshold(0.2, 0.3, [0, 0.5])).toBe(false);
});
```

:::

## So với thư viện và chuẩn web

- **Polyfill `intersection-observer` của W3C** là nguồn gốc của bản dự phòng này: cùng cách nghe sự kiện, cùng throttle 100 ms, cùng thuật toán đi ngược cây cha. Ngày nay trình duyệt phổ biến đều có bản gốc, nên polyfill chủ yếu còn giá trị để đọc.
- **Đặc tả Intersection Observer** định nghĩa thuật toán "compute the intersection" mà bản dự phòng bắt chước, gồm cả việc chạm mép vẫn tính là giao.
- **IntersectionObserver v2** thêm `trackVisibility` và `isVisible` để biết phần tử có bị che hay làm mờ không; bản dự phòng không thể làm điều đó bằng JavaScript một cách đáng tin.
- **ResizeObserver** giải quyết bài toán khác (kích thước của phần tử đổi), nhưng khi cần phản ứng với cả vị trí lẫn kích thước, kết hợp hai observer rẻ hơn một MutationObserver cho cả document.
- Trong series: [#1](/blogs/facebook-shared-intersection-observer) (dùng chung một observer), [#2](/blogs/facebook-use-viewport-duration) (đo thời gian được xem), [#14](/blogs/facebook-priority-tabs-sticky-header) (sticky header bằng IntersectionObserver).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- **#152 IntersectionObserver dự phòng, tự đo hình giao** (bài này)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




