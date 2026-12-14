---
title: 'Học từ Facebook #19: Tự đo Visual Completion và Speed Index'
description: 'LCP không đo được điều hướng trong SPA. Cách Facebook tự đo Visual Completion, Speed Index và lúc tương tác render xong ngay trên máy người dùng.'
date: '2026-10-27T09:20'
series: facebook
seriesOrder: 19
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-visual-completion.png
tags: ['facebook', 'performance', 'web-vitals', 'react', 'suspense']
---

Bạn bấm vào một profile trên facebook.com. Bao lâu thì trang "xong"?

Các chỉ số quen thuộc không trả lời được câu này:

- **LCP, FCP** chỉ đo **lần tải trang đầu tiên**. Bấm link trong SPA chỉ là `pushState` + React render, không có "trang mới" nào trong mắt trình duyệt, nên không có LCP mới.
- **Thời gian gọi API** chỉ là một phần: sau khi dữ liệu về còn render, tải ảnh, chunk JS của component con, Suspense lồng nhau…
- **Speed Index** của Lighthouse rất hay (nó đo xem nội dung **hiện ra dần dần** hay "trắng xoá rồi hiện hết một lúc"), nhưng nó tính từ **video quay màn hình** trong phòng lab, không chạy được trên máy người dùng thật.

Facebook tự xây hai công cụ, chạy trên máy của **mọi người dùng**:

1. **Visual Completion (VC)**: đo thời điểm phần cuối cùng của khung nhìn được vẽ, và tự tính **Speed Index** từ đó, cho cả điều hướng trong SPA.
2. **Hero interaction tracing**: biết chính xác khi nào một tương tác (click, điều hướng) đã render **xong mọi thứ nó kích hoạt**, và cái gì đã làm nó chậm.

> [!TIP]
> **Tóm tắt**
> - **VC** = thời điểm phần tử cuối cùng có pixel trong viewport được vẽ. Thu thập bằng MutationObserver (cái gì mới xuất hiện) → IntersectionObserver `entry.time` (xấp xỉ frame vẽ nó).
> - **Speed Index** = Σ (tỉ lệ pixel × thời điểm vẽ), tính được ngay trên máy người dùng, cho cả điều hướng trong SPA.
> - **Interaction done** = không còn fallback Suspense nào đang mount. Điều hướng bằng `startTransition` không hiện fallback, nên phải giữ tương tác tới khi trang đích commit.
> - Loại spinner/quảng cáo bằng `data-visualcompletion="ignore"`, loại phiên bị ẩn giữa chừng hoặc bị timeout khỏi thống kê.

## Facebook làm thế nào?

### Visual Completion: `vc-tracker.WWW`

Module chính nằm trong `2.js` của [facebook-codebase](https://github.com/hunghg255/facebook-codebase), tên `vc-tracker.WWW`, cùng mặt tiền `CometVisualCompletion/CometVisualCompletion.js` và hằng số trong `Scroll/CometVisualCompletionConstants.js`.

**Bước 1: nghe mọi thay đổi DOM.** Mỗi lần điều hướng, `traceNavigation()` tạo một trace mới. Trace gắn một `MutationObserver` với cấu hình:

```js
g.mutationObserverConfig = {
  attributeFilter: ["hidden", "style", "href", "src"],
  attributeOldValue: !0, attributes: !0, characterData: !0, childList: !0, subtree: !0
};
```

Trong `mutationRecordHandler`, mỗi node được thêm vào DOM, mỗi phần tử bị gỡ `hidden`, hoặc `style` chuyển từ `display:none`/`visibility:hidden` sang hiện (`G(oldValue) && !G(newValue)`), đều được ghi vào `pendingMutations`. Ảnh (`IMG`, SVG `image`) được theo dõi riêng (`trackImage`) vì ảnh chỉ "được vẽ" sau khi tải xong.

**Bước 2: hỏi IntersectionObserver lúc nào phần tử được vẽ.** Mỗi phần tử trong `pendingMutations` được `observe()` bằng một IntersectionObserver. Khi IO báo về:

```js
g.addVisualElement(b.mutationSeq, a.target, b.mutationType, a.time + E /* navigationStart */)
```

`entry.time` là thời điểm trình duyệt tính giao cắt, trong bước "update the rendering" của event loop (sau layout, trước paint của frame đó). Nó không phải thời điểm pixel lên màn hình, nhưng là một ước lượng "frame vẽ phần tử này" chạy được trên mọi trình duyệt có IO (xem thêm mục "Bên trong trình duyệt"). Với ảnh, Facebook còn dùng thêm **Element Timing API** (`PerformanceObserver` với `entryTypes: ["element"]`) để lấy `renderTime` chính xác hơn ở trình duyệt hỗ trợ.

**Bước 3: phần tử nào không tính.** `checkExcluded` đi ngược lên tổ tiên, gặp thuộc tính `data-visualcompletion="ignore"` là bỏ qua. Hằng số còn có `ignore-dynamic`, `ignore-late-mutation` và `loading-state`; trace có một observer riêng (`loadingStateObserver`) cho các phần tử loading, tức là spinner/skeleton được theo dõi tách khỏi nội dung thật.

**Bước 4: chia pixel.** Khi trace kết thúc, hàm `calculatePaintedPixels` sắp các phần tử theo thời điểm vẽ **mới nhất trước**, và cho mỗi phần tử "sở hữu" một số pixel:

```js
a.sort((a, b) => b.timestamp - a.timestamp).forEach(function (a) {
  a.pixels = Math.min(d /* pixel còn lại */, a.pixels);
  e += a.pixels; d -= a.pixels;
  a.pixels -= c.calculatePaintedPixels(a.children, a.pixels); // trừ phần của con
  ...
});
```

Phần tử vẽ sau được ưu tiên vì nó là thứ người dùng nhìn thấy cuối cùng ở vùng đó (nó che lên, hoặc thay thế cái cũ). Phần tử cha bị trừ đi pixel của các con được vẽ sau nó. Tổng pixel bị chặn bởi diện tích viewport.

**Bước 5: tính chỉ số.** Trong `calculate()`, danh sách được sắp theo `latency` giảm dần:

- **`visuallyComplete`** = latency của phần tử đầu tiên trong danh sách, tức phần tử được vẽ **muộn nhất**.
- **`speedIndex`** cộng dồn `pixels / tổngPixel × latency`. Để ý: mẫu số là **tổng pixel đã vẽ** (`a.pixels / c.$2` trong code gốc), không phải diện tích viewport. Một trang để trống nửa màn hình vẫn đạt "100% hoàn tất"; con số đo **tốc độ vẽ phần có nội dung**, không đo trang lấp đầy màn hình tới đâu.
- Thêm các mốc phụ: `FP` (phần tử sớm nhất), `vcWithoutImage` (VC nếu bỏ ảnh), `scrolledVC`…

**Bước 6: khi nào chốt?** `traceNavigation` gọi `k.lock(interactionId)` ngay khi bắt đầu, và hằng số `HERO_TRACING_HOLD = "HeroTracing"` cho thấy trace VC được **giữ** cho tới khi hệ thống interaction tracing báo xong. Ngoài ra `holdTrigger()`/`resumeTrigger()` cho phép code bất kỳ giữ trace thêm. Khi tab bị ẩn (`visibilitychange`), mọi mutation đang chờ được chốt ngay với thời điểm hiện tại, và trace được gắn annotation `hidden`/`backgrounded` để loại khỏi thống kê.

### Hero interaction tracing: theo dõi fallback của Suspense

Câu hỏi "tương tác đã xong chưa" được trả lời bằng một mẹo rất gọn, nằm trong `CometPlaceholder/`:

- `CometPlaceholder` là wrapper của `React.Suspense`. **Fallback** của nó render thêm một component vô hình `CometHeroFallbackTracker`.
- `CometHeroFallbackTracker` gọi `registerPlaceholder(interactionId, uuid)` trong `useLayoutEffect`, và `removePlaceholder` trong cleanup.

```js
useLayoutEffect(function () {
  if (e != null) {
    d.registerPlaceholder(e, c, d.pageletStack);
    return function () { d.removePlaceholder(e, c) }
  }
}, [d, e, c]);
```

Fallback đang hiện = tracker đang mount = "còn chờ". Nội dung thật thế chỗ = fallback unmount = "xong một phần".

Phía bên kia, `CometHeroInteractionImpl` (thư mục `0 0Notes/`) giữ map các placeholder đang chờ. Khi map **rỗng** và cây con **không bị ẩn**, nó hẹn một `foregroundRequestAnimationFrame` (rAF, hoặc `setTimeout` khi tab ẩn vì rAF không chạy ở tab nền). Trong callback kiểm tra lại lần nữa, vẫn rỗng thì ghi mốc **"Interaction Done"**.

Interaction bị **huỷ** (`"Interaction Aborted (" + reason + ")"`) khi:

- `"New Interaction"`: người dùng đã bấm thứ khác.
- `"Unmount"`: component chứa nó bị gỡ.
- `"Hidden"`: cây con bị ẩn. Thông tin này đến từ `HiddenSubtreePassiveContext`, chính là cơ chế ở [bài #18](/blogs/facebook-keep-alive-tabs).

Thêm vài chi tiết:

- `hold()`/`unhold()` để giữ tương tác bằng tay, vd: giữ cho tới khi hydrate xong (`"Hydration"` trong `useCometPlaceholderImpl`).
- Bản React nội bộ của Facebook có prop `suspenseCallback` trên `Suspense`, nhận **tập các promise** đang làm nó treo. Mỗi promise được gắn tên (`PromiseAnnotate`), nên trace ghi được "Promise Wait: ProfileQuery" thay vì chỉ "đang chờ". React open-source không có prop này, nên bản viết lại chỉ dùng tên của boundary.
- `CometProfiler` (thư mục `16.CometProfiler/`) gom dữ liệu `React.Profiler` (`actualDuration`, số commit) theo từng pagelet để biết phần nào render chậm.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant I as InteractionTracker
    participant S as Suspense fallback
    participant V as VC trace
    U->>I: click, start
    U->>V: tạo trace, lock interaction
    S->>I: register Thẻ A, Thẻ B
    Note over V: MutationObserver + IO ghi thời điểm vẽ
    S->>I: remove Thẻ A
    S->>I: remove Thẻ B, không còn ai chờ
    I->>I: rAF, kiểm tra lại, Interaction Done
    I->>V: unlock
    V->>V: chờ 2 frame yên, tính VC + Speed Index
```

## Bên trong trình duyệt

**IntersectionObserver và thời điểm vẽ.** Theo spec, việc tính giao cắt của IO chạy trong bước "update the rendering" của event loop, sau style/layout và trước paint, cùng chỗ với `requestAnimationFrame`. `entry.time` là `DOMHighResTimeStamp` **cùng mốc** với `performance.now()`. Một phần tử vừa được thêm vào DOM sẽ có entry đầu tiên ở frame đầu tiên nó được layout, nên `entry.time` là ước lượng tốt cho "frame chứa phần tử này". Nó không phải thời điểm pixel thật sự lên màn hình (còn compositor, GPU), nhưng sai số cỡ một frame (~16ms), chấp nhận được cho mục đích so sánh.

**Speed Index là gì, vì sao hay?** Nếu vẽ `% khung nhìn đã hoàn tất` theo thời gian, Speed Index là **diện tích phía trên đường cong** (phần chưa hoàn tất). Hai trang cùng VC = 2 giây:

- Trang A trắng tới giây thứ 2 rồi hiện hết một lúc: Speed Index ≈ 2000ms.
- Trang B hiện 80% ở 300ms, 20% còn lại ở giây thứ 2: Speed Index = 0.8 × 300 + 0.2 × 2000 = 640ms.

Người dùng cảm thấy B nhanh hơn nhiều, và Speed Index phản ánh đúng điều đó. Công thức của Facebook `Σ pixels/total × latency` chính là tích phân rời rạc của diện tích đó. Lighthouse cũng tính Speed Index theo nghĩa này, nhưng từ các frame video, so sánh độ giống về màu sắc với frame cuối.

**Tại sao cần "ignore"?** Một spinner hay dải "đang tải" hiện ngay ở 50ms. Nếu tính nó là nội dung, Speed Index trông rất đẹp trong khi người dùng chỉ thấy một vòng xoay. Quảng cáo, đồng hồ đếm, số người đang xem thay đổi liên tục cũng làm VC không bao giờ "xong". Gắn `data-visualcompletion="ignore"` để loại chúng ra.

## Viết lại

### `VisualCompletionTrace`

Thu thập: ảnh chờ tải (chỉ ảnh trong viewport), phần tử chờ IO báo thời điểm vẽ:

```ts title=src/lib/visualCompletion.ts
  /**
   * Ảnh chỉ "được vẽ" sau khi tải xong, nên chờ `load` rồi mới hỏi IntersectionObserver.
   * Chỉ giữ lock cho ảnh đang nằm trong viewport: ảnh ngoài màn hình (nhất là
   * loading="lazy") có thể không bao giờ tải, và dù tải thì cũng không góp pixel nào.
   */
  private trackImage(img: HTMLImageElement) {
    if (this.report || this.isIgnored(img) || !img.getAttribute('src')) return;
    if (img.complete && img.naturalWidth > 0) return this.track(img, 'image');
    if (!isInViewport(img)) return;
    const release = this.lock('image');
    const done = () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      if (img.naturalWidth > 0) this.track(img, 'image');
      release();
    };
    img.addEventListener('load', done);
    img.addEventListener('error', done);
  }

  private onIntersect = (entries: IntersectionObserverEntry[]) => {
    for (const entry of entries) {
      const type = this.pending.get(entry.target);
      if (!type) continue;
      // entry.time cùng mốc với performance.now() (tính từ timeOrigin)
      this.records.set(entry.target, { element: entry.target, paintTime: entry.time, type });
      this.pending.delete(entry.target);
      this.intersectionObserver.unobserve(entry.target);
    }
    this.maybeFinish();
  };
```

Chốt trace khi hết lock và hết phần tử chờ, sau 2 frame yên lặng:

```ts title=src/lib/visualCompletion.ts
  private maybeFinish() {
    if (this.report) return;
    // phần tử bị gỡ khỏi DOM trước khi kịp vẽ: không chờ nữa
    this.pending.forEach((_, element) => {
      if (!element.isConnected) this.pending.delete(element);
    });
    if (this.locks.size > 0 || this.pending.size > 0) return;
    // Chờ 2 frame: nếu trong lúc đó có mutation mới thì pending lại khác rỗng.
    cancelAnimationFrame(this.settleFrame);
    this.settleFrame = requestAnimationFrame(() => {
      this.settleFrame = requestAnimationFrame(() => {
        if (this.locks.size === 0 && this.pending.size === 0) this.finish('complete');
      });
    });
  }
```

Chia pixel: vẽ muộn trước, cha bị trừ phần của con:

```ts title=src/lib/visualCompletion.ts
    // 3. Chia pixel: phần tử vẽ SAU được ưu tiên (nó là thứ người dùng thấy cuối cùng),
    //    mỗi phần tử bị giới hạn bởi số pixel còn lại, và trừ đi phần của các con.
    const flat: Node[] = [];
    const assign = (list: Node[], budget: number): number => {
      let used = 0;
      [...list]
        .sort((a, b) => b.record.paintTime - a.record.paintTime)
        .forEach((node) => {
          node.pixels = Math.min(budget, node.pixels);
          used += node.pixels;
          budget -= node.pixels;
          node.pixels -= assign(node.children, node.pixels);
          flat.push(node);
        });
      return used;
    };
    assign(roots, viewportPixels);
```

::: spoiler Xem toàn bộ src/lib/visualCompletion.ts

```ts title=src/lib/visualCompletion.ts
/**
 * Đo Visual Completion (VC) và Speed Index ngay trên trình duyệt người dùng,
 * cho cả điều hướng trong SPA (ý tưởng từ vc-tracker.WWW / CometVisualCompletion của Facebook).
 *
 * Cách làm:
 * 1. MutationObserver theo dõi vùng trang: phần tử mới được thêm, `hidden` bị gỡ,
 *    `style` hết display:none, ảnh đổi `src`.
 * 2. Mỗi phần tử đó được đưa cho IntersectionObserver. `entry.time` của lần báo đầu tiên
 *    xấp xỉ thời điểm phần tử được vẽ lên màn hình (IO chạy trong bước "update the rendering").
 * 3. Khi trang "xong" (hết lock, hết phần tử chờ), tính xem mỗi phần tử đóng góp bao nhiêu
 *    pixel trong viewport. VC = thời điểm phần tử cuối cùng có pixel được vẽ;
 *    Speed Index = Σ (tỉ lệ pixel × thời điểm vẽ).
 */

export const VC_ATTRIBUTE = 'data-visualcompletion';
/** Gắn lên phần tử không được tính (spinner, quảng cáo, đồng hồ đếm…) */
export const VC_IGNORE = 'ignore';

export interface VCElement {
  label: string;
  /** ms kể từ lúc bắt đầu điều hướng */
  latency: number;
  /** số pixel phần tử này "sở hữu" trong viewport */
  pixels: number;
  type: 'element' | 'image';
}

export interface VCReport {
  /** ms: lúc phần tử có pixel cuối cùng được vẽ */
  visuallyComplete: number;
  /** ms: lúc phần tử đầu tiên được vẽ */
  firstPaint: number;
  /** ms: càng nhỏ càng tốt, = thời điểm "trung bình" mà pixel xuất hiện */
  speedIndex: number;
  viewportPixels: number;
  paintedPixels: number;
  elements: VCElement[];
  /** đường cong % viewport đã hoàn tất theo thời gian */
  progress: { latency: number; percent: number }[];
  endReason: 'complete' | 'timeout';
  backgrounded: boolean;
}

export interface VisualCompletionOptions {
  /** vùng cần đo, mặc định document.body */
  root?: Element;
  /** quá thời gian này thì chốt kết quả dù vẫn còn lock */
  timeoutMs?: number;
  /** đặt tên phần tử trong báo cáo */
  label?: (element: Element) => string;
}

interface PaintRecord {
  element: Element;
  paintTime: number;
  type: VCElement['type'];
}

interface Node {
  record: PaintRecord;
  rect: { top: number; left: number; bottom: number; right: number };
  pixels: number;
  children: Node[];
}

const defaultLabel = (element: Element) =>
  element.closest('[data-vc-label]')?.getAttribute('data-vc-label') ?? element.tagName.toLowerCase();

const isInViewport = (element: Element) => {
  const r = element.getBoundingClientRect();
  return (
    r.bottom > 0 &&
    r.right > 0 &&
    r.top < document.documentElement.clientHeight &&
    r.left < document.documentElement.clientWidth
  );
};

const isHiddenStyle = (style: string | null) =>
  !!style && /display:\s*none|visibility:\s*hidden/.test(style);

export class VisualCompletionTrace {
  readonly startTime = performance.now();
  report: VCReport | null = null;

  private root: Element;
  private label: (element: Element) => string;
  private records = new Map<Element, PaintRecord>();
  /** phần tử đã thay đổi, đang chờ IntersectionObserver báo thời điểm vẽ */
  private pending = new Map<Element, PaintRecord['type']>();
  private locks = new Set<string>();
  private listeners = new Set<(report: VCReport) => void>();
  private mutationObserver: MutationObserver;
  private intersectionObserver: IntersectionObserver;
  private timeout: ReturnType<typeof setTimeout>;
  private settleFrame = 0;
  private backgrounded = document.visibilityState === 'hidden';
  private nextLockId = 0;

  constructor({ root = document.body, timeoutMs = 10_000, label = defaultLabel }: VisualCompletionOptions = {}) {
    this.root = root;
    this.label = label;
    this.intersectionObserver = new IntersectionObserver(this.onIntersect);
    this.mutationObserver = new MutationObserver(this.onMutations);
    this.mutationObserver.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['hidden', 'style', 'src'],
    });
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.timeout = setTimeout(() => this.finish('timeout'), timeoutMs);
  }

  /**
   * Giữ trace chưa được chốt (vd: chờ interaction tracing báo xong, chờ dữ liệu).
   * Trả về hàm nhả lock.
   */
  lock(name = 'lock'): () => void {
    const id = `${name}#${this.nextLockId++}`;
    this.locks.add(id);
    return () => {
      this.locks.delete(id);
      this.maybeFinish();
    };
  }

  onComplete(listener: (report: VCReport) => void) {
    if (this.report) listener(this.report);
    else this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Huỷ trace mà không báo cáo (vd: người dùng đã điều hướng tiếp). */
  dispose() {
    this.cleanup();
    this.listeners.clear();
  }

  // ---------- thu thập ----------

  private onMutations = (mutations: MutationRecord[]) => {
    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node instanceof HTMLImageElement) return this.trackImage(node);
          node.querySelectorAll('img').forEach((img) => this.trackImage(img));
          this.track(node, 'element');
        });
        continue;
      }
      const target = mutation.target as Element;
      if (mutation.attributeName === 'hidden' && !target.hasAttribute('hidden')) {
        this.track(target, 'element');
      } else if (
        mutation.attributeName === 'style' &&
        isHiddenStyle(mutation.oldValue) &&
        !isHiddenStyle(target.getAttribute('style'))
      ) {
        // từ display:none -> hiện ra: coi như vừa được vẽ
        this.track(target, 'element');
      } else if (mutation.attributeName === 'src' && target instanceof HTMLImageElement) {
        this.trackImage(target);
      }
    }
  };

  private isIgnored(element: Element) {
    for (let el: Element | null = element; el && el !== this.root.parentElement; el = el.parentElement) {
      if (el.getAttribute(VC_ATTRIBUTE) === VC_IGNORE) return true;
    }
    return false;
  }

  private track(element: Element, type: PaintRecord['type']) {
    if (this.report || this.isIgnored(element)) return;
    this.pending.set(element, type);
    this.intersectionObserver.observe(element);
  }

  /**
   * Ảnh chỉ "được vẽ" sau khi tải xong, nên chờ `load` rồi mới hỏi IntersectionObserver.
   * Chỉ giữ lock cho ảnh đang nằm trong viewport: ảnh ngoài màn hình (nhất là
   * loading="lazy") có thể không bao giờ tải, và dù tải thì cũng không góp pixel nào.
   */
  private trackImage(img: HTMLImageElement) {
    if (this.report || this.isIgnored(img) || !img.getAttribute('src')) return;
    if (img.complete && img.naturalWidth > 0) return this.track(img, 'image');
    if (!isInViewport(img)) return;
    const release = this.lock('image');
    const done = () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      if (img.naturalWidth > 0) this.track(img, 'image');
      release();
    };
    img.addEventListener('load', done);
    img.addEventListener('error', done);
  }

  private onIntersect = (entries: IntersectionObserverEntry[]) => {
    for (const entry of entries) {
      const type = this.pending.get(entry.target);
      if (!type) continue;
      // entry.time cùng mốc với performance.now() (tính từ timeOrigin)
      this.records.set(entry.target, { element: entry.target, paintTime: entry.time, type });
      this.pending.delete(entry.target);
      this.intersectionObserver.unobserve(entry.target);
    }
    this.maybeFinish();
  };

  /** Tab bị ẩn: trình duyệt ngừng vẽ, IO không bao giờ báo. Chốt luôn các phần tử đang chờ. */
  private onVisibilityChange = () => {
    if (document.visibilityState !== 'hidden') return;
    this.backgrounded = true;
    const now = performance.now();
    this.pending.forEach((type, element) => {
      this.records.set(element, { element, paintTime: now, type });
      this.intersectionObserver.unobserve(element);
    });
    this.pending.clear();
    this.maybeFinish();
  };

  private maybeFinish() {
    if (this.report) return;
    // phần tử bị gỡ khỏi DOM trước khi kịp vẽ: không chờ nữa
    this.pending.forEach((_, element) => {
      if (!element.isConnected) this.pending.delete(element);
    });
    if (this.locks.size > 0 || this.pending.size > 0) return;
    // Chờ 2 frame: nếu trong lúc đó có mutation mới thì pending lại khác rỗng.
    cancelAnimationFrame(this.settleFrame);
    this.settleFrame = requestAnimationFrame(() => {
      this.settleFrame = requestAnimationFrame(() => {
        if (this.locks.size === 0 && this.pending.size === 0) this.finish('complete');
      });
    });
  }

  private cleanup() {
    clearTimeout(this.timeout);
    cancelAnimationFrame(this.settleFrame);
    this.mutationObserver.disconnect();
    this.intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private finish(endReason: VCReport['endReason']) {
    if (this.report) return;
    this.cleanup();
    this.report = this.calculate(endReason);
    this.listeners.forEach((listener) => listener(this.report!));
    this.listeners.clear();
  }

  // ---------- tính toán ----------

  private calculate(endReason: VCReport['endReason']): VCReport {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const viewportPixels = vw * vh;

    // 1. Đo hình chữ nhật của từng phần tử, cắt theo viewport.
    const nodes = new Map<Element, Node>();
    this.records.forEach((record, element) => {
      if (!element.isConnected) return;
      const r = element.getBoundingClientRect();
      const rect = {
        top: Math.max(0, r.top),
        left: Math.max(0, r.left),
        bottom: Math.min(vh, r.bottom),
        right: Math.min(vw, r.right),
      };
      const area = Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
      nodes.set(element, { record, rect, pixels: area, children: [] });
    });

    // 2. Dựng cây: phần tử con (được vẽ sau) nằm dưới phần tử cha gần nhất cũng được theo dõi.
    const roots: Node[] = [];
    nodes.forEach((node, element) => {
      let parent: Element | null = element.parentElement;
      while (parent && !nodes.has(parent)) parent = parent.parentElement;
      if (parent && nodes.get(parent)!.record.paintTime <= node.record.paintTime) {
        nodes.get(parent)!.children.push(node);
      } else {
        roots.push(node);
      }
    });

    // 3. Chia pixel: phần tử vẽ SAU được ưu tiên (nó là thứ người dùng thấy cuối cùng),
    //    mỗi phần tử bị giới hạn bởi số pixel còn lại, và trừ đi phần của các con.
    const flat: Node[] = [];
    const assign = (list: Node[], budget: number): number => {
      let used = 0;
      [...list]
        .sort((a, b) => b.record.paintTime - a.record.paintTime)
        .forEach((node) => {
          node.pixels = Math.min(budget, node.pixels);
          used += node.pixels;
          budget -= node.pixels;
          node.pixels -= assign(node.children, node.pixels);
          flat.push(node);
        });
      return used;
    };
    assign(roots, viewportPixels);

    const painted = flat
      .filter((node) => node.pixels > 0 && node.record.paintTime >= this.startTime)
      .map((node) => ({
        label: this.label(node.record.element),
        latency: Math.round(node.record.paintTime - this.startTime),
        pixels: Math.round(node.pixels),
        type: node.record.type,
      }))
      .sort((a, b) => a.latency - b.latency);

    const paintedPixels = painted.reduce((sum, el) => sum + el.pixels, 0);
    let cumulative = 0;
    const progress = painted.map((el) => {
      cumulative += el.pixels;
      return { latency: el.latency, percent: paintedPixels ? (cumulative / paintedPixels) * 100 : 0 };
    });

    return {
      visuallyComplete: painted.length ? painted[painted.length - 1].latency : 0,
      firstPaint: painted.length ? painted[0].latency : 0,
      speedIndex: Math.round(
        painted.reduce((sum, el) => sum + (paintedPixels ? (el.pixels / paintedPixels) * el.latency : 0), 0),
      ),
      viewportPixels,
      paintedPixels,
      elements: painted,
      progress,
      endReason,
      backgrounded: this.backgrounded,
    };
  }
}
```

:::

### Đi qua code

1. **Tạo trace ngay trong click handler**, trước khi React render. Mọi mutation sau đó đều được nhìn thấy. Tạo trong `useEffect` của trang mới là đã muộn: React đã commit, phần lớn DOM đã được thêm.
2. **`onMutations`** chỉ quan tâm phần tử (bỏ qua text node, comment), ảnh được tách ra `trackImage`, phần tử từ ẩn sang hiện cũng được tính.
3. **`trackImage`** giữ một `lock` cho tới khi ảnh `load`/`error`. Nếu không, trace có thể chốt trước khi ảnh hero kịp tải, và VC sẽ "nhanh" một cách giả tạo. Lock **chỉ** áp cho ảnh đang nằm trong viewport: ảnh `loading="lazy"` ở dưới màn hình có thể không bao giờ tải, và nếu khoá theo nó thì trace treo tới timeout. Ảnh ngoài viewport cũng không góp pixel nào, nên bỏ qua là đúng.
4. **`onIntersect`** lấy `entry.time` làm thời điểm vẽ, rồi `unobserve`: mỗi phần tử chỉ cần lần báo đầu tiên.
5. **`maybeFinish`**: hết lock và hết phần tử chờ thì đợi **2 frame**. Trong 2 frame đó có mutation mới thì `pending` lại khác rỗng và việc chốt bị hoãn. Phần tử bị gỡ khỏi DOM trước khi kịp vẽ (skeleton bị thay thế) được bỏ khỏi danh sách chờ, nếu không trace sẽ treo tới timeout.
6. **`calculate`** làm đúng 3 bước của bản gốc: đo rect (cắt theo viewport), dựng cây cha/con giữa các phần tử được theo dõi, chia pixel theo thứ tự vẽ muộn trước. Khác một chút: mình chỉ tính VC từ phần tử có `pixels > 0`, nên phần tử nằm ngoài màn hình không kéo VC lên.

### `InteractionTracker` + `TrackedSuspense`

Bắt đầu tương tác (có tuỳ chọn chờ commit cho điều hướng bằng transition):

```tsx title=src/lib/interactionTracker.tsx
  /**
   * Bắt đầu một tương tác.
   * waitForCommit: điều hướng bằng startTransition (React Router 7, Next.js App Router…) GIỮ
   * UI cũ thay vì hiện fallback, nên không có fallback nào đăng ký và tương tác sẽ bị coi là
   * "xong" trước khi trang mới kịp commit. Bật cờ này rồi gọi `commit()` từ layout effect
   * của trang đích.
   */
  start(name: string, { waitForCommit = false } = {}): number {
    if (this.current?.status === 'pending') this.abort('replaced');
    this.pending.clear();
    this.spansById.clear();
    this.startTime = performance.now();
    this.current = { id: this.nextId++, name, status: 'pending', duration: null, spans: [] };
    if (waitForCommit) this.register(COMMIT_SPAN, 'commit');
    this.emit();
    // Có thể không có Suspense nào treo cả: vẫn phải tự kiểm tra sau khi React commit.
    this.scheduleCheck();
    return this.current.id;
  }

  /** Trang đích đã commit (gọi trong useLayoutEffect của nó) — dùng với waitForCommit. */
  commit() {
    this.remove(COMMIT_SPAN);
  }
```

Kiểm tra "xong" ở frame kế tiếp:

```tsx title=src/lib/interactionTracker.tsx
  private scheduleCheck() {
    const interaction = this.current;
    if (!interaction || interaction.status !== 'pending' || this.pending.size > 0) return;
    cancelAnimationFrame(this.frame);
    // rAF: callback chạy ngay trước frame kế tiếp, tức là sau khi commit vừa rồi được vẽ.
    // Trong lúc chờ, nếu một Suspense khác treo (register) thì frame bị huỷ.
    this.frame = requestAnimationFrame(() => {
      if (this.current !== interaction || interaction.status !== 'pending' || this.pending.size > 0) return;
      interaction.status = 'done';
      interaction.duration = this.now();
      this.emit();
      this.doneListeners.forEach((listener) => listener(this.snapshot!));
    });
  }
```

Fallback đăng ký mình là "đang chờ":

```tsx title=src/lib/interactionTracker.tsx
function FallbackTracker({ name }: { name: string }) {
  const tracker = useContext(TrackerContext);
  const uuid = useId();
  // layout effect: đăng ký trong cùng commit với lúc fallback xuất hiện, trước khi vẽ
  useLayoutEffect(() => {
    if (!tracker) return;
    tracker.register(uuid, name);
    return () => tracker.remove(uuid);
  }, [tracker, uuid, name]);
  return null;
}

/** Suspense có báo cáo: mỗi lần fallback hiện là một "span" trong timeline tương tác. */
export function TrackedSuspense({
  name,
  fallback,
  children,
}: {
  name: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <>
          {fallback}
          <FallbackTracker name={name} />
        </>
      }
    >
      {children}
    </Suspense>
  );
}
```

::: spoiler Xem toàn bộ src/lib/interactionTracker.tsx

```tsx title=src/lib/interactionTracker.tsx
import {
  createContext,
  Suspense,
  useContext,
  useId,
  useLayoutEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

/**
 * Biết khi nào một tương tác (click, điều hướng) đã render XONG mọi thứ nó kích hoạt
 * (ý tưởng từ CometPlaceholder + CometHeroFallbackTracker + CometHeroInteractionImpl).
 *
 * Mẹo: fallback của mỗi Suspense render thêm một component vô hình. Fallback đang hiện
 * = component đó đang mount = "còn đang chờ". Khi không còn fallback nào đang mount,
 * và frame tiếp theo đã vẽ, tương tác được coi là hoàn tất.
 */

export interface InteractionSpan {
  name: string;
  /** ms kể từ lúc tương tác bắt đầu */
  start: number;
  end: number | null;
}

export interface Interaction {
  id: number;
  name: string;
  status: 'pending' | 'done' | 'aborted';
  /** ms tới khi hoàn tất / bị huỷ */
  duration: number | null;
  abortReason?: string;
  spans: InteractionSpan[];
}

const COMMIT_SPAN = 'interaction-commit';

export class InteractionTracker {
  private current: Interaction | null = null;
  private startTime = 0;
  private pending = new Map<string, InteractionSpan>();
  /** mọi span của interaction hiện tại theo uuid (kể cả đã xong) */
  private spansById = new Map<string, InteractionSpan>();
  private frame = 0;
  private nextId = 1;
  private snapshot: Interaction | null = null;
  private listeners = new Set<() => void>();
  private doneListeners = new Set<(interaction: Interaction) => void>();
  private abortListeners = new Set<(interaction: Interaction) => void>();

  constructor() {
    if (typeof document !== 'undefined') {
      // Facebook huỷ interaction khi bị ẩn: tab nền không vẽ, số đo sẽ sai.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.abort('hidden');
      });
    }
  }

  /**
   * Bắt đầu một tương tác.
   * waitForCommit: điều hướng bằng startTransition (React Router 7, Next.js App Router…) GIỮ
   * UI cũ thay vì hiện fallback, nên không có fallback nào đăng ký và tương tác sẽ bị coi là
   * "xong" trước khi trang mới kịp commit. Bật cờ này rồi gọi `commit()` từ layout effect
   * của trang đích.
   */
  start(name: string, { waitForCommit = false } = {}): number {
    if (this.current?.status === 'pending') this.abort('replaced');
    this.pending.clear();
    this.spansById.clear();
    this.startTime = performance.now();
    this.current = { id: this.nextId++, name, status: 'pending', duration: null, spans: [] };
    if (waitForCommit) this.register(COMMIT_SPAN, 'commit');
    this.emit();
    // Có thể không có Suspense nào treo cả: vẫn phải tự kiểm tra sau khi React commit.
    this.scheduleCheck();
    return this.current.id;
  }

  /** Trang đích đã commit (gọi trong useLayoutEffect của nó) — dùng với waitForCommit. */
  commit() {
    this.remove(COMMIT_SPAN);
  }

  /** Được gọi từ fallback đang mount. */
  register(uuid: string, name: string) {
    if (this.current?.status !== 'pending') return;
    // Cùng một fallback mount lại (StrictMode chạy effect 2 lần, hoặc fallback bị
    // unmount/mount lại tại cùng vị trí): dùng lại span cũ thay vì tạo span mới.
    let span = this.spansById.get(uuid);
    if (span) {
      span.end = null;
    } else {
      span = { name, start: this.now(), end: null };
      this.spansById.set(uuid, span);
      this.current.spans.push(span);
    }
    this.pending.set(uuid, span);
    cancelAnimationFrame(this.frame);
    this.emit();
  }

  /** Fallback unmount = nội dung thật đã thế chỗ. */
  remove(uuid: string) {
    const span = this.pending.get(uuid);
    if (!span) return;
    span.end = this.now();
    this.pending.delete(uuid);
    this.emit();
    this.scheduleCheck();
  }

  /** Giữ tương tác chưa xong bằng tay (vd: chờ ảnh hero tải). Trả về hàm nhả. */
  hold(name: string): () => void {
    const uuid = `hold-${Math.random().toString(36).slice(2)}`;
    this.register(uuid, name);
    return () => this.remove(uuid);
  }

  abort(reason: string) {
    if (this.current?.status !== 'pending') return;
    cancelAnimationFrame(this.frame);
    this.current.status = 'aborted';
    this.current.abortReason = reason;
    this.current.duration = this.now();
    this.pending.clear();
    this.emit();
    this.abortListeners.forEach((listener) => listener(this.snapshot!));
  }

  onDone(listener: (interaction: Interaction) => void) {
    this.doneListeners.add(listener);
    return () => this.doneListeners.delete(listener);
  }

  /** Bị huỷ: tab ẩn, tương tác mới thay thế, hoặc gọi abort() bằng tay. */
  onAbort(listener: (interaction: Interaction) => void) {
    this.abortListeners.add(listener);
    return () => this.abortListeners.delete(listener);
  }

  // --- external store cho UI ---
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  private now() {
    return Math.round(performance.now() - this.startTime);
  }

  private emit() {
    // bản sao bất biến để useSyncExternalStore phát hiện thay đổi
    this.snapshot = this.current
      ? { ...this.current, spans: this.current.spans.map((span) => ({ ...span })) }
      : null;
    this.listeners.forEach((listener) => listener());
  }

  private scheduleCheck() {
    const interaction = this.current;
    if (!interaction || interaction.status !== 'pending' || this.pending.size > 0) return;
    cancelAnimationFrame(this.frame);
    // rAF: callback chạy ngay trước frame kế tiếp, tức là sau khi commit vừa rồi được vẽ.
    // Trong lúc chờ, nếu một Suspense khác treo (register) thì frame bị huỷ.
    this.frame = requestAnimationFrame(() => {
      if (this.current !== interaction || interaction.status !== 'pending' || this.pending.size > 0) return;
      interaction.status = 'done';
      interaction.duration = this.now();
      this.emit();
      this.doneListeners.forEach((listener) => listener(this.snapshot!));
    });
  }
}

const TrackerContext = createContext<InteractionTracker | null>(null);

export function InteractionTrackerProvider({
  tracker,
  children,
}: {
  tracker: InteractionTracker;
  children: ReactNode;
}) {
  return <TrackerContext.Provider value={tracker}>{children}</TrackerContext.Provider>;
}

export function useInteraction(tracker: InteractionTracker) {
  return useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot);
}

function FallbackTracker({ name }: { name: string }) {
  const tracker = useContext(TrackerContext);
  const uuid = useId();
  // layout effect: đăng ký trong cùng commit với lúc fallback xuất hiện, trước khi vẽ
  useLayoutEffect(() => {
    if (!tracker) return;
    tracker.register(uuid, name);
    return () => tracker.remove(uuid);
  }, [tracker, uuid, name]);
  return null;
}

/** Suspense có báo cáo: mỗi lần fallback hiện là một "span" trong timeline tương tác. */
export function TrackedSuspense({
  name,
  fallback,
  children,
}: {
  name: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <>
          {fallback}
          <FallbackTracker name={name} />
        </>
      }
    >
      {children}
    </Suspense>
  );
}
```

:::

Chú ý:

- **`start()` tự lên lịch kiểm tra.** Nếu trang mới không có Suspense nào treo (dữ liệu đã có trong cache), không ai gọi `register`/`remove`, nhưng tương tác vẫn phải "xong" ở frame kế tiếp.
- **`register` huỷ rAF đang chờ.** Trường hợp hay gặp: fallback A vừa xong, đúng frame đó component B bên trong A lại treo (waterfall). rAF bị huỷ, tương tác chưa xong.
- **`spansById`**: StrictMode chạy layout effect 2 lần (mount, unmount, mount). Nếu mỗi lần `register` tạo span mới, timeline sẽ có các span trùng lặp dài 0ms. Gộp theo `useId()` giải quyết việc này, và cũng đúng với trường hợp fallback bị unmount/mount lại ở cùng vị trí.
- **`hold()`** cho phần không dùng Suspense: demo dùng nó cho sidebar tải bằng `setState`.
- **`onDone` và `onAbort`**: mỗi tương tác kết thúc bằng đúng một trong hai. Code dùng tracker phải nghe cả hai, nếu không lock của VC trace sẽ không bao giờ được nhả khi tương tác bị huỷ.

**Khác bản gốc:** không có `suspenseCallback` (React open-source không có), nên timeline chỉ có tên boundary chứ không có tên promise; thêm `waitForCommit`/`commit()` cho điều hướng bằng transition; VC chỉ khoá theo ảnh trong viewport; không đo lại theo viewport ban đầu khi người dùng cuộn (`measureOriginalViewport`).

## Demo

Bấm **Điều hướng**: trang mới có header, ảnh hero (khung hiện trước, ảnh tải sau), 3 thẻ dùng Suspense với độ trễ ngẫu nhiên, sidebar giữ tương tác bằng `hold()`. Bảng bên phải hiện thời gian interaction xong, VC, Speed Index, timeline các Suspense đã chờ, đường cong % hoàn tất (vùng xanh nhạt là Speed Index), và danh sách phần tử kèm % pixel. Bỏ chọn "ignore" để thấy dải "đang đồng bộ" được tính là nội dung và kéo Speed Index xuống.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/visual-completion" title="Demo visual-completion" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/visual-completion" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/visualCompletion.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/visualCompletion.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Tại sao không làm cách khác?

**"Dùng `performance.mark` khi dữ liệu về là đủ?"** Đó là đo **mạng**, không phải đo **cái người dùng thấy**. Dữ liệu về rồi vẫn còn render, chunk JS, ảnh, và các Suspense lồng nhau. VC đo ở đầu ra cuối cùng: pixel.

**"Sao không chụp màn hình như Lighthouse?"** Không thể làm trên máy người dùng (vừa đắt vừa vi phạm quyền riêng tư). Pixel được ước lượng từ hình chữ nhật của phần tử: không chính xác như ảnh chụp (bỏ qua phần trong suốt, chồng lấp phức tạp), nhưng đủ tốt khi so sánh hai phiên bản của cùng một trang.

**"Sao tracker theo dõi fallback mà không theo dõi promise?"** Vì trong React, fallback **là** nguồn sự thật về việc "người dùng đang thấy trạng thái chờ". Một promise có thể đang chờ mà không làm gì treo (đã có dữ liệu cũ, transition giữ UI cũ). Ngược lại, fallback đang mount thì chắc chắn người dùng đang thấy skeleton.

**"Chốt VC khi nào?"** Quá sớm thì bỏ sót nội dung, quá muộn thì bị các thay đổi không liên quan (thông báo, chat) kéo VC lên. Facebook giải bằng cách gắn VC với interaction tracing (lock tới khi Suspense xong) cộng danh sách ignore. Bản viết lại làm giống vậy, thêm "2 frame yên lặng" và một timeout an toàn.

## Edge case và cạm bẫy

- **Điều hướng bằng transition.** React Router 7, Next.js App Router và mọi điều hướng bọc trong `startTransition` **giữ UI cũ** thay vì hiện fallback trong lúc trang mới đang tải. Không fallback nào mount, nên tracker thấy "không còn ai chờ" và báo xong ở frame kế tiếp, **trước khi trang mới kịp commit**. Cách sửa: `tracker.start(name, { waitForCommit: true })` khi bấm, rồi gọi `tracker.commit()` trong `useLayoutEffect` của trang đích. Các Suspense lồng bên trong trang đích vẫn được theo dõi như thường.
- **Tab bị ẩn giữa chừng.** Trình duyệt ngừng vẽ, IO không báo, rAF không chạy. Cả hai công cụ đều xử lý: VC chốt các phần tử đang chờ và đánh dấu `backgrounded`, tracker huỷ interaction với lý do `hidden`. Khi phân tích dữ liệu, **loại các phiên này ra**, nếu không p95 sẽ toàn là số rác.
- **Người dùng cuộn trong lúc tải.** Rect được đo lúc chốt, nên phần tử có thể đã cuộn ra khỏi viewport. Facebook lưu `scrollY` lúc mỗi phần tử xuất hiện và có chế độ `measureOriginalViewport` để đo theo viewport ban đầu. Bản viết lại không làm phần này; nếu cần, lưu `window.scrollY` cùng `paintTime` và trừ đi khi đo rect.
- **Ảnh nền CSS.** MutationObserver không biết `background-image` đã tải chưa. Facebook có `getBackgroundImages()` đọc style, rồi tra Resource Timing để lấy thời điểm tải xong. Bản viết lại bỏ qua.
- **Animation, transition.** Phần tử trượt vào trong 300ms được tính là "vẽ" ở frame đầu tiên. Thường chấp nhận được; nếu không, ignore phần tử animate và đánh dấu bằng tay khi animation xong.
- **Chi phí.** MutationObserver trên `subtree` của cả trang cộng IO cho mỗi phần tử mới có chi phí thật. Facebook đẩy phần tính toán nặng sang `scheduleLoggingPriCallback` (`defer_expensive_calculation`). Ở production nên **lấy mẫu** (chỉ đo X% phiên) và hoãn `calculate()` sang lúc rảnh, với hai lưu ý: hoãn càng lâu thì rect đo được càng có thể khác lúc vẽ (người dùng đã cuộn), nên hãy đo rect ngay khi chốt và chỉ hoãn phần chia pixel; và `requestIdleCallback` không có ở mọi trình duyệt (Safari từng chỉ có sau cờ thử nghiệm; xem [caniuse](https://caniuse.com/requestidlecallback)), nên cần fallback `setTimeout(fn, 0)`.
- **Waterfall Suspense.** Tracker xử lý được (huỷ rAF khi có fallback mới), nhưng timeline sẽ cho thấy span B bắt đầu đúng lúc span A kết thúc. Đó chính là thông tin bạn cần để sửa waterfall.

## So với các API chuẩn

| | Đo được SPA? | Chạy trên máy thật? | Ghi chú |
| --- | --- | --- | --- |
| LCP / FCP | Không (chỉ tải trang đầu) | Có | Chuẩn Core Web Vitals |
| Soft Navigations API | Có | Có, nhưng còn **thử nghiệm** trong Chrome (tính tới 10/2026, xem trạng thái mới nhất trên chromestatus) | Tự nhận diện điều hướng SPA và báo LCP cho từng lần; chưa phải chuẩn |
| Element Timing (`elementtiming="…"`) | Có, cho từng phần tử bạn đánh dấu | Chỉ Chromium | Facebook dùng thêm cho ảnh |
| Lighthouse Speed Index | Có trong user flow | Không, chỉ trong lab | Tính từ video |
| VC kiểu Facebook | Có | Có | Tự xây, tự hiệu chỉnh |

Nếu bạn chỉ cần một con số cho điều hướng SPA và chấp nhận dùng Chromium, hãy theo dõi Soft Navigations API. Nếu cần chạy trên mọi trình duyệt, cần biết **phần nào** của trang chậm, hoặc cần Speed Index thật trên máy người dùng, cách của Facebook vẫn là mẫu tham khảo rất tốt.

## Dùng trong dự án

Gắn vào router (ví dụ React Router, điều hướng bằng transition), mỗi lần điều hướng:

1. `dispose()` trace cũ rồi tạo `VisualCompletionTrace` mới, khoá nó bằng `lock('interaction')`.
2. `tracker.start(name, { waitForCommit: true })`, và trang đích gọi `tracker.commit()` trong `useLayoutEffect`.
3. `onDone`: nhả khoá, gửi thời gian tương tác. `onAbort`: `dispose()` trace, không gửi gì.
4. `onComplete`: bỏ báo cáo có `backgrounded` hoặc `endReason === 'timeout'`.

::: spoiler Xem code gắn vào React Router

```tsx
const tracker = new InteractionTracker();
let currentTrace: VisualCompletionTrace | null = null;

function useTraceNavigation() {
  const navigate = useNavigate();
  return (to: string) => {
    // Điều hướng liên tiếp: huỷ trace cũ, nếu không sẽ có 2 MutationObserver cùng chạy.
    currentTrace?.dispose();
    const trace = (currentTrace = new VisualCompletionTrace({
      root: document.getElementById('main')!,
      timeoutMs: 15_000,
    }));
    const release = trace.lock('interaction');

    const offDone = tracker.onDone((interaction) => {
      cleanup();
      release();
      sendMetric('interaction_done', { route: to, ms: interaction.duration, spans: interaction.spans });
    });
    // Bị huỷ (tương tác mới, tab ẩn): bỏ trace, không gửi số liệu nửa vời.
    const offAbort = tracker.onAbort(() => {
      cleanup();
      trace.dispose();
    });
    const cleanup = () => {
      offDone();
      offAbort();
    };

    trace.onComplete((report) => {
      if (report.backgrounded || report.endReason === 'timeout') return; // số liệu rác
      sendMetric('visual_completion', { route: to, vc: report.visuallyComplete, si: report.speedIndex });
    });

    tracker.start(`navigate ${to}`, { waitForCommit: true });
    navigate(to);
  };
}

// Trong component gốc của mỗi trang đích:
useLayoutEffect(() => tracker.commit(), []);
```

:::

Thay mọi `<Suspense>` quan trọng bằng `<TrackedSuspense name="…">`, và gắn `data-visualcompletion="ignore"` cho spinner, quảng cáo, widget chat. `sendMetric` nên đi qua batch logger ở [bài #7](/blogs/facebook-batch-logger).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

Logic chia pixel nên được test riêng (giả sử bạn tách `assign` thành một hàm thuần):

```ts
it('phần tử vẽ sau được ưu tiên, cha bị trừ phần của con', () => {
  const viewport = 1000;
  const parent = { paintTime: 100, area: 800, children: [{ paintTime: 300, area: 300, children: [] }] };
  const other = { paintTime: 200, area: 500, children: [] };
  const result = assignPixels([parent, other], viewport);
  // other (200ms) lấy 500, parent (100ms) còn tối đa 500, trong đó con (300ms) lấy 300
  expect(result.get(other)).toBe(500);
  expect(result.get(parent.children[0])).toBe(300);
  expect(result.get(parent)).toBe(200);
});
```

Còn tracker thì test end-to-end bằng Playwright: bấm điều hướng, chờ `interaction` đổi từ "đang chờ" sang số ms, kiểm tra nó lớn hơn độ trễ của Suspense chậm nhất, và VC xấp xỉ bằng hoặc lớn hơn nó.

:::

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
- **#19 Tự đo Visual Completion & interaction tracing** (bài này)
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

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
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




