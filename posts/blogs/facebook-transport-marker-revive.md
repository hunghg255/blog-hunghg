---
title: 'Học từ Facebook #260: Hồi sinh payload từ server, dấu __m, __lazy, __rc, __map trong JSON thành module, hàm, Map và Set'
description: 'JSON chỉ chở được chuỗi, số, mảng và object. Nhưng phản hồi của facebook.com cần trao cho client cả module, hàm nạp lười, phần tử DOM, Map và Set. Server gửi những object có khoá đặc biệt, và một hàm 50 dòng ở client đi khắp payload thay từng dấu bằng giá trị sống. Bài này đọc replaceTransportMarkers, cách nó thay tại chỗ, cái hộp __bbox chặn việc duyệt, lỗi khi gọi không có khoá, và viết lại có test.'
date: '2026-12-18T16:00'
series: facebook
seriesOrder: 260
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-transport-marker-revive.png
tags: ['facebook', 'json', 'serialization', 'module', 'ssr']
---

Bài mở đầu series đã đọc hệ module `__d`/`require` và `requireCond` của facebook.com, còn [#222](/blogs/facebook-deferred-module-priority) đọc tham chiếu tới module chưa tải. Câu hỏi còn lại: khi server trả về một phản hồi (một đoạn BigPipe, kết quả `AsyncRequest`, định nghĩa một route), làm sao nó nói với client "chỗ này là component `LikeButton`", "chỗ này là một `Map`", "chỗ này là phần tử có id `u_0_5`"? JSON không có kiểu nào như vậy.

Câu trả lời là quy ước: server gửi một object có khoá đặc biệt, ví dụ `{ "__m": "LikeButton" }`, gọi là **dấu** (transport marker). Client chạy `replaceTransportMarkers` trên cả payload trước khi dùng, thay mỗi dấu bằng giá trị sống tương ứng.

> [!TIP]
> **Tóm tắt**
> - Hàm đi đệ quy khắp payload và **thay tại chỗ**: nó nhận object cha và khoá, rồi gán `cha[khoá] = giá trị mới`.
> - `__m` thành module; thêm `__lazy` thì thành hàm được ghi nhớ, chỉ nạp module ở lần gọi đầu.
> - `__jsr`, `__dr` thành tham chiếu tải sau; `__rc` là module chọn theo điều kiện ở server, kèm ghi log "đã thấy" mỗi mã một lần.
> - `__e` thành phần tử theo id; `__rel`, `__bigPipeContext` lấy từ ngữ cảnh của lần gọi.
> - `__bbox` mở hộp mà không duyệt vào trong.
> - Object thường: duyệt con trước, rồi mới đổi `__map` thành `Map`, `__set` thành `Set`.
> - Gọi không có khoá thì dấu ở gốc bị ghi vào khoá `undefined`, nên nơi gọi bọc payload trong `{ data: payload }`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/transport-markers" title="Demo hồi sinh payload từ server" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/transport-markers" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/transportMarkers.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/transportMarkers.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bên trái là một payload có đủ loại dấu, bên phải là kết quả. Bấm "Hồi sinh payload": log cho thấy module nào được nạp, ô "Module đã nạp" là 4 (`LikeButton`, `DarkTheme` hai lần qua hai dấu `__rc`, `ShareCounter` nằm trong `Map`), nhưng `ShareDialog` chưa được nạp vì nó có `__lazy`. Ô "Lần ghi đã thấy" là 1 dù mã `gk_dark_mode` xuất hiện hai lần. `comment` vẫn là object thô, kể cả dấu `__m` bên trong, vì nó nằm trong `__bbox`. Bấm "Gọi dialog()" hai lần: lần đầu nạp `ShareDialog`, lần hai không nạp lại.

## Facebook làm thế nào?

Toàn bộ hàm, rút gọn và đổi tên biến:

```js
// replaceTransportMarkers (rút gọn, tên đặt lại)
const exposed = new Set();
function revive(ctx, holder, key) {
  const v = key !== undefined ? holder[key] : holder;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) revive(ctx, v, i); return; }
  if (!v || typeof v !== 'object') return;
  if (v.__m) holder[key] = v.__lazy ? memoize(require.bind(null, v.__m)) : require(v.__m);
  else if (v.__jsr) holder[key] = new JSResourceReference(v.__jsr);
  else if (v.__dr) holder[key] = new RequireDeferredReference(v.__dr);
  else if (v.__rc) {
    holder[key] = v.__rc[0] === null ? null : require(v.__rc[0]);
    if (v.__rc[1] && !exposed.has(v.__rc[1])) { exposed.add(v.__rc[1]); queuePost('require_cond_exposure_logging', { identifier: v.__rc[1] }); }
  }
  else if (v.__e) holder[key] = ge(v.__e);                 // getElementById
  else if (v.__rel) holder[key] = ctx.relativeTo;
  else if (v.__bigPipeContext) holder[key] = ctx.bigPipeContext;
  else if (v.__bbox) holder[key] = v.__bbox;
  else {
    for (const k in v) revive(ctx, v, k);
    if (v.__map) holder[key] = new Map(v.__map);
    else if (v.__set) holder[key] = new Set(v.__set);
    else if (v.__imm) holder[key] = require('immutable')[v.__imm.method](v.__imm.value);
  }
}
```

Nơi gọi, ví dụ trong bộ xử lý định nghĩa module của BigPipe và khi nhận một tham chiếu module:

```js
// nơi gọi (rút gọn)
const box = { data: payload };
replaceTransportMarkers({ relativeTo: root }, box);         // không truyền khoá
// ...
const c = { module: { ...ref } };
replaceTransportMarkers({ relativeTo: null }, c, 'module'); // có khoá
```

`AsyncRequest` gọi nó trên `response.payload` khi yêu cầu bật cờ thay dấu và phản hồi không phải hộp thoại lỗi.

## Bên trong: vì sao thay tại chỗ, và vì sao phải bọc

Hàm không trả về gì. Nó cần `holder` và `key` vì dấu là một object, còn giá trị mới (module, `Map`, phần tử) là một thứ khác hẳn: không thể "biến" object `{ __m: 'X' }` thành module `X`, chỉ có thể cho chỗ đang trỏ tới nó trỏ sang module. Thay tại chỗ cũng tránh dựng lại cả cây payload: phần không có dấu giữ nguyên tham chiếu.

Hệ quả: nếu chính payload là một dấu (`{ "__m": "Root" }`), không có cha nào để gán. Dòng đầu đọc `holder` khi `key` là `undefined`, nhưng nhánh `__m` vẫn gán `holder[undefined] = ...`, tức là tạo một khoá tên `"undefined"` trên chính object dấu, còn biến của nơi gọi vẫn trỏ vào object dấu cũ. Đó là lý do nơi gọi luôn bọc: `{ data: payload }` cho dấu ở gốc một cái cha. Bản viết lại đóng gói việc bọc trong `reviveValue`.

Thứ tự trong nhánh object thường cũng có chủ ý: duyệt hết con trước, rồi mới `new Map(v.__map)`. `__map` là một mảng cặp `[khoá, giá trị]` nằm ngay trong object, nên lượt duyệt con đã hồi sinh các dấu bên trong cặp. Nếu đổi thứ tự, `Map` sẽ chứa object dấu thay vì module.

`__bbox` thì ngược lại: mở hộp và **không** duyệt vào. Tôi đoán đây là chỗ server đặt dữ liệu không cần hồi sinh, ví dụ kết quả GraphQL lớn hay nội dung người dùng, để vừa đỡ tốn công duyệt vừa không lỡ biến một chuỗi người dùng gõ có dạng `{"__m": ...}` thành lời gọi `require`.

## Viết lại

Bản viết lại gom trạng thái vào một class `Reviver` (tập mã đã ghi log là của từng reviver, không phải biến toàn cục), nhận `requireModule` và các hàm khác qua ngữ cảnh để chạy được trong test, và bỏ `__imm` (Immutable.js) và `__bigPipeContext`.

::: spoiler `src/lib/transportMarkers.ts`: hồi sinh dấu trong payload JSON thành giá trị sống
```ts /**
 * Hồi sinh payload JSON từ server: server không gửi được hàm, Map, Set hay phần tử DOM qua JSON, nên nó
 * gửi "dấu" (marker), là object có một khoá đặc biệt, và client thay mỗi dấu bằng giá trị sống.
 *
 * - `{ __m: 'Tên' }` thành module `Tên`; thêm `__lazy: true` thì thành hàm, chỉ nạp module ở lần gọi đầu.
 * - `{ __jsr: ref }`, `{ __dr: ref }`: tham chiếu tới tài nguyên tải sau (do `ctx.resource` dựng).
 * - `{ __rc: [tên | null, mã] }`: module chọn theo điều kiện ở server; ghi "đã thấy" mã đó đúng một lần.
 * - `{ __e: id }` thành phần tử theo id, `{ __rel: 1 }` thành phần tử gốc của yêu cầu.
 * - `{ __bbox: x }` thành `x` và KHÔNG duyệt tiếp vào trong: phần dữ liệu đã đóng gói, không chứa dấu.
 * - Object thường: duyệt con trước, rồi `__map` thành `Map`, `__set` thành `Set` (nên dấu nằm trong
 *   cặp khoá/giá trị cũng được hồi sinh).
 * - Thay tại chỗ: hàm nhận object cha và khoá. Bản gốc gọi không có khoá thì ghi vào khoá `undefined`,
 *   nên nơi gọi phải bọc payload trong `{ data: payload }`. `reviveValue` ở đây làm sẵn việc bọc đó.
 *
 * Ý tưởng từ replaceTransportMarkers của Facebook. Đây là bản viết lại.
 */

export interface ReviveContext {
  requireModule: (name: string) => unknown;
  relativeTo?: unknown;
  getElement?: (id: string) => unknown;
  resource?: (kind: 'jsr' | 'deferred', ref: unknown) => unknown;
  onExposure?: (id: string) => void;
}

type Holder = Record<string | number, unknown>;

export class Reviver {
  private ctx: ReviveContext;
  private exposed = new Set<string>();
  visited = 0;

  constructor(ctx: ReviveContext) {
    this.ctx = ctx;
  }

  /** Hồi sinh `holder[key]` tại chỗ. */
  revive(holder: Holder, key: string | number) {
    this.visited++;
    const v = holder[key];
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) this.revive(v as unknown as Holder, i);
      return;
    }
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, any>;
    const c = this.ctx;
    if (o.__m) {
      const name = o.__m as string;
      if (o.__lazy) {
        let done = false;
        let mod: unknown;
        holder[key] = () => (done ? mod : ((done = true), (mod = c.requireModule(name))));
      } else holder[key] = c.requireModule(name);
    } else if (o.__jsr) holder[key] = c.resource ? c.resource('jsr', o.__jsr) : o.__jsr;
    else if (o.__dr) holder[key] = c.resource ? c.resource('deferred', o.__dr) : o.__dr;
    else if (o.__rc) {
      const [name, id] = o.__rc as [string | null, string | undefined];
      holder[key] = name === null ? null : c.requireModule(name);
      if (id && !this.exposed.has(id)) {
        this.exposed.add(id);
        c.onExposure?.(id);
      }
    } else if (o.__e) holder[key] = c.getElement ? c.getElement(o.__e) : null;
    else if (o.__rel) holder[key] = c.relativeTo;
    else if (o.__bbox) holder[key] = o.__bbox;
    else {
      for (const k in o) this.revive(o, k);
      if (o.__map) holder[key] = new Map(o.__map);
      else if (o.__set) holder[key] = new Set(o.__set);
    }
  }

  /** Hồi sinh cả một giá trị, kể cả khi chính nó là một dấu. */
  reviveValue<T = unknown>(value: unknown): T {
    const box: Holder = { data: value };
    this.revive(box, 'data');
    return box.data as T;
  }
}
```
:::

## Đi qua code

**`ReviveContext`**: `requireModule` là bắt buộc; `getElement`, `resource`, `onExposure`, `relativeTo` tuỳ chọn. Không có `resource` thì `__jsr`/`__dr` giữ nguyên giá trị tham chiếu thô.

**`revive(holder, key)`** bám sát bản gốc, chỉ luôn có khoá. `visited` đếm số nút đã đi qua cho demo.

**Nhánh `__lazy`** tự ghi nhớ bằng cờ `done` thay vì dùng `memoize`: lần gọi đầu gọi `requireModule`, các lần sau trả kết quả cũ, kể cả khi kết quả là `undefined`.

**Nhánh `__rc`**: `[tên | null, mã]`. Tên `null` nghĩa là điều kiện ở server chọn "không có module nào". Mã đi vào `exposed` để `onExposure` chỉ chạy một lần mỗi mã, như hàng đợi log của bản gốc.

**`reviveValue(value)`** bọc giá trị vào `{ data }`, hồi sinh, rồi trả `data`.

## Tại sao không làm cách khác?

- **`JSON.parse(text, reviver)`.** Hàm reviver của `JSON.parse` được gọi từ dưới lên cho mọi cặp khoá/giá trị và có thể trả giá trị mới, nên làm được `__m`, `__map`. Nhưng payload ở đây thường đã là object (đến từ một đoạn `<script>` hay đã được parse ở tầng mạng), và `JSON.parse` không có cách bỏ qua một nhánh như `__bbox`: nó luôn duyệt hết.
- **Định dạng có kiểu như superjson, devalue, hay React Flight.** superjson gửi kèm một bảng "đường dẫn → kiểu"; devalue có cả chế độ sinh mã JavaScript; luồng React Server Components có các ký hiệu riêng cho tham chiếu module client. Cùng ý tưởng, đầy đủ hơn. Quy ước của Facebook thì tối giản: một khoá, một ý nghĩa.
- **Server gửi tên module, client tự `require` khi dùng.** Mỗi chỗ dùng phải biết trường nào là tên module. Dấu đặt thông tin kiểu ngay trong dữ liệu, nên một hàm duy nhất xử lý được mọi phản hồi.

## Edge case và cạm bẫy

- **Dấu ở gốc khi gọi không có khoá.** Như trên: giá trị mới bị gán vào khoá `undefined` của object dấu. Luôn bọc, hoặc dùng `reviveValue`.
- **Dữ liệu người dùng trùng tên khoá.** Một object do người dùng nhập có khoá `__m` sẽ bị coi là dấu và kích hoạt `require` với tên người dùng chọn. Server phải không bao giờ để nội dung người dùng đi ra ngoài `__bbox` mà giữ nguyên khoá. Ở client, `requireModule` chỉ nên tra trong danh sách module đã biết, không bao giờ nạp tên tuỳ ý.
- **`__rc` với cùng mã ở nhiều phản hồi.** Tập `exposed` sống suốt vòng đời trang ở bản gốc, nên mỗi mã chỉ được ghi một lần cho cả trang. Bản viết lại ghi một lần cho mỗi `Reviver`; muốn giống bản gốc thì dùng chung một reviver.
- **Object vòng.** Payload JSON không có vòng, nhưng nếu ai đó chạy hàm trên một object dựng tay có vòng, đệ quy không dừng. Không có giới hạn độ sâu.
- **`__e` khi phần tử chưa có.** Phần tử theo id phải đã nằm trong document lúc hồi sinh, nếu không giá trị là `null`. BigPipe bảo đảm thứ tự đó bằng cách gửi HTML trước script.
- **`for...in`** duyệt cả khoá kế thừa đếm được. Với object từ JSON thì không có, nhưng với object dựng có prototype riêng thì có.

## Dùng trong dự án

Server component trả về tên island cần hydrate:

```ts
import { Reviver } from './transportMarkers';

const islands = { Counter: () => import('./islands/Counter'), Chart: () => import('./islands/Chart') };
const reviver = new Reviver({
  requireModule: (name) => {
    const load = islands[name as keyof typeof islands];
    if (!load) throw new Error(`island lạ: ${name}`);
    return load;
  },
  getElement: (id) => document.getElementById(id),
});

const payload = reviver.reviveValue<{ mounts: { el: HTMLElement; load: () => Promise<unknown> }[] }>(window.__PAYLOAD__);
for (const m of payload.mounts) m.load().then((mod) => mount(mod, m.el));
```

Danh sách `islands` là danh sách trắng: tên không có trong đó thì ném lỗi, không bao giờ nạp tuỳ ý.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it, vi } from 'vitest';
import { Reviver } from './transportMarkers';

const make = () => {
  const loads: string[] = [];
  const onExposure = vi.fn();
  const r = new Reviver({ requireModule: (n) => (loads.push(n), { name: n }), onExposure, relativeTo: 'ROOT', getElement: (id) => '#' + id });
  return { r, loads, onExposure };
};

describe('Reviver', () => {
  it('thay __m, __rel, __e tại chỗ', () => {
    const { r } = make();
    const out = r.reviveValue<any>({ a: { __m: 'Button' }, b: { __rel: 1 }, c: [{ __e: 'x' }] });
    expect(out).toEqual({ a: { name: 'Button' }, b: 'ROOT', c: ['#x'] });
  });

  it('__lazy chỉ nạp ở lần gọi đầu', () => {
    const { r, loads } = make();
    const out = r.reviveValue<any>({ d: { __m: 'Dialog', __lazy: true } });
    expect(loads).toEqual([]);
    out.d();
    out.d();
    expect(loads).toEqual(['Dialog']);
  });

  it('__rc ghi đã thấy một lần cho mỗi mã, tên null cho ra null', () => {
    const { r, onExposure } = make();
    const out = r.reviveValue<any>([{ __rc: ['Dark', 'gk1'] }, { __rc: [null, 'gk1'] }]);
    expect(out[1]).toBeNull();
    expect(onExposure).toHaveBeenCalledTimes(1);
  });

  it('hồi sinh dấu bên trong __map trước khi dựng Map', () => {
    const { r } = make();
    const out = r.reviveValue<any>({ m: { __map: [['k', { __m: 'Mod' }]] } });
    expect(out.m).toBeInstanceOf(Map);
    expect(out.m.get('k')).toEqual({ name: 'Mod' });
  });

  it('__bbox mở hộp mà không duyệt vào', () => {
    const { r, loads } = make();
    const out = r.reviveValue<any>({ e: { __bbox: { raw: { __m: 'KhongNap' } } } });
    expect(out.e).toEqual({ raw: { __m: 'KhongNap' } });
    expect(loads).toEqual([]);
  });

  it('dấu ở gốc vẫn được thay nhờ reviveValue', () => {
    const { r } = make();
    expect(r.reviveValue({ __m: 'Root' })).toEqual({ name: 'Root' });
  });
});
```
:::

## So với thư viện và chuẩn web

- **`JSON.parse` reviver** và **`structuredClone`**: chuẩn web; `structuredClone` chép được `Map`, `Set`, `Date` giữa các ngữ cảnh cùng trình duyệt, nhưng không qua mạng.
- **superjson** (thường dùng với tRPC), **devalue** (SvelteKit), **seroval** (SolidStart): tuần tự hoá có kiểu, có hỗ trợ vòng và tham chiếu lặp.
- **React Server Components / Flight**: luồng dữ liệu có ký hiệu riêng cho tham chiếu module client và promise; cùng bài toán "server chỉ chỗ cần nạp code".
- Trong series: [bài mở đầu: hệ module và requireCond](/blogs/learn-from-facebook-source-code), [#222 tham chiếu tới module chưa tải](/blogs/facebook-deferred-module-priority).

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

- **#260 Hồi sinh dấu đánh dấu trong payload server** (bài này)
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




