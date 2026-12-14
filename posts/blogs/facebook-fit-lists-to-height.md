---
title: 'Học từ Facebook #180: Cắt bớt danh sách cho thanh bên vừa màn hình, hết chỗ thì cho tự cuộn'
description: 'Thanh điều hướng bên trái của Facebook đứng yên khi cuộn, nên không được cao hơn màn hình. LeftNavFitToHeight đo phần cố định của thanh bên, chia chỗ còn lại cho hai danh sách (lối tắt và khám phá) theo chiều cao một mục, mỗi danh sách từ 1 tới 5 mục, phần dư của danh sách ngắn chảy sang danh sách dài. Không đủ chỗ cho mỗi danh sách một mục thì tải module cuộn riêng. Bài này đọc nó. Rồi viết lại thành hàm thuần.'
date: '2026-12-14T06:40'
series: facebook
seriesOrder: 180
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-fit-lists-to-height.png
tags: ['facebook', 'layout', 'responsive', 'navigation', 'css']
---

Thanh bên trái của trang chủ Facebook (giao diện cổ điển, trước lần thiết kế lại) có tên người dùng, vài mục cố định như Bảng tin, Messenger, rồi hai danh sách: "Lối tắt" (nhóm, trang hay dùng) và "Khám phá" (sự kiện, kỷ niệm, trò chơi…). Thanh bên đứng yên khi bảng tin cuộn. Trên màn hình laptop thấp, nếu hiện đủ mọi mục, phần đáy của thanh bên nằm ngoài màn hình và không bao giờ cuộn tới được.

Có hai cách sửa quen thuộc: cho thanh bên tự cuộn (`overflow: auto`), hoặc thôi cố định. Facebook làm cách thứ ba trước: cắt bớt mục của hai danh sách cho vừa, mỗi danh sách còn ít nhất một mục và một nút "Xem thêm". Chỉ khi không đủ chỗ cho cả mức tối thiểu, họ mới tải module cho thanh bên tự cuộn. Bài này đọc `LeftNavFitToHeight`, rồi viết lại phần tính toán.

> [!TIP]
> **Tóm tắt**
> - Bốn hằng số: `MIN_CHILDREN = 1`, `MAX_CHILDREN = 5`, `TOP_MARGIN = 43`, `BOTTOM_MARGIN = 78` (px).
> - Chỗ còn lại = `innerHeight − (chiều cao thanh bên − chiều cao hai danh sách) − (43 + 78)`. Số mục chứa được = `floor(chỗ còn lại / chiều cao một mục)`.
> - Chia: danh sách lối tắt lấy một nửa (không dưới 1, không quá 5, không quá số mục nó có); danh sách khám phá lấy phần còn lại với cùng giới hạn. Mục thừa được thêm một class để ẩn.
> - Nếu số mục chứa được ít hơn `1 × số danh sách có trên trang`, hoặc không đo được chiều cao một mục, tải `LeftNavScrollable`.
> - Tính lại khi đổi kích thước cửa sổ (có throttle), bỏ trạng thái cố định trên iPad và Chrome Android khi màn hình quá thấp, và dọn dẹp khi rời trang.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/fit-to-height" title="Demo fit-to-height" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/fit-to-height" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fitToHeight.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fitToHeight.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo thanh "Chiều cao màn hình" từ 1000 xuống 360. Thanh bên giả lập bên phải cắt dần các mục (mục bị ẩn hiện gạch ngang để bạn thấy), lối tắt và khám phá thay nhau mất mục vì mỗi bên lấy một nửa số chỗ. Giảm số mục của danh sách lối tắt xuống 2: phần dư chảy sang danh sách khám phá, cho tới mức 5. Kéo xuống thật thấp tới khi số chỗ nhỏ hơn 2: dòng trạng thái báo "chuyển sang tự cuộn". Đặt số mục của một danh sách thành "không có": ngưỡng tự cuộn giảm còn 1 chỗ.

## Facebook làm thế nào?

### Đo

Mỗi lần tính, hàm `fit` tìm hai `<ul>` trong `#pinnedNav` và `#appsNav`, rồi đo:

```js
// (rút gọn)
function available(nav, ...lists) {
  const listsHeight = lists.reduce((sum, el) => (el != null ? sum + height(el) : sum), 0);
  const navHeight = height(nav);
  return window.innerHeight - (navHeight - listsHeight) - (TOP_MARGIN + BOTTOM_MARGIN);
}
```

`navHeight − listsHeight` là **phần cố định** của thanh bên: tiêu đề, các mục chính, khoảng cách. Cách đo này có một tính chất hay: nó không phụ thuộc vào việc lần trước đã ẩn bao nhiêu mục. Danh sách đang hiện 3 mục hay 5 mục thì phần cố định vẫn ra cùng một số, nên tính lại khi đổi kích thước không bị trôi.

Chiều cao một mục lấy từ mục `li.sideNavItem` đầu tiên tìm được trong hai danh sách. Hai lề 43 và 78 là chỗ cho thanh xanh phía trên và phần chân trang phía dưới; tôi suy ra điều này từ tên và độ lớn của chúng, mã nguồn không có chú thích.

### Chia

```js
// (rút gọn)
function split(slots, shortcuts, explore) {
  let a = Math.max(Math.floor(slots / 2), MIN);
  a = Math.min(a, shortcuts, MAX);
  let b = Math.max(slots - a, MIN);
  b = Math.min(b, explore, MAX);
  return { shortcutsCount: a, exploreCount: b };
}
```

Bốn dòng nhưng có ba quy tắc:

- Danh sách đầu được ưu tiên một nửa, làm tròn xuống. Có 7 chỗ thì lối tắt 3, khám phá 4.
- Danh sách đầu ngắn hơn phần của nó thì phần dư chảy sang danh sách sau, vì `b` tính từ `slots − a` với `a` đã bị kẹp theo số mục thật.
- Mỗi bên luôn ít nhất `MIN`, kể cả khi `slots` bằng 0. Kết quả có thể vượt số chỗ thật; đó là tín hiệu để chuyển sang tự cuộn ở bước sau.

Mục có chỉ số từ `a` trở đi được thêm class ẩn bằng `CSS.conditionClass(li, hiddenClass, index >= count)`, nên tính lại khi cửa sổ cao lên sẽ tự hiện lại.

### Khi nào thôi cắt

```js
// (rút gọn)
const present = !!shortcuts + !!explore;
if (!eligible(nav, shortcuts, explore)) return loadScrollable(nav);
const itemHeight = firstItemHeight(shortcuts, explore);
if (!itemHeight) return loadScrollable(nav);
...
if (slots < MIN * present) loadScrollable(nav);
```

`loadScrollable` tải module `LeftNavScrollable` một lần duy nhất (có cờ chặn) và gọi `init`. Việc cắt vẫn được áp trước đó, nên thanh bên vừa ít mục nhất có thể vừa tự cuộn được. "Đủ điều kiện" nghĩa là thanh bên còn nằm trong `document.body` và ít nhất một danh sách có một class đánh dấu cho phép co giãn.

### Vòng đời

Khi khởi tạo, module thêm class `fixed_elem` để thanh bên cố định, tính lần đầu, lắng nghe `resize` qua một hàm `throttle`, và đăng ký dọn dẹp với `Run.onLeave` (gỡ class, gỡ trình nghe, huỷ các đăng ký). Trên iPad và Chrome Android từ bản 49, nó tải thêm `UITinyViewportAction` và gỡ `fixed_elem` khi màn hình bị coi là "quá thấp", theo dõi sự kiện `tinyViewport/change` để bật lại. Tôi đoán lý do là bàn phím ảo hoặc thanh địa chỉ co giãn làm `innerHeight` thay đổi liên tục trên các thiết bị này, và một thanh bên cố định ở đó gây khó chịu nhiều hơn là hữu ích.

## Bên trong: vì sao chia đôi mà không theo tỉ lệ

Một cách "công bằng" hơn là chia theo tỉ lệ số mục: danh sách 20 mục được nhiều chỗ hơn danh sách 4 mục. Facebook không làm vậy. Với giới hạn trên là 5, tỉ lệ ít có ý nghĩa: hai danh sách đều sẽ chạm trần 5 ở màn hình cao bình thường. Phần cắt chỉ xảy ra ở màn hình thấp, khi tổng chỗ chỉ còn 2 tới 6, và ở đó chia đôi cho kết quả dễ đoán: hai danh sách mất mục luân phiên, không danh sách nào biến mất trước.

Ưu tiên danh sách đầu (làm tròn xuống cho nó, nhưng nó được chọn trước) có lẽ vì lối tắt là thứ người dùng tự ghim, còn khám phá do Facebook đề xuất. Đó là suy luận của tôi, mã nguồn không nói.

## Viết lại

::: spoiler `src/lib/fitToHeight.ts`: đo chỗ còn lại, chia cho hai danh sách, quyết định khi nào tự cuộn

```ts
/**
 * Viết lại ý tưởng của `LeftNavFitToHeight` (facebook.com, thanh điều hướng bên trái):
 * thanh bên đứng yên (position: fixed) nên không được cao hơn màn hình. Hai danh sách
 * (lối tắt và khám phá) được cắt bớt mục cho vừa, mỗi danh sách từ MIN tới MAX mục;
 * không đủ chỗ cho cả MIN thì thôi cắt, chuyển sang cho thanh bên tự cuộn.
 */

export const MIN_ITEMS = 1;
export const MAX_ITEMS = 5;
export const TOP_MARGIN = 43;
export const BOTTOM_MARGIN = 78;

export interface FitInput {
  viewportHeight: number;
  /** Chiều cao cả thanh bên lúc đang hiện. */
  navHeight: number;
  /** Tổng chiều cao các danh sách co giãn được (nằm trong navHeight). */
  listsHeight: number;
  /** Chiều cao một mục; 0 nghĩa là không đo được. */
  itemHeight: number;
  /** Số mục hiện có của từng danh sách; `null` khi danh sách không có trên trang. */
  counts: [number | null, number | null];
  min?: number;
  max?: number;
  topMargin?: number;
  bottomMargin?: number;
}

export interface FitResult {
  slots: number;
  show: [number, number];
  /** Không đủ chỗ: nên để thanh bên tự cuộn. */
  needsScroll: boolean;
}

/** Số mục còn chứa được: phần cố định của thanh bên giữ nguyên, phần danh sách chia theo chiều cao một mục. */
export function availableSlots(i: Pick<FitInput, 'viewportHeight' | 'navHeight' | 'listsHeight' | 'itemHeight' | 'topMargin' | 'bottomMargin'>): number {
  if (i.itemHeight <= 0) return 0;
  const fixedPart = i.navHeight - i.listsHeight;
  const room = i.viewportHeight - fixedPart - ((i.topMargin ?? TOP_MARGIN) + (i.bottomMargin ?? BOTTOM_MARGIN));
  return Math.max(0, Math.floor(room / i.itemHeight));
}

/**
 * Chia `slots` cho hai danh sách: danh sách đầu lấy một nửa (ít nhất min, nhiều nhất max và không quá số mục nó có),
 * danh sách sau lấy phần còn lại với cùng giới hạn. Danh sách đầu ngắn thì phần dư chảy sang danh sách sau.
 */
export function splitSlots(slots: number, countA: number, countB: number, min = MIN_ITEMS, max = MAX_ITEMS): [number, number] {
  let a = Math.max(Math.floor(slots / 2), min);
  a = Math.min(a, countA, max);
  let b = Math.max(slots - a, min);
  b = Math.min(b, countB, max);
  return [a, b];
}

export function fitLists(i: FitInput): FitResult {
  const min = i.min ?? MIN_ITEMS;
  const max = i.max ?? MAX_ITEMS;
  const present = i.counts.filter((c) => c != null).length;
  const slots = availableSlots(i);
  const [a, b] = splitSlots(slots, i.counts[0] ?? 0, i.counts[1] ?? 0, min, max);
  return { slots, show: [a, b], needsScroll: i.itemHeight <= 0 || slots < min * present };
}
```

:::

## Đi qua code

- `availableSlots` nhận số đo thay vì phần tử DOM. `itemHeight <= 0` trả 0 (bản gốc trả về sớm và tải module cuộn), kết quả kẹp về 0 để không âm.
- Lề trên và lề dưới là tham số có mặc định 43 và 78, vì chúng gắn với giao diện cụ thể của Facebook.
- `splitSlots` giữ nguyên bốn dòng của bản gốc, thêm `min` và `max` làm tham số.
- `fitLists` gộp tất cả: đếm danh sách có mặt (`counts` là `null` khi danh sách không có trên trang), tính chỗ, chia, và trả `needsScroll` theo đúng điều kiện của bản gốc.
- Phần DOM (thêm class ẩn, lắng nghe `resize`, tải module cuộn) để lại cho phía dùng, xem mục "Dùng trong dự án".

## Tại sao không làm cách khác?

**Chỉ cần `overflow-y: auto` trên thanh bên.** Đơn giản và luôn đúng, nhưng tạo một vùng cuộn lồng trong trang: con lăn chuột trên thanh bên cuộn thanh bên, ra ngoài một chút lại cuộn bảng tin. Facebook chọn tránh điều đó khi có thể và chỉ dùng nó làm phương án cuối.

**`position: sticky` thay cho `fixed`.** Thanh bên dính sẽ cuộn theo trang khi nó cao hơn màn hình, nên phần đáy vẫn tới được. Nhưng nó cuộn mất phần đầu, và người dùng mất chỗ bấm vào Bảng tin trong lúc đọc.

**CSS thuần với container query.** `@container (height < 600px)` có thể ẩn mục thứ 4, 5 của mỗi danh sách. Hợp khi số mục và chiều cao cố định. Không xử lý được phần "danh sách ngắn nhường chỗ cho danh sách dài", vì CSS không biết danh sách kia có bao nhiêu mục.

**Đo từng mục và cộng dồn cho tới khi tràn.** Chính xác hơn khi các mục cao khác nhau, nhưng tốn một lần đo cho mỗi mục. Bản gốc giả định mọi mục cao bằng nhau, đổi lấy một lần đo.

## Edge case và cạm bẫy

- **Mục cao khác nhau.** Một mục có hai dòng chữ làm phép chia sai. Nếu danh sách của bạn có mục cao không đều, đo từng mục.
- **Đo khi thanh bên đang ẩn.** `display: none` cho chiều cao 0, `itemHeight` bằng 0, và thanh bên chuyển sang tự cuộn. Gọi `fitLists` sau khi thanh bên đã hiện.
- **Kết quả vượt số chỗ.** Với `slots = 0`, mỗi danh sách vẫn được 1 mục. Đừng dùng `show` như một cam kết "vừa màn hình"; xem `needsScroll`.
- **`innerHeight` trên điện thoại.** Thanh địa chỉ co giãn làm số này nhảy khi cuộn. Dùng `visualViewport` hoặc đơn vị `dvh`, hoặc tắt hẳn cơ chế này như Facebook làm trên iPad và Chrome Android.
- **Tính lại quá nhiều.** `resize` bắn liên tục khi kéo cửa sổ; cần `throttle` hoặc `requestAnimationFrame`. Ghi class lên nhiều phần tử trong mỗi lần cũng gây layout; gom thành một lần ghi (bài [#56](/blogs/facebook-read-then-write-dom)).
- **Nút "Xem thêm".** Mục bị ẩn phải truy cập được bằng cách khác. Ẩn mà không có lối vào là mất chức năng.

## Dùng trong dự án

```ts
import { fitLists } from './fitToHeight';

export function fitSidebar(nav: HTMLElement) {
  const lists = [...nav.querySelectorAll<HTMLElement>('[data-fit-list]')];
  const items = lists.map((ul) => [...ul.querySelectorAll<HTMLElement>(':scope > li')]);
  // Hiện lại hết trước khi đo
  items.flat().forEach((li) => (li.hidden = false));
  const result = fitLists({
    viewportHeight: window.visualViewport?.height ?? innerHeight,
    navHeight: nav.offsetHeight,
    listsHeight: lists.reduce((s, ul) => s + ul.offsetHeight, 0),
    itemHeight: items.flat()[0]?.offsetHeight ?? 0,
    counts: [items[0]?.length ?? null, items[1]?.length ?? null],
    topMargin: 56,
    bottomMargin: 24,
  });
  items.forEach((list, i) => list.forEach((li, j) => (li.hidden = j >= result.show[i])));
  nav.classList.toggle('scrollable', result.needsScroll);
}

let frame = 0;
addEventListener('resize', () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => fitSidebar(document.querySelector('#sidebar')!));
});
```

Hiện lại mọi mục trước khi đo không bắt buộc với công thức `navHeight − listsHeight`, vì phần cố định không đổi. Nó chỉ cần thiết để `itemHeight` luôn đo được (mục đầu tiên có thể đang bị ẩn nếu danh sách đầu bị cắt về 0, điều mà `MIN = 1` ngăn được nhưng cấu hình khác thì không).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { availableSlots, fitLists, splitSlots } from './fitToHeight';

describe('fitToHeight', () => {
  it('chỗ còn lại không phụ thuộc số mục đang hiện', () => {
    const base = { viewportHeight: 800, itemHeight: 36 };
    expect(availableSlots({ ...base, navHeight: 600, listsHeight: 360 })).toBe(availableSlots({ ...base, navHeight: 348, listsHeight: 108 }));
    expect(availableSlots({ ...base, navHeight: 600, listsHeight: 360 })).toBe(12);
  });

  it('chia đôi, kẹp theo min, max và số mục', () => {
    expect(splitSlots(7, 10, 10)).toEqual([3, 4]);
    expect(splitSlots(20, 10, 10)).toEqual([5, 5]);
    expect(splitSlots(7, 2, 10)).toEqual([2, 5]);
    expect(splitSlots(0, 10, 10)).toEqual([1, 1]);
  });

  it('không đủ chỗ cho mỗi danh sách một mục thì tự cuộn', () => {
    const input = { navHeight: 400, listsHeight: 200, itemHeight: 36, counts: [8, 8] as [number, number] };
    expect(fitLists({ ...input, viewportHeight: 380 }).needsScroll).toBe(true);
    expect(fitLists({ ...input, viewportHeight: 380, counts: [8, null] }).needsScroll).toBe(false);
    expect(fitLists({ ...input, viewportHeight: 900 })).toEqual({ slots: 16, show: [5, 5], needsScroll: false });
  });

  it('không đo được chiều cao mục', () => {
    expect(fitLists({ viewportHeight: 900, navHeight: 400, listsHeight: 200, itemHeight: 0, counts: [3, 3] }).needsScroll).toBe(true);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Container queries theo chiều cao** (`container-type: size`, `@container (height < …)`): ẩn mục bằng CSS khi kích thước cố định và đã biết trước.
- **Đơn vị `dvh`, `svh`, `lvh`** và **`visualViewport`**: đo chiều cao màn hình đúng trên điện thoại, nơi `innerHeight` nhảy theo thanh địa chỉ.
- **`ResizeObserver`**: theo dõi chính thanh bên thay vì cả cửa sổ, bắt cả trường hợp nội dung thanh bên đổi (thêm lối tắt) mà cửa sổ không đổi.
- **Mẫu "priority+ navigation"**: thanh điều hướng ngang ẩn mục ít quan trọng vào nút "Thêm" khi hẹp; cùng ý tưởng theo chiều ngang. Bài [#14](/blogs/facebook-priority-tabs-sticky-header) làm điều đó cho tab.
- Trong series: [#14 Tab "Xem thêm" và sticky header không đo đạc](/blogs/facebook-priority-tabs-sticky-header), [#56 Đọc trước ghi sau trong một frame](/blogs/facebook-read-then-write-dom), [#141 Theo dõi đổi kích thước bằng iframe](/blogs/facebook-element-resize-iframe), [#176 Sổ ghi thanh cố định](/blogs/facebook-viewport-bounds-scroll).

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
- **#180 Cắt danh sách cho thanh bên vừa màn hình** (bài này)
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




