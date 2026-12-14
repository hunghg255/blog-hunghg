---
title: 'Học từ Facebook #305: Che mờ cả trang trừ một nút bằng bốn tấm div: toạ độ document không tính lại khi cuộn, đệm lớn hơn khoảng cách tới mép cho chiều rộng âm, và mép lẻ hiện một đường kẻ sáng'
description: 'ContextualBlind trong Facebook làm lớp che mờ cho hướng dẫn từng bước: bốn thẻ div bao quanh phần tử cần chỉ, người dùng vẫn bấm được vào phần tử. Bài này đọc cách nó tính bốn tấm theo toạ độ document, rồi ba chỗ hụt: không theo khi cuộn hay khi phần tử là sticky, chiều rộng âm bị CSS bỏ qua, và mép chung có toạ độ lẻ. Bản viết lại dùng toạ độ khung nhìn, kẹp và làm tròn theo lưới điểm ảnh, theo dõi mọi khung cuộn, và có phương án một lớp clip-path.'
date: '2026-12-24T20:30'
series: facebook
seriesOrder: 305
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-spotlight-four-blinds.png
tags: ['facebook', 'overlay', 'css', 'onboarding', 'geometry']
---

Ra mắt nút "Lưu bài viết" mới, đội sản phẩm muốn một lớp phủ tối cả trang, chỉ chừa sáng đúng cái nút, kèm bong bóng "Bấm vào đây để lưu bài đọc sau". Người dùng phải bấm được vào nút qua cái lỗ đó. Một div phủ kín trang thì chặn cả cái nút; cần một lớp phủ có lỗ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `ContextualBlind` làm lớp phủ có lỗ bằng cách đơn giản nhất: bốn thẻ div, một trên, một dưới, hai bên, bao quanh phần tử. Không cần mask hay SVG, chạy được ở trình duyệt nào cũng được. Cái giá là bốn hình chữ nhật phải khớp nhau tuyệt đối và phải đi theo phần tử, và đó là chỗ bản gốc hụt.

> [!TIP]
> **Tóm tắt**
> - Bốn tấm che: trên phủ hết chiều ngang tới mép trên phần tử, dưới từ mép dưới tới cuối trang, trái và phải chỉ cao bằng phần tử. Đệm làm lỗ rộng hơn phần tử. Gắn vào body, toạ độ theo document, độ mờ 0,8.
> - Tính lại khi cửa sổ đổi cỡ hoặc có sự kiện "reflow" nội bộ, không tính lại khi cuộn. Phần tử `sticky`, `fixed` hay nằm trong khung cuộn riêng trượt khỏi lỗ.
> - Phần tử sát mép trái 4px với đệm 12px cho tấm trái rộng −8px. CSS bỏ qua giá trị âm, tấm giữ chiều rộng cũ.
> - Toạ độ lẻ (phần tử ở 104,87px) làm hai tấm kề nhau cùng khử răng cưa một mép, hiện một đường kẻ sáng mờ.
> - Bản viết lại: toạ độ khung nhìn với `position: fixed`, kẹp lỗ trong khung nhìn, làm tròn mỗi mép một lần theo `devicePixelRatio`, nghe `scroll` ở pha capture cùng `ResizeObserver`, và `holeClipPath` cho phương án một lớp.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/spotlight-four-blinds" title="Demo Che mờ cả trang trừ một phần tử" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/spotlight-four-blinds" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/spotlight.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/spotlight.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một trang nhỏ cuộn được, có thanh dính trên cùng. Chọn "Nút Lưu (giữa trang)" với "Bốn tấm (bản gốc)", rồi cuộn khung: lỗ đi theo nút vì cả hai cùng nằm trong nội dung cuộn. Đổi sang "Thanh dính trên cùng (sticky)" và cuộn: thanh đứng yên, lỗ trôi đi, ô "Lệch khỏi phần tử khi cuộn" tăng dần. Chọn "Ô tìm kiếm (sát mép trái)": ô "Tấm che có kích thước âm" ghi 1 với bản gốc, và vì vừa chọn "Nút Lưu" trước đó, tấm trái giữ chiều rộng cũ và phủ đè lên ô tìm kiếm. "Bốn tấm (bản mới)" giữ lỗ đúng chỗ ở cả ba mục tiêu. Bật "Toạ độ lẻ (+0,37px)" rồi phóng to màn hình (hoặc dùng màn hình độ phân giải cao) để nhìn đường kẻ ở góc lỗ của bản gốc; "Một lớp clip-path" không có mép chung nào nên ô "Số phần tử phủ" giảm từ 4 xuống 1. Thanh trượt "Đệm" đổi khoảng chừa quanh phần tử.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// ContextualBlind (rút gọn, tên đặt lại)
class Spotlight {
  constructor(target, padding, opacity = 0.8, topOffset) {
    const update = () => {
      const c = rectOf(target).withPadding(padding);           // toạ độ document
      const w = document.documentElement.scrollWidth || document.body.scrollWidth;
      const h = documentHeight();
      this.rects = [
        new Rect(topOffset ? topOffset + window.scrollY : 0, w, c.top, 0),   // trên: top, right, bottom, left
        new Rect(c.top, w, c.bottom, c.right),                                // phải
        new Rect(c.bottom, w, h, 0),                                          // dưới
        new Rect(c.top, c.left, c.bottom, 0),                                 // trái
      ];
      this.rects.forEach((r, i) => r.setElementDimensions(this.blinds[i])); // ghi top/left/width/height
    };
    this.blinds = [0, 1, 2, 3].map(() => document.body.appendChild(div({ className: 'blind', style: `opacity:${opacity}` })));
    update();
    this.reflowSub = Arbiter.subscribe('reflow', update);
    this.resizeSub = Event.listen(window, 'resize', update);
  }
  // fadeIn/fadeOut: Animation chạy opacity 0 → 0,8 trong 500 ms
}
```

## Bên trong: bốn hình chữ nhật phải khít nhau

**Tại sao bốn tấm.** Bốn hình chữ nhật không chồng nhau ghép lại thành "cả trang trừ một hình chữ nhật". Mỗi tấm là một div bình thường, nhận được click (chặn người dùng bấm lung tung ngoài lỗ) mà không chặn lỗ. Không cần `pointer-events` đặc biệt, không cần SVG mask; ở thời điểm module này được viết, đây có lẽ là cách duy nhất chạy ổn trên mọi trình duyệt cũ (suy luận của tôi).

**Cách chia.** Tấm trên và dưới phủ hết chiều ngang; hai tấm bên chỉ cao bằng lỗ. Như vậy bốn góc của lỗ thuộc về tấm trên/dưới, không có vùng nào được phủ hai lần. `topOffset` cho phép chừa thanh trên cùng (thanh xanh của Facebook) không bị che.

**1. Không đi theo khi cuộn.** Toạ độ theo document đúng với phần tử nằm trong luồng trang bình thường: cuộn trang thì cả phần tử lẫn bốn tấm (gắn vào body, `position: absolute`) cùng trôi. Nhưng phần tử `position: fixed` hoặc `sticky` đứng yên khi cuộn, còn bốn tấm thì trôi. Phần tử nằm trong một khung cuộn riêng (bảng tin trong cột giữa, hộp thoại có thanh cuộn) trôi trong khung đó, còn bốn tấm thì không. Bản gốc chỉ tính lại khi `resize` hoặc "reflow" (một sự kiện nội bộ, có lẽ phát khi bố cục đổi do code của chính Facebook), không nghe `scroll`.

**2. Kích thước âm.** Tấm trái rộng `c.left - 0`, với `c.left = target.left - padding.left`. Phần tử ở 4px, đệm 12px: chiều rộng −8. Ghi `style.width = '-8px'` là giá trị không hợp lệ, trình duyệt bỏ qua và giữ giá trị cũ. Nếu trước đó tấm trái rộng 150px (lần tính trước, cho một phần tử khác), nó vẫn rộng 150px và phủ lên chính phần tử cần chỉ. Tương tự với tấm trên khi phần tử đã cuộn quá mép trên trang.

**3. Mép lẻ.** Phần tử ở 104,87px. Tấm trên kết thúc ở 92,87 (trừ đệm 12), tấm trái bắt đầu ở 92,87. Mỗi tấm tự khử răng cưa mép của mình: điểm ảnh ở hàng 92 được tô 87% bởi tấm trên, 13% bởi tấm trái, nhưng hai lớp bán trong suốt chồng lên nhau không cộng thành độ mờ đầy đủ. Kết quả là một đường kẻ mờ sáng hơn chạy dọc mép chung, dễ thấy nhất trên màn hình dpr 2 và khi phóng to. Đường kẻ này cũng xuất hiện ở mép giữa hai tấm che bất kỳ có toạ độ không nằm trên lưới điểm ảnh.

## Viết lại

::: spoiler `src/lib/spotlight.ts`: bốn tấm che hoặc một lớp clip-path quanh phần tử, theo khi cuộn
```ts /**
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
```
:::

## Đi qua code

**`blindRects(target, viewport, { padding, dpr, minTop })`** nhận khung phần tử theo khung nhìn (đúng thứ `getBoundingClientRect()` trả) và kích thước khung nhìn. Bốn tấm dùng với `position: fixed`, nên không cần biết document cao bao nhiêu hay đã cuộn tới đâu.

**Kẹp trước, làm tròn sau, mỗi mép một lần.** Mép trên của lỗ `t` được kẹp trong `[minTop, H]`, mép dưới `b` trong `[t, H]`, tương tự cho trái phải. Nhờ thứ tự kẹp, mọi chiều rộng và chiều cao đều ≥ 0, kể cả khi phần tử ở ngoài khung nhìn. `snap(v) = round(v × dpr) / dpr` đưa mỗi mép về lưới điểm ảnh thật. Quan trọng là mỗi mép chỉ được tính một lần rồi dùng chung: tấm trên kết thúc đúng tại `t`, tấm trái bắt đầu đúng tại `t`, không có hai phép làm tròn khác nhau cho cùng một đường.

**`coverageReport(blinds, area)`** cộng diện tích bốn tấm và so với diện tích khung trừ lỗ, kèm danh sách tấm có kích thước âm. Đây là bất biến mà bốn tấm phải giữ; demo hiện nó, test kiểm nó.

**`applyLikeCss(prev, next)`** mô phỏng việc trình duyệt bỏ qua `width`/`height` âm, để demo tái hiện đúng tấm trái giữ chiều rộng cũ.

**`holeClipPath(hole, viewport)`** trả `polygon(evenodd, …)`: đi vòng hình chữ nhật ngoài, rồi vòng hình chữ nhật trong. Quy tắc tô `evenodd` coi vùng bị vòng hai lần là bên ngoài, nên lỗ trong suốt. Một phần tử, không có mép chung, không có đường kẻ.

**`trackSpotlight(el, onChange, options)`** nghe `scroll` ở pha capture trên `window`: sự kiện cuộn không nổi bọt, nhưng pha capture bắt được cuộn của mọi khung con. Thêm `resize` và `ResizeObserver` cho phần tử. Mọi nguồn gom vào một `requestAnimationFrame`, đọc `getBoundingClientRect()` đúng một lần mỗi khung hình. Trả hàm gỡ.

**`legacyBlindRects(target, doc, padding, topOffset, scrollY)`** giữ cách tính cũ: toạ độ document, không kẹp, không làm tròn.

## Tại sao không làm cách khác?

**Một div với `box-shadow` khổng lồ.** `box-shadow: 0 0 0 9999px rgba(0,0,0,.8)` trên một div rỗng đặt đúng chỗ phần tử là cách ngắn nhất, và lỗ có thể bo góc. Nhưng bóng không nhận click: người dùng bấm được vào mọi thứ dưới lớp tối. Nếu cần chặn click ngoài lỗ, vẫn phải có lớp khác.

**`clip-path` hay `mask`.** Một lớp `position: fixed; inset: 0` với `clip-path` có lỗ vừa chặn click ngoài lỗ (vùng bị cắt không nhận sự kiện), vừa không có mép chung. Bản viết lại đưa nó làm phương án thứ hai. Bốn tấm vẫn có chỗ dùng khi muốn mỗi phía một hiệu ứng riêng, hoặc khi môi trường không hỗ trợ `clip-path` với `evenodd`.

**Phần tử `<dialog>` modal và `::backdrop`.** Backdrop phủ cả trang, không có lỗ, và mọi thứ ngoài dialog thành `inert`. Không hợp với việc chỉ vào một phần tử có sẵn trên trang.

**Đưa phần tử lên trên lớp phủ bằng `z-index`.** Đơn giản nếu được, nhưng phần tử nằm trong một stacking context khác (cha có `transform`, `opacity`, `position` với `z-index`) thì `z-index` cao bao nhiêu cũng không vượt lên được lớp phủ gắn vào body.

## Edge case và cạm bẫy

- **Thanh trên cố định.** Dùng `minTop` bằng chiều cao thanh để thanh không bị che; phần tử cuộn vào dưới thanh thì lỗ bị kẹp ở `minTop`, tấm trên cao 0.
- **Phần tử bị cuộn ra ngoài khung nhìn.** Lỗ kẹp về mép, có thể thành lỗ cao 0; bong bóng hướng dẫn nên tự cuộn phần tử vào giữa (`scrollIntoView({ block: 'center' })`) trước khi hiện lớp phủ.
- **Phần tử không phải hình chữ nhật.** Nút tròn hay ảnh đại diện: bốn tấm luôn cho lỗ vuông. `clip-path` thì có thể dùng `path()` với hình tròn, hoặc `circle()` kết hợp `mask`.
- **Phím Tab.** Lớp phủ không chặn bàn phím: Tab vẫn đi tới các phần tử phía sau. Hướng dẫn từng bước nên giữ focus trong bong bóng và phần tử được chỉ, và cho Esc để thoát.
- **Hoạt ảnh của phần tử.** Phần tử đang chuyển động bằng `transform` không đổi kích thước nên `ResizeObserver` không bắn; nếu cần theo, chạy vòng rAF trong lúc hoạt ảnh.
- **Hai lớp phủ cùng lúc.** Mỗi lần hiện, gỡ lớp cũ bằng hàm trả về của `trackSpotlight`; quên gỡ thì listener `scroll` tích dần.

## Dùng trong dự án

```ts
import { holeClipPath, trackSpotlight } from './lib/spotlight';

export function showSpotlight(target: HTMLElement, onDone: () => void) {
  target.scrollIntoView({ block: 'center' });
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgb(0 0 0 / .75);z-index:1000';
  overlay.addEventListener('click', close);
  document.body.append(overlay);

  const stop = trackSpotlight(
    target,
    (b) => {
      overlay.style.clipPath = holeClipPath(b.hole, { width: innerWidth, height: innerHeight });
    },
    { padding: 8, minTop: 56 },
  );

  function close() {
    stop();
    overlay.remove();
    onDone();
  }
  return close;
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { applyLikeCss, blindRects, coverageReport, holeClipPath, legacyBlindRects } from './spotlight';

const vp = { width: 480, height: 320 };
const pad12 = { top: 12, right: 12, bottom: 12, left: 12 };

describe('spotlight', () => {
  it('toạ độ lẻ được làm tròn theo dpr và bốn tấm phủ kín', () => {
    const b = blindRects({ top: 104.87, left: 160.37, right: 246.37, bottom: 136.87 }, vp, { padding: 12, dpr: 2 });
    expect(b.hole).toEqual({ top: 93, right: 258.5, bottom: 149, left: 148.5 });
    const c = coverageReport(b, vp);
    expect(c.negative).toEqual([]);
    expect(c.covered).toBe(c.expected);
  });

  it('phần tử sát mép: bản gốc cho chiều rộng âm và phủ sai diện tích', () => {
    const t = { top: 40, left: 4, right: 204, bottom: 72 };
    const old = legacyBlindRects(t, vp, pad12);
    expect(old.left.width).toBe(-8);
    expect(coverageReport(old, vp).negative).toEqual(['left']);
    expect(applyLikeCss({ top: 0, left: 0, width: 150, height: 56 }, old.left).width).toBe(150);
    const fresh = blindRects(t, vp, { padding: 12 });
    expect(fresh.left.width).toBe(0);
    expect(coverageReport(fresh, vp).covered).toBe(coverageReport(fresh, vp).expected);
  });

  it('phần tử đã cuộn quá mép trên: lỗ bị kẹp, không có chiều cao âm', () => {
    const t = { top: -30, left: 100, right: 200, bottom: 10 };
    expect(blindRects(t, vp, { padding: 8 }).hole).toEqual({ top: 0, right: 208, bottom: 18, left: 92 });
    expect(legacyBlindRects(t, vp, { top: 8, right: 8, bottom: 8, left: 8 }).top.height).toBe(-38);
  });

  it('minTop chừa thanh trên cùng', () => {
    const b = blindRects({ top: 40, left: 4, right: 204, bottom: 72 }, vp, { padding: 12, minTop: 56 });
    expect(b.top).toEqual({ top: 56, left: 0, width: 480, height: 0 });
    expect(b.hole.top).toBe(56);
  });

  it('clip-path đi vòng ngoài rồi vòng trong với evenodd', () => {
    const s = holeClipPath({ top: 10, right: 30, bottom: 20, left: 5 }, { width: 100, height: 50 });
    expect(s.startsWith('polygon(evenodd, 0px 0px, 100px 0px')).toBe(true);
    expect(s).toContain('5px 10px, 30px 10px, 30px 20px, 5px 20px');
  });
});
```
:::

## So với thư viện và chuẩn web

- **Driver.js** và **Shepherd.js** (thư viện hướng dẫn từng bước) dùng một lớp phủ SVG có đường cắt quanh phần tử, theo tôi biết; cả hai đều tính lại khi cuộn và đổi cỡ.
- **Intro.js** dùng một phần tử với `box-shadow` khổng lồ quanh phần tử được chỉ (theo tôi biết, cần kiểm tra theo phiên bản).
- **CSS `clip-path: polygon(evenodd, …)`** và **`mask`** có ở mọi trình duyệt lớn; `path()` cho lỗ bo góc hoặc tròn.
- **CSS Anchor Positioning** (`anchor-name`, `position-anchor`) giúp đặt bong bóng hướng dẫn cạnh phần tử mà không cần JavaScript, nhưng không làm lớp phủ có lỗ.
- Trong series: [modal cuộn bằng window, trang nền giữ đúng chỗ](/blogs/facebook-document-scroll-modal), [toạ độ có hệ quy chiếu](/blogs/facebook-dom-point), [popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip).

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
- **#305 Che mờ cả trang trừ một phần tử** (bài này)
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




