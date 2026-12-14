---
title: 'Học từ Facebook #159: Toán của carousel, một công thức cho căn giữa, căn đầu cuối và mũi tên "tiếp"'
description: 'Carousel xem trước quảng cáo của Facebook không dùng thư viện trượt nào. Nó dịch cả dải thẻ bằng margin, và mọi chế độ (căn trái, căn giữa, thẻ đầu và thẻ cuối sát mép) gói trong một dòng: độ dịch = −min(dịch tối đa, vị trí thẻ − khoảng chừa). Bài này đọc XUICarouselAnimator: cách đo thẻ kể cả margin, vì sao phải tạm đặt position static trước khi đo, bộ nhớ kích thước bỏ qua phần tử đang ẩn, chuyện chữ phải sang trái, và hai chỗ lệch nhỏ. Rồi viết lại thành các hàm thuần.'
date: '2026-12-14T03:10'
series: facebook
seriesOrder: 159
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-carousel-offset-math.png
tags: ['facebook', 'carousel', 'layout', 'rtl', 'animation']
---

Carousel là thành phần ai cũng từng viết, và hầu như ai cũng viết lại vài lần: lần đầu căn trái, sau đó có người muốn thẻ nằm giữa, rồi có người phàn nàn thẻ cuối cùng để hở một khoảng trống bên phải, rồi mũi tên "tiếp" vẫn hiện dù đã hết thẻ. Mỗi yêu cầu thêm một nhánh `if`, và tới lúc có chế độ chữ phải sang trái thì không ai dám sửa nữa.

Trình xem trước quảng cáo trên Facebook dùng `XUICarouselAnimator`, một lớp chỉ lo phần tính toán và hoạt ảnh cho carousel. Điểm đáng học là nó gói ba chế độ căn vào một công thức duy nhất, và tách rõ "đo" khỏi "tính".

> [!TIP]
> **Tóm tắt**
> - **Một công thức**: độ dịch = `−min(dịch tối đa, vị trí thẻ − khoảng chừa)`. Vị trí thẻ là tổng bề ngang (có margin) của các thẻ trước cộng margin trước của chính nó. Khoảng chừa là `(khung − thẻ) / 2` khi căn giữa, 0 khi không.
> - **Căn đầu cuối**: thẻ đầu và thẻ cuối không căn giữa (khoảng chừa bằng 0), và độ dịch bị chặn ở `tổng dải − khung + viền`, nên không bao giờ để hở mép phải.
> - **Mũi tên tiếp**: còn cần khi `bề ngang dải + độ dịch > khung`. Nếu cả hai đo ra 0 (đang ẩn), luôn hiện.
> - **Đo cho đúng**: tạm đặt `position: static` trước khi đo để thẻ đang tuyệt đối không bị đo sai, làm tròn lên bằng `Math.ceil`, và nhớ kết quả nhưng không nhớ khi phần tử không có `offsetParent`.
> - **Chữ phải sang trái**: dịch bằng `margin-right` thay cho `margin-left`.
> - **Chỗ lệch**: khi dải ngắn hơn khung, dịch tối đa âm và công thức đẩy cả dải sang phải.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/carousel-offset" title="Demo carousel-offset" loading="lazy" style="height: 860px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/carousel-offset" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/carouselOffset.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/carouselOffset.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo hiện một dải thẻ có bề ngang khác nhau. Bấm mũi tên và nhìn ô "độ dịch". Bật "Căn giữa" mà tắt "Căn đầu cuối": thẻ đầu nằm giữa khung, để hở bên trái; tới thẻ cuối thì hở bên phải. Bật thêm "Căn đầu cuối" thì hai đầu sát mép và ô "dịch tối đa" có giá trị. Giảm số thẻ xuống 2 với "Căn đầu cuối" bật để thấy dải ngắn bị đẩy sang phải, rồi bật "Giữ dải ngắn ở đầu" để sửa. "Chữ phải sang trái" đổi thuộc tính dịch sang `margin-right`.

## Facebook làm thế nào?

### Ba kiểu carousel

`XUICarouselAnimator` nhận `type` là `horizontal` (mặc định), `vertical` hoặc `showcase`, cùng ba cờ: `centered`, `firstAndLastAligned`, `staticElemDimensions`. Ngang và dọc dùng cùng công thức, chỉ đổi trục (`marginLeft` thành `marginTop`, bề ngang thành bề cao). `showcase` là kiểu khác hẳn: mọi thẻ chồng lên nhau bằng `position: absolute`, chỉ thẻ hiện tại có `opacity: 1`, và chuyển thẻ là làm mờ dần thẻ cũ, hiện dần thẻ mới song song, cùng hàm nới `sineInOut`.

Lớp này không giữ DOM. Mỗi lần gọi, nó nhận `{ viewport, container, items, index }` và trả về số hoặc một đối tượng hoạt ảnh (`StepperAnimation`). Thành phần React bên ngoài lo việc giữ chỉ số thẻ hiện tại.

### Công thức dịch

Đọc ba hàm nhỏ thì thấy toàn bộ:

- **Vị trí thẻ i** = tổng bề ngang ngoài của thẻ 0 tới i − 1 (bề ngang cộng margin hai bên) cộng margin trái của thẻ i.
- **Khoảng chừa**: nếu bật căn đầu cuối và i là thẻ đầu hoặc thẻ cuối thì 0; nếu bật căn giữa thì `(bề ngang khung − bề ngang thẻ) / 2`; còn lại 0.
- **Dịch tối đa**: nếu không bật căn đầu cuối thì `Infinity`; nếu bật thì `tổng bề ngang ngoài các thẻ − bề ngang khung + viền trái + viền phải`.

Và độ dịch:

```js
return -Math.min(maxScroll, itemStart - centerPad);
```

`Math.min` với `Infinity` không làm gì, nên khi không căn đầu cuối, công thức chỉ còn "đưa mép thẻ về đầu khung, lùi lại một khoảng để nằm giữa". Khi căn đầu cuối, dịch tối đa chặn lại ở chỗ thẻ cuối vừa sát mép phải. Không cần nhánh riêng cho thẻ cuối: chặn trên làm việc đó.

Kết quả gán thẳng vào `margin-left` của container (hoặc `margin-top` khi dọc). Có hoạt ảnh thì `StepperAnimation` đi từ giá trị hiện tại tới giá trị mới.

### Mũi tên tiếp và thẻ đang thấy

```js
needsNextArrow = containerWidth === 0 && viewportWidth === 0 ? true : containerWidth + offset > viewportWidth;
```

Nếu sau khi dịch, mép phải của dải vẫn thò ra ngoài khung, còn cần mũi tên. Trường hợp cả hai bằng 0 là khi carousel đang nằm trong phần tử ẩn: không đo được gì, nên hiện mũi tên cho an toàn. Kiểu `showcase` chỉ cần "chưa phải thẻ cuối".

`isItemVisible` so `getBoundingClientRect()` của thẻ với khung (cả bốn cạnh). `isLastItemVisible` trả đúng khi đang ở thẻ cuối, hoặc khi thẻ cuối đã lọt khung và đang căn đầu cuối (vì khi đó không dịch thêm được nữa).

### Đo kích thước

Phần đo cẩn thận hơn mức bình thường:

- **`position: static` trước khi đo**: thẻ có thể đang `absolute` (kiểu `showcase`, hoặc do CSS của nơi dùng). Hàm đo tạm đặt `static`, đọc bề ngang và margin, rồi trả lại giá trị cũ.
- **Làm tròn lên**: bề ngang lấy từ `Math.ceil(getBoundingClientRect().width)`. Bề ngang lẻ (thẻ 33,3%) cộng dồn qua nhiều thẻ dễ lệch một pixel; làm tròn lên thà để hở một chút còn hơn cắt mất mép thẻ.
- **Bộ nhớ kích thước** (khi bật `staticElemDimensions`): một `Map` từ một id gắn vào `data-uuid` của phần tử tới các giá trị đã đo theo tên (`width`, `marginLeft`…). Nếu phần tử không có `offsetParent` (đang ẩn, hoặc chưa gắn vào trang), luôn đo lại và không nhớ, vì kích thước lúc ẩn bằng 0. Hàm `remove()` xoá bộ nhớ.
- **Chỉ đo thẻ hiện tại**: sau một cờ tính năng, khi chỉ cần cập nhật thẻ hiện tại, hàm tính tổng chỉ đo thẻ đó thay vì cả dải.

### Chữ phải sang trái

Thuộc tính dịch được chọn theo `Locale.isRTL()`: `margin-right` khi chữ phải sang trái, `margin-left` khi không. Vì dải được bố trí theo chiều chữ, dịch bằng margin phía đầu dòng cho kết quả giống nhau ở cả hai chiều, không cần đổi dấu.

## Bên trong: hai chỗ lệch nhỏ

**Dải ngắn hơn khung.** Khi bật căn đầu cuối mà tổng các thẻ ngắn hơn khung (hai thẻ trong khung rộng), dịch tối đa là số âm. `−min(số âm, 0)` cho ra số dương, và cả dải bị đẩy sang phải đúng bằng khoảng trống. Thẻ đầu không còn sát mép trái nữa, trái với tên của chế độ. Có thể đây là cố ý (để dải ngắn dồn về phải), nhưng không có chú thích nào nói vậy. Bản viết lại giữ hành vi gốc làm mặc định và có cờ `keepShortStripAtStart` để kẹp dịch tối đa ở 0.

**Chữ phải sang trái mà vẫn cộng margin trái.** Container dịch bằng `margin-right`, nhưng khi tính vị trí thẻ, phần "margin trước của chính thẻ" vẫn đọc `marginLeft`. Nếu thẻ có margin hai bên bằng nhau (trường hợp thường gặp) thì không sao; nếu không bằng nhau, ở chế độ chữ phải sang trái thẻ lệch đúng bằng hiệu hai margin. Bản viết lại dùng `marginStart` theo nghĩa logic (đầu dòng), để bên gọi đo theo chiều chữ.

Ngoài ra, bộ nhớ kích thước cũng được dùng để nhớ `opacity` của thẻ hiện tại trong kiểu `showcase`. `opacity` thay đổi theo hoạt ảnh, nên nếu người dùng bấm "tiếp" khi thẻ đang mờ dần, giá trị bắt đầu của hoạt ảnh mới là giá trị cũ đã nhớ. Thường vô hại vì thẻ hiện tại gần như luôn ở `opacity: 1`.

## Viết lại

::: spoiler `src/lib/carouselOffset.ts`: các hàm thuần tính độ dịch, mũi tên và thẻ đang thấy

```ts
/**
 * Tính độ dịch của carousel trượt bằng margin/transform:
 * - đưa thẻ thứ i về đầu khung, hoặc về giữa khung nếu bật căn giữa;
 * - nếu bật "căn đầu cuối", thẻ đầu sát mép trái, thẻ cuối sát mép phải, không để khoảng trống;
 * - biết khi nào còn cần mũi tên "tiếp", thẻ nào đang lọt hẳn trong khung;
 * - nhớ kích thước đã đo, nhưng không nhớ khi phần tử đang ẩn (đo ra 0).
 * Ý tưởng từ XUICarouselAnimator của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface CarouselItem {
  /** Bề ngang thẻ, không tính margin. */
  size: number;
  marginStart: number;
  marginEnd: number;
}

export interface CarouselLayout {
  /** Bề ngang khung nhìn, tính cả viền. */
  viewport: number;
  /** Tổng viền hai bên khung nhìn. */
  viewportBorder?: number;
  items: CarouselItem[];
  centered?: boolean;
  /** Thẻ đầu và thẻ cuối sát mép, không căn giữa, không để hở. */
  edgesAligned?: boolean;
  /**
   * Khi tổng các thẻ ngắn hơn khung, Facebook vẫn tính ra độ dịch dương và đẩy cả dải sang phải.
   * Bật cờ này để giữ dải ở mép trái.
   */
  keepShortStripAtStart?: boolean;
}

export const outer = (it: CarouselItem) => it.size + it.marginStart + it.marginEnd;

export const stripLength = (items: CarouselItem[]) => items.reduce((sum, it) => sum + outer(it), 0);

/** Vị trí mép trái của thẻ i trong dải (cộng margin trước của chính nó). */
export function itemStart(items: CarouselItem[], index: number): number {
  let x = 0;
  for (let i = 0; i < index; i++) x += outer(items[i]);
  const it = items[index];
  return it ? x + it.marginStart : x;
}

/** Khoảng cần chừa phía trước thẻ để thẻ nằm giữa khung. */
export function centerPad(layout: CarouselLayout, index: number): number {
  const { items, viewport, centered, edgesAligned } = layout;
  if (edgesAligned && (index === 0 || index === items.length - 1)) return 0;
  if (centered && items[index]) return (viewport - items[index].size) / 2;
  return 0;
}

/** Độ dịch lớn nhất được phép, chỉ có khi căn đầu cuối. */
export function maxScroll(layout: CarouselLayout): number {
  if (!layout.edgesAligned) return Infinity;
  const inner = layout.viewport - (layout.viewportBorder ?? 0);
  const max = stripLength(layout.items) - inner;
  return layout.keepShortStripAtStart ? Math.max(0, max) : max;
}

/** Độ dịch của dải (số âm là kéo sang trái) để hiện thẻ index. */
export function offsetFor(layout: CarouselLayout, index: number): number {
  const wanted = itemStart(layout.items, index) - centerPad(layout, index);
  // `|| 0` để không trả về -0.
  return -Math.min(maxScroll(layout), wanted) || 0;
}

/** Còn nội dung thò ra bên phải sau khi dịch tới index không. */
export function needsNextArrow(layout: CarouselLayout, index: number): boolean {
  const strip = stripLength(layout.items);
  if (strip === 0 && layout.viewport === 0) return true;
  return strip + offsetFor(layout, index) > layout.viewport;
}

/** Thẻ i có lọt hẳn trong khung khi dải đang dịch một đoạn offset không. */
export function isItemVisible(layout: CarouselLayout, offset: number, index: number): boolean {
  const it = layout.items[index];
  if (!it) return false;
  const left = itemStart(layout.items, index) + offset;
  return left >= 0 && left + it.size <= layout.viewport;
}

export function isLastItemVisible(layout: CarouselLayout, offset: number, index: number): boolean {
  const last = layout.items.length - 1;
  return index === last || (isItemVisible(layout, offset, last) && !!layout.edgesAligned);
}

/** Thuộc tính CSS dùng để dịch: theo chiều chữ. */
export const startProperty = (rtl: boolean) => (rtl ? 'margin-right' : 'margin-left');

/**
 * Bộ nhớ kích thước theo phần tử. Phần tử đang ẩn (không có offsetParent) thì luôn đo lại,
 * vì kích thước 0 lúc ẩn không phải kích thước thật.
 */
export function createMeasureCache<E extends object>(isHidden: (el: E) => boolean) {
  let store = new WeakMap<E, Map<string, number>>();
  return {
    get(el: E, key: string, measure: () => number): number {
      if (isHidden(el)) return measure();
      let m = store.get(el);
      if (!m) {
        m = new Map();
        store.set(el, m);
      }
      const hit = m.get(key);
      if (hit !== undefined) return hit;
      const v = measure();
      m.set(key, v);
      return v;
    },
    clear() {
      store = new WeakMap();
    },
  };
}
```

:::

## Đi qua code

- **`CarouselItem`** là kích thước đã đo của một thẻ: `size`, `marginStart`, `marginEnd`. Tên theo chiều logic, để cùng một mảng dùng được cho cả hai chiều chữ.
- **`CarouselLayout`** gom khung, viền, các thẻ và ba cờ.
- **`outer`**, **`stripLength`**, **`itemStart`**, **`centerPad`**, **`maxScroll`** là năm mảnh của công thức, mỗi mảnh một hàm để test riêng.
- **`offsetFor`** ghép lại. `|| 0` để không trả về `-0` (khi `wanted` bằng 0, `-Math.min(Infinity, 0)` là `-0`, và `Object.is(-0, 0)` là sai, làm hỏng so sánh trong test hoặc `useMemo`).
- **`needsNextArrow`**, **`isItemVisible`**, **`isLastItemVisible`** tính theo số thay vì đọc `getBoundingClientRect`, nên chạy được trong Node.
- **`startProperty(rtl)`** trả tên thuộc tính CSS để dịch.
- **`createMeasureCache(isHidden)`** là bộ nhớ kích thước. Khác bản gốc: dùng `WeakMap` theo chính phần tử thay vì ghi `data-uuid` lên DOM, nên phần tử bị gỡ thì bộ nhớ tự đi theo, và phần tử nhân bản bằng `cloneNode` không dùng chung bộ nhớ với bản gốc.

## Tại sao không làm cách khác?

- **`scroll-snap` của CSS.** Với carousel cuộn bằng tay, đây là lựa chọn tốt nhất hiện nay. Nhưng nó không cho biết chính xác thẻ nào đang ở giữa, không có "căn đầu cuối" theo nghĩa trên, và hoạt ảnh do trình duyệt quyết định. Trình xem trước quảng cáo cần điều khiển bằng nút và đồng bộ với các phần khác.
- **`transform: translateX` thay cho margin.** Nhanh hơn vì không bố trí lại trang, và nên dùng khi tự viết. Công thức không đổi; chỉ đổi chỗ gán.
- **Tính theo chỉ số trang (mỗi trang N thẻ).** Chỉ đúng khi thẻ bằng nhau. Cộng dồn bề ngang thật thì thẻ to nhỏ thế nào cũng được.
- **Nhiều nhánh `if` cho thẻ đầu, thẻ cuối.** Chặn trên bằng `Math.min` thay được cả nhánh thẻ cuối, và khoảng chừa bằng 0 thay nhánh thẻ đầu.

## Edge case và cạm bẫy

- **Đo khi đang ẩn.** Carousel trong tab chưa mở, trong modal chưa hiện: mọi kích thước là 0. Đừng nhớ những giá trị đó; đo lại khi hiện ra (dùng `ResizeObserver` hoặc sự kiện mở tab).
- **Phông chữ tải sau.** Thẻ có chữ đổi bề ngang khi phông web tải xong. Nếu đã nhớ kích thước, phải xoá bộ nhớ khi `document.fonts.ready` xong hoặc khi `ResizeObserver` báo.
- **Bề ngang lẻ.** Cộng dồn số lẻ từ `getBoundingClientRect` qua mười thẻ có thể lệch vài pixel so với vị trí thật. Làm tròn lên từng thẻ như Facebook, hoặc đo vị trí thẻ trực tiếp bằng `offsetLeft`.
- **Viền của khung.** `getBoundingClientRect().width` tính cả viền; khung có viền 1px mỗi bên mà không cộng lại thì thẻ cuối bị che 2px. Đó là lý do có `viewportBorder`.
- **Thay số thẻ khi đang ở cuối.** Xoá một thẻ khi đang ở chỉ số cuối thì chỉ số vượt mảng. Kẹp chỉ số trước khi tính.

## Dùng trong dự án

```ts
import { createMeasureCache, offsetFor, needsNextArrow, startProperty, type CarouselItem } from './carouselOffset';

const sizes = createMeasureCache<HTMLElement>((el) => el.offsetParent === null);

function measure(el: HTMLElement, rtl: boolean): CarouselItem {
  const cs = getComputedStyle(el);
  return {
    size: sizes.get(el, 'w', () => Math.ceil(el.getBoundingClientRect().width)),
    marginStart: parseFloat(rtl ? cs.marginRight : cs.marginLeft),
    marginEnd: parseFloat(rtl ? cs.marginLeft : cs.marginRight),
  };
}

function goTo(viewport: HTMLElement, strip: HTMLElement, index: number) {
  const rtl = getComputedStyle(viewport).direction === 'rtl';
  const layout = {
    viewport: viewport.getBoundingClientRect().width,
    items: [...strip.children].map((c) => measure(c as HTMLElement, rtl)),
    centered: true,
    edgesAligned: true,
  };
  strip.style.setProperty(startProperty(rtl), `${offsetFor(layout, index)}px`);
  nextButton.hidden = !needsNextArrow(layout, index);
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { offsetFor, needsNextArrow } from './carouselOffset';

const items = [100, 100, 100, 100].map((size) => ({ size, marginStart: 5, marginEnd: 5 }));

test('căn trái: thẻ i về đầu khung', () => {
  expect(offsetFor({ viewport: 250, items }, 2)).toBe(-225); // 110 + 110 + 5
});

test('căn giữa: lùi nửa phần dư', () => {
  expect(offsetFor({ viewport: 300, items, centered: true }, 1)).toBe(-15); // 115 − 100
});

test('căn đầu cuối: thẻ cuối sát mép phải', () => {
  const layout = { viewport: 300, items, centered: true, edgesAligned: true };
  expect(offsetFor(layout, 3)).toBe(-140); // 440 − 300
  expect(needsNextArrow(layout, 3)).toBe(false);
});

test('dải ngắn: giữ ở đầu khi bật cờ', () => {
  const short = { viewport: 500, items: items.slice(0, 2), edgesAligned: true };
  expect(offsetFor(short, 0)).toBe(280);
  expect(offsetFor({ ...short, keepShortStripAtStart: true }, 0)).toBe(0);
});
```

:::

## So với thư viện và chuẩn web

- **CSS Scroll Snap** (`scroll-snap-type`, `scroll-snap-align: center`) cho carousel cuộn bằng tay mà không cần JavaScript; `scrollIntoView({ inline: 'center' })` đưa một thẻ vào giữa.
- **CSS Logical Properties** (`margin-inline-start`) thay được việc chọn `margin-left` hay `margin-right` theo chiều chữ.
- **Embla Carousel**, **Swiper**, **Keen Slider** đều có chế độ căn giữa và "không để hở ở cuối" (Embla gọi là `containScroll: 'trimSnaps'`, Swiper là `centeredSlidesBounds`), với công thức tương tự.
- **`ResizeObserver`** là cách đúng để biết khi nào kích thước đã nhớ không còn đúng.
- Trong series: [#97](/blogs/facebook-chat-tab-policy) (tính số tab chat vừa bề ngang cửa sổ), [#106](/blogs/facebook-bidi-paragraph-direction) (hướng chữ cho từng đoạn).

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
- **#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp** (bài này)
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




