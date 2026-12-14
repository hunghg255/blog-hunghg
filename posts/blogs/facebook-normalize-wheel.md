---
title: 'Học từ Facebook #114: chuẩn hoá cuộn chuột, ba đời sự kiện và một lỗi dấu với delta nhỏ hơn 1'
description: 'normalizeWheel gom DOMMouseScroll, mousewheel và wheel về hai con số: spin (số nấc) và pixel. Đọc kỹ có một lỗi dấu: delta 0,5 bị coi là cuộn lên. ReactWheelHandler đi kèm gom delta theo requestAnimationFrame và chỉ chặn sự kiện khi thật sự xử lý trục đó, để trang cha vẫn cuộn được khi vùng con chạm mép.'
date: '2026-12-13T10:40'
series: facebook
seriesOrder: 114
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-wheel.png
tags: ['facebook', 'events', 'scroll', 'browser-compat', 'performance']
---

Một vùng cuộn tự vẽ (danh sách ảo, bảng dữ liệu lớn, bản đồ, khung chat dùng `transform` thay cho thanh cuộn của trình duyệt) phải tự đọc sự kiện cuộn chuột và tự dịch nội dung. Câu hỏi "người dùng vừa cuộn bao nhiêu?" nghe đơn giản, nhưng qua hai mươi năm, trình duyệt đã trả lời bằng ba loại sự kiện khác nhau, ba đơn vị khác nhau và hai quy ước dấu ngược nhau.

Facebook có một module 30 dòng giải bài này, `normalizeWheel`, mà nhiều bạn có thể đã dùng mà không biết: nó được chép nguyên vào thư viện `fixed-data-table`, rồi vào rất nhiều thư viện cuộn khác trên npm. Bài này đọc nó, chỉ ra một lỗi dấu nhỏ, và đọc luôn `ReactWheelHandler`, lớp gom sự kiện đi kèm.

> [!TIP]
> **Tóm tắt**
> - Ba đời sự kiện: `DOMMouseScroll` (Firefox cũ, `detail` = số **dòng**, dương là xuống), `mousewheel` (IE, Chrome/Safari cũ, `wheelDelta` = **120 mỗi nấc**, **âm** là xuống), `wheel` (chuẩn, `deltaX/deltaY` kèm `deltaMode`: 0 pixel, 1 dòng, 2 trang).
> - `normalizeWheel` trả `{ spinX, spinY, pixelX, pixelY }`: spin là số nấc có dấu, pixel là số pixel có dấu, dương là xuống/phải. Dòng quy ra 40 px, trang quy ra 800 px, một nấc legacy là 10 px.
> - Lỗi: khi phải suy spin từ pixel, code viết `pixel < 1 ? -1 : 1`. Delta dương nhỏ hơn 1 (trackpad cuộn rất nhẹ, sự kiện tạo bằng `new WheelEvent`) cho spin **−1**, tức ngược chiều. Đúng ra là `< 0`.
> - `ReactWheelHandler` cộng dồn pixel và chỉ đẩy ra **một lần mỗi frame** (`requestAnimationFrame`). Nó hỏi "có xử lý trục này không?" với delta đã cộng dồn, và chỉ `preventDefault` khi có: vùng con chạm mép thì trả sự kiện cho trang cha cuộn.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/normalize-wheel" title="Demo normalize-wheel" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/normalize-wheel" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/wheelNormalize.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/wheelNormalize.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### `normalizeWheel` (bundle `199.js`)

```js
const PIXEL_STEP = 10, LINE_HEIGHT = 40, PAGE_HEIGHT = 800;

function normalizeWheel(e) {
  let sX = 0, sY = 0, pX, pY;
  if ('detail' in e)      sY = e.detail;
  if ('wheelDelta' in e)  sY = -e.wheelDelta / 120;
  if ('wheelDeltaY' in e) sY = -e.wheelDeltaY / 120;
  if ('wheelDeltaX' in e) sX = -e.wheelDeltaX / 120;
  if ('axis' in e && e.axis === e.HORIZONTAL_AXIS) { sX = sY; sY = 0; }

  pX = sX * PIXEL_STEP;
  pY = sY * PIXEL_STEP;
  if ('deltaY' in e) pY = e.deltaY;
  if ('deltaX' in e) pX = e.deltaX;

  if ((pX || pY) && e.deltaMode) {
    if (e.deltaMode == 1) { pX *= LINE_HEIGHT; pY *= LINE_HEIGHT; }
    else                  { pX *= PAGE_HEIGHT; pY *= PAGE_HEIGHT; }
  }
  if (pX && !sX) sX = pX < 1 ? -1 : 1;
  if (pY && !sY) sY = pY < 1 ? -1 : 1;
  return { spinX: sX, spinY: sY, pixelX: pX, pixelY: pY };
}

normalizeWheel.getEventType = () =>
  UserAgent.isBrowser('Firefox') ? 'DOMMouseScroll' : isEventSupported('wheel') ? 'wheel' : 'mousewheel';
```

Cách viết rất đáng học: **đọc từ cũ tới mới, trường sau ghi đè trường trước.** Một sự kiện `wheel` của Chrome có đủ cả `detail`, `wheelDelta`, `wheelDeltaY`, `deltaY`; hàm đọc hết, giá trị chuẩn (`deltaY`) thắng cho pixel, giá trị legacy (`wheelDelta`) thắng cho spin. Không cần biết trình duyệt nào, chỉ cần biết trường nào có mặt (`'x' in e`).

Ba chỗ cần để ý:

- **Dấu.** `wheelDelta` âm là cuộn xuống, nên có dấu trừ. `detail` của `DOMMouseScroll` dương là xuống, giữ nguyên.
- **Trục.** `DOMMouseScroll` báo cuộn ngang vẫn qua `detail`, phải đọc `axis` để đổi trục.
- **`deltaMode`.** Firefox (với chuột có nấc) báo `deltaY = 3, deltaMode = 1`: ba **dòng**, không phải ba pixel. Không nhân lên thì cuộn chậm bốn mươi lần.

### `ReactWheelHandler` (cùng bundle)

```js
onWheel = (e) => {
  const n = normalizeWheel(e);
  const nextX = this.dx + n.pixelX;
  const nextY = this.dy + n.pixelY;
  const handleX = this.shouldHandleX(nextX, nextY);
  const handleY = this.shouldHandleY(nextY, nextX);
  if (!handleX && !handleY) return;          // không động vào: trình duyệt cuộn trang cha
  this.dx += handleX ? n.pixelX : 0;
  this.dy += handleY ? n.pixelY : 0;
  e.preventDefault();
  if (this.dx !== 0 || this.dy !== 0) {
    if (this.stopPropagation()) e.stopPropagation();
    if (this.frame == null) this.frame = requestAnimationFrame(this.flush);
  }
};
flush = () => {
  this.frame = null;
  this.onWheel(this.dx, this.dy);
  this.dx = 0; this.dy = 0;
};
```

`Scrollbar.react` (thanh cuộn tự vẽ của Facebook, dùng trong các vùng cuộn cũ) đưa vào hai hàm `shouldHandleX/Y` kiểu "còn cuộn được theo hướng đó không", nên khi danh sách chạm đáy, sự kiện cuộn xuống không bị chặn nữa và trang ngoài cuộn tiếp.

## Bên trong: vì sao có ba đời, và lỗi dấu

Lịch sử ngắn:

1. **`mousewheel`** (IE6, rồi WebKit): `wheelDelta` là bội số của 120 mỗi nấc chuột. Con số 120 đến từ Windows (`WHEEL_DELTA`), để chuột "độ phân giải cao" có thể báo 1/120 nấc.
2. **`DOMMouseScroll`** (Firefox, trước khi có chuẩn): `detail` là số dòng trình duyệt định cuộn (thường là 3), dấu ngược với `wheelDelta`.
3. **`wheel`** (DOM Level 3, giờ là chuẩn): `deltaX/Y/Z` kèm `deltaMode`. Chrome báo pixel, Firefox trước đây báo dòng cho chuột có nấc. Safari, Chrome vẫn giữ `wheelDelta` để tương thích.

Trackpad làm mọi thứ phức tạp hơn: thay vì vài sự kiện mỗi nấc, nó bắn 60 tới 120 sự kiện mỗi giây với delta nhỏ, có khi chỉ vài pixel, có khi nhỏ hơn một pixel, và tiếp tục bắn sau khi tay rời (quán tính).

### Lỗi dấu

Hai dòng cuối dùng để suy spin khi không có trường legacy nào cho spin (spin vẫn là 0):

```js
if (pY && !sY) sY = pY < 1 ? -1 : 1;
```

Ý định rõ ràng là "pixel âm thì spin −1, dương thì +1". Nhưng điều kiện là `< 1` chứ không phải `< 0`. Với `pY = 0.5` (cuộn **xuống** nửa pixel), spin là −1: cuộn **lên**.

Khi nào xảy ra? Khi `wheelDelta` không có, hoặc bằng 0:

- Sự kiện tạo bằng `new WheelEvent('wheel', { deltaY: 0.4 })` (test, thư viện mô phỏng cuộn): `wheelDelta` có mặt nhưng bằng 0, nên `sY = -0`, coi như chưa có.
- Trình duyệt chỉ có trường chuẩn.
- Trackpad cuộn rất nhẹ: `wheelDelta` là số nguyên, nên delta nhỏ có thể bị làm tròn về 0 trong khi `deltaY` vẫn là 0,5. Điểm này tôi suy luận, mức làm tròn tuỳ trình duyệt; tab "Cuộn thật" trong demo đếm số lần hai bản ngược dấu trên máy bạn.

Ai dùng `pixelY` (như `ReactWheelHandler`) thì không bị ảnh hưởng, vì pixel đúng. Ai dùng `spinY` để quyết định "lật trang lên hay xuống" (carousel, trình xem ảnh, bộ chọn số) thì bị: một cú vuốt nhẹ xuống có thể lật lên.

Hai chỗ khác không phải lỗi nhưng là giới hạn: dòng luôn là 40 px và trang luôn là 800 px, bất kể vùng cuộn có chiều cao dòng hay chiều cao thật bao nhiêu; và `getEventType` chọn `DOMMouseScroll` cho **mọi** Firefox, trong khi Firefox đã có `wheel` từ phiên bản 17 (2012). `DOMMouseScroll` hiện vẫn được Firefox phát để tương thích, nhưng chỉ báo theo dòng và bỏ qua delta mịn của trackpad.

## Viết lại

::: spoiler `src/lib/wheelNormalize.ts`: bản gốc và bản sửa

```ts title=src/lib/wheelNormalize.ts
export function normalizeWheelLegacy(ev: WheelLike): NormalizedWheel {
  let sX = 0;
  let sY = 0;
  if ('detail' in ev) sY = ev.detail ?? 0;
  if ('wheelDelta' in ev) sY = -(ev.wheelDelta ?? 0) / 120;
  if ('wheelDeltaY' in ev) sY = -(ev.wheelDeltaY ?? 0) / 120;
  if ('wheelDeltaX' in ev) sX = -(ev.wheelDeltaX ?? 0) / 120;
  if ('axis' in ev && ev.axis === ev.HORIZONTAL_AXIS) {
    sX = sY;
    sY = 0;
  }
  let pX = sX * PIXEL_STEP;
  let pY = sY * PIXEL_STEP;
  if ('deltaY' in ev) pY = ev.deltaY ?? 0;
  if ('deltaX' in ev) pX = ev.deltaX ?? 0;
  if ((pX || pY) && ev.deltaMode) {
    const k = ev.deltaMode === 1 ? LINE_HEIGHT : PAGE_HEIGHT;
    pX *= k;
    pY *= k;
  }
  if (pX && !sX) sX = pX < 1 ? -1 : 1; // lỗi giữ nguyên để so sánh
  if (pY && !sY) sY = pY < 1 ? -1 : 1;
  return { spinX: sX, spinY: sY, pixelX: pX, pixelY: pY };
}

export function normalizeWheel(ev: WheelLike, opts: NormalizeOptions = {}): NormalizedWheel {
  const out = normalizeWheelLegacy({ ...ev, deltaMode: 0 });
  let { pixelX, pixelY } = out;
  if ((pixelX || pixelY) && ev.deltaMode) {
    const k = ev.deltaMode === 1 ? (opts.lineHeight ?? LINE_HEIGHT) : (opts.pageHeight ?? PAGE_HEIGHT);
    pixelX *= k;
    pixelY *= k;
  }
  // spin từ trường legacy giữ nguyên; chỉ suy từ pixel khi không có, và suy bằng Math.sign
  const legacy = normalizeWheelLegacy({ ...ev, deltaX: undefined, deltaY: undefined, deltaMode: 0 });
  return { spinX: legacy.spinX || Math.sign(pixelX), spinY: legacy.spinY || Math.sign(pixelY), pixelX, pixelY };
}
```

:::

::: spoiler Gom delta theo frame, nhả khi chạm mép

```ts title=src/lib/wheelNormalize.ts
export function createWheelBatcher(opts: WheelBatcherOptions) {
  const raf = opts.raf ?? ((cb: () => void) => requestAnimationFrame(cb));
  const normalize = opts.normalize ?? normalizeWheelLegacy;
  let frame: number | null = null;
  let dx = 0;
  let dy = 0;
  const stats = { events: 0, handled: 0, flushes: 0 };

  const flush = () => {
    frame = null;
    stats.flushes++;
    opts.onWheel(dx, dy);
    dx = 0;
    dy = 0;
  };

  const onWheel = (ev: WheelEventLike) => {
    stats.events++;
    const n = normalize(ev);
    const handleX = opts.shouldHandleX(dx + n.pixelX, dy + n.pixelY);
    const handleY = opts.shouldHandleY(dy + n.pixelY, dx + n.pixelX);
    if (!handleX && !handleY) return;
    dx += handleX ? n.pixelX : 0;
    dy += handleY ? n.pixelY : 0;
    ev.preventDefault();
    stats.handled++;
    if (dx !== 0 || dy !== 0) {
      if (opts.stopPropagation?.()) ev.stopPropagation();
      if (frame === null) frame = raf(flush);
    }
  };

  return { onWheel, stats };
}
```

:::

## Đi qua code

1. **`WheelLike` có mọi trường đều tuỳ chọn**, vì sự vắng mặt của một trường là thông tin (`'wheelDelta' in e`). Bộ sự kiện mẫu trong demo mô phỏng từng đời bằng cách chỉ đặt các trường mà trình duyệt đó có.
2. **Bản sửa tách hai việc**: pixel lấy từ logic gốc rồi nhân theo chiều cao dòng/trang thật; spin lấy từ trường legacy nếu có, không có thì `Math.sign(pixel)`. Với mọi sự kiện có `wheelDelta` khác 0, hai bản cho cùng kết quả.
3. **`snapshotWheel`** đọc từ một `WheelEvent` thật đúng những trường trình duyệt có, để tab "Cuộn thật" chạy cả hai bản trên sự kiện của máy bạn.
4. **Batcher** hỏi `shouldHandleY(dy đã cộng, dx đã cộng)`, không phải delta của riêng sự kiện này: nếu trong frame này đã cuộn tới sát đáy, sự kiện tiếp theo được trả cho trang cha ngay.
5. **Listener phải là `passive: false`**: mặc định Chrome coi `wheel` trên `window`, `document`, `body` là passive (gọi `preventDefault` không có tác dụng và in cảnh báo). Trên phần tử khác thì không, nhưng nên ghi rõ.

Tab "Gom theo khung hình" có một danh sách 60 tin nhắn cuộn bằng `transform`. Cuộn nhanh bằng trackpad rồi so "Sự kiện wheel" với "Lần cập nhật vị trí": bật gom, số lần cập nhật xấp xỉ số frame; tắt gom, mỗi sự kiện một lần ghi DOM. Công tắc "Chạm mép thì nhả" cho thấy khi tắt, cuộn tới đáy danh sách thì trang demo không cuộn tiếp được (sự kiện luôn bị chặn).

## Tại sao không làm cách khác?

**Chỉ dùng `deltaY`.** Ngày nay gần như đủ, với điều kiện xử lý `deltaMode`. Quên `deltaMode` là lỗi phổ biến nhất: trên Firefox với chuột có nấc, nội dung cuộn 3 px mỗi nấc.

**Dùng `spinY` để cuộn.** Spin bỏ mất độ mịn của trackpad (mọi cử chỉ nhỏ đều thành ±1 nấc). Dùng pixel để cuộn, spin chỉ để ra quyết định rời rạc (lật trang, đổi số).

**Xử lý từng sự kiện ngay.** Mỗi sự kiện một lần ghi `transform` hay `scrollTop`, rồi có thể một lần đọc layout (`getBoundingClientRect`) trong cùng handler: 120 lần mỗi giây, nhiều lần mỗi frame. Gom theo rAF thì một frame một lần ghi, tổng delta không mất.

**Luôn `preventDefault`.** Vùng cuộn con "nuốt" cuộn, người dùng mắc kẹt khi chuột nằm trên nó dù đã cuộn hết. Đây là cảm giác "cuộn bị kẹt" quen thuộc của nhiều trang. CSS `overscroll-behavior: contain` giải phần ngược lại (ngăn trang cha cuộn khi con chạm mép, nếu bạn muốn thế).

**Đoán trình duyệt qua user agent** như `getEventType`. Phát hiện tính năng (`'onwheel' in el`) bền hơn: Firefox đã có `wheel` từ lâu mà code vẫn chọn `DOMMouseScroll`.

## Edge case và cạm bẫy

- **`ctrlKey` + wheel là pinch-zoom** trên trackpad (Chrome, Firefox, Safari đều phát `wheel` với `ctrlKey = true` cho cử chỉ chụm). Vùng cuộn nên bỏ qua hoặc dùng để zoom, đừng cuộn.
- **`shiftKey` + wheel** trên Windows/Linux là cuộn ngang, nhưng trình duyệt có thể đã đổi trục sẵn (`deltaX` có giá trị) hoặc không. Kiểm cả hai trục.
- **Quán tính trackpad** tiếp tục bắn sự kiện sau khi tay rời; nếu bạn dùng sự kiện cuộn để "kéo để làm mới" hay lật trang, một cú vuốt có thể lật vài trang. Cần khoá trong một khoảng thời gian, hoặc dò đỉnh của độ lớn delta.
- **`deltaMode` có thể đổi giữa các sự kiện** (chuột và trackpad cùng cắm vào một máy). Chuẩn hoá từng sự kiện, đừng nhớ đơn vị.
- **Chiều cao dòng thật**: `deltaMode = 1` nghĩa là "dòng của vùng cuộn", nên lấy từ `getComputedStyle(el).lineHeight` (hoặc chiều cao một hàng của danh sách ảo) thay vì 40 px.
- **Firefox và thứ tự đọc trường**: Firefox có một cơ chế tương thích, trang đọc `deltaY` trước khi đọc `deltaMode` thì nhận giá trị pixel. Vì vậy cùng một con chuột có thể cho `deltaMode` khác nhau tuỳ code đọc trường nào trước; đừng giả định "Firefox luôn báo dòng", cứ chuẩn hoá theo `deltaMode` của từng sự kiện.
- **Màn hình độ phân giải cao**: delta là pixel CSS, không phải pixel vật lý; đừng nhân `devicePixelRatio`.

## Dùng trong dự án

```ts
import { createWheelBatcher, normalizeWheel } from './wheelNormalize';

function attachVirtualScroll(viewport: HTMLElement, list: VirtualList) {
  const lineHeight = list.rowHeight;
  const batcher = createWheelBatcher({
    normalize: (e) => normalizeWheel(e, { lineHeight, pageHeight: viewport.clientHeight }),
    shouldHandleX: () => false,
    shouldHandleY: (dy) => (dy < 0 ? list.offset > 0 : list.offset < list.maxOffset),
    onWheel: (_dx, dy) => list.scrollBy(dy),
  });
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return; // pinch-zoom
    batcher.onWheel(e);
  };
  viewport.addEventListener('wheel', onWheel, { passive: false });
  return () => viewport.removeEventListener('wheel', onWheel);
}
```

Nếu dùng `spinY` cho một carousel:

```ts
const { spinY } = normalizeWheel(e);
if (Math.abs(e.deltaY) > 4) go(spinY > 0 ? 'next' : 'prev'); // bỏ qua chuyển động vi mô
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it, vi } from 'vitest';
import { createWheelBatcher, normalizeWheel, normalizeWheelLegacy } from './wheelNormalize';

describe('normalizeWheel', () => {
  it('Chrome, một nấc xuống', () => {
    const e = { detail: 0, wheelDelta: -120, wheelDeltaX: 0, wheelDeltaY: -120, deltaX: 0, deltaY: 100, deltaMode: 0 };
    expect(normalizeWheel(e)).toEqual({ spinX: 0, spinY: 1, pixelX: 0, pixelY: 100 });
  });

  it('Firefox, deltaMode dòng, theo chiều cao dòng thật', () => {
    expect(normalizeWheel({ detail: 0, deltaX: 0, deltaY: 3, deltaMode: 1 }, { lineHeight: 20 }).pixelY).toBe(60);
  });

  it('DOMMouseScroll ngang đổi trục', () => {
    expect(normalizeWheel({ detail: -3, axis: 1, HORIZONTAL_AXIS: 1 })).toMatchObject({ spinX: -3, spinY: 0, pixelX: -30 });
  });

  it('delta dương nhỏ hơn 1: bản gốc ra spin âm, bản sửa ra dương', () => {
    const e = { detail: 0, wheelDelta: 0, wheelDeltaX: 0, wheelDeltaY: 0, deltaX: 0, deltaY: 0.5, deltaMode: 0 };
    expect(normalizeWheelLegacy(e).spinY).toBe(-1);
    expect(normalizeWheel(e).spinY).toBe(1);
  });
});

describe('createWheelBatcher', () => {
  it('nhiều sự kiện, một lần đẩy ra mỗi frame', () => {
    const frames: Array<() => void> = [];
    const onWheel = vi.fn();
    const b = createWheelBatcher({ shouldHandleX: () => false, shouldHandleY: () => true, onWheel, raf: (cb) => frames.push(cb) });
    for (let i = 0; i < 5; i++) b.onWheel({ deltaX: 0, deltaY: 4, deltaMode: 0, preventDefault() {}, stopPropagation() {} });
    frames.shift()!();
    expect(onWheel).toHaveBeenCalledTimes(1);
    expect(onWheel).toHaveBeenCalledWith(0, 20);
  });

  it('chạm mép thì không preventDefault', () => {
    const pd = vi.fn();
    const b = createWheelBatcher({ shouldHandleX: () => false, shouldHandleY: () => false, onWheel: vi.fn(), raf: () => 0 });
    b.onWheel({ deltaX: 0, deltaY: 10, deltaMode: 0, preventDefault: pd, stopPropagation() {} });
    expect(pd).not.toHaveBeenCalled();
  });
});
```

:::

## So với thư viện và chuẩn web

- **`WheelEvent`** (chuẩn UI Events): `deltaX/Y/Z`, `deltaMode`; `wheelDelta` và `DOMMouseScroll` đã lỗi thời nhưng vẫn được phát để tương thích.
- **`normalize-wheel`** (npm): chính là module này tách khỏi `fixed-data-table` của Facebook, mang theo cả lỗi `< 1`; nếu bạn đang dùng nó, kiểm lại chỗ dùng `spinX/spinY`.
- **`overscroll-behavior`**: CSS chặn cuộn lan ra trang cha (và chặn kéo để làm mới trên di động) mà không cần JavaScript.
- **`scrollend` event**: báo khi cuộn (kể cả quán tính) đã dừng, thay cho mẹo `setTimeout` sau sự kiện cuộn cuối.
- **TanStack Virtual, `react-window`**: danh sách ảo dùng thanh cuộn thật của trình duyệt (một phần tử giả cao bằng cả danh sách), nên không phải chuẩn hoá wheel; chỉ những vùng cuộn tự vẽ bằng `transform` (bản đồ, bảng tính canvas) mới cần lớp như `ReactWheelHandler`.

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
- **#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình** (bài này)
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




