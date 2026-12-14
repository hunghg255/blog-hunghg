---
title: 'Học từ Facebook #146: Popover nằm cuối trang nhưng Tab vẫn đi như nằm cạnh nút mở'
description: 'Popover thường được render qua portal ở cuối body để thoát overflow và z-index. Cái giá là thứ tự Tab: người dùng bàn phím nhấn Tab từ nút mở thì nhảy sang nút kế tiếp của trang, còn popover phải đợi tới cuối trang mới tới. ContextualLayerInlineTabOrder của Facebook tắt Tab của mọi phần tử trong layer, gắn aria-owns lên nút mở, rồi tự chuyển focus ở bốn mép. Bài này đọc cơ chế đó, dựng lại thành một hàm gắn và gỡ, và chỉ cách chỉ can thiệp khi thứ tự ảo khác thứ tự của trình duyệt.'
date: '2026-12-14T01:00'
series: facebook
seriesOrder: 146
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-popover-inline-tab-order.png
tags: ['facebook', 'accessibility', 'keyboard', 'focus', 'popover']
---

Popover, menu thả xuống hay hộp gợi ý thường không được render ngay cạnh nút mở. Chúng đi qua **portal** tới cuối `<body>`, để không bị `overflow: hidden` của khung cha cắt mất và không phải đánh nhau với `z-index`. Về hình ảnh thì ổn: định vị tuyệt đối theo toạ độ của nút mở, người dùng chuột không thấy khác biệt.

Người dùng bàn phím thì thấy. Thứ tự Tab đi theo DOM. Nhấn Enter mở menu, nhấn Tab, focus nhảy sang nút **kế tiếp của trang**, không vào menu. Muốn vào menu phải Tab qua hết phần còn lại của trang. Với một dialog thật sự (role `dialog`) thì cách quen thuộc là bẫy focus (xem [#8](/blogs/facebook-focus-trap)). Nhưng có những layer không phải dialog: một vùng (role `region`) chứa vài nút, người dùng vẫn được phép Tab ra ngoài.

Facebook có một module riêng cho trường hợp này, `ContextualLayerInlineTabOrder` (trong `276.js`), được `ContextualDialog` tải lười khi `dialogRole` là `"region"`. Bài này đọc nó và viết lại.

> [!TIP]
> **Tóm tắt**
> - **Tắt Tab trong layer**: mọi phần tử focus được trong layer nhận `tabindex="-1"`, giá trị cũ được nhớ để trả lại. Trình duyệt không còn tự Tab vào layer ở cuối trang.
> - **aria-owns**: id của layer được thêm vào `aria-owns` của nút mở, để công cụ đọc màn hình coi layer là con của nút mở trong cây trợ năng.
> - **Tự chuyển focus ở các mép**: Tab từ nút mở vào phần tử đầu của layer; Tab ở phần tử cuối của layer ra phần tử kế tiếp; Shift+Tab theo chiều ngược lại. Bản gốc dựng layer như thể nằm **ngay trước** nút mở.
> - **Viết lại**: tính một thứ tự Tab ảo (trang với layer chèn vào sau hoặc trước nút mở), và chỉ chặn phím khi bước ảo khác bước của trình duyệt.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/inline-tab-order" title="Demo inline-tab-order" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/inline-tab-order" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/inlineTabOrder.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/inlineTabOrder.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### Ai dùng module này

`ContextualDialog` là lớp popover cũ của Facebook (định vị theo một phần tử gốc, xem [#12](/blogs/facebook-popover-tooltip) và [#75](/blogs/facebook-popover-auto-flip)). Nó nhận một tuỳ chọn vai trò:

- vai trò `dialog`: gắn quan hệ popup qua tiện ích ARIA của họ (kiểu `aria-haspopup`, `aria-controls`), focus được quản lý như hộp thoại.
- vai trò `region`: tải lười `ContextualLayerInlineTabOrder` và gắn nó vào layer.

Tức là "inline tab order" là lựa chọn cho layer **không chặn** người dùng, chỉ cần thứ tự Tab hợp lý.

### Lúc layer hiện

Module làm ba việc:

1. Tìm mọi phần tử focus được trong layer, lưu `tabindex` cũ của từng cái vào một `Map`, rồi đặt `tabindex = -1`. Nếu layer không có phần tử nào focus được, chính phần tử gốc của layer nhận `tabindex = 0` để vẫn có chỗ cho focus đậu.
2. Thêm id của layer vào thuộc tính `aria-owns` của nút mở (giữ các id đang có).
3. Đăng ký nghe phím trên nút mở và trên layer.

Lúc layer ẩn, mọi thứ đảo ngược: trả `tabindex` cũ, bỏ id khỏi `aria-owns`, gỡ listener.

### Bốn mép

Bản gốc coi layer như nằm **ngay trước** nút mở trong thứ tự Tab. Bốn tình huống:

- **Tab trên nút mở** (không Shift): khi layer là phần tử đầu trong danh sách `aria-owns`, module chuyển focus vào phần tử đầu tiên của layer. Module nghe sự kiện `keyup` cho trường hợp này.
- **Shift+Tab trên nút mở**: khi layer là phần tử cuối trong `aria-owns`, focus vào phần tử cuối của layer (nghe `keydown`).
- **Tab ở phần tử cuối của layer**: focus quay về nút mở. Để `keyup` của chính phím Tab đó không bị nút mở bắt lại và đẩy focus vào layer lần nữa, module bật một cờ "tạm bỏ qua focus" trước khi chuyển.
- **Shift+Tab ở phần tử đầu của layer**: tìm phần tử focus được đứng ngay trước nút mở bằng một hàm duyệt DOM (`previousFilteredNode`) rồi focus vào đó.

Ngoài ra module nghe `click` và `keydown` ở cấp document để bật lại hoặc tắt lại Tab của layer theo việc focus đang ở đâu.

## Bên trong: vì sao phải tắt Tab chứ không chỉ chặn phím

Cách ngây thơ là để nguyên layer, chỉ bắt Tab trên nút mở rồi `focus()` vào layer. Có hai lỗ:

- Từ phần tử cuối của trang, nhấn Tab, trình duyệt **vẫn** đưa focus vào layer, vì theo DOM nó nằm cuối. Người dùng gặp lại menu lần thứ hai ở một chỗ vô lý.
- Click chuột vào giữa trang rồi Tab: trình duyệt tính bước kế tiếp theo DOM, có thể là layer nếu click ở gần cuối.

Đặt `tabindex = -1` cho mọi phần tử trong layer làm chúng **biến mất khỏi thứ tự Tab mặc định**. Từ đó mọi đường vào layer chỉ còn là đường ta tự mở. `tabindex = -1` vẫn cho gọi `.focus()` bằng mã, nên việc chuyển focus thủ công vẫn chạy.

## Bên trong: aria-owns làm gì

Công cụ đọc màn hình duyệt cây trợ năng, cây này mặc định đi theo DOM. `aria-owns` trên nút mở nói: "phần tử có id này là con của tôi, dù trong DOM nó ở chỗ khác". Hiệu ứng là khi người dùng đọc tuần tự (không dùng Tab), nội dung layer được đọc ngay sau nút mở, đúng như những gì người nhìn thấy.

`aria-owns` nhận **danh sách** id cách nhau bởi khoảng trắng. Bản gốc dựa vào vị trí của layer trong danh sách đó (đầu hay cuối) để quyết định có xử lý mép hay không, vì một nút có thể sở hữu nhiều layer. Vì vậy thêm và bớt id phải giữ nguyên các id khác.

## Viết lại

::: spoiler `src/lib/inlineTabOrder.ts`: thứ tự Tab ảo, tắt Tab có nhớ, chỉ can thiệp khi cần

```ts
/**
 * Cho một popover gắn ở cuối <body> (portal) đứng "trong dòng" thứ tự Tab,
 * ngay sau (hoặc ngay trước) nút mở nó.
 * Ý tưởng từ ContextualLayerInlineTabOrder của Facebook: tắt Tab của các phần tử
 * trong layer (tabindex=-1, nhớ giá trị cũ), gắn aria-owns lên nút mở, rồi tự
 * chuyển focus ở các mép. Đây là bản viết lại, không phải mã của Meta.
 */

export type Placement = 'after' | 'before';

/**
 * Thứ tự Tab "ảo": chèn danh sách phần tử của layer vào ngay sau
 * (hoặc ngay trước) nút mở trong thứ tự Tab của trang.
 * Generic để kiểm thử được bằng chuỗi thay cho phần tử DOM.
 */
export function virtualTabOrder<T>(page: readonly T[], trigger: T, layer: readonly T[], placement: Placement = 'after'): T[] {
  const i = page.indexOf(trigger);
  if (i === -1 || layer.length === 0) return page.slice();
  const at = placement === 'after' ? i + 1 : i;
  return [...page.slice(0, at), ...layer, ...page.slice(at)];
}

/** Phần tử kế tiếp (hoặc trước đó với Shift) trong thứ tự ảo; null nếu ra khỏi mép trang. */
export function nextInOrder<T>(order: readonly T[], current: T, shift: boolean): T | null {
  const i = order.indexOf(current);
  if (i === -1) return null;
  const j = shift ? i - 1 : i + 1;
  return j >= 0 && j < order.length ? order[j] : null;
}

/** Giá trị aria-owns mới sau khi thêm/bớt một id; giữ các id khác. */
export function updateOwns(current: string | null, id: string, add: boolean): string {
  const ids = (current ?? '').split(/\s+/).filter(Boolean);
  const without = ids.filter((x) => x !== id);
  return (add ? [...without, id] : without).join(' ');
}

const TABBABLE =
  'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

const MUTED = 'data-inline-tab-muted';

function isVisible(el: Element): boolean {
  return (el as HTMLElement).getClientRects().length > 0;
}

/** Các phần tử Tab tới được trong root, theo thứ tự DOM (bỏ qua tabindex dương cho đơn giản). */
export function findTabbables(root: ParentNode, opts: { includeMuted?: boolean } = {}): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    if (!isVisible(el)) return false;
    if (el.hasAttribute(MUTED)) return !!opts.includeMuted;
    return el.tabIndex >= 0;
  });
}

function mute(el: HTMLElement) {
  if (el.hasAttribute(MUTED)) return;
  el.setAttribute(MUTED, el.getAttribute('tabindex') ?? '');
  el.setAttribute('tabindex', '-1');
}

function unmute(el: HTMLElement) {
  const old = el.getAttribute(MUTED);
  if (old === null) return;
  if (old === '') el.removeAttribute('tabindex');
  else el.setAttribute('tabindex', old);
  el.removeAttribute(MUTED);
}

let idSeq = 0;

export interface InlineTabOrderOptions {
  trigger: HTMLElement;
  layer: HTMLElement;
  placement?: Placement;
  /** Gốc để tìm thứ tự Tab của trang, mặc định là document. */
  scope?: ParentNode;
  onMove?: (from: Element | null, to: HTMLElement) => void;
}

/**
 * Gọi khi layer vừa hiện. Trả về hàm dọn dẹp (gọi khi layer ẩn).
 * Trong lúc layer mở, phần tử của nó bị tắt Tab để trình duyệt không bao giờ
 * tự Tab vào chúng ở cuối trang; mọi bước Tab đi qua layer do ta tự xử lý.
 */
export function attachInlineTabOrder(opts: InlineTabOrderOptions): () => void {
  const { trigger, layer, placement = 'after', onMove } = opts;
  const scope = opts.scope ?? document;
  if (!layer.id) layer.id = `inline-layer-${++idSeq}`;
  const layerItems = () => {
    const items = findTabbables(layer, { includeMuted: true });
    // Layer không có gì để focus thì cho chính nó nhận focus, như bản gốc.
    if (items.length === 0) {
      if (!layer.hasAttribute('tabindex')) layer.setAttribute('tabindex', '-1');
      return [layer];
    }
    return items;
  };

  findTabbables(layer).forEach(mute);
  trigger.setAttribute('aria-owns', updateOwns(trigger.getAttribute('aria-owns'), layer.id, true));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const active = document.activeElement as HTMLElement | null;
    if (!active) return;
    // Nội dung layer có thể vừa render thêm: tắt Tab cho phần tử mới.
    findTabbables(layer).forEach(mute);
    const items = layerItems();
    const page = findTabbables(scope).filter((el) => !layer.contains(el));
    const order = virtualTabOrder<HTMLElement>(page, trigger, items, placement);
    const inLayer = layer.contains(active);
    // Chỉ can thiệp khi bước Tab ảo khác bước Tab mặc định của trình duyệt.
    const browserNext = inLayer ? undefined : nextInOrder(page, active, e.shiftKey);
    const target = nextInOrder(order, active, e.shiftKey);
    if (!inLayer && target === browserNext) return;
    // Ra khỏi mép trang: để trình duyệt đưa focus ra ngoài như thường.
    if (target === null) return;
    e.preventDefault();
    target.focus();
    onMove?.(active, target);
  };

  document.addEventListener('keydown', onKeyDown, true);

  return () => {
    document.removeEventListener('keydown', onKeyDown, true);
    findTabbables(layer, { includeMuted: true }).forEach(unmute);
    trigger.setAttribute('aria-owns', updateOwns(trigger.getAttribute('aria-owns'), layer.id, false));
    if (trigger.getAttribute('aria-owns') === '') trigger.removeAttribute('aria-owns');
  };
}
```

:::

## Đi qua code

- **`virtualTabOrder`** nhận danh sách phần tử Tab tới được của trang (đã bỏ layer), nút mở và danh sách phần tử của layer, trả về thứ tự mới với layer chèn ngay sau (`after`) hoặc ngay trước (`before`) nút mở. Hàm generic nên kiểm thử được bằng chuỗi.
- **`nextInOrder`** trả phần tử kế tiếp hoặc trước đó, `null` khi ra khỏi mép.
- **`updateOwns`** thêm hoặc bớt một id trong `aria-owns` mà không đụng các id khác.
- **`mute` / `unmute`** lưu `tabindex` cũ vào thuộc tính `data-inline-tab-muted` (chuỗi rỗng nghĩa là trước đó không có thuộc tính) rồi đặt `-1`; khi gỡ thì trả đúng giá trị cũ. Lưu trên phần tử thay vì trong `Map` giúp phần tử bị render lại vẫn không bị gỡ nhầm.
- **`attachInlineTabOrder`** chỉ có một listener `keydown` ở pha capture trên document. Mỗi lần Tab:
  1. tắt Tab cho phần tử mới vừa render vào layer;
  2. tính thứ tự trang và thứ tự ảo;
  3. nếu focus đang ở ngoài layer và bước ảo **trùng** bước mặc định của trình duyệt thì không làm gì;
  4. nếu bước ảo là `null` (ra khỏi trang) thì cũng để trình duyệt tự đưa focus ra thanh địa chỉ;
  5. còn lại thì `preventDefault()` và `focus()` vào đích.

Điểm 3 là khác biệt chính so với bản gốc. Thay vì liệt kê bốn mép, ta so hai thứ tự: chỉ những bước dính tới layer mới khác, và chỉ những bước đó mới bị chặn. Ta cũng không cần cờ "tạm bỏ qua focus", vì không nghe `keyup`.

## Tại sao không làm cách khác?

- **Render layer ngay sau nút mở trong DOM.** Thứ tự Tab tự đúng, không cần gì thêm. Nhưng layer lại nằm trong khung cha, chịu `overflow` và stacking context của nó. Nếu dùng được thì đây là cách tốt nhất; module này chỉ cần khi buộc phải dùng portal.
- **Popover API (`popover` attribute).** Phần tử popover vào **top layer** nên không cần portal để thoát `overflow`. Đặc tả HTML còn quy định thứ tự focus: khi popover được mở bằng một nút có `popovertarget`, Tab từ nút đó đi vào popover. Nếu trình duyệt mục tiêu đủ mới, đây là lời giải không cần JavaScript. Thư viện vẫn cần cách thủ công cho layer không dùng Popover API.
- **Bẫy focus.** Hợp với dialog modal. Với một vùng không chặn, bẫy focus làm người dùng không Tab ra được, phải nhấn Esc, tức là đổi hành vi.
- **`inert` cho phần còn lại của trang.** Cũng là cách cho modal, không hợp ở đây.

## Edge case và cạm bẫy

- **tabindex dương.** Bản viết lại bỏ qua `tabindex > 0` cho đơn giản (sắp theo DOM). Trang dùng `tabindex` dương vốn đã khó đoán; nếu có thì phải sắp như trình duyệt: các giá trị dương tăng dần trước, rồi tới `0` theo DOM.
- **Phần tử ẩn.** `findTabbables` lọc theo `getClientRects().length > 0`. Phần tử `visibility: hidden` vẫn có hình chữ nhật nên lọt qua; nếu layer dùng kiểu ẩn đó thì cần lọc thêm theo `getComputedStyle`.
- **Shadow DOM và iframe.** `querySelectorAll` không xuyên qua shadow root. Iframe là một điểm dừng Tab, phần tử bên trong iframe không thấy được từ trang ngoài.
- **Nội dung layer đổi trong lúc mở.** Danh sách gợi ý render thêm dòng mới: phần tử mới có `tabindex` mặc định và trình duyệt sẽ Tab tới nó ở cuối trang. Bản viết lại tắt Tab lại ở mỗi lần nhấn Tab; bản gốc làm tương tự qua listener cấp document.
- **Gỡ thiếu.** Quên gọi hàm dọn dẹp thì phần tử của layer giữ `tabindex = -1` mãi. Trong React, gọi trong cleanup của effect gắn với trạng thái mở.
- **Layer không có gì để focus.** Lúc đó chính layer phải nhận focus, không thì bước Tab qua nó không có đích. Bản gốc đặt `tabindex = 0`; bản viết lại đặt `-1` vì đã tự chuyển focus vào nó.

## Dùng trong dự án

```tsx
function Menu({ open, triggerRef }: { open: boolean; triggerRef: React.RefObject<HTMLButtonElement> }) {
  const layerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !triggerRef.current || !layerRef.current) return;
    return attachInlineTabOrder({ trigger: triggerRef.current, layer: layerRef.current, placement: 'after' });
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div ref={layerRef} role='region' aria-label='Tuỳ chọn' className='menu'>
      <button>Sửa</button>
      <button>Xoá</button>
    </div>,
    document.body,
  );
}
```

Chọn `after` cho menu thả xuống (người dùng mong vào menu ngay sau nút). `before` là cách bản gốc làm, hợp khi layer hiện ở phía trên nút.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { nextInOrder, updateOwns, virtualTabOrder } from './inlineTabOrder';

test('chèn layer sau hoặc trước nút mở', () => {
  const page = ['a', 'trigger', 'b', 'c'];
  expect(virtualTabOrder(page, 'trigger', ['x', 'y'])).toEqual(['a', 'trigger', 'x', 'y', 'b', 'c']);
  expect(virtualTabOrder(page, 'trigger', ['x', 'y'], 'before')).toEqual(['a', 'x', 'y', 'trigger', 'b', 'c']);
});

test('bước ra khỏi layer đi tới phần tử sau nút mở', () => {
  const order = virtualTabOrder(['a', 'trigger', 'b'], 'trigger', ['x', 'y']);
  expect(nextInOrder(order, 'y', false)).toBe('b');
  expect(nextInOrder(order, 'x', true)).toBe('trigger');
  expect(nextInOrder(order, 'b', false)).toBeNull();
});

test('aria-owns giữ id khác', () => {
  expect(updateOwns('menu1 hint', 'layer', true)).toBe('menu1 hint layer');
  expect(updateOwns('menu1 layer hint', 'layer', false)).toBe('menu1 hint');
});
```

:::

Phần DOM (`attachInlineTabOrder`) nên kiểm thử trong trình duyệt thật (Playwright), vì jsdom không tính `getClientRects` và không mô phỏng bước Tab mặc định.

## So với thư viện và chuẩn web

- **Popover API** của HTML giải quyết vấn đề top layer, và đặc tả có quy định thứ tự focus cho popover mở bằng `popovertarget`. Kiểm tra trình duyệt mục tiêu trước khi bỏ JavaScript.
- **React Aria, Radix UI** quản lý focus cho popover và menu, thường theo hướng chuyển focus vào layer khi mở và trả về nút khi đóng, kèm phím mũi tên bên trong menu.
- **`aria-owns`** có hỗ trợ khác nhau giữa các tổ hợp trình duyệt và công cụ đọc màn hình; nên thử với công cụ thật thay vì chỉ tin đặc tả.
- Trong series: [#8](/blogs/facebook-focus-trap) (bẫy focus cho dialog), [#54](/blogs/facebook-focus-table-grid) (lưới phím mũi tên), [#75](/blogs/facebook-popover-auto-flip) (popover tự lật).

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

- **#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở** (bài này)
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




