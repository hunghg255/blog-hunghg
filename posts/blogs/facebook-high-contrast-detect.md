---
title: 'Học từ Facebook #140: Phát hiện chế độ tương phản cao bằng một ô viền hai màu'
description: 'Module HighContrastMode của Facebook tạo một div ẩn có viền trên đỏ, viền phải xanh và một ảnh nền, rồi đọc lại style đã tính: hai màu viền bằng nhau và ảnh nền mất thì trang đang ở chế độ tương phản cao, và thẻ html được thêm lớp highContrast để CSS chèn ký tự thay cho ảnh. Phép đo chỉ chạy một lần lúc tải. Bài này đi qua mẹo đó, giới hạn của nó trên Chromium, và viết lại bằng media query forced-colors có đường lùi.'
date: '2026-12-14T00:00'
series: facebook
seriesOrder: 140
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-high-contrast-detect.png
tags: ['facebook', 'accessibility', 'css', 'forced-colors', 'browser']
---

Người dùng Windows có thể bật **High Contrast** (Windows 11 gọi là **Contrast themes**): mọi trang web bị ép về vài màu hệ thống, thường là chữ trắng trên nền đen hoặc ngược lại. Người nhìn kém dùng chế độ này hằng ngày. Với trang dùng nhiều ảnh nền làm biểu tượng, đây là chỗ dễ vỡ: ở IE và Edge cũ, ảnh nền bị bỏ hẳn, nút "Đóng" vẽ bằng ảnh nền thành một ô trống không có gì để bấm.

Muốn sửa thì trước hết phải biết trang đang ở chế độ đó. Hồi Facebook viết module này, chưa có cách chuẩn nào để hỏi. Module `HighContrastMode` (`283.js`) dùng một phép đo nhỏ.

> [!TIP]
> **Tóm tắt**
> - **Phép đo**: tạo một `div` ở `top: -999px`, đặt `border-color: red green !important` và một `background-image` là ảnh 1×1, rồi đọc `border-top-color`, `border-right-color`, `background-image` đã tính.
> - **Kết luận**: hai màu viền **bằng nhau** và ảnh nền là `none` (hoặc `url(invalid-url:)`) thì đang tương phản cao. Thêm lớp `highContrast` vào `<html>`, ghi log nếu đã đăng nhập.
> - **Chỉ chạy một lần**: xong là tự thay `init` bằng hàm rỗng. Bật tương phản cao khi trang đang mở thì phải tải lại.
> - **CSS**: dưới `.highContrast`, biểu tượng trong sprite được vẽ lại bằng **`content: url(sprite.png)`** trong `::before`, kèm margin âm và `overflow: hidden` ở phần tử cha. Ảnh nội dung không bị bỏ như ảnh nền. Vài chỗ dùng ký tự `✓`, `▼`.
> - **Giới hạn**: theo đặc tả CSS Color Adjustment, Chromium chỉ ép `background-image` về `none` khi giá trị không phải `url()`. Ảnh url vẫn giữ, nên phép đo có thể trả sai trên Edge và Chrome hiện nay.
> - **Viết lại**: `createForcedColorsWatcher` hỏi `(forced-colors: active)`, rồi `(-ms-high-contrast: active)`, cuối cùng mới tới phép đo, và nghe sự kiện `change`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/high-contrast" title="Demo high-contrast" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/high-contrast" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/highContrast.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/highContrast.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

`HighContrastMode` chỉ có một hàm `init(options)`, nhận `spacerImage` là đường dẫn tới một ảnh trong suốt 1×1. Các bước:

1. **Bỏ qua vài nơi.** Đường dẫn bắt đầu bằng `/intern/` (công cụ nội bộ) thì thôi. Trang đang nằm trong iframe (`window.top !== window.self`) cũng thôi, vì trang cha đã đo rồi.
2. **Tạo phần tử thử**, gắn vào `body`, rồi đặt style:

```css
border: 1px solid !important;
border-color: red green !important;
position: fixed;
height: 5px;
top: -999px;
background-image: url(<spacerImage>) !important;
```

3. **Đọc lại** ba giá trị qua module `Style` (bọc `getComputedStyle`): `background-image`, `border-top-color`, `border-right-color`.
4. **Kết luận**: `top == right && bg && (bg == "none" || bg == "url(invalid-url:)")`.
5. Nếu đúng: `CSS.conditionClass(document.documentElement, "highContrast", true)`, và nếu người dùng đã đăng nhập thì `AccessibilityLogger.logHCM()` ghi lại để đội ngũ biết bao nhiêu người dùng chế độ này.
6. Gỡ phần tử thử, rồi gán `init = emptyFunction`.

Phần CSS đi kèm nằm rải trong các file CSS của từng thành phần. Trong các file CSS có trong bộ mã, tôi đếm được khoảng một trăm quy tắc bắt đầu bằng `.highContrast`, và chúng theo một khuôn rất đều. Một cặp quy tắc tiêu biểu (tên lớp đã rút gọn):

```css
.highContrast ._icon { overflow: hidden; position: relative; }
.highContrast ._icon:before {
  content: url(/rsrc.php/.../sprite.png);
  margin: -160px 0 0 -59px;
  position: absolute;
}
```

Biểu tượng bình thường là một mảnh của sprite, hiện ra bằng `background-image` cộng `background-position`. Ở chế độ tương phản cao, ảnh nền mất. Nên Facebook vẽ lại đúng sprite đó, nhưng là **ảnh nội dung** do `content: url(...)` sinh ra trong `::before`. Margin âm dời cả tấm sprite để mảnh cần thiết nằm đúng ô, `overflow: hidden` cắt phần thừa, y như `background-position` nhưng làm bằng layout. Ảnh nội dung được coi là nội dung chứ không phải trang trí, và cả khuôn CSS này dựa vào việc trình duyệt không bỏ nó.

Chỉ hai quy tắc dùng ký tự thay vì ảnh: một ô tick trong menu (`content: '\2713'`) và nút chọn kiểu menu thả xuống (`.uiSelectorButton::after { content: '\0020 \25BC' }`, một khoảng trắng và tam giác chỉ xuống). Còn một quy tắc đáng chú ý khác: mục đang chọn trong danh sách gợi ý được đánh dấu bằng `border-right-width: 10px`, vì màu nền tô đậm mục đang chọn cũng bị ép mất, còn viền thì vẫn hiện bằng màu hệ thống.

## Bên trong: vì sao viền hai màu

Chế độ tương phản cao không chỉ đổi màu nền. Trình duyệt **ghi đè** mọi màu do trang đặt: màu chữ, màu nền, màu viền, màu outline đều thành vài màu hệ thống như `CanvasText`, `Canvas`, `ButtonText`. Kể cả `!important` của trang cũng thua.

Vì vậy một phần tử có viền trên **đỏ** và viền phải **xanh** là một câu hỏi rất gọn: nếu đọc lại vẫn thấy hai màu khác nhau, trang được tự do tô màu; nếu đọc lại thấy cùng một màu, có ai đó đã ép. Hai màu viền khác nhau đủ để loại trường hợp "trang tự đặt viền trùng màu", điều mà một màu đơn không làm được.

Kiểm tra thêm ảnh nền là để chắc hơn. Ở IE và Edge cũ, chế độ này bỏ ảnh nền (để chữ không nằm trên ảnh rối mắt), nên `background-image` đọc ra `none`. Giá trị `url(invalid-url:)` được chấp nhận như `none`; nhiều khả năng đó là cách một trình duyệt nào đó báo ảnh đã bị chặn.

`!important` trên cả viền lẫn ảnh nền là để style của trang (ví dụ một reset `div { border: 0 !important }`) không lấn phép đo. `position: fixed; top: -999px` đưa phần tử ra ngoài màn hình mà vẫn được tính style, khác với `display: none`.

## Bên trong: những chỗ phép đo hụt

**Chỉ đo một lần.** `init` tự thay mình bằng `emptyFunction` ngay sau lần đầu. Người dùng bật tương phản cao trong lúc đang lướt bảng tin thì trang không biết, lớp `highContrast` không xuất hiện, các ô tick vẫn trống cho tới khi tải lại. Ngược lại, tắt chế độ đi thì lớp vẫn còn, vì module chỉ thêm, không bao giờ gỡ.

**Chromium không bỏ ảnh url.** Edge chuyển sang Chromium từ năm 2020, và chế độ tương phản cao trên Chromium đi theo đặc tả CSS Color Adjustment (`forced-colors`). Đặc tả ghi rằng `background-image` chỉ bị ép về `none` với giá trị **không phải** url, tức là gradient. Ảnh url, như ảnh 1×1 của phép đo, vẫn được giữ. Hai màu viền vẫn bằng nhau, nhưng vế ảnh nền thì sai, nên kết luận là "không". Cách đo này đúng với trình duyệt của thời nó, không còn đúng với trình duyệt bây giờ.

**Cần `body`.** Gọi `init` khi `body` chưa có thì `appendContent` thất bại. Bản gốc trông vào việc được gọi đủ muộn.

## Viết lại

::: spoiler `src/lib/highContrast.ts`: media query forced-colors, media query cũ của IE, phép đo làm đường lùi, theo dõi thay đổi

```ts
/**
 * Phát hiện chế độ tương phản cao (Windows High Contrast, nay gọi là
 * "forced colors") để thay ảnh nền bằng chữ hoặc viền.
 *
 * Viết lại từ ý tưởng của HighContrastMode trong code Facebook. Bản gốc đo
 * bằng một phần tử thử: đặt viền trên đỏ, viền phải xanh và một ảnh nền, rồi
 * đọc lại style đã tính. Ở chế độ tương phản cao của IE và Edge cũ, mọi màu
 * viền bị ép về một màu hệ thống và ảnh nền bị bỏ, nên hai màu viền bằng nhau
 * và ảnh nền thành "none". Chromium thì theo đặc tả CSS Color Adjustment: chỉ
 * ép background-image về none khi giá trị không phải url(), nên phép đo này
 * có thể trả sai ở đó. Ngày nay dùng media query `(forced-colors: active)`.
 */

export interface ProbeStyles {
  borderTopColor: string;
  borderRightColor: string;
  backgroundImage: string;
}

/**
 * Quy tắc của bản gốc: hai màu viền bằng nhau VÀ ảnh nền đã bị bỏ.
 * Bản gốc chấp nhận cả giá trị "url(invalid-url:)" như "none".
 */
export function probeLooksForced(s: ProbeStyles): boolean {
  const imageGone = s.backgroundImage === 'none' || s.backgroundImage === 'url(invalid-url:)';
  return s.borderTopColor === s.borderRightColor && !!s.backgroundImage && imageGone;
}

/** Ảnh 1×1 trong suốt, để phần tử thử có ảnh nền thật mà không tải gì. */
export const SPACER_GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** Chạy phép đo trên DOM thật. Trả null khi chưa có body (chạy quá sớm hoặc ở server). */
export function runForcedColorsProbe(doc: Document = document): boolean | null {
  const body = doc.body;
  if (!body || !doc.defaultView) return null;
  const el = doc.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = [
    'border: 1px solid !important',
    'border-color: red green !important',
    'position: fixed',
    'top: -999px',
    'height: 5px',
    `background-image: url("${SPACER_GIF}") !important`,
  ].join(';');
  body.appendChild(el);
  const cs = doc.defaultView.getComputedStyle(el);
  const result = probeLooksForced({
    borderTopColor: cs.borderTopColor,
    borderRightColor: cs.borderRightColor,
    backgroundImage: cs.backgroundImage,
  });
  el.remove();
  return result;
}

export interface MediaLike {
  matches: boolean;
  addEventListener?: (type: 'change', cb: () => void) => void;
  removeEventListener?: (type: 'change', cb: () => void) => void;
}

export interface WatcherEnv {
  /** window.matchMedia hoặc giả lập. */
  matchMedia?: (q: string) => MediaLike;
  /** Đường lùi khi trình duyệt không hiểu media query. */
  probe?: () => boolean | null;
}

export type ForcedColorsSource = 'forced-colors' | 'ms-high-contrast' | 'probe' | 'unknown';

/**
 * Theo dõi chế độ tương phản cao và báo mỗi lần đổi.
 *
 * Bản gốc chạy một lần lúc tải trang rồi tự thay init bằng hàm rỗng: người
 * dùng bật tương phản cao khi trang đang mở thì trang không biết, phải tải
 * lại. Media query thì báo "change", nên ở đây nghe tiếp.
 */
export function createForcedColorsWatcher(env: WatcherEnv, onChange?: (active: boolean, source: ForcedColorsSource) => void) {
  const cleanups: Array<() => void> = [];
  let active = false;
  let source: ForcedColorsSource = 'unknown';

  const tryQuery = (q: string, src: ForcedColorsSource) => {
    if (!env.matchMedia) return false;
    const yes = env.matchMedia(`(${q}: active)`);
    const no = env.matchMedia(`(${q}: none)`);
    // Trình duyệt không hiểu query thì cả hai đều false.
    if (!yes.matches && !no.matches) return false;
    active = yes.matches;
    source = src;
    const cb = () => {
      const next = yes.matches;
      if (next === active) return;
      active = next;
      onChange?.(active, source);
    };
    yes.addEventListener?.('change', cb);
    cleanups.push(() => yes.removeEventListener?.('change', cb));
    return true;
  };

  if (!tryQuery('forced-colors', 'forced-colors') && !tryQuery('-ms-high-contrast', 'ms-high-contrast')) {
    const r = env.probe?.() ?? null;
    if (r != null) {
      active = r;
      source = 'probe';
    }
  }

  return {
    get active() {
      return active;
    },
    get source() {
      return source;
    },
    destroy() {
      cleanups.splice(0).forEach((f) => f());
    },
  };
}

/** Bật class trên <html>, như bản gốc dùng `.highContrast` để viết CSS thay thế. */
export function browserForcedColors(className = 'forced-colors') {
  const root = document.documentElement;
  const w = createForcedColorsWatcher(
    { matchMedia: (q) => window.matchMedia(q), probe: () => runForcedColorsProbe(document) },
    (on) => root.classList.toggle(className, on),
  );
  root.classList.toggle(className, w.active);
  return w;
}
```

:::

## Đi qua code

- **`probeLooksForced(styles)`** là quy tắc của bản gốc tách thành hàm thuần: nhận ba chuỗi style, trả `true` khi hai màu viền bằng nhau và ảnh nền là `none` hoặc `url(invalid-url:)`. Test được trong Node mà không cần DOM.
- **`runForcedColorsProbe(doc)`** dựng phần tử thử giống bản gốc, dùng ảnh 1×1 dạng data URL thay vì một file trên CDN, đọc `getComputedStyle`, gỡ phần tử. Không có `body` hoặc không có `defaultView` (chạy ở server) thì trả `null` thay vì ném lỗi.
- **`createForcedColorsWatcher(env, onChange)`** thử lần lượt:
  - `(forced-colors: active)` và `(forced-colors: none)`. Trình duyệt hiểu query thì một trong hai phải khớp; cả hai đều sai nghĩa là không hiểu, chuyển sang bước sau.
  - `(-ms-high-contrast: active)` và `(-ms-high-contrast: none)` cho IE 10, 11 và Edge cũ.
  - Phép đo DOM nếu hai query trên đều không được hiểu.
  
  Khi dùng media query, hàm nghe `change` trên `MediaQueryList` và gọi `onChange(active, source)` mỗi lần đổi. Kết quả có `source` để biết đang tin vào nguồn nào.
- **`browserForcedColors(className)`** nối các mảnh với `window` thật: bật tắt lớp trên `<html>` theo trạng thái, giống `conditionClass` của bản gốc nhưng gỡ được lớp khi người dùng tắt chế độ.

## Tại sao không làm cách khác?

**Chỉ dùng CSS, không cần JavaScript.** Đây là cách nên làm trước tiên. `@media (forced-colors: active) { ... }` đặt ngay cạnh style của thành phần, không cần lớp trên `<html>`. JavaScript chỉ cần khi logic thật sự đổi theo chế độ: vẽ canvas với màu khác, chọn bộ biểu tượng khác, hoặc ghi log như Facebook.

**Dựa vào `prefers-contrast: more`.** Query này hỏi một thứ khác: người dùng **muốn** độ tương phản cao hơn (macOS có tuỳ chọn Increase contrast), trang tự quyết làm gì. `forced-colors` thì cho biết trình duyệt **đang ép** màu, trang không được chọn. Trên Windows, bật Contrast themes thường làm cả hai cùng khớp; trên macOS thì chỉ `prefers-contrast` đổi. Hai query bổ sung cho nhau chứ không thay nhau.

**Giữ phép đo làm cách chính.** Như đã thấy, phép đo dựa vào việc ảnh nền bị bỏ, điều không còn đúng trên Chromium. Ngoài ra nó tạo một phần tử và ép trình duyệt tính style ngay lúc tải trang. Đường lùi thì được, cách chính thì không.

**Chép đúng `emptyFunction`.** Lý do hợp lý của bản gốc là tránh tạo phần tử thử nhiều lần. Media query không có chi phí đó, nên không cần tự khoá.

**Vẽ lại sprite bằng `content: url()` như Facebook.** Mẹo này rất khéo khi cả trang dựng trên sprite ảnh và không thể sửa từng biểu tượng. Với dự án mới, SVG inline với `fill: currentColor` tự đổi theo màu chữ bị ép, không cần quy tắc riêng nào.

## Edge case và cạm bẫy

- **Ảnh url vẫn còn trên Chromium.** Đừng giả định ảnh nền biến mất. Thứ biến mất là màu nền xung quanh: một biểu tượng xám trên nền trắng có thể thành biểu tượng xám trên nền đen, khó nhìn. Trong `@media (forced-colors: active)`, gỡ ảnh nền và dùng chữ, hoặc dùng SVG inline với `fill: currentColor` để biểu tượng đổi theo màu chữ.
- **`forced-color-adjust: none`** cho phép một phần tử thoát khỏi việc ép màu (ví dụ ô chọn màu, bản đồ nhiệt). Dùng ít thôi: người dùng bật chế độ này vì họ cần nó.
- **Viền và outline cho trạng thái.** Nhiều thiết kế chỉ dùng màu nền để báo nút đang được chọn. Màu nền bị ép thì trạng thái biến mất. Thêm một viền trong suốt (`border: 1px solid transparent`) ở trạng thái thường: ở chế độ ép màu, viền trong suốt được tô bằng màu hệ thống và hiện ra.
- **`box-shadow` bị gỡ.** Focus ring vẽ bằng `box-shadow` mất hẳn. Dùng `outline` cho focus.
- **Giả lập để thử.** DevTools của Chrome có Rendering, Emulate CSS media feature `forced-colors: active`. Nó đổi media query và cả cách tô màu, đủ để thử mà không cần Windows.
- **Iframe.** Bản gốc bỏ qua khi nằm trong iframe. Media query thì chạy trong iframe bình thường, nên demo nhúng trong bài này vẫn nhận được.

## Dùng trong dự án

```css
.icon-close {
  background: url(close.svg) center / 16px no-repeat;
}

@media (forced-colors: active) {
  .icon-close {
    background-image: none;
  }
  .icon-close::before {
    content: '\2715' / 'Đóng'; /* phần sau dấu / là chữ đọc cho trình đọc màn hình */
    color: ButtonText;
  }
  .tab[aria-selected='true'] {
    outline: 2px solid Highlight;
  }
}
```

```ts
import { createForcedColorsWatcher, runForcedColorsProbe } from './highContrast';

const watcher = createForcedColorsWatcher(
  { matchMedia: (q) => window.matchMedia(q), probe: () => runForcedColorsProbe(document) },
  (active) => chart.setPalette(active ? 'system' : 'brand'),
);
chart.setPalette(watcher.active ? 'system' : 'brand');
```

Ví dụ thứ hai là chỗ JavaScript đáng dùng: canvas không chịu ảnh hưởng của việc ép màu, nên biểu đồ phải tự đổi bảng màu, dùng các màu hệ thống đọc qua `getComputedStyle` của một phần tử có `color: CanvasText`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { createForcedColorsWatcher, probeLooksForced } from './highContrast';

const mql = (matches: boolean) => {
  const listeners: Array<() => void> = [];
  return {
    matches,
    addEventListener: (_: 'change', cb: () => void) => listeners.push(cb),
    removeEventListener: () => {},
    fire(next: boolean) {
      this.matches = next;
      listeners.forEach((cb) => cb());
    },
  };
};

describe('probeLooksForced', () => {
  it('viền bằng nhau và ảnh nền mất thì là tương phản cao', () => {
    expect(probeLooksForced({ borderTopColor: 'rgb(0, 0, 0)', borderRightColor: 'rgb(0, 0, 0)', backgroundImage: 'none' })).toBe(true);
  });
  it('ảnh nền còn thì không kết luận được, dù viền bằng nhau', () => {
    expect(probeLooksForced({ borderTopColor: 'a', borderRightColor: 'a', backgroundImage: 'url(x)' })).toBe(false);
  });
});

describe('createForcedColorsWatcher', () => {
  it('ưu tiên forced-colors và báo khi đổi', () => {
    const yes = mql(false);
    const no = mql(true);
    const onChange = vi.fn();
    const w = createForcedColorsWatcher({ matchMedia: (q) => (q.includes('forced-colors: active') ? yes : q.includes('forced-colors: none') ? no : mql(false)) }, onChange);
    expect([w.active, w.source]).toEqual([false, 'forced-colors']);
    yes.fire(true);
    expect(onChange).toHaveBeenCalledWith(true, 'forced-colors');
  });
  it('không hiểu query nào thì dùng phép đo', () => {
    const w = createForcedColorsWatcher({ matchMedia: () => mql(false), probe: () => true });
    expect([w.active, w.source]).toEqual([true, 'probe']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS Color Adjustment Module Level 1**: định nghĩa `forced-colors`, `forced-color-adjust` và danh sách thuộc tính bị ép. Các màu hệ thống (`Canvas`, `CanvasText`, `ButtonText`, `Highlight`, `LinkText`, `GrayText`) nằm trong CSS Color 4.
- **`-ms-high-contrast`**: media query riêng của IE 10, 11 và Edge cũ, có thêm các giá trị `black-on-white` và `white-on-black`. Chromium không hỗ trợ.
- **Media Queries Level 5**: `prefers-contrast` (`more`, `less`, `custom`) cho trường hợp người dùng muốn tương phản khác mà không ép màu.
- **Thư viện thành phần** như React Aria và Fluent UI có style riêng trong `@media (forced-colors: active)` cho từng thành phần; đọc chúng là cách nhanh để học các chỗ hay vỡ.
- Trong series: [#15](/blogs/facebook-visual-tricks) (mẹo hiển thị), [#46](/blogs/facebook-range-calendar-a11y) (lịch chọn khoảng dễ tiếp cận), [#103](/blogs/facebook-feature-probe-tricks) (các mẹo dò tính năng trình duyệt).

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

- **#140 Phát hiện chế độ tương phản cao bằng viền hai màu** (bài này)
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




