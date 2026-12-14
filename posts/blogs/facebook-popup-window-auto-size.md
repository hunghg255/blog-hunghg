---
title: 'Học từ Facebook #233: Popup mở giữa cửa sổ cha rồi tự đổi kích thước theo nội dung, và vì sao nó không bao giờ hẹp lại'
description: 'Các cửa sổ popup thanh toán của Facebook mở bằng Popup.open (giữa theo chiều ngang, cao hơn giữa một chút theo chiều dọc), rồi trang bên trong gọi PopupWindow.init để cứ 100ms đo nội dung và resizeBy. Bài này đọc hai module đó, chỉ ra vì sao chiều rộng không bao giờ co, vì sao đo bằng scrollHeight thì chiều cao cũng không co, và lớp phủ bị đếm padding hai lần.'
date: '2026-12-16T13:30'
series: facebook
seriesOrder: 233
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-popup-window-auto-size.png
tags: ['facebook', 'window', 'popup', 'layout', 'dom']
---

Một số luồng vẫn phải chạy trong cửa sổ riêng: đăng nhập bằng tài khoản bên thứ ba, xác thực thẻ, trang của cổng thanh toán. Cửa sổ đó có hai vấn đề. Lúc mở, nó nên nằm giữa cửa sổ cha, không phải ở góc màn hình. Sau khi mở, nội dung bên trong thay đổi (bước hai của form dài hơn bước một, có thông báo lỗi xuất hiện), và người dùng không nên phải tự kéo cửa sổ hay cuộn trong một popup nhỏ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), bundle `184.js` có hai module nhỏ làm hai việc này: `Popup` tính chuỗi features cho `window.open`, và `PopupWindow` chạy *bên trong* popup để tự đổi kích thước. Người dùng `Popup` gồm các popup thanh toán như `AffirmPopup`, `AltPayPopup` và luồng đăng ký người bán qua Braintree. Đọc kỹ thì `PopupWindow` có ba chỗ không làm đúng điều mà tên tuỳ chọn của nó hứa.

> [!TIP]
> **Tóm tắt**
> - `Popup.open` đặt popup giữa cửa sổ cha theo chiều ngang, còn theo chiều dọc thì chia khoảng trống cho **2,5** thay vì 2, nên popup nằm cao hơn giữa một chút. Luôn kèm `scrollbars`, mặc định mở ở `_blank`.
> - `PopupWindow.init` gộp tuỳ chọn rồi `setInterval` mỗi 100ms: so kích thước tài liệu (lấy max với lớp phủ trên cùng) với viewport, rồi `resizeBy`, và nếu giãn ngang thì `moveBy(-dw/2, 0)` để vẫn nằm giữa.
> - Chiều rộng không bao giờ co: dòng `dw > 1 ? dw : 0` biến mọi số âm thành 0, bất kể `allowShrink`.
> - Với cách đo mặc định (`scrollHeight` của tài liệu), chiều cao cũng không co, vì `scrollHeight` không bao giờ nhỏ hơn viewport. Muốn co phải chọn cách đo `offsetHeight` của body.
> - Interval không bao giờ bị huỷ; lớp phủ bị cộng padding và border hai lần; nhánh `widthElement` chỉ chạy khi giá trị là chuỗi rỗng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/popup-auto-size" title="Demo popup tự đổi kích thước" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/popup-auto-size" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/popupAutoSize.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/popupAutoSize.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Khung xám là một cửa sổ popup giả, chạy cùng hàm `resizeDelta` với bản thật. Bấm "Thêm khối" để nội dung cao lên: popup giãn theo. Kéo "Nội dung rộng" lên rồi xuống: popup giãn ngang và dời sang trái nửa phần giãn, nhưng khi nội dung hẹp lại thì nó đứng yên, chừng nào ô "Chiều rộng như bản gốc" còn bật. Bật "Đo bằng scrollHeight" rồi bấm "Bớt khối": chiều cao cũng không co nữa. Nút "Mở popup thật" mở một cửa sổ bằng `window.open` thật với chuỗi features tính từ cửa sổ hiện tại (trình duyệt có thể chặn, hoặc mở thành tab nếu bạn đang ở chế độ toàn màn hình).

## Facebook làm thế nào?

`Popup.open(url, width, height, target)` dựng chuỗi features:

```js
// Popup (rút gọn, đổi tên biến)
function open(url, w, h, target) {
  const f = [];
  if (w) f.push('width=' + w);
  if (h) f.push('height=' + h);
  if (document.body && w && h) {
    const x = 'screenX' in window ? window.screenX : window.screenLeft;
    const y = 'screenY' in window ? window.screenY : window.screenTop;
    const ow = 'outerWidth' in window ? window.outerWidth : document.body.clientWidth;
    const oh = 'outerHeight' in window ? window.outerHeight : document.body.clientHeight - 22;
    f.push('left=' + Math.floor(x + (ow - w) / 2));
    f.push('top=' + Math.floor(y + (oh - h) / 2.5));
  }
  f.push('scrollbars');
  return window.open(url, target || '_blank', f.join(','));
}
```

Các nhánh `screenLeft`, `clientWidth` và con số 22 (chừng chiều cao thanh tiêu đề, tôi đoán vậy) là dấu vết của trình duyệt cũ không có `screenX`/`outerWidth`.

Trang chạy *bên trong* popup gọi `PopupWindow.init({...})`. Các tuỳ chọn mặc định:

```js
const opts = { allowShrink: true, strategy: 'vector', timeout: 100, widthElement: null };
function init(o) {
  Object.assign(opts, o);
  window.setInterval(resizeCheck, opts.timeout);
}
```

Mỗi lần kiểm tra:

```js
function resizeCheck() {
  const view = getViewportDimensions();
  const doc = getDocumentSize();            // scrollWidth/scrollHeight, hoặc body.offsetHeight
  const layer = Layer.getTopmostLayer();    // dialog nổi trên cùng, nếu có
  if (layer) {
    const el = layer.getRoot().firstChild;
    const box = getElementDimensions(el);   // offsetWidth/offsetHeight
    box.height += measureElementBox(el, 'height', true, true, true); // + padding, border, margin
    box.width += measureElementBox(el, 'width', true, true, true);
    doc.height = Math.max(doc.height, box.height);
    doc.width = Math.max(doc.width, box.width);
  }
  let dh = doc.height - view.height;
  let dw = doc.width - view.width;
  if (dw < 0 && !opts.widthElement) dw = 0;
  dw = dw > 1 ? dw : 0;
  if (!opts.allowShrink && dh < 0) dh = 0;
  if (dh || dw) {
    try {
      window.resizeBy(dw, dh);
      if (dw) window.moveBy(dw / -2, 0);
    } catch (e) {}
  }
}
```

`getDocumentSize` còn một nhánh đọc biến toàn cục `Dialog.max_bottom` (hệ thống dialog cũ ghi lại đáy thấp nhất của dialog đang mở) để popup đủ cao cho dialog đó.

## Bên trong: ba chỗ không như tên gọi

Tôi chạy `PopupWindow` với `window`, `Layer` và `DOMDimensions` giả để xác nhận từng điểm dưới đây.

**Chiều rộng không bao giờ co.** Dòng đầu chỉ giữ số âm khi có `widthElement`; dòng sau `dw > 1 ? dw : 0` thì xoá mọi số âm, kể cả khi có `widthElement`. Nên nhánh đầu là thừa, và `allowShrink` chỉ áp dụng cho chiều cao. Hơn nữa, với cách đo mặc định, `scrollWidth` của tài liệu không nhỏ hơn chiều rộng viewport, nên `dw` vốn không âm được. Popup chỉ có thể rộng ra.

**Với cách đo mặc định, chiều cao cũng không co.** `getDocumentDimensions` trả về `scrollWidth`/`scrollHeight` của phần tử cuộn của tài liệu. `scrollHeight` của `<html>` tối thiểu bằng chiều cao viewport, nên `dh` không bao giờ âm và `allowShrink: true` (mặc định) không có tác dụng. Chỉ khi chọn `strategy: 'offsetHeight'`, chiều cao đo bằng `document.body.offsetHeight`, popup mới thu nhỏ được khi nội dung ngắn lại.

**Nhánh `widthElement` gần như không chạy được.** Điều kiện là `isFalsy(widthElement) && typeof widthElement === 'string'`. Chuỗi duy nhất vừa falsy vừa là chuỗi là `""`, và khi đó nó gọi `scry(document.body, "")`. Có vẻ ý định là `!isFalsy` (có selector thì đo chiều rộng phần tử đó), nhưng đây là suy luận của tôi. Một selector thật như `'.content'` bị bỏ qua.

Thêm hai chi tiết nhỏ:

- `getElementDimensions` dùng `offsetHeight`, vốn đã gồm padding và border. Cộng thêm `measureElementBox(..., padding, border, margin)` làm padding và border bị tính hai lần. Lớp phủ có padding 20px sẽ làm popup cao hơn cần 40px.
- `init` không trả về gì để dừng interval, và gọi hai lần là hai interval cùng chạy.

## Viết lại

::: spoiler `src/lib/popupAutoSize.ts`: features cho window.open, tính độ lệch, vòng tự đổi kích thước có hàm dừng

```ts /**
 * Cửa sổ popup (đăng nhập, thanh toán, cấp quyền) mở giữa cửa sổ cha, rồi tự đổi kích thước theo
 * nội dung bên trong.
 *
 * - `popupFeatures`: tính `left`/`top` để popup nằm giữa theo chiều ngang và hơi cao hơn giữa theo
 *   chiều dọc (chia khoảng trống cho 2.5 thay vì 2), luôn kèm `scrollbars`.
 * - `resizeDelta`: so kích thước tài liệu (lấy max với lớp phủ trên cùng nếu có) với viewport.
 *   Chiều cao: giãn và co (co tắt được bằng `allowShrink: false`). Chiều rộng: chỉ giãn, và chỉ khi
 *   thiếu hơn 1px. Khi giãn ngang, dời cửa sổ sang trái nửa phần giãn để vẫn nằm giữa.
 * - `startAutoSize`: kiểm tra mỗi `intervalMs` (bản gốc 100ms) rồi gọi `resizeBy`/`moveBy`.
 *   Trả về hàm dừng (bản gốc không bao giờ dừng, và gọi init hai lần là hai interval).
 *
 * `widthShrink: 'facebook'` giữ đúng hành vi bản gốc: chiều rộng không bao giờ co, kể cả khi bật
 * tuỳ chọn được cho là cho phép co. `'allow'` cho phép co ngang như co dọc.
 *
 * Ý tưởng từ Popup và PopupWindow của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface Size {
  width: number;
  height: number;
}

export interface OpenerGeometry {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
}

/** Chuỗi features cho window.open, đặt popup giữa cửa sổ cha. */
export function popupFeatures(size: Partial<Size>, opener?: OpenerGeometry): string {
  const f: string[] = [];
  if (size.width) f.push(`width=${size.width}`);
  if (size.height) f.push(`height=${size.height}`);
  if (opener && size.width && size.height) {
    const left = Math.floor(opener.screenX + (opener.outerWidth - size.width) / 2);
    const top = Math.floor(opener.screenY + (opener.outerHeight - size.height) / 2.5);
    f.push(`left=${left}`, `top=${top}`);
  }
  f.push('scrollbars');
  return f.join(',');
}

export interface DeltaInput {
  viewport: Size;
  document: Size;
  /** Kích thước lớp phủ trên cùng (đã cộng margin/border/padding), nếu có. */
  layer?: Size | null;
  allowShrink?: boolean;
  widthShrink?: 'facebook' | 'allow';
}

export interface Delta {
  dw: number;
  dh: number;
  /** Bao nhiêu pixel dời cửa sổ theo chiều ngang (âm = sang trái). */
  moveX: number;
}

export function resizeDelta(input: DeltaInput): Delta {
  const content = { ...input.document };
  if (input.layer) {
    content.width = Math.max(content.width, input.layer.width);
    content.height = Math.max(content.height, input.layer.height);
  }
  let dh = content.height - input.viewport.height;
  let dw = content.width - input.viewport.width;
  const allowShrink = input.allowShrink ?? true;
  if (input.widthShrink === 'allow') {
    // chỉ bỏ qua dao động nhỏ hơn 1px theo cả hai chiều
    if (Math.abs(dw) <= 1) dw = 0;
    if (!allowShrink && dw < 0) dw = 0;
  } else {
    // bản gốc: dw > 1 ? dw : 0, nên mọi giá trị âm (muốn co) đều thành 0
    dw = dw > 1 ? dw : 0;
  }
  if (!allowShrink && dh < 0) dh = 0;
  return { dw, dh, moveX: dw ? dw / -2 : 0 };
}

export interface AutoSizeOptions {
  intervalMs?: number;
  /**
   * Cách đo chiều cao nội dung. `'scroll'` (scrollHeight của tài liệu) không bao giờ nhỏ hơn
   * viewport, nên với nó popup chỉ giãn chứ không co. `'offsetHeight'` (của body) thì co được.
   * Bản gốc cũng có đúng hai lựa chọn này, mặc định là kiểu đo theo scroll.
   */
  strategy?: 'scroll' | 'offsetHeight';
  allowShrink?: boolean;
  widthShrink?: 'facebook' | 'allow';
  /** Đo lớp phủ trên cùng, nếu trang có dialog nổi cao hơn tài liệu. */
  measureLayer?: () => Size | null;
  onResize?: (d: Delta) => void;
}

/** Tự đổi kích thước `win` theo nội dung. Gọi hàm trả về để dừng. */
export function startAutoSize(win: Window, opts: AutoSizeOptions = {}): () => void {
  const tick = () => {
    const doc = win.document.documentElement;
    const height = opts.strategy === 'offsetHeight' ? (win.document.body?.offsetHeight ?? 0) : doc.scrollHeight;
    const d = resizeDelta({
      viewport: { width: win.innerWidth, height: win.innerHeight },
      document: { width: doc.scrollWidth, height },
      layer: opts.measureLayer?.() ?? null,
      allowShrink: opts.allowShrink,
      widthShrink: opts.widthShrink,
    });
    if (!d.dw && !d.dh) return;
    try {
      win.resizeBy(d.dw, d.dh);
      if (d.moveX) win.moveBy(d.moveX, 0);
      opts.onResize?.(d);
    } catch {
      // trình duyệt có thể chặn resizeBy (tab thường, không phải popup): bỏ qua như bản gốc
    }
  };
  const id = win.setInterval(tick, opts.intervalMs ?? 100);
  return () => win.clearInterval(id);
}
```

:::

## Đi qua code

- `popupFeatures` tách khỏi `window.open` để test được: nhận kích thước và hình học cửa sổ cha, trả chuỗi. Bỏ các nhánh cho trình duyệt cũ.
- `resizeDelta` là hàm thuần, không đụng DOM. Đây là phần chạy trong demo. Lớp phủ được truyền vào là kích thước đã đo đúng (người gọi tự chọn `getBoundingClientRect` cộng margin, không cộng padding hai lần).
- `widthShrink: 'facebook'` giữ đúng `dw > 1 ? dw : 0`. `'allow'` chỉ bỏ dao động dưới 1px theo cả hai chiều, và tôn trọng `allowShrink` cho chiều rộng.
- `startAutoSize` trả về hàm dừng. Demo gắn nó vào sự kiện `pagehide` của popup thật. Nhánh `strategy` giữ hai lựa chọn của bản gốc, mặc định là đo theo scroll như bản gốc.
- `resizeBy` và `moveBy` vẫn nằm trong `try`, vì trình duyệt có thể ném lỗi hoặc lặng lẽ bỏ qua.

## Tại sao không làm cách khác?

**Mở popup với kích thước lớn sẵn.** Người dùng thấy một cửa sổ to với nhiều khoảng trắng; trên màn hình nhỏ thì tràn. Kích thước theo nội dung đẹp hơn và giữ popup gần nơi người dùng đang nhìn.

**`ResizeObserver` thay cho interval.** Hợp lý hơn ngày nay: chỉ chạy khi body đổi kích thước. Interval 100ms là cách chắc chắn khi viết mã chạy được trên mọi trình duyệt và không cần biết nội dung đổi lúc nào. Khi viết lại cho trình duyệt hiện đại, có thể thay `setInterval` bằng một `ResizeObserver` trên `document.body` mà vẫn dùng `resizeDelta`.

**Chia 2 cho chiều dọc.** Một hộp nằm đúng giữa theo hình học trông như thấp hơn giữa; các thiết kế thường đặt hộp thoại cao hơn một chút. Chia 2,5 đặt popup ở khoảng 40% khoảng trống phía trên.

**Không dời cửa sổ khi giãn ngang.** `resizeBy` giữ góc trên trái, nên popup giãn về bên phải và lệch khỏi tâm. `moveBy(-dw/2, 0)` bù lại. Chiều dọc không được bù, nên popup giãn xuống dưới, khớp với cách đọc từ trên xuống.

## Edge case và cạm bẫy

- **Trình duyệt chặn `resizeBy`.** Chrome và Firefox chỉ cho đổi kích thước cửa sổ mở bằng `window.open` và chỉ có một tab. Popup bị trình duyệt mở thành tab (do cài đặt người dùng, hoặc trên di động) thì `resizeBy` không làm gì.
- **`screenX` trên nhiều màn hình.** Toạ độ có thể âm hoặc lớn hơn chiều rộng một màn hình. `Math.floor` không cắt giá trị, nên popup vẫn theo cửa sổ cha; trình duyệt sẽ kẹp nếu toạ độ nằm ngoài mọi màn hình.
- **Vòng giãn mãi.** Nếu nội dung tự cao lên theo viewport (ví dụ `min-height: 100vh` cộng padding), mỗi lần `resizeBy` lại làm tài liệu cao hơn viewport, popup giãn liên tục tới cạnh màn hình. Đo bằng `offsetHeight` của một khối nội dung không phụ thuộc viewport sẽ tránh được.
- **Thanh cuộn ngang.** Popup mở với `scrollbars`. Một phần tử rộng hơn viewport một chút làm hiện thanh cuộn, và chiều cao viewport giảm theo, gây một lần giãn dọc thêm.
- **Interval không dừng** giữ một callback chạy mãi trong popup; ít tốn nhưng không cần thiết khi trang đã xong việc.

## Dùng trong dự án

Bên cửa sổ cha:

```ts
import { popupFeatures, startAutoSize } from './lib/popupAutoSize';

const features = popupFeatures({ width: 480, height: 360 }, window);
const pop = window.open('/connect/bank', 'connect', features);
```

Bên trong popup (cùng origin):

```ts
const stop = startAutoSize(window, { strategy: 'offsetHeight', widthShrink: 'allow' });
window.addEventListener('pagehide', stop);
```

Nếu popup khác origin (cổng thanh toán của bên thứ ba), chỉ trang bên trong mới gọi được `resizeBy` lên chính nó; cửa sổ cha không đọc được kích thước nội dung. Khi đó trang bên trong phải tự chạy vòng này, hoặc gửi kích thước qua `postMessage` như [#141 iframe tự đổi chiều cao](/blogs/facebook-element-resize-iframe).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { popupFeatures, resizeDelta, startAutoSize } from './popupAutoSize';

describe('popupFeatures', () => {
  it('giữa theo chiều ngang, 2.5 theo chiều dọc', () => {
    const f = popupFeatures({ width: 400, height: 300 }, { screenX: 100, screenY: 50, outerWidth: 1200, outerHeight: 800 });
    expect(f).toBe('width=400,height=300,left=500,top=250,scrollbars');
  });
  it('thiếu kích thước thì không tính vị trí', () => {
    expect(popupFeatures({ width: 400 })).toBe('width=400,scrollbars');
  });
});

describe('resizeDelta', () => {
  const viewport = { width: 400, height: 300 };
  it('giãn ngang và dời trái nửa phần giãn', () => {
    expect(resizeDelta({ viewport, document: { width: 460, height: 300 } })).toEqual({ dw: 60, dh: 0, moveX: -30 });
  });
  it('bản gốc: chiều rộng không co', () => {
    expect(resizeDelta({ viewport, document: { width: 300, height: 300 } }).dw).toBe(0);
  });
  it('allow: co ngang được, bỏ dao động 1px', () => {
    expect(resizeDelta({ viewport, document: { width: 300, height: 300 }, widthShrink: 'allow' }).dw).toBe(-100);
    expect(resizeDelta({ viewport, document: { width: 401, height: 300 }, widthShrink: 'allow' }).dw).toBe(0);
  });
  it('allowShrink false giữ chiều cao', () => {
    expect(resizeDelta({ viewport, document: { width: 400, height: 200 }, allowShrink: false }).dh).toBe(0);
  });
  it('lấy max với lớp phủ', () => {
    expect(resizeDelta({ viewport, document: { width: 400, height: 300 }, layer: { width: 380, height: 420 } }).dh).toBe(120);
  });
});

describe('startAutoSize', () => {
  it('gọi resizeBy rồi dừng được', () => {
    vi.useFakeTimers();
    const resizeBy = vi.fn();
    const win = {
      innerWidth: 400, innerHeight: 300, resizeBy, moveBy: vi.fn(),
      setInterval, clearInterval,
      document: { documentElement: { scrollWidth: 400, scrollHeight: 350 }, body: null },
    } as unknown as Window;
    const stop = startAutoSize(win);
    vi.advanceTimersByTime(100);
    expect(resizeBy).toHaveBeenCalledWith(0, 50);
    stop();
    vi.advanceTimersByTime(500);
    expect(resizeBy).toHaveBeenCalledTimes(1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`window.open` features** là chuẩn HTML; `popup`, `width`, `height`, `left`, `top` được mọi trình duyệt hiểu, còn `scrollbars` nay hầu như luôn bật sẵn.
- **`ResizeObserver`** là cách hiện đại để biết khi nào nội dung đổi kích thước, thay cho interval.
- **Thư viện OAuth popup** (ví dụ các SDK đăng nhập) thường chỉ tính vị trí giữa và để kích thước cố định; tự đổi kích thước hiếm thấy vì nhiều trình duyệt hạn chế `resizeBy`.
- **Document Picture-in-Picture API** cho phép mở cửa sổ luôn nổi với kích thước do trang chọn, và có `resizeTo` riêng, nhưng chỉ có trên trình duyệt nhân Chromium.
- Trong series: [#141 iframe tự đổi chiều cao](/blogs/facebook-element-resize-iframe), [#221 bắt tay giữa các khung khác origin](/blogs/facebook-xd-arbiter-buffer-handshake), [#230 menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer).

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
- **#233 Popup tự đổi kích thước theo nội dung** (bài này)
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




