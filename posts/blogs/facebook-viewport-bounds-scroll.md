---
title: 'Học từ Facebook #176: Sổ ghi thanh cố định và cuộn tới phần tử mà không bị thanh xanh che'
description: 'Trang có thanh xanh dính trên cùng thì scrollIntoView đưa phần tử lên sát mép trên, đúng chỗ thanh xanh đang che. ViewportBounds của Facebook là một sổ ghi các thanh cố định ở bốn cạnh, mỗi cạnh lấy kích thước lớn nhất, thanh theo trang bị gỡ khi chuyển trang mềm. DOMScroll đọc sổ đó để cuộn tới phần tử, giữ phần tử trong tầm nhìn với khoảng đệm 10px, và đo độ rộng thanh cuộn bằng một khối ẩn. Bài này đọc hai module. Rồi viết lại.'
date: '2026-12-14T06:00'
series: facebook
seriesOrder: 176
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-viewport-bounds-scroll.png
tags: ['facebook', 'scroll', 'layout', 'dom', 'ux']
---

Bấm vào một thông báo "ai đó đã nhắc bạn trong bình luận", trang cuộn tới bình luận đó. Nếu trang có thanh điều hướng dính ở trên (`position: fixed` hoặc `sticky`), cách đơn giản nhất là `element.scrollIntoView()` sẽ đặt bình luận sát mép trên cửa sổ, và thanh điều hướng che mất dòng đầu. Người dùng thấy nửa cái tên và phải cuộn thêm một chút.

Facebook gặp chuyện này ở khắp nơi: thanh xanh trên cùng, thanh chat dưới đáy, đôi khi thêm một thanh lọc dính theo từng trang. Họ không rải các con số `- 56` khắp code mà giữ một sổ ghi chung tên `ViewportBounds`, và module cuộn `DOMScroll` đọc sổ đó mỗi lần tính vị trí. Bài này đọc hai module, rồi viết lại phần tính toán thành hàm thuần.

> [!TIP]
> **Tóm tắt**
> - `ViewportBounds` giữ bốn danh sách `top`, `right`, `bottom`, `left`. Mỗi mục có `getSize()` (một số, hoặc một hàm đo lại mỗi lần gọi) và cờ "bền".
> - `getTop()` trả về kích thước **lớn nhất** trong cạnh trên, không phải tổng: các thanh cùng cạnh được coi là chồng lên nhau.
> - Khi chuyển trang mềm (sự kiện `AJAXPIPE_ONUNLOAD`), mọi mục không bền bị gỡ. Thanh xanh được đăng ký bền, đo chiều cao thật của nó chỉ khi nó đang cố định.
> - `DOMScroll.scrollTo(element)` trừ `getTop()` khỏi đỉnh phần tử (trừ một nửa khi canh giữa). `ensureVisible` chỉ cuộn khi phần tử bị khuất, với khoảng đệm mặc định 10px, và ưu tiên đỉnh khi phần tử cao hơn màn hình.
> - Độ rộng thanh cuộn được đo một lần bằng một khối ẩn 200×150, so bề rộng con khi `overflow: hidden` và `overflow: scroll`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/viewport-bounds" title="Demo viewport-bounds" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/viewport-bounds" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/viewportBounds.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/viewportBounds.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một khung cuộn cao 300px đóng vai cửa sổ. Thanh xanh trên cùng là thanh bền, kéo thanh trượt để đổi chiều cao của nó. Thanh mỏng 32px bên dưới là thanh theo trang. Bấm "Chuyển trang mềm": thanh 32px biến mất, thanh xanh ở lại, và con số `top` giảm về chiều cao thanh xanh. Nhập số thứ tự một mục rồi bấm "Giữ trong tầm nhìn": nếu mục đã thấy đủ thì không có gì xảy ra; nếu bị che ở trên, nó trượt xuống ngay dưới thanh; nếu khuất ở dưới, nó dừng sát đáy. Hai nút "Nhảy tới" đưa mục lên ngay dưới thanh hoặc ra giữa khung. Dòng cuối là độ rộng thanh cuộn đo được trên máy bạn (trên macOS với thanh cuộn nổi, con số này là 0).

## Facebook làm thế nào?

### Sổ ghi bốn cạnh

Toàn bộ `ViewportBounds` khoảng sáu mươi dòng. Phần lõi là bốn mảng và một hàm lấy giá trị lớn nhất:

```js
// (rút gọn)
var bounds = { top: [], right: [], bottom: [], left: [] };
function getter(side) {
  return () => bounds[side].reduce((m, b) => Math.max(m, b.getSize()), 0);
}
```

Mỗi thanh là một đối tượng nhỏ: tạo ra là tự đẩy vào mảng của cạnh mình và phát sự kiện `change`, gọi `remove()` là tự rút ra và phát lại `change`. Kích thước có thể là một con số cố định hoặc một hàm, và hàm được gọi lại mỗi lần ai đó đọc `getTop()`. Nhờ vậy thanh có chiều cao thay đổi (ví dụ co lại khi cuộn) không phải báo lại cho sổ.

API công khai là tám hàm đăng ký: `addTop`, `addRight`, `addBottom`, `addLeft` và bốn bản `addPersistent…`. Ngay khi module chạy, nó đăng ký chính thanh xanh:

```js
// (rút gọn)
ViewportBounds.addPersistentTop(() => {
  if (BlueBar.hasFixedBlueBar()) return BlueBar.getMaybeFixedRoot()?.offsetHeight ?? 0;
  return 0;
});
```

Hàm này trả 0 khi thanh xanh không cố định. Một số trang của Facebook có thanh xanh cuộn theo nội dung, và khi đó nó không che gì cả.

### Gỡ thanh khi chuyển trang mềm

Facebook chuyển trang bằng cách tải nội dung mới vào khung cũ (bài [#165](/blogs/facebook-soft-nav-page-timers) có nói về đồng hồ của trang khi chuyển mềm). Thanh dính của trang cũ, ví dụ thanh lọc của trang nhóm, không còn tồn tại, nhưng nếu không ai gỡ nó khỏi sổ thì `getTop()` vẫn tính nó. `ViewportBounds` tự lắng nghe sự kiện dỡ trang:

```js
// (rút gọn)
Arbiter.subscribe(PageEvents.AJAXPIPE_ONUNLOAD, () => {
  for (const side of ['top', 'right', 'bottom', 'left'])
    for (let i = bounds[side].length - 1; i >= 0; i--)
      if (!bounds[side][i].isPersistent()) bounds[side][i].remove();
});
```

Vòng lặp chạy ngược vì `remove()` cắt phần tử khỏi chính mảng đang duyệt.

### Cuộn tới phần tử

`DOMScroll.scrollTo(target, duration, center, offset, extra, callback)` nhận một phần tử hoặc một toạ độ. Với phần tử, nó lấy vị trí theo tài liệu rồi trừ thanh trên:

```js
// (rút gọn)
c.y -= ViewportBounds.getTop() / (center ? 2 : 1);
if (center) c.y -= viewportHeight / 2;
if (extra) c.y -= extra;
```

Khi canh giữa, chỉ một nửa chiều cao thanh bị trừ. Tôi đoán lý do là: phần nhìn thấy thật của màn hình là từ đáy thanh tới đáy cửa sổ, nên tâm của phần đó thấp hơn tâm cửa sổ đúng nửa chiều cao thanh.

Thời lượng mặc định là 750ms. Khi trình duyệt hỗ trợ `scroll-behavior`, thời lượng đúng 750 và không có callback, nó gọi `window.scrollTo({ behavior: 'smooth' })` (một cờ gatekeeper có thể đổi sang `'auto'`). Các trường hợp khác dùng module `Animation` nếu module đó đã được tải, không thì nhảy thẳng. Một hàm `isAsyncScrollQuery()` ép thời lượng về 0; theo tên, tôi đoán đó là khi trang được mở bằng một tham số yêu cầu cuộn ngay.

### Giữ phần tử trong tầm nhìn

`ensureVisible` khác `scrollTo` ở chỗ nó không cuộn nếu phần tử đã thấy đủ. Hàm `_getBounds` tính bốn con số:

```js
// (rút gọn)
margin == null && (margin = 10);
var viewTop = scrollY, viewBottom = scrollY + viewportHeight;
var top = elementTop - ViewportBounds.getTop() - margin;
var bottom = elementTop + elementHeight + margin;
```

Rồi quyết định:

- `top < viewTop`: phần trên bị che, cuộn để `top` thành đỉnh cửa sổ.
- `bottom > viewBottom`: phần dưới bị khuất. Nếu đẩy đáy lên mà đỉnh lại bị che (phần tử cao hơn khoảng nhìn thấy), cuộn theo đỉnh. Không thì cuộn để đáy chạm đáy cửa sổ.
- Còn lại: không làm gì, chỉ gọi callback.

Ở nhánh canh đáy, nó gọi `scrollTo` với tham số `offset = 1`, nên vị trí cuối là `bottom - viewportHeight + 1`, lệch một pixel so với phép tính "đáy chạm đáy". Tôi không tìm thấy chú thích giải thích con số này, nên bản viết lại không làm theo.

### Đo thanh cuộn

`getScrollbarSize()` tạo một `<div>` ẩn 200×150, bên trong là một `<p>` rộng 100% và cao 200px (cao hơn khối chứa để thanh cuộn chắc chắn xuất hiện). Đo `offsetWidth` của `<p>` khi `overflow: hidden`, đổi sang `scroll`, đo lại. Hiệu là độ rộng thanh cuộn. Nếu hai lần đo bằng nhau, nó dùng `clientWidth` của khối chứa cho lần thứ hai. Kết quả được nhớ, chỉ đo một lần.

## Bên trong: vì sao lấy lớn nhất mà không lấy tổng

Hai thanh cùng ở cạnh trên thì cái nào che phần nào? Nếu thanh lọc của trang nằm ngay dưới thanh xanh, tổng mới đúng. Nếu cả hai cùng dính ở `top: 0` và chỉ một cái hiện tại một lúc, lớn nhất mới đúng. Facebook chọn lớn nhất. Từ cách thanh xanh tự đăng ký, tôi suy luận quy ước của họ là: thanh nào nằm dưới thanh xanh thì tự cộng chiều cao thanh xanh vào kích thước của mình. Khi đó lớn nhất luôn đúng, còn tổng sẽ tính thanh xanh hai lần.

Quy ước này có giá: thanh dưới phải biết thanh trên cao bao nhiêu. Đổi lại, sổ không cần biết thứ tự xếp chồng, và việc thêm hay gỡ một thanh không làm sai các thanh khác. Đây là lý do bản viết lại giữ nguyên `max` và ghi rõ quy ước trong chú thích.

Điểm thứ hai là kích thước dạng hàm. Nếu sổ lưu con số, mỗi lần thanh đổi chiều cao (thu gọn khi cuộn, đổi cỡ chữ, xoay máy) nó phải gọi lại sổ. Với hàm, sổ đọc giá trị mới nhất đúng lúc cần, đổi lại là mỗi lần đọc có thể gây một lần đo layout. `scrollTo` và `ensureVisible` không được gọi liên tục, nên cái giá đó nhỏ.

## Viết lại

::: spoiler `src/lib/viewportBounds.ts`: sổ ghi bốn cạnh, tính vị trí cuộn, giữ trong tầm nhìn, đo thanh cuộn

```ts
/**
 * Viết lại ý tưởng của `ViewportBounds` + `DOMScroll` (facebook.com):
 * - một sổ ghi các thanh cố định ở bốn cạnh màn hình (thanh xanh trên cùng, thanh chat dưới đáy…),
 *   mỗi cạnh lấy kích thước LỚN NHẤT trong các thanh đã đăng ký;
 * - thanh "theo trang" bị gỡ khi chuyển trang mềm, thanh "bền" thì ở lại;
 * - tính vị trí cuộn để một phần tử hiện đủ, chừa chỗ cho thanh cố định và một khoảng đệm;
 * - đo độ rộng thanh cuộn bằng một khối ẩn.
 * Phần tính toán là hàm thuần để test được không cần DOM.
 */

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Bound {
  readonly side: Side;
  readonly persistent: boolean;
  getSize(): number;
  remove(): void;
}

export interface ViewportBounds {
  add(side: Side, size: number | (() => number), opts?: { persistent?: boolean }): Bound;
  get(side: Side): number;
  /** Gỡ mọi thanh không bền. Gọi khi chuyển trang mềm. */
  clearPage(): void;
  count(side?: Side): number;
}

export function createViewportBounds(onChange?: () => void): ViewportBounds {
  const lists: Record<Side, Bound[]> = { top: [], right: [], bottom: [], left: [] };
  const changed = () => onChange?.();

  return {
    add(side, size, opts = {}) {
      const bound: Bound = {
        side,
        persistent: !!opts.persistent,
        getSize: () => (typeof size === 'function' ? size() : size),
        remove() {
          const list = lists[side];
          const i = list.indexOf(bound);
          if (i !== -1) {
            list.splice(i, 1);
            changed();
          }
        },
      };
      lists[side].push(bound);
      changed();
      return bound;
    },
    get(side) {
      // Lớn nhất, không phải tổng: hai thanh cùng cạnh được coi là chồng lên nhau.
      return lists[side].reduce((m, b) => Math.max(m, b.getSize()), 0);
    },
    clearPage() {
      for (const side of ['top', 'right', 'bottom', 'left'] as Side[]) {
        const list = lists[side];
        for (let i = list.length - 1; i >= 0; i--) if (!list[i].persistent) list[i].remove();
      }
    },
    count(side) {
      return side ? lists[side].length : lists.top.length + lists.right.length + lists.bottom.length + lists.left.length;
    },
  };
}

/** Toạ độ theo tài liệu (document), đơn vị px. */
export interface ScrollGeometry {
  scrollY: number;
  viewportHeight: number;
  elementTop: number;
  elementHeight: number;
}

export interface Band {
  viewTop: number;
  viewBottom: number;
  /** Đỉnh cần thấy: đỉnh phần tử trừ thanh cố định trên và khoảng đệm. */
  wantTop: number;
  /** Đáy cần thấy: đáy phần tử cộng khoảng đệm. */
  wantBottom: number;
}

export function visibleBand(g: ScrollGeometry, topInset: number, margin = 10): Band {
  return {
    viewTop: g.scrollY,
    viewBottom: g.scrollY + g.viewportHeight,
    wantTop: g.elementTop - topInset - margin,
    wantBottom: g.elementTop + g.elementHeight + margin,
  };
}

export function isFullyVisible(g: ScrollGeometry, topInset: number, margin = 10): boolean {
  const b = visibleBand(g, topInset, margin);
  return b.wantTop >= b.viewTop && b.wantBottom <= b.viewBottom;
}

export type EnsureResult = { scrollY: number; align: 'top' | 'bottom' } | null;

/**
 * Vị trí cuộn mới để phần tử hiện đủ, hoặc `null` nếu đã hiện đủ.
 * - phần trên bị che: đưa đỉnh lên (chừa thanh cố định);
 * - phần dưới bị khuất: đưa đáy xuống sát đáy màn hình, trừ khi làm vậy thì đỉnh lại bị che
 *   (phần tử cao hơn màn hình): khi đó ưu tiên đỉnh.
 */
export function ensureVisible(g: ScrollGeometry, topInset: number, margin = 10): EnsureResult {
  const b = visibleBand(g, topInset, margin);
  if (b.wantTop < b.viewTop) return { scrollY: b.wantTop, align: 'top' };
  if (b.wantBottom > b.viewBottom) {
    const shift = b.wantBottom - b.viewBottom;
    if (b.wantTop - shift < b.viewTop) return { scrollY: b.wantTop, align: 'top' };
    return { scrollY: b.wantBottom - g.viewportHeight, align: 'bottom' };
  }
  return null;
}

/** Vị trí cuộn để "nhảy tới" một phần tử: đỉnh phần tử nằm dưới thanh cố định, hoặc ở giữa màn hình. */
export function scrollTargetFor(
  elementTop: number,
  viewportHeight: number,
  topInset: number,
  opts: { center?: boolean; extraOffset?: number } = {},
): number {
  let y = elementTop - (opts.center ? topInset / 2 : topInset);
  if (opts.center) y -= viewportHeight / 2;
  if (opts.extraOffset) y -= opts.extraOffset;
  return Math.max(0, y);
}

/**
 * Độ rộng thanh cuộn từ hai lần đo: bề rộng nội dung khi `overflow: hidden` và khi `overflow: scroll`.
 * Hai số bằng nhau (trình duyệt cũ không co phần tử con) thì dùng `clientWidth` của khối chứa.
 * Thanh cuộn kiểu "nổi" (macOS, điện thoại) cho ra 0.
 */
export function scrollbarWidth(widthHidden: number, widthScroll: number, containerClientWidth: number): number {
  const inner = widthHidden === widthScroll ? containerClientWidth : widthScroll;
  return Math.max(0, widthHidden - inner);
}

let cachedScrollbar: number | null = null;

export function measureScrollbar(doc: Document = document): number {
  if (cachedScrollbar != null) return cachedScrollbar;
  const outer = doc.createElement('div');
  const inner = doc.createElement('p');
  Object.assign(outer.style, { position: 'absolute', top: '0', left: '0', visibility: 'hidden', width: '200px', height: '150px', overflow: 'hidden' });
  Object.assign(inner.style, { width: '100%', height: '200px', margin: '0' });
  outer.appendChild(inner);
  doc.body.appendChild(outer);
  const hidden = inner.offsetWidth;
  outer.style.overflow = 'scroll';
  const scroll = inner.offsetWidth;
  const client = outer.clientWidth;
  outer.remove();
  cachedScrollbar = scrollbarWidth(hidden, scroll, client);
  return cachedScrollbar;
}
```

:::

## Đi qua code

- `createViewportBounds(onChange)` thay cho module toàn cục. Mỗi lần thêm hay gỡ thanh, `onChange` được gọi, tương ứng sự kiện `change` của bản gốc. Demo dùng nó để vẽ lại.
- `add(side, size, { persistent })` trả về một `Bound` có `remove()`. `remove()` gọi hai lần không lỗi vì nó kiểm tra `indexOf` trước.
- `clearPage()` là phần thân của trình nghe `AJAXPIPE_ONUNLOAD`. Bản viết lại để bạn tự gọi nó từ router của mình, thay vì gắn cứng vào một hệ sự kiện.
- `visibleBand`, `isFullyVisible`, `ensureVisible` nhận một `ScrollGeometry` thuần (vị trí cuộn, chiều cao cửa sổ, đỉnh và chiều cao phần tử) thay vì đọc DOM. Ở DOM thật bạn lấy `window.scrollY`, `innerHeight` và `getBoundingClientRect().top + scrollY`.
- `ensureVisible` trả về `{ scrollY, align }` hoặc `null`. Trả `null` cho trường hợp đã thấy đủ giúp phía gọi phân biệt "không cần cuộn" với "cuộn về 0".
- `scrollTargetFor` là phép tính của `scrollTo` cho phần tử, kẹp về 0 để không trả số âm.
- `scrollbarWidth` tách phép tính khỏi `measureScrollbar` để test được. Bản gốc trả `d - a` có thể âm trong trường hợp lạ; bản viết lại kẹp về 0.

## Tại sao không làm cách khác?

**`scroll-padding-top` trong CSS.** Đặt `html { scroll-padding-top: 56px }` thì `scrollIntoView` và cuộn theo `#anchor` tự chừa chỗ. Đây là cách nên thử đầu tiên ngày nay. Nhưng nó là một con số tĩnh trong CSS: thanh đổi chiều cao thì phải cập nhật biến CSS bằng JS, thanh theo trang thì phải bật tắt theo route. Sổ ghi làm đúng việc đó, và bạn có thể dùng nó để ghi ra `--top-inset` cho `scroll-padding-top`.

**`scroll-margin-top` trên từng phần tử.** Hợp khi chỉ vài loại phần tử là đích cuộn. Không hợp khi đích cuộn là bất kỳ thứ gì (bình luận, ảnh, mục trong danh sách dài).

**`scrollIntoView({ block: 'nearest' })`.** Gần với `ensureVisible`: chỉ cuộn khi cần. Nhưng nó không biết thanh cố định, không có khoảng đệm, và với phần tử cao hơn màn hình thì trình duyệt tự chọn cách canh.

**Tính `getTop()` bằng cách duyệt DOM tìm phần tử `position: fixed`.** Tốn kém, dễ bắt nhầm (popover, toast cũng cố định), và không phân biệt được thanh nào là thanh "che nội dung".

## Edge case và cạm bẫy

- **Thanh theo trang không được gỡ.** Nếu router không gọi `clearPage()`, thanh của trang cũ vẫn được tính. Triệu chứng: mọi lần cuộn tới đều dừng thấp hơn một khoảng bằng thanh đã mất.
- **Hàm kích thước đọc phần tử đã bị gỡ khỏi DOM.** `offsetHeight` của phần tử tách rời là 0, nên lỗi này lặng lẽ. Nên trả 0 có chủ đích như thanh xanh của Facebook làm.
- **Phần tử cao hơn màn hình.** Canh đáy sẽ đẩy đỉnh ra khỏi tầm nhìn. Cả bản gốc lẫn bản viết lại đều ưu tiên đỉnh trong trường hợp này.
- **Khoảng đệm cộng ở cả hai đầu.** Phần tử cao 290px trong cửa sổ 300px với đệm 10 thực chất cần 310px, nên được coi là "cao hơn màn hình" và canh theo đỉnh.
- **Cuộn mượt và callback.** Bản gốc bỏ qua `behavior: 'smooth'` khi có callback, vì `window.scrollTo` mượt không báo khi nào xong. Ngày nay có sự kiện `scrollend`, nhưng chưa phải trình duyệt nào cũng có.
- **Thanh cuộn nổi.** Trên macOS mặc định và trên điện thoại, độ rộng đo được là 0. Đừng dùng con số này để đoán hệ điều hành; dùng nó để bù `padding-right` khi khoá cuộn (bài [#11](/blogs/facebook-document-scroll-modal)).
- **Đo một lần.** Người dùng đổi cài đặt thanh cuộn hoặc phóng to trang thì con số cũ có thể sai. Bản gốc chấp nhận điều này, bản viết lại cũng vậy.

## Dùng trong dự án

```ts
import { createViewportBounds, ensureVisible, scrollTargetFor } from './viewportBounds';

export const bounds = createViewportBounds(() => {
  document.documentElement.style.setProperty('--top-inset', `${bounds.get('top')}px`);
});

const header = document.querySelector<HTMLElement>('#site-header')!;
bounds.add('top', () => header.offsetHeight, { persistent: true });

router.on('beforeNavigate', () => bounds.clearPage());

export function revealComment(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const geometry = { scrollY: window.scrollY, viewportHeight: innerHeight, elementTop: r.top + scrollY, elementHeight: r.height };
  const next = ensureVisible(geometry, bounds.get('top'));
  if (next) window.scrollTo({ top: next.scrollY, behavior: 'smooth' });
}

export function jumpTo(el: HTMLElement) {
  const top = el.getBoundingClientRect().top + scrollY;
  window.scrollTo({ top: scrollTargetFor(top, innerHeight, bounds.get('top')) });
}
```

Biến `--top-inset` có thể dùng tiếp cho `scroll-padding-top`, để cả cuộn theo `#anchor` của trình duyệt cũng chừa chỗ cho thanh.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createViewportBounds, ensureVisible, scrollTargetFor, scrollbarWidth } from './viewportBounds';

describe('viewportBounds', () => {
  it('lấy lớn nhất mỗi cạnh và gỡ thanh theo trang', () => {
    let changes = 0;
    const b = createViewportBounds(() => changes++);
    let blue = 56;
    b.add('top', () => blue, { persistent: true });
    const filter = b.add('top', 88);
    expect(b.get('top')).toBe(88);
    b.clearPage();
    expect(b.get('top')).toBe(56);
    blue = 40;
    expect(b.get('top')).toBe(40);
    filter.remove();
    expect(changes).toBe(3);
  });

  it('không cuộn khi đã thấy đủ', () => {
    expect(ensureVisible({ scrollY: 0, viewportHeight: 600, elementTop: 200, elementHeight: 100 }, 56)).toBeNull();
  });

  it('bị che ở trên thì canh đỉnh dưới thanh', () => {
    expect(ensureVisible({ scrollY: 500, viewportHeight: 600, elementTop: 520, elementHeight: 50 }, 56)).toEqual({ scrollY: 454, align: 'top' });
  });

  it('khuất ở dưới thì canh đáy, trừ khi phần tử cao hơn màn hình', () => {
    expect(ensureVisible({ scrollY: 0, viewportHeight: 600, elementTop: 700, elementHeight: 100 }, 56)).toEqual({ scrollY: 210, align: 'bottom' });
    expect(ensureVisible({ scrollY: 0, viewportHeight: 600, elementTop: 700, elementHeight: 900 }, 56)).toEqual({ scrollY: 634, align: 'top' });
  });

  it('nhảy tới và canh giữa', () => {
    expect(scrollTargetFor(1000, 600, 56)).toBe(944);
    expect(scrollTargetFor(1000, 600, 56, { center: true })).toBe(672);
    expect(scrollTargetFor(20, 600, 56)).toBe(0);
  });

  it('độ rộng thanh cuộn', () => {
    expect(scrollbarWidth(200, 185, 185)).toBe(15);
    expect(scrollbarWidth(200, 200, 183)).toBe(17);
    expect(scrollbarWidth(200, 200, 200)).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS `scroll-padding` và `scroll-margin`**: cách chuẩn để chừa chỗ cho thanh dính khi cuộn theo anchor, `scrollIntoView` và scroll snap. Sổ ghi bổ sung phần động: giá trị thay đổi theo thanh và theo trang.
- **`Element.scrollIntoView({ block: 'nearest' })`**: tương đương `ensureVisible` không có thanh cố định và không có đệm.
- **`scrollend`**: sự kiện báo khi cuộn (kể cả cuộn mượt) kết thúc, thay cho lý do bản gốc bỏ cuộn mượt khi có callback.
- **`scrollbar-gutter: stable`**: giữ chỗ cho thanh cuộn để layout không nhảy khi thanh xuất hiện, giảm nhu cầu đo độ rộng thanh cuộn.
- Trong series: [#11 Khoá cuộn khi mở modal](/blogs/facebook-document-scroll-modal), [#14 Tab ưu tiên và header dính](/blogs/facebook-priority-tabs-sticky-header), [#10 Thanh cuộn giả bằng CSS 3D](/blogs/facebook-css-3d-scrollbar), [#56 Đọc rồi mới ghi DOM](/blogs/facebook-read-then-write-dom).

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

- **#176 Sổ ghi thanh cố định và cuộn tới phần tử** (bài này)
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




