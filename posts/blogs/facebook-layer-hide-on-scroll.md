---
title: 'Học từ Facebook #311: Đóng popover khi khung cuộn trôi đi: hai behavior đo khung của popover thay vì nút mở, nên popover tràn ra ngoài đóng ngay ở lần cuộn đầu tiên'
description: 'ContextualLayerHideOnScrollOut và ContextualLayerHideOnScrollToBorder là hai behavior của Facebook đóng một lớp nổi khi khung cuộn chứa nút mở bị cuộn. Một cái đóng khi popover ra hẳn ngoài khung, cái kia đóng khi popover chạm mép. Cả hai đo khung của popover chứ không đo nút mở, chỉ nghe một khung cuộn, và gọi một hàm không có trong lớp khi ngữ cảnh đổi. Bài này đọc hai luật, chỉ ra trường hợp popover portal ra ngoài hay cao hơn danh sách, và viết lại bằng một hàm thuần đo nút mở qua mọi khung cuộn lồng nhau, có hai chính sách khuất hẳn và bị cắt.'
date: '2026-12-24T21:30'
series: facebook
seriesOrder: 311
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-layer-hide-on-scroll.png
tags: ['facebook', 'popover', 'scroll', 'layout', 'ux']
---

Mở menu "⋯" của một hàng trong danh sách tự cuộn (danh sách bạn bè trong khung chat, danh sách nhóm ở cột trái), rồi lăn chuột trên danh sách. Hàng chạy lên, nút mở chạy theo, nhưng popover thường được gắn vào một lớp ở cấp trang nên đứng yên. Sau vài lần lăn, popover lơ lửng cạnh một hàng khác. Cách sửa phổ biến là đóng popover khi khung cuộn trôi đi.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) có hai behavior làm việc này cho `ContextualLayer` (lớp nổi gắn theo một phần tử ngữ cảnh): `ContextualLayerHideOnScrollOut` và `ContextualLayerHideOnScrollToBorder`. Chúng chỉ khác nhau ở một phép so sánh, và cả hai đo cùng một thứ đáng ngờ: khung của chính popover.

> [!TIP]
> **Tóm tắt**
> - Khi lớp hiện, tìm khung cuộn của phần tử ngữ cảnh (`getContextScrollParent`); nếu là `window` thì thôi, ngược lại nghe `scroll` trên khung đó. Khi lớp ẩn thì gỡ listener.
> - Mỗi sự kiện cuộn: lấy `getBoundingClientRect()` của nội dung lớp và của khung cuộn. Bản "out" đóng khi lớp nằm hẳn ngoài khung theo một trục; bản "border" đóng khi lớp chạm hoặc vượt một mép nào đó.
> - Đo popover là đo nhầm thứ: popover portal ra cạnh danh sách thì đã "ở ngoài" từ đầu, popover cao hơn danh sách thì đã "chạm mép" từ đầu, nên cả hai đóng ngay ở lần cuộn đầu tiên dù nút mở vẫn nằm giữa khung.
> - Chỉ nghe một khung cuộn, không gom về khung hình, và khi ngữ cảnh đổi thì gọi `attach`/`detach` mà lớp không định nghĩa.
> - Bản viết lại đo nút mở, cắt nó qua mọi khung cuộn tổ tiên, có hai chính sách (khuất hẳn, bị cắt quá vài pixel) và gom về một lần đo mỗi khung hình.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/layer-hide-on-scroll" title="Demo Đóng popover khi khung cuộn trôi đi" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/layer-hide-on-scroll" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/layerScrollHide.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/layerScrollHide.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Danh sách cao 200px, hàng xanh "Nút mở ⋯" nằm ở vị trí 240 trong nội dung, và popover mở khi danh sách đang cuộn tới 230. Kéo thanh trượt "Cuộn danh sách" và nhìn bốn dòng log, mỗi dòng là một luật: 'Gốc "ra ngoài" (đo popover)', 'Gốc "chạm mép" (đo popover)', 'Mới "khuất hẳn" (đo nút mở)', 'Mới "bị cắt" (đo nút mở)'. Với "Popover portal ra bên phải", hai luật gốc đóng ở vị trí 228 hoặc 232, tức là ngay bước cuộn 2px đầu tiên. Với "Popover cao hơn danh sách", luật "chạm mép" cũng đóng ngay. Hai luật mới chỉ đóng khi nút mở bị cắt (vị trí 68 hoặc 244) hay khuất hẳn (40 hoặc 272), dù popover nằm ở đâu. Ô "Nút mở còn thấy" cho biết nút đang ở trong khung hay không; "Mở lại popover ở đây" đặt lại điểm mở về vị trí hiện tại.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// ContextualLayerHideOnScrollOut (rút gọn, tên đặt lại)
class HideOnScrollOut {
  constructor(layer) { this.layer = layer; }

  enable() {
    this.subs = new Subscriptions(
      this.layer.subscribe('contextchange', () => this.onContextChange()),
      this.layer.subscribe('show', () => this.onShow()),
      this.layer.subscribe('hide', () => this.onHide()),
    );
  }

  onShow() {
    if (this.listener) return;
    this.scroller = this.layer.getContextScrollParent();
    if (this.scroller === window) return;
    this.listener = Event.listen(this.scroller, 'scroll', () => this.check());
  }

  check() {
    const c = this.layer.getContent().getBoundingClientRect();
    const p = this.scroller.getBoundingClientRect();
    const outY = c.bottom <= p.top || c.top >= p.bottom;
    const outX = c.right <= p.left || c.left >= p.right;
    if (outY || outX) this.layer.hide();
  }

  onContextChange() {
    this.detach !== null && this.detach();      // lớp không có detach
    this.attach != null && this.layer.isShown() && this.attach();
  }
}

// ContextualLayerHideOnScrollToBorder: giống hệt, chỉ khác phép so sánh
const hitY = c.bottom >= p.bottom || c.top <= p.top;
const hitX = c.left <= p.left || c.right >= p.right;
```

Hai file giống nhau tới từng dòng đăng ký sự kiện; tôi đoán một cái được sao từ cái kia rồi sửa điều kiện.

## Bên trong: đo cái gì, so với cái gì

**Hai điều kiện.** Bản "out" là phép kiểm hai hình chữ nhật không giao nhau theo một trục: đáy popover ở trên đỉnh khung, hoặc đỉnh popover ở dưới đáy khung, hoặc tương tự theo chiều ngang. Bản "border" ngược lại: chỉ cần một mép popover chạm hay vượt mép tương ứng của khung là đóng. Vì so sánh có dấu bằng, popover có mép trùng đúng mép khung cũng bị coi là chạm.

**Vì sao đo popover là sai chỗ.** Ý định của người dùng gắn với nút mở: họ bấm vào hàng đó, popover nói về hàng đó. Popover thì có thể nằm bất cứ đâu:

| Vị trí popover | "out" (đo popover) | "border" (đo popover) | Điều người dùng thấy |
| --- | --- | --- | --- |
| Ngay dưới nút, trong danh sách | đóng khi popover trôi khỏi khung | đóng khi popover chạm mép | gần đúng, nhưng lệch với vị trí nút |
| Portal ra bên phải danh sách | đóng ở lần cuộn đầu | đóng ở lần cuộn đầu | nút vẫn ở giữa khung, menu biến mất |
| Cao hơn danh sách | thường không đóng tới gần cuối | đóng ở lần cuộn đầu | như trên |

Với popover ngay dưới nút, cuộn về phía nút đi xuống làm popover rời khung trước nút, nên bản "out" đóng khi nút còn thấy rõ (vị trí 76 trong demo, lúc nút còn nguyên trong khung). Cuộn theo chiều ngược lại, popover nằm dưới nút nên còn trong khung sau khi nút đã khuất (đóng ở 406, trong khi nút khuất từ 272).

**Một khung cuộn.** `getContextScrollParent()` trả về một phần tử. Danh sách nằm trong một cột cũng tự cuộn thì cuộn cột ngoài không bị nghe; bỏ qua `window` cũng có nghĩa là cuộn cả trang không làm gì. Tôi đoán lớp nổi của Facebook tự định vị lại theo cuộn trang, nên trường hợp `window` được xử lý ở chỗ khác.

**`attach` và `detach`.** Hàm xử lý `contextchange` gọi `this.detach` và `this.attach`, nhưng trong file lớp chỉ có `enable` và `disable`. Ở bản "out", `this.detach !== null` đúng với `undefined`, nên nếu không có ai gán thêm hai hàm đó, gọi sẽ ném `TypeError`; bản "border" gọi `this.detach()` thẳng. Tôi không tìm thấy chỗ gán trong phần codebase đã đọc, nên đây là suy luận: hoặc có một lớp cha/mixin cung cấp chúng, hoặc `contextchange` hiếm khi bắn khi behavior này đang bật.

**Không gom.** Mỗi sự kiện `scroll` đọc hai `getBoundingClientRect()`. Sự kiện cuộn có thể tới nhiều lần trong một khung hình trên một số trình duyệt và thiết bị; đọc layout ở mỗi lần là việc thừa, dù với hai phép đo thì cái giá nhỏ.

## Viết lại

::: spoiler `src/lib/layerScrollHide.ts`: hai luật gốc để so, và luật mới đo nút mở qua mọi khung cuộn
```ts /**
 * Đóng popover khi khung cuộn chứa nút mở bị cuộn đi: bản viết lại ý tưởng của hai behavior
 * ContextualLayerHideOnScrollOut và ContextualLayerHideOnScrollToBorder (Facebook). Viết lại từ đầu.
 * Hai hàm `legacy*` mô phỏng điều kiện của bản gốc: chúng đo khung của chính popover, không đo nút mở.
 */

export interface Rect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** Bản gốc "scroll out": popover nằm hẳn ngoài khung cuộn theo một trục thì đóng. */
export function legacyOut(content: Rect, parent: Rect): boolean {
  const vertical = content.bottom <= parent.top || content.top >= parent.bottom;
  const horizontal = content.right <= parent.left || content.left >= parent.right;
  return vertical || horizontal;
}

/** Bản gốc "scroll to border": popover chạm hoặc vượt một mép của khung cuộn thì đóng (so sánh có dấu bằng). */
export function legacyBorder(content: Rect, parent: Rect): boolean {
  const vertical = content.bottom >= parent.bottom || content.top <= parent.top;
  const horizontal = content.left <= parent.left || content.right >= parent.right;
  return vertical || horizontal;
}

/** Giao của nhiều hình chữ nhật, null nếu rỗng. Dùng để cắt nút mở qua mọi khung cuộn lồng nhau. */
export function intersect(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let r = { ...rects[0] };
  for (const x of rects.slice(1)) {
    r = { top: Math.max(r.top, x.top), left: Math.max(r.left, x.left), bottom: Math.min(r.bottom, x.bottom), right: Math.min(r.right, x.right) };
  }
  return r.bottom > r.top && r.right > r.left ? r : null;
}

export type Policy = 'out' | 'clipped';

export interface HideOptions {
  /** `out`: đóng khi nút mở khuất hẳn. `clipped`: đóng khi nút mở bị che một phần quá `tolerance`. */
  policy?: Policy;
  /** Số pixel nút mở được phép bị che trước khi tính là "bị cắt". Mặc định 2. */
  tolerance?: number;
}

/**
 * Quyết định theo nút mở chứ không theo popover: popover có thể được portal ra ngoài khung cuộn và
 * tràn ra khỏi nó ngay từ đầu, còn nút mở mới là thứ người dùng đang nhìn.
 * `parents` là các khung cuộn từ trong ra ngoài (có thể nhiều hơn một).
 */
export function shouldHide(anchor: Rect, parents: readonly Rect[], options: HideOptions = {}): boolean {
  const { policy = 'out', tolerance = 2 } = options;
  const seen = intersect([anchor, ...parents]);
  if (!seen) return true;
  if (policy === 'out') return false;
  const h = anchor.bottom - anchor.top;
  const w = anchor.right - anchor.left;
  return seen.bottom - seen.top < h - tolerance || seen.right - seen.left < w - tolerance;
}

/** Các phần tử tổ tiên có thể cuộn, từ trong ra ngoài, không gồm window. */
export function scrollParents(el: Element): Element[] {
  const out: Element[] = [];
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll|overlay)/.test(s.overflowY + s.overflowX)) out.push(p);
  }
  return out;
}

const toRect = (r: DOMRect): Rect => ({ top: r.top, left: r.left, bottom: r.bottom, right: r.right });

/**
 * Gắn vào một popover đang mở. Nghe scroll trên mọi khung cuộn tổ tiên, gom về một lần đo mỗi khung
 * hình, gọi `onHide` một lần rồi tự gỡ. Trả về hàm gỡ.
 */
export function hideOnScroll(anchor: Element, onHide: () => void, options: HideOptions = {}): () => void {
  const parents = scrollParents(anchor);
  if (parents.length === 0) return () => {};
  let frame = 0;
  let done = false;
  const check = () => {
    frame = 0;
    const hide = shouldHide(
      toRect(anchor.getBoundingClientRect()),
      parents.map((p) => toRect(p.getBoundingClientRect())),
      options,
    );
    if (hide && !done) {
      done = true;
      stop();
      onHide();
    }
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  for (const p of parents) p.addEventListener('scroll', onScroll, { passive: true });
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    for (const p of parents) p.removeEventListener('scroll', onScroll);
  }
  return stop;
}
```
:::

## Đi qua code

**`legacyOut` và `legacyBorder`** chép lại đúng hai điều kiện của bản gốc trên hai `Rect` thuần, để demo và test so được bốn luật trên cùng một hình học.

**`intersect(rects)`** lấy giao của nhiều hình chữ nhật, trả `null` nếu rỗng. Phần nhìn thấy của nút mở là giao của khung nút với mọi khung cuộn tổ tiên: khung trong cắt một phần, khung ngoài cắt tiếp.

**`shouldHide(anchor, parents, options)`** là toàn bộ quyết định, không đụng DOM. Phần thấy rỗng thì đóng. Với `policy: 'out'` (mặc định) chỉ đóng khi rỗng. Với `policy: 'clipped'`, đóng khi chiều cao hay chiều rộng phần thấy nhỏ hơn kích thước nút trừ `tolerance` (mặc định 2px); vài pixel dung sai tránh việc viền 1px hay làm tròn số đóng popover ngay khi mở.

**`scrollParents(el)`** đi lên từ nút mở, giữ các tổ tiên có `overflow` là `auto`, `scroll` hay `overlay`, dừng trước `documentElement`. Cuộn trang không nằm trong danh sách vì phần tử ở cấp trang không cắt nút mở; nếu muốn đóng cả khi nút ra khỏi màn hình, thêm khung của cửa sổ vào `parents`.

**`hideOnScroll(anchor, onHide, options)`** nghe `scroll` (passive) trên từng khung tổ tiên, gom mọi sự kiện trong một khung hình về một lần `requestAnimationFrame`, đo rồi gọi `onHide` đúng một lần và tự gỡ. Hàm trả về `stop` để nơi gọi gỡ khi popover đóng vì lý do khác.

## Tại sao không làm cách khác?

**Định vị lại popover theo nút thay vì đóng.** Cách tốt nhất khi làm được: popover đi theo nút như được neo. CSS Anchor Positioning làm việc này mà không cần JS ở trình duyệt hỗ trợ, và có `position-visibility: anchors-visible` để ẩn khi nút khuất. Đóng khi cuộn là phương án cho popover không theo được, hoặc khi thiết kế muốn menu biến mất khi người dùng chuyển sự chú ý.

**IntersectionObserver trên nút mở.** Đặt `root` là khung cuộn gần nhất và `threshold` 0 (cho "khuất hẳn") hoặc 1 (cho "bị cắt"). Không cần nghe `scroll` và không đọc layout trên luồng chính. Nhưng một observer chỉ có một `root`; với khung lồng nhau, `root: null` (viewport) tính cả việc cắt bởi mọi tổ tiên có `overflow`, theo tôi biết đó là hành vi mặc định của IntersectionObserver. Đây là lựa chọn đáng cân nhắc nếu không cần chính sách dung sai tuỳ chỉnh.

**Đóng ở bất kỳ lần cuộn nào.** Đơn giản và nhiều menu hệ điều hành làm vậy. Nhưng cuộn một pixel do bàn di chuột rung cũng đóng menu; dựa vào hình học thì menu sống sót qua những cú cuộn nhỏ.

## Edge case và cạm bẫy

- **Cuộn ngang và `position: sticky`.** Nút trong cột dính (sticky) không di chuyển khi cuộn, nên phần thấy không đổi và popover không đóng, đúng mong muốn.
- **Transform.** `getBoundingClientRect()` đã tính transform, nên nút trong khung bị scale vẫn đo đúng.
- **Cuộn bên trong popover.** Sự kiện `scroll` không nổi bọt, nên cuộn danh sách dài bên trong popover không bắn `scroll` trên khung tổ tiên của nút mở và không đóng popover. Ngược lại, nếu popover được render bên trong khung cuộn đó, cuộn khung sẽ kéo cả popover theo, và lúc đó có lẽ không cần đóng.
- **Gỡ khi unmount.** Quên gọi `stop` thì listener sống tiếp trên khung cuộn, đo một phần tử đã rời DOM (rect toàn số 0) và gọi `onHide` cho component đã gỡ.
- **`overflow: clip`.** Không tạo khung cuộn nhưng vẫn cắt; `scrollParents` bỏ qua nó. Nếu cần, mở rộng regex thành `clip|hidden` và coi đó là khung cắt không nghe cuộn.

## Dùng trong dự án

```tsx
import { useEffect, useRef, useState } from 'react';
import { hideOnScroll } from './lib/layerScrollHide';

export function RowMenu({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || !anchor.current) return;
    return hideOnScroll(anchor.current, () => setOpen(false), { policy: 'clipped' });
  }, [open]);

  return (
    <>
      <button ref={anchor} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label} ⋯
      </button>
      {open && <Portal><Menu anchor={anchor.current!} onClose={() => setOpen(false)} /></Portal>}
    </>
  );
}
```

`Portal` và `Menu` là thành phần của dự án; điều duy nhất cần là `hideOnScroll` nhận nút mở, không nhận popover.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { intersect, legacyBorder, legacyOut, shouldHide, type Rect } from './layerScrollHide';

const list: Rect = { top: 0, left: 0, bottom: 200, right: 200 };
const at = (top: number, h = 32): Rect => ({ top, bottom: top + h, left: 8, right: 192 });

describe('layerScrollHide', () => {
  it('popover portal ra bên phải: luật gốc coi là đã ra ngoài dù nút ở giữa khung', () => {
    const anchor = at(80);
    const pop: Rect = { top: 80, bottom: 200, left: 212, right: 352 };
    expect(legacyOut(pop, list)).toBe(true);
    expect(legacyBorder(pop, list)).toBe(true);
    expect(shouldHide(anchor, [list])).toBe(false);
  });

  it('popover cao hơn danh sách: luật chạm mép đóng ngay', () => {
    const pop: Rect = { top: -30, bottom: 220, left: 24, right: 176 };
    expect(legacyBorder(pop, list)).toBe(true);
    expect(legacyOut(pop, list)).toBe(false);
  });

  it('khuất hẳn và bị cắt là hai mức khác nhau', () => {
    expect(shouldHide(at(180), [list], { policy: 'out' })).toBe(false);
    expect(shouldHide(at(180), [list], { policy: 'clipped' })).toBe(true);
    expect(shouldHide(at(200), [list], { policy: 'out' })).toBe(true);
  });

  it('dung sai 2px không đóng khi viền bị cắt một chút', () => {
    expect(shouldHide(at(-1), [list], { policy: 'clipped' })).toBe(false);
    expect(shouldHide(at(-3), [list], { policy: 'clipped' })).toBe(true);
  });

  it('khung lồng nhau: khung ngoài cắt tiếp phần khung trong để lộ', () => {
    const outer: Rect = { top: 100, left: 0, bottom: 300, right: 200 };
    expect(shouldHide(at(40), [list])).toBe(false);
    expect(shouldHide(at(40), [list, outer])).toBe(true);
    expect(intersect([at(40), list, outer])).toBeNull();
  });
});
```
:::

## So với thư viện và chuẩn web

- **CSS Anchor Positioning** (`anchor-name`, `position-anchor`, `position-visibility: anchors-visible`) neo popover vào nút và ẩn nó khi nút khuất, không cần JS, ở trình duyệt đã hỗ trợ.
- **Floating UI** có middleware `hide()` trả về `referenceHidden` (nút mở bị cắt bởi khung cuộn) và `escaped` (popover đã thoát khỏi khung), tức là tách đúng hai câu hỏi mà bản gốc gộp làm một; `autoUpdate` nghe cuộn trên mọi tổ tiên.
- **IntersectionObserver** với `root: null` tính phần thấy sau khi bị mọi khung tổ tiên cắt, là cách không đọc layout trên luồng chính.
- **Popover API** (`popover="auto"`) tự đóng khi bấm ra ngoài hay nhấn Esc, nhưng không đóng khi cuộn; phần này vẫn phải tự làm.
- Trong series: [Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip), [Dropdown thoát khỏi khung cuộn bằng một div giữ chỗ](/blogs/facebook-selector-escape-scroll-layer), [định vị popover, tooltip nhóm và hovercard](/blogs/facebook-popover-tooltip).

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
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- **#311 Đóng popover khi khung cuộn trôi đi** (bài này)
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




