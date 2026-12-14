---
title: 'Học từ Facebook #20: Router SPA chạy lâu và tải JS/CSS bền bỉ'
description: 'Router facebook.com tự reload sau 50 lần điều hướng hoặc khi có bản mới, back có dự phòng; Bootloader retry có ngắt mạch, biết CSS đã áp dụng. Viết lại bằng TS.'
date: '2026-10-27T09:10'
series: facebook
seriesOrder: 20
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-router.png
tags: ['facebook', 'router', 'spa', 'code-splitting', 'reliability']
---

Một SPA như facebook.com có thể mở trong một tab **nhiều ngày liền**. Người dùng không bao giờ bấm F5. Trong lúc đó:

- Bộ nhớ tăng dần sau mỗi lần điều hướng (cache, listener quên gỡ, ảnh đã decode…).
- Đội frontend deploy 3 lần một ngày. Tab cũ vẫn chạy JS của hôm kia và gọi API theo kiểu cũ.
- Người dùng mở một link trong tab mới rồi bấm nút "←" của app. Không có gì để back cả.
- Người dùng đang viết dở một bài dài, lỡ bấm nút Back của trình duyệt. Mất sạch.
- Mạng 3G chập chờn: chunk JS của trang Ảnh tải lỗi một lần, và trang trắng xoá.

Không cái nào trong số này là "tính năng", nên hầu hết router và bundler không lo cho bạn. Router của Facebook (`buildCometRouter`) và bộ tải tài nguyên (`Bootloader`, `CSSLoader`) xử lý tất cả. Bài này đọc từng chi tiết rồi viết lại thành hai module nhỏ.

> [!TIP]
> **Tóm tắt**
> - **Reload ở lần điều hướng kế tiếp** khi có bản deploy mới, sau 50 lần điều hướng, hoặc phiên quá 2.5 ngày: lưới an toàn cho memory leak và code cũ, người dùng gần như không nhận ra. Hỏi unload hook **trước** khi reload.
> - `history.state` chỉ chứa **key**, dữ liệu route ở bộ nhớ; mất bộ nhớ (sau reload) thì dựng lại từ URL. Nút "←" của app có dự phòng khi không có lịch sử.
> - Chunk JS lỗi: retry **[200, 500]ms**, và **ngắt mạch** cho cả trang khi nhiều file lỗi gần như cùng lúc (mất mạng, CDN sập).
> - Biết chắc CSS đã **áp dụng** bằng một rule "lính gác" (sentinel) `#bootloader_x{height:42px}` + `getComputedStyle`.

## Phần 1: Router

Code gốc ở `20.Router/buildCometRouter.js` trong [facebook-codebase](https://github.com/hunghg255/facebook-codebase). Ngay đầu module là các hằng số đã nói lên gần hết câu chuyện:

```js
k = ["__cft__", "__tn__", "fnr_t", "sw_fnr_id"],   // query param tracking bị gỡ khỏi URL
m = 2.5 * 24 * 60 * 60 * 1e3,                       // 2.5 ngày
n = Date.now(),                                     // lúc router khởi tạo
q = 50,                                             // số lần điều hướng tối đa
r = 500,                                            // ms chờ popstate sau history.back()
```

### 1. Tự reload ở lần điều hướng kế tiếp

Trong hàm điều hướng (`la`), trước khi làm bất cứ điều gì:

```js
h = Date.now() - n > m;      // phiên quá 2.5 ngày
var i = F >= q,              // đã điều hướng >= 50 lần
    j = null;
b("ClientConsistency").hasPendingClientActions() && w(c)
  ? (j = "multiple_revs", …)
  : i ? j = "navigation_limit" : h && (j = "session_time_limit");
if (j != null) return Y(a, j);   // Y = goForceFullPageRedirectTo(url)
```

Thứ tự ưu tiên: **có bản mới** → **quá số lần điều hướng** → **phiên quá cũ**. Khi có lý do, router **không** `pushState` nữa mà gọi `goForceFullPageRedirectTo(url)`: tải đầy đủ **đúng trang người dùng vừa bấm**. Mẹo nằm ở thời điểm: người dùng vừa bấm sang trang khác, họ đã sẵn sàng chờ một chút, nên một lần tải lại toàn trang gần như không bị nhận ra. Không có popup "Đã có phiên bản mới, vui lòng tải lại".

Để ý trong đoạn trên, việc kiểm tra reload đứng **trước** unload hook; dữ liệu đang nhập dở khi đó chỉ còn được `beforeunload` bảo vệ. Bản viết lại đảo thứ tự này (xem phần "Viết lại").

Hàm `Y` còn ghi log (lấy mẫu bằng `Random.coinflip`) lý do reload: `navigation_limit`, `session_time_limit`, `history_back_failed`, `unmatched`… Facebook biết chính xác bao nhiêu % lần reload là do từng lý do.

**"Có bản mới" lấy từ đâu?** Module `ClientConsistency` (thư mục `Bootloader/`) nghe các response từ server. Mỗi response mang `{ rev, actions }`. Nếu `rev` khác `client_revision` của trang, `actions` được lưu lại: đó là danh sách module bị ảnh hưởng theo mức độ (2 = `softRefresh`, 3 = `hardRefresh`), và chỉ có hiệu lực nếu module đó **thật sự đã được tải** trên trang (`requireWeak`). Tức là deploy một module mà tab của bạn chưa bao giờ dùng thì không ép reload. `hasPendingClientActions()` trả `true` khi còn hành động chờ xử lý. Hàm `w(route)` loại một số loại route (`media_viewer`, `creation_flow`) khỏi việc reload vì "có bản mới": đang xem ảnh hay đang tạo bài thì không nên bị cắt ngang.

### 2. `history.state` chỉ chứa một key

```js
K = "state-key-" + Date.now(), L = { key: K };
…
window.history.scrollRestoration = "manual";
```

`history.state` chỉ là `{ key }`. Toàn bộ trạng thái của route (dữ liệu, entry point, scroll key, ref để trả focus…) nằm trong một map trong bộ nhớ `f[key]`. Lý do:

- `history.state` bị **serialize** (structured clone) và có giới hạn kích thước. Nhét object lớn vào là chậm, có khi lỗi.
- Trạng thái route chứa thứ không serialize được (hàm, ref DOM).
- Sau khi reload, bộ nhớ trống. Popstate về một entry có key lạ, router làm thế này (hàm `T`):

```js
if (c == null || !f[c]) {
  W.go(window.location.pathname + window.location.search, { navigationType: "popstate", replace: !0, target: "self" });
  return
}
```

Tức là **dựng lại trang từ URL** và thay thế entry. URL luôn là nguồn sự thật cuối cùng.

`scrollRestoration = "manual"`: trình duyệt tự khôi phục vị trí cuộn khi back thường sai với SPA (nội dung chưa render xong thì cuộn tới đâu?). Đổi lại, router phải **tự** lưu và khôi phục vị trí cuộn; Facebook làm việc này qua scroll key của từng route. Tắt `scrollRestoration` mà quên phần tự làm là người dùng bấm Back sẽ luôn bị đưa về đầu trang.

### 3. Back có fallback

Nút "←" trên giao diện của app (khác nút Back của trình duyệt) gọi:

```js
function pa() {
  G = b("uuid")();
  window.history.back();
  b("setTimeout")(oa.bind(null, G), r /* 500ms */);
}
function oa(a) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (G !== null && G === a) { /* không có popstate nào -> back thất bại */
      …; Y(parentUrl, "history_back_failed")
    }
  }))
}
```

Handler `popstate` đặt `G = null`. Nếu sau 500ms cộng 2 frame mà `G` vẫn là token cũ, nghĩa là `history.back()` **không làm gì**: trang được mở trong tab mới, hoặc từ một link ngoài. Khi đó router đưa người dùng về trang cha: trang dưới cùng của push view stack, hoặc trang "hosted", hoặc trang chính.

### 4. Unload hook: chặn rời trang

Mỗi route có `mutableState.unloadHooks`. Hàm `ra()` chạy các hook, hook nào trả về object cảnh báo thì chặn:

- **`beforeunload`** (đóng tab, F5): `preventDefault()` + `returnValue`, trình duyệt hiện hộp thoại của nó.
- **Điều hướng trong app**: hiện dialog của app với nút "Rời khỏi Trang" / "Ở lại Trang".
- **Nút Back/Forward của trình duyệt**: không "huỷ" được `popstate`, vì URL đã đổi rồi. Trong handler popstate, nếu có hook chặn, router hiện dialog với hai lựa chọn: **ở lại** thì chạy `history.pushState({ key: currentKey }, null, currentUrl)` để đưa URL về trang cũ; **rời** thì áp dụng popstate như bình thường.

```mermaid
flowchart TD
    A[navigate url] --> B{có bản mới?}
    B -- có --> R[full reload tới url]
    B -- không --> C{>= 50 lần điều hướng?}
    C -- có --> R
    C -- không --> D{phiên > 2.5 ngày?}
    D -- có --> R
    D -- không --> E{unload hook chặn?}
    E -- có --> F{người dùng đồng ý rời?}
    F -- không --> X[ở lại]
    F -- có --> G[pushState key mới]
    E -- không --> G
```

## Phần 2: Tải JS/CSS bền bỉ

### Bootloader: preload, retry, ngắt mạch

Cấu hình thật được nhúng vào trang (`Bootloader/BootloaderConfig.js`):

```js
["BootloaderConfig", [], {
  "deferBootloads": false, "highPriBootloads": true,
  "jsRetries": [200, 500], "jsRetryAbortNum": 2, "jsRetryAbortTime": 5,
  "retryQueuedBootloads": true, "silentDups": true
}, 329],
["CSSLoaderConfig", [], { "timeout": 5000, "modulePrefix": "BLCSS:", "loadEventSupported": true }, 619],
```

**Preload trước** (`Bootloader.js`, hàm `P`): mỗi tài nguyên được chèn một `<link rel="preload" as="script|style" crossOrigin="anonymous">` trước khi chèn thẻ thật. Trình duyệt bắt đầu tải ngay, kể cả khi thẻ `<script>` thật còn phải chờ (vd: chờ tier trước tải xong). Preload chỉ có lợi chính vì **khoảng chờ** đó: nếu thẻ thật được chèn ngay cùng lúc thì preload gần như không thay đổi gì.

**Retry** (hàm `R`): khi `script.onerror`:

```js
O() && h < F.length                       // còn được retry và chưa hết lượt
  ? (y.push(now), setTimeout(function () {
        if (!O()) return;
        var b = a.parentNode;
        b && (b.removeChild(a), Q(c, d, e, b))   // gỡ thẻ cũ, tạo thẻ <script> mới
     }, F[h]), x.set(f, h + 1))
  : (/* bỏ cuộc */ …, b("NetworkStatus").reportError(), …)
```

Thẻ `<script>` đã lỗi không thể "tải lại", phải tạo thẻ mới. Lần 1 chờ 200ms, lần 2 chờ 500ms, rồi bỏ cuộc và báo cho `NetworkStatus` ([bài #5](/blogs/facebook-network-status-heartbeat)) biết có lỗi mạng.

**Ngắt mạch** (hàm `O`):

```js
function O() {
  if (!H) return !1;                 // đã ngắt từ trước
  var a = y.length;                  // y: thời điểm các lần retry (toàn trang)
  if (a < G) return !0;              // G = jsRetryAbortNum = 2
  a = y[a - 1] - y[a - G];           // khoảng cách giữa 2 lần retry gần nhất
  a < aa && (warn("JS retry abort"), H = !1);   // aa = jsRetryAbortTime = 5 (ms)
  return H
}
```

Nếu 2 lần retry (của bất kỳ file nào) xảy ra **cách nhau dưới 5ms**, tức là nhiều file lỗi **cùng một lúc**, thì đó không phải "CDN chập chờn một file" mà là **mất mạng** hoặc CDN sập. Retry lúc đó chỉ tạo thêm hàng chục request vô ích và làm chậm lần phục hồi. Bootloader ngắt retry cho **cả trang** (`H = false`). Đây là một **circuit breaker** thu nhỏ.

### CSSLoader: biết chắc CSS đã ÁP DỤNG

`link.onload` cho biết file CSS đã **tải xong**. Nhưng điều bạn cần biết là rule đã được **áp dụng** chưa, để hiện component mà không bị nháy giao diện chưa có style. Ngày trước nhiều trình duyệt còn không bắn `onload` cho `<link rel=stylesheet>`. Facebook giải bằng một mẹo cực kỳ đơn giản:

1. Lúc build, **mỗi file CSS** được thêm một rule "lính gác" (sentinel) ở cuối. Mở bất kỳ file nào trong thư mục `000 CSS` của repo là thấy:

   ```css
   #bootloader_U_L3R{height:42px;}
   ```

2. Lúc tải, `CSSLoader` (hàm `q`) chèn một `<meta id="bootloader_U_L3R">` vào trang.
3. Một vòng `setInterval` **dùng chung** chạy mỗi **20ms** (hàm `p`), kiểm tra:

   ```js
   l = window.getComputedStyle ? getComputedStyle(k) : k.currentStyle;
   l && parseInt(l.height, 10) > 1 && (/* CSS đã áp dụng */ …)
   ```

   Rule sentinel đã có hiệu lực ⇔ `height` của meta là `42px`. Vì rule nằm **cuối** file, nó có hiệu lực đồng nghĩa cả file đã được parse và áp dụng.
4. **Timeout trượt** 5 giây: mỗi khi có một stylesheet về, hạn chót được gia hạn thêm 5 giây (`m = Date.now() + i`). Chỉ khi **không có gì tiến triển** trong 5 giây thì mọi stylesheet còn chờ mới bị coi là lỗi.

Còn một chi tiết: Facebook tự **dò** xem trình duyệt có bắn `onload` cho CSS không, bằng cách tải một stylesheet rỗng `data:text/css;base64,` một lần. Có thì dùng event, không thì dùng sentinel.

```mermaid
sequenceDiagram
    participant L as Loader
    participant D as DOM head
    participant C as CDN
    L->>D: link rel=preload as=script
    L->>D: script src=chunk.js
    D->>C: GET chunk.js
    C-->>D: lỗi mạng
    D->>L: onerror
    L->>L: còn lượt, cầu dao đóng, chờ 200ms
    L->>D: gỡ script cũ, chèn script mới
    D->>C: GET chunk.js
    C-->>D: 200 OK
    D->>L: onload
```

## Viết lại

### `routerHygiene.ts`

`navigate()`: hỏi unload hook trước, rồi mới quyết định reload hay `pushState`:

```ts title=src/lib/routerHygiene.ts
  async function navigate(url: string, { replace = false, state = null as unknown } = {}) {
    if (reloading) return false;
    // Hỏi unload hook TRƯỚC, kể cả khi sắp reload: không thể trông vào beforeunload
    // (iOS Safari hầu như không hiện hộp thoại), nên tự hỏi bằng dialog của app.
    const message = blockingMessage();
    if (message) {
      onEvent?.({ type: 'blocked', message });
      if (!(await confirmLeave(message))) return false;
    }
    const reason = reloadReason();
    if (reason) {
      // Điều hướng TỚI url mới bằng full page load: đúng trang người dùng muốn,
      // nhưng với JS/CSS mới và bộ nhớ sạch. `reloading` để beforeunload không hỏi lại.
      reloading = true;
      onEvent?.({ type: 'force_reload', url, reason });
      forceReload(url, reason);
      return false;
    }
    saveScroll();
    const current = entries.get(currentKey)!;
    const key = newKey();
    const index = replace ? current.index : current.index + 1;
    entries.set(key, { url, index, state, scrollY: 0 });
    if (replace) history.replaceState({ key, index }, '', url);
    else history.pushState({ key, index }, '', url);
    currentKey = key;
    navigationCount++;
    onEvent?.({ type: 'navigate', url, replace });
    emit();
    restoreScroll(0); // trang mới: lên đầu
    return true;
  }
```

Tải lại đầy đủ, kể cả khi URL chỉ khác phần `#hash`:

```ts title=src/lib/routerHygiene.ts
const withoutHash = (url: URL) => url.href.slice(0, url.href.length - url.hash.length);

/**
 * Tải lại đầy đủ tới `url`. Cẩn thận: nếu `url` chỉ khác URL hiện tại ở phần `#…` (vd hash
 * route `#/a` -> `#/b`, hoặc trùng hệt), location.assign() chỉ là "điều hướng fragment":
 * đổi hash, KHÔNG tải lại trang. Khi đó đổi URL trước rồi reload.
 */
export function hardNavigate(url: string) {
  const target = new URL(url, location.href);
  if (withoutHash(target) === withoutHash(new URL(location.href))) {
    if (target.href !== location.href) location.assign(target.href);
    location.reload();
  } else {
    location.assign(target.href);
  }
}
```

Nút Back/Forward của trình duyệt khi có unload hook chặn (giải thích ở bước 5 bên dưới):

::: spoiler Xem đoạn onPopState

```ts title=src/lib/routerHygiene.ts
  async function onPopState(event: PopStateEvent) {
    pendingBackToken = null; // back() đã thành công
    const key: string | undefined = event.state?.key;
    const entry = key ? entries.get(key) : undefined;
    // Quay về đúng entry đang hiển thị (vd: bước "hoàn tác" bên dưới): không có gì thay đổi.
    if (key && key === currentKey) return;

    if (!skipHooksOnce) {
      const message = blockingMessage();
      if (message) {
        // Trình duyệt đã đổi URL rồi, không "huỷ" popstate được. Đưa người dùng về lại entry
        // hiện tại bằng history.go(-delta) (Back: delta = -1 -> go(1); Forward: delta = +1 ->
        // go(-1)), nên không làm mất lịch sử phía trước như pushState. Nếu họ đồng ý rời thì
        // go(delta) tới đúng đích ban đầu.
        const current = entries.get(currentKey)!;
        const targetIndex = typeof event.state?.index === 'number' ? event.state.index : null;
        const delta = targetIndex === null ? null : targetIndex - current.index;
        if (delta) history.go(-delta);
        // không biết vị trí đích (entry do code khác tạo): đành đẩy lại trang hiện tại
        else history.pushState({ key: currentKey, index: current.index }, '', current.url);
        onEvent?.({ type: 'blocked', message });
        if (await confirmLeave(message)) {
          skipHooksOnce = true;
          history.go(delta || -1);
        }
        return;
      }
    }
    skipHooksOnce = false;
```

:::

::: spoiler Xem toàn bộ src/lib/routerHygiene.ts

```ts title=src/lib/routerHygiene.ts
/**
 * Những chi tiết "vệ sinh" cho router SPA chạy lâu (ý tưởng từ buildCometRouter của Facebook).
 *
 * 1. Tự reload đầy đủ ở lần điều hướng kế tiếp khi: đã điều hướng quá N lần, phiên quá cũ,
 *    hoặc server báo đã có bản deploy mới. Reload đúng lúc người dùng đang chuyển trang thì
 *    họ gần như không nhận ra. Unload hook được hỏi TRƯỚC khi reload, nên dữ liệu đang nhập dở
 *    vẫn được bảo vệ (kể cả trên iOS Safari, nơi beforeunload hầu như không hiện hộp thoại).
 * 2. history.state chỉ chứa một `key` (+ chỉ số), dữ liệu thật nằm trong bộ nhớ. Sau reload,
 *    key không còn trong bộ nhớ -> dựng lại trang từ URL.
 * 3. back() an toàn: mở link trong tab mới thì không có gì để back, nên sau một khoảng chờ
 *    mà không thấy popstate thì tự điều hướng về trang cha.
 * 4. Unload hook: chặn rời trang khi còn thay đổi chưa lưu, cả khi bấm nút Back/Forward.
 * 5. Tự lưu/khôi phục vị trí cuộn của window theo từng entry (vì đã tắt scrollRestoration).
 */

export type ReloadReason = 'navigation_limit' | 'session_time_limit' | 'new_version';

export interface RouterSnapshot {
  url: string;
  /** vị trí trong lịch sử của app, 0 = trang đầu tiên của phiên */
  index: number;
  state: unknown;
  navigationCount: number;
  newVersionAvailable: boolean;
}

export type RouterEvent =
  | { type: 'navigate'; url: string; replace: boolean }
  | { type: 'popstate'; url: string }
  | { type: 'unknown_key'; url: string }
  | { type: 'force_reload'; url: string; reason: ReloadReason }
  | { type: 'blocked'; message: string }
  | { type: 'back_no_history'; fallbackUrl: string }
  | { type: 'back_failed'; fallbackUrl: string };

/** Trả về chuỗi cảnh báo để chặn rời trang, hoặc null/undefined để cho đi. */
export type UnloadHook = () => string | null | undefined;

export interface RouterOptions {
  maxNavigations?: number;
  maxSessionAgeMs?: number;
  /** chờ popstate bao lâu sau history.back() */
  backTimeoutMs?: number;
  now?: () => number;
  /** mặc định: hardNavigate(url) */
  forceReload?: (url: string, reason: ReloadReason) => void;
  /** hỏi người dùng có muốn rời trang không; mặc định window.confirm */
  confirmLeave?: (message: string) => Promise<boolean>;
  /**
   * true (mặc định): router tắt scrollRestoration của trình duyệt và tự lưu/khôi phục
   * window.scrollY theo từng entry. false: để trình duyệt tự lo.
   */
  manageScroll?: boolean;
  onEvent?: (event: RouterEvent) => void;
}

interface Entry {
  url: string;
  index: number;
  state: unknown;
  /** vị trí cuộn của window lúc rời entry này */
  scrollY: number;
}

const withoutHash = (url: URL) => url.href.slice(0, url.href.length - url.hash.length);

/**
 * Tải lại đầy đủ tới `url`. Cẩn thận: nếu `url` chỉ khác URL hiện tại ở phần `#…` (vd hash
 * route `#/a` -> `#/b`, hoặc trùng hệt), location.assign() chỉ là "điều hướng fragment":
 * đổi hash, KHÔNG tải lại trang. Khi đó đổi URL trước rồi reload.
 */
export function hardNavigate(url: string) {
  const target = new URL(url, location.href);
  if (withoutHash(target) === withoutHash(new URL(location.href))) {
    if (target.href !== location.href) location.assign(target.href);
    location.reload();
  } else {
    location.assign(target.href);
  }
}

const currentUrl = () => location.pathname + location.search + location.hash;
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function createRouter({
  maxNavigations = 50,
  maxSessionAgeMs = 2.5 * 24 * 60 * 60 * 1000,
  backTimeoutMs = 500,
  now = Date.now,
  forceReload = hardNavigate,
  confirmLeave = async (message) => window.confirm(message),
  manageScroll = true,
  onEvent,
}: RouterOptions = {}) {
  const sessionStart = now();
  const entries = new Map<string, Entry>();
  const hooks = new Set<UnloadHook>();
  const listeners = new Set<() => void>();
  let navigationCount = 0;
  let newVersionAvailable = false;
  let keySeq = 0;
  let pendingBackToken: symbol | null = null;
  let skipHooksOnce = false;
  let reloading = false;

  const newKey = () => `state-key-${now()}-${keySeq++}`;

  // Trình duyệt tự khôi phục vị trí cuộn khi back thường sai với SPA (nội dung chưa render xong),
  // nên router tự làm: lưu scrollY khi rời entry, cuộn lại sau khi trang mới đã render.
  if (manageScroll && 'scrollRestoration' in history) history.scrollRestoration = 'manual';
  const saveScroll = () => {
    const entry = entries.get(currentKey);
    if (entry) entry.scrollY = window.scrollY;
  };
  const restoreScroll = (y: number) => {
    if (!manageScroll) return;
    // listener (useSyncExternalStore) render đồng bộ trong emit(); đợi 1 frame cho chắc
    requestAnimationFrame(() => window.scrollTo(0, y));
  };

  // Trang đầu tiên: giữ key cũ nếu có (vd: reload), luôn ghi lại để chắc chắn có key.
  const initialIndex = typeof history.state?.index === 'number' ? history.state.index : 0;
  let currentKey: string = history.state?.key ?? newKey();
  entries.set(currentKey, { url: currentUrl(), index: initialIndex, state: null, scrollY: 0 });
  history.replaceState({ key: currentKey, index: initialIndex }, '', currentUrl());

  let snapshot = makeSnapshot();
  function makeSnapshot(): RouterSnapshot {
    const entry = entries.get(currentKey)!;
    return { url: entry.url, index: entry.index, state: entry.state, navigationCount, newVersionAvailable };
  }
  const emit = () => {
    snapshot = makeSnapshot();
    listeners.forEach((listener) => listener());
  };

  const blockingMessage = () => {
    for (const hook of hooks) {
      const message = hook();
      if (message) return message;
    }
    return null;
  };

  /** Lý do phải reload đầy đủ thay vì điều hướng trong SPA, nếu có. */
  function reloadReason(): ReloadReason | null {
    if (newVersionAvailable) return 'new_version';
    if (navigationCount >= maxNavigations) return 'navigation_limit';
    if (now() - sessionStart > maxSessionAgeMs) return 'session_time_limit';
    return null;
  }

  async function navigate(url: string, { replace = false, state = null as unknown } = {}) {
    if (reloading) return false;
    // Hỏi unload hook TRƯỚC, kể cả khi sắp reload: không thể trông vào beforeunload
    // (iOS Safari hầu như không hiện hộp thoại), nên tự hỏi bằng dialog của app.
    const message = blockingMessage();
    if (message) {
      onEvent?.({ type: 'blocked', message });
      if (!(await confirmLeave(message))) return false;
    }
    const reason = reloadReason();
    if (reason) {
      // Điều hướng TỚI url mới bằng full page load: đúng trang người dùng muốn,
      // nhưng với JS/CSS mới và bộ nhớ sạch. `reloading` để beforeunload không hỏi lại.
      reloading = true;
      onEvent?.({ type: 'force_reload', url, reason });
      forceReload(url, reason);
      return false;
    }
    saveScroll();
    const current = entries.get(currentKey)!;
    const key = newKey();
    const index = replace ? current.index : current.index + 1;
    entries.set(key, { url, index, state, scrollY: 0 });
    if (replace) history.replaceState({ key, index }, '', url);
    else history.pushState({ key, index }, '', url);
    currentKey = key;
    navigationCount++;
    onEvent?.({ type: 'navigate', url, replace });
    emit();
    restoreScroll(0); // trang mới: lên đầu
    return true;
  }

  async function onPopState(event: PopStateEvent) {
    pendingBackToken = null; // back() đã thành công
    const key: string | undefined = event.state?.key;
    const entry = key ? entries.get(key) : undefined;
    // Quay về đúng entry đang hiển thị (vd: bước "hoàn tác" bên dưới): không có gì thay đổi.
    if (key && key === currentKey) return;

    if (!skipHooksOnce) {
      const message = blockingMessage();
      if (message) {
        // Trình duyệt đã đổi URL rồi, không "huỷ" popstate được. Đưa người dùng về lại entry
        // hiện tại bằng history.go(-delta) (Back: delta = -1 -> go(1); Forward: delta = +1 ->
        // go(-1)), nên không làm mất lịch sử phía trước như pushState. Nếu họ đồng ý rời thì
        // go(delta) tới đúng đích ban đầu.
        const current = entries.get(currentKey)!;
        const targetIndex = typeof event.state?.index === 'number' ? event.state.index : null;
        const delta = targetIndex === null ? null : targetIndex - current.index;
        if (delta) history.go(-delta);
        // không biết vị trí đích (entry do code khác tạo): đành đẩy lại trang hiện tại
        else history.pushState({ key: currentKey, index: current.index }, '', current.url);
        onEvent?.({ type: 'blocked', message });
        if (await confirmLeave(message)) {
          skipHooksOnce = true;
          history.go(delta || -1);
        }
        return;
      }
    }
    skipHooksOnce = false;
    saveScroll();

    if (!key || !entry) {
      // Entry từ trước khi reload (bộ nhớ đã mất) hoặc do code khác pushState:
      // dựng lại từ URL, thay thế entry hiện tại.
      const url = currentUrl();
      onEvent?.({ type: 'unknown_key', url });
      const newEntryKey = newKey();
      const index = typeof event.state?.index === 'number' ? event.state.index : 0;
      entries.set(newEntryKey, { url, index, state: null, scrollY: 0 });
      history.replaceState({ key: newEntryKey, index }, '', url);
      currentKey = newEntryKey;
      emit();
      restoreScroll(0);
      return;
    }
    currentKey = key;
    onEvent?.({ type: 'popstate', url: entry.url });
    emit();
    restoreScroll(entry.scrollY);
  }

  /**
   * Quay lại trang trước trong app; không được thì về `fallbackUrl`.
   * - index = 0: trang này là trang đầu tiên của phiên (vd: mở link từ tab mới), back sẽ
   *   rời khỏi app hoặc không làm gì -> đi thẳng tới fallback.
   * - Còn lại: history.back(), rồi sau `backTimeoutMs` + 2 frame mà chưa có popstate thì
   *   coi như back thất bại (Facebook dùng đúng cách này, với 500ms).
   */
  async function back(fallbackUrl: string) {
    const current = entries.get(currentKey)!;
    if (current.index === 0) {
      onEvent?.({ type: 'back_no_history', fallbackUrl });
      return navigate(fallbackUrl, { replace: true });
    }
    const token = Symbol('back');
    pendingBackToken = token;
    history.back();
    await new Promise((resolve) => setTimeout(resolve, backTimeoutMs));
    await nextFrame();
    await nextFrame();
    if (pendingBackToken !== token) return true;
    pendingBackToken = null;
    onEvent?.({ type: 'back_failed', fallbackUrl });
    return navigate(fallbackUrl, { replace: true });
  }

  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (reloading) return;
    const message = blockingMessage();
    if (message) {
      event.preventDefault();
      // trình duyệt hiện thông báo mặc định của nó, không dùng chuỗi này
      event.returnValue = message;
    }
  };

  window.addEventListener('popstate', onPopState);
  window.addEventListener('beforeunload', onBeforeUnload);

  return {
    navigate,
    back,
    /** Gọi khi server báo có bản deploy mới (header, polling /version.json, websocket…). */
    markNewVersionAvailable() {
      newVersionAvailable = true;
      emit();
    },
    addUnloadHook(hook: UnloadHook) {
      hooks.add(hook);
      return () => {
        hooks.delete(hook);
      };
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    destroy() {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
    },
  };
}

export type Router = ReturnType<typeof createRouter>;
```

:::

#### Đi qua code

1. **`reloadReason()`** giữ đúng thứ tự ưu tiên của Facebook, nhưng `navigate()` hỏi **unload hook trước**. Không thể trông vào `beforeunload` để bảo vệ bản nháp: iOS Safari hầu như không hiện hộp thoại đó. Người dùng chọn "rời" thì mới reload; cờ `reloading` chặn `beforeunload` hỏi thêm một lần nữa khi chính router chủ động reload.
2. **`hardNavigate()`** sửa một lỗi mình gặp khi chạy demo, và lỗi này rộng hơn tưởng tượng: theo thuật toán điều hướng của HTML, URL mới chỉ khác URL hiện tại ở phần `#…` (kể cả **khác** fragment, vd hash route `#/a` → `#/b`, chứ không chỉ trùng hệt) là "điều hướng fragment": `location.assign()` chỉ đổi hash, **không tải lại trang**. Hàm so hai URL sau khi bỏ hash; trùng thì đổi URL rồi gọi `location.reload()`.
3. **Vị trí cuộn.** Vì đã tắt `scrollRestoration`, router tự lưu `window.scrollY` vào entry hiện tại trước khi rời đi, và sau popstate thì cuộn về đúng chỗ (đợi một frame để trang đã render). Trang mới thì lên đầu. Không muốn router đụng vào cuộn thì truyền `manageScroll: false`.
4. **`{ key, index }` trong `history.state`.** Facebook chỉ lưu `key`. Mình lưu thêm `index` (vị trí trong lịch sử của app) để `back()` biết ngay "đây là trang đầu tiên của phiên" mà không cần gọi `history.back()` rồi chờ 500ms. Trong iframe (như demo nhúng trong blog), gọi `history.back()` khi app không có lịch sử sẽ đưa **cả trang blog** quay lại, nên kiểm tra trước là bắt buộc. Timeout 500ms vẫn được giữ cho các trường hợp `index` không đáng tin.
5. **`onPopState` khi hook chặn.** Trình duyệt đã đổi URL, không "huỷ" được. Bản viết lại tính `delta = index đích − index hiện tại` (Back là −1, Forward là +1, nhảy nhiều bước qua menu lịch sử thì lớn hơn) và gọi `history.go(-delta)` để **quay về** entry hiện tại ngay, rồi mới hỏi. Popstate của lần quay về này trỏ đúng `currentKey`, nên bị bỏ qua. Đồng ý rời thì `history.go(delta)` tới đúng đích ban đầu. Cách đầu tiên mình viết là `pushState` lại trang hiện tại như Facebook: với nút **Forward** nó sai, vì `pushState` xoá toàn bộ lịch sử phía trước, và sau khi đồng ý rời, `history.back()` lại đưa người dùng về trang cũ thay vì trang đích. Facebook cũng chỉ đẩy lại khi người dùng chọn ở lại.
6. **Key lạ** (sau reload, hoặc do code khác `pushState`): dựng entry mới từ URL hiện tại bằng `replaceState`, giống hàm `T` của Facebook.

### `resilientLoader.ts`

Cầu dao và retry của `loadScript`:

```ts title=src/lib/resilientLoader.ts
  /** Còn được phép retry không? Đồng thời là "cầu dao": nhiều retry dồn dập thì ngắt hẳn. */
  function canRetry(name: string) {
    if (!retriesEnabled) return false;
    if (retryTimes.length < breakerCount) return true;
    const span = retryTimes[retryTimes.length - 1] - retryTimes[retryTimes.length - breakerCount];
    if (span < breakerWindowMs) {
      retriesEnabled = false;
      onEvent?.({ type: 'breaker-open', name });
    }
    return retriesEnabled;
  }
```

Phần `onerror` của `loadScript`: mỗi lần thử tạo thẻ `<script>` mới, lỗi thì hỏi cầu dao rồi hẹn lần thử sau.

::: spoiler Xem nhánh onerror của loadScript

```ts title=src/lib/resilientLoader.ts
        script.onerror = () => {
          if (attempt < retryDelays.length && canRetry(name)) {
            retryTimes.push(performance.now());
            const delay = retryDelays[attempt];
            attempt++;
            onEvent?.({ type: 'retry', name, attempt, delay });
            setTimeout(() => {
              // kiểm tra lại: trong lúc chờ có thể cầu dao đã ngắt vì file khác
              if (!canRetry(name)) return fail();
              // thẻ <script> đã lỗi không tải lại được, phải tạo thẻ mới
              script.remove();
              inject();
            }, delay);
          } else {
            fail();
          }
        };
```

:::

Vòng poll sentinel dùng chung cho mọi stylesheet:

```ts title=src/lib/resilientLoader.ts
  function poll() {
    const now = performance.now();
    if (now >= deadline) {
      // Không có stylesheet nào về trong `cssTimeoutMs` gần nhất: coi như tất cả đều lỗi.
      pendingCss.forEach(({ meta, start, reject }, name) => {
        meta.remove();
        onEvent?.({ type: 'css-timeout', name, ms: Math.round(now - start) });
        reject(new Error(`CSS "${name}" không được áp dụng sau ${cssTimeoutMs}ms`));
      });
      pendingCss.clear();
    } else {
      pendingCss.forEach(({ meta, start, resolve }, name) => {
        // <meta> mặc định display:none, nhưng getComputedStyle vẫn trả về giá trị đã tính
        // của height: '42px' khi rule sentinel đã được áp dụng, 'auto' khi chưa.
        if (parseInt(getComputedStyle(meta).height, 10) > 1) {
          meta.remove();
          pendingCss.delete(name);
          // có tiến triển -> gia hạn cho các file còn lại (giống CSSLoader của FB)
          deadline = now + cssTimeoutMs;
          onEvent?.({ type: 'css-applied', name, ms: Math.round(now - start) });
          resolve();
        }
      });
    }
    if (pendingCss.size === 0) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
  }
```

::: spoiler Xem toàn bộ src/lib/resilientLoader.ts

```ts title=src/lib/resilientLoader.ts
/**
 * Tải JS/CSS động bền bỉ (ý tưởng từ Bootloader + CSSLoader của Facebook).
 *
 * - <link rel="preload"> trước, rồi mới tới thẻ thật. Chỉ có lợi khi thẻ thật bị trễ (vd: chờ
 *   tier trước như Bootloader); ở đây thẻ thật được chèn ngay nên preload gần như không đổi gì,
 *   giữ lại để minh hoạ. Preload và thẻ thật phải cùng `crossOrigin` để không tải hai lần.
 * - Script lỗi: thử lại sau [200, 500]ms (giá trị jsRetries của Facebook).
 * - Ngắt mạch: nếu `breakerCount` lần retry dồn vào trong `breakerWindowMs` (rất nhiều file lỗi
 *   CÙNG LÚC = mất mạng/CDN sập) thì tắt retry cho cả trang, tránh "bão" request vô ích.
 * - CSS: biết chắc CSS đã ÁP DỤNG bằng một rule "lính gác" (sentinel) trong chính file CSS,
 *   kiểm tra bằng getComputedStyle mỗi 20ms, có timeout.
 */

export type LoaderEvent =
  | { type: 'preload'; name: string; url: string }
  | { type: 'attempt'; name: string; url: string; attempt: number }
  | { type: 'retry'; name: string; attempt: number; delay: number }
  | { type: 'breaker-open'; name: string }
  | { type: 'success'; name: string; ms: number; attempts: number }
  | { type: 'error'; name: string; ms: number; attempts: number }
  | { type: 'css-applied'; name: string; ms: number }
  | { type: 'css-timeout'; name: string; ms: number };

export interface ResilientLoaderOptions {
  retryDelays?: number[];
  /** số lần retry tối thiểu nằm trong cửa sổ để ngắt mạch */
  breakerCount?: number;
  breakerWindowMs?: number;
  cssTimeoutMs?: number;
  cssPollMs?: number;
  preload?: boolean;
  onEvent?: (event: LoaderEvent) => void;
}

/** id của phần tử lính gác cho một stylesheet */
export const sentinelId = (name: string) => `css_sentinel_${name.replace(/[^a-z0-9]/gi, '_')}`;
/** rule cần chèn vào cuối file CSS lúc build (Facebook: #bootloader_<hash>{height:42px}) */
export const sentinelRule = (name: string) => `#${sentinelId(name)}{height:42px}`;

type UrlSource = string | ((attempt: number) => string);
const resolveUrl = (src: UrlSource, attempt: number) => (typeof src === 'function' ? src(attempt) : src);

export function createResilientLoader({
  retryDelays = [200, 500],
  breakerCount = 2,
  breakerWindowMs = 5,
  cssTimeoutMs = 5000,
  cssPollMs = 20,
  preload = true,
  onEvent,
}: ResilientLoaderOptions = {}) {
  const retryTimes: number[] = [];
  let retriesEnabled = true;
  const preloaded = new Set<string>();

  /** Còn được phép retry không? Đồng thời là "cầu dao": nhiều retry dồn dập thì ngắt hẳn. */
  function canRetry(name: string) {
    if (!retriesEnabled) return false;
    if (retryTimes.length < breakerCount) return true;
    const span = retryTimes[retryTimes.length - 1] - retryTimes[retryTimes.length - breakerCount];
    if (span < breakerWindowMs) {
      retriesEnabled = false;
      onEvent?.({ type: 'breaker-open', name });
    }
    return retriesEnabled;
  }

  function preloadOnce(name: string, url: string, as: 'script' | 'style') {
    if (!preload || preloaded.has(url)) return;
    preloaded.add(url);
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = as;
    link.href = url;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
    onEvent?.({ type: 'preload', name, url });
  }

  function loadScript(name: string, src: UrlSource): Promise<void> {
    preloadOnce(name, resolveUrl(src, 0), 'script');
    const start = performance.now();
    return new Promise((resolve, reject) => {
      let attempt = 0;
      const inject = () => {
        const url = resolveUrl(src, attempt);
        const script = document.createElement('script');
        script.src = url;
        script.async = true;
        script.crossOrigin = 'anonymous';
        onEvent?.({ type: 'attempt', name, url, attempt });
        script.onload = () => {
          onEvent?.({ type: 'success', name, ms: Math.round(performance.now() - start), attempts: attempt + 1 });
          resolve();
        };
        script.onerror = () => {
          if (attempt < retryDelays.length && canRetry(name)) {
            retryTimes.push(performance.now());
            const delay = retryDelays[attempt];
            attempt++;
            onEvent?.({ type: 'retry', name, attempt, delay });
            setTimeout(() => {
              // kiểm tra lại: trong lúc chờ có thể cầu dao đã ngắt vì file khác
              if (!canRetry(name)) return fail();
              // thẻ <script> đã lỗi không tải lại được, phải tạo thẻ mới
              script.remove();
              inject();
            }, delay);
          } else {
            fail();
          }
        };
        document.head.appendChild(script);
      };
      const fail = () => {
        onEvent?.({ type: 'error', name, ms: Math.round(performance.now() - start), attempts: attempt + 1 });
        reject(new Error(`Không tải được script "${name}"`));
      };
      inject();
    });
  }

  // ---- CSS: một vòng poll dùng chung cho mọi stylesheet đang chờ ----
  const pendingCss = new Map<
    string,
    { meta: HTMLMetaElement; start: number; resolve: () => void; reject: (error: Error) => void }
  >();
  let deadline = 0;
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  function poll() {
    const now = performance.now();
    if (now >= deadline) {
      // Không có stylesheet nào về trong `cssTimeoutMs` gần nhất: coi như tất cả đều lỗi.
      pendingCss.forEach(({ meta, start, reject }, name) => {
        meta.remove();
        onEvent?.({ type: 'css-timeout', name, ms: Math.round(now - start) });
        reject(new Error(`CSS "${name}" không được áp dụng sau ${cssTimeoutMs}ms`));
      });
      pendingCss.clear();
    } else {
      pendingCss.forEach(({ meta, start, resolve }, name) => {
        // <meta> mặc định display:none, nhưng getComputedStyle vẫn trả về giá trị đã tính
        // của height: '42px' khi rule sentinel đã được áp dụng, 'auto' khi chưa.
        if (parseInt(getComputedStyle(meta).height, 10) > 1) {
          meta.remove();
          pendingCss.delete(name);
          // có tiến triển -> gia hạn cho các file còn lại (giống CSSLoader của FB)
          deadline = now + cssTimeoutMs;
          onEvent?.({ type: 'css-applied', name, ms: Math.round(now - start) });
          resolve();
        }
      });
    }
    if (pendingCss.size === 0) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
  }

  function waitForSentinel(name: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const meta = document.createElement('meta');
      meta.id = sentinelId(name);
      document.head.appendChild(meta);
      deadline = performance.now() + cssTimeoutMs;
      pendingCss.set(name, { meta, start: performance.now(), resolve, reject });
      pollTimer ??= setInterval(poll, cssPollMs);
    });
  }

  /**
   * detect:
   * - 'event': dùng link.onload/onerror (trình duyệt hiện đại đều hỗ trợ)
   * - 'sentinel': kiểm tra rule lính gác; dùng khi không tin được sự kiện load
   *   (CSS nạp qua @import, CSS-in-JS, trình duyệt cũ) hoặc muốn chắc rule đã ÁP DỤNG.
   */
  function loadStyle(name: string, href: string, { detect = 'event' as 'event' | 'sentinel' } = {}) {
    preloadOnce(name, href, 'style');
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    // PHẢI cùng crossOrigin với thẻ preload, nếu không "credentials mode" khác nhau và trình
    // duyệt bỏ bản preload, tải file lần thứ hai.
    link.crossOrigin = 'anonymous';
    link.href = href;
    const start = performance.now();
    const done =
      detect === 'sentinel'
        ? waitForSentinel(name)
        : new Promise<void>((resolve, reject) => {
            link.onload = () => {
              onEvent?.({ type: 'css-applied', name, ms: Math.round(performance.now() - start) });
              resolve();
            };
            link.onerror = () => reject(new Error(`Không tải được CSS "${name}"`));
          });
    document.head.appendChild(link);
    return done;
  }

  return {
    loadScript,
    loadStyle,
    isRetryEnabled: () => retriesEnabled,
  };
}

/**
 * Retry cho dynamic import(). Theo spec HTML, một module tải lỗi có thể bị ghi nhớ trong
 * "module map", nên import lại ĐÚNG URL cũ có thể thất bại ngay mà không gửi request.
 * Vì vậy factory nhận số lần thử để có thể đổi URL (vd: thêm ?retry=n).
 */
export async function importWithRetry<T>(
  factory: (attempt: number) => Promise<T>,
  { retryDelays = [200, 500], onRetry }: { retryDelays?: number[]; onRetry?: (attempt: number, error: unknown) => void } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await factory(attempt);
    } catch (error) {
      if (attempt >= retryDelays.length) throw error;
      onRetry?.(attempt + 1, error);
      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}
```

:::

Chú ý:

- **`canRetry()` vừa hỏi vừa ngắt.** Giống `O()`: lần gọi phát hiện 2 retry dồn dập sẽ tắt `retriesEnabled` vĩnh viễn cho loader đó. `retryTimes` là **toàn cục** cho loader chứ không theo từng file, vì cầu dao nhìn sức khoẻ của **cả mạng**.
- **Kiểm tra lại sau khi chờ.** Trong 200ms chờ retry, file khác có thể làm cầu dao ngắt. Callback `setTimeout` gọi lại `canRetry()` trước khi tạo thẻ mới (Facebook cũng gọi `O()` lần thứ hai ở đúng chỗ này).
- **Sentinel dùng `<meta>`.** `<meta>` mặc định `display: none`, nhưng `getComputedStyle` vẫn trả về **giá trị đã tính** của `height`: `"42px"` khi rule đã áp dụng, `"auto"` khi chưa. Không cần phần tử hiển thị.
- **Preload ở đây gần như không có tác dụng**: thẻ thật được chèn ngay sau preload, không có khoảng chờ nào để tận dụng. Mình giữ lại để minh hoạ cách Bootloader làm; trong app của bạn, chỉ preload khi thẻ thật bị trì hoãn (chờ tier trước, chờ người dùng mở tab). Preload và thẻ thật phải có **cùng** `crossOrigin`, nếu không trình duyệt tải file hai lần; bản viết lại đặt `anonymous` cho preload, `<script>` lẫn `<link rel=stylesheet>`.
- **`importWithRetry`** cho `import()` động: theo spec HTML, module tải lỗi có thể được ghi nhớ trong "module map", nên `import()` lại **đúng URL đó** có thể lỗi ngay mà không gửi request. Factory nhận số lần thử để bạn thêm `?retry=n` nếu cần.

## Demo

**Router**: 3 trang, giới hạn 5 lần điều hướng (Facebook: 50). Thử:

- Bấm "← Quay lại" ngay khi mở: không có lịch sử nên về trang chủ, không rời app.
- Vào "Soạn bài", gõ gì đó, rồi bấm sang trang khác: dialog "Rời khỏi trang?" hiện ra.
- Bấm qua lại cho tới lần thứ 6: trang reload thật, ô vàng báo lý do `navigation_limit`.
- "Giả lập deploy mới" hoặc "Tua thời gian +3 ngày", rồi bấm một trang bất kỳ: reload với lý do tương ứng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/spa-router" title="Demo spa-router" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/spa-router" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/routerHygiene.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/routerHygiene.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

**Tải tài nguyên**: CDN giả trả về URL hỏng `n` lần đầu. "Mất mạng" cho 4 file lỗi gần như cùng lúc để thấy cầu dao ngắt (demo dùng cửa sổ 50ms thay vì 5ms cho ổn định trên mọi máy). Hai nút CSS so sánh có và không có rule sentinel.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/resilient-loading" title="Demo resilient-loading" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/resilient-loading" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/resilientLoader.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/resilientLoader.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Tại sao không làm cách khác?

**"Hiện banner 'Có phiên bản mới, bấm để tải lại'?"** Nhiều app làm vậy, và tỉ lệ người bấm thấp. Người dùng phải tự quyết định ngắt việc đang làm. Reload **ở lần điều hướng kế tiếp** thì không ai phải quyết định gì.

**"Reload ngay khi có bản mới?"** Mất dữ liệu đang nhập, mất vị trí đang đọc. Không bao giờ nên làm.

**"Sao lại giới hạn số lần điều hướng? Cứ sửa hết memory leak là được."** Ở quy mô hàng nghìn engineer, luôn có ai đó vừa thêm một leak. Reload định kỳ là **lưới an toàn** giới hạn hậu quả của mọi leak chưa tìm ra. Người dùng chăm chỉ có thể chạm mốc 50 trong một buổi, nhưng nhờ reload đúng lúc chuyển trang, họ gần như không nhận ra; với app của bạn, hãy chọn con số theo số liệu điều hướng thật.

**"Sao không retry vô hạn với exponential backoff?"** Code-splitting chunk khác với API: người dùng đang **nhìn màn hình trắng** chờ nó. 2 lần retry nhanh (200ms, 500ms) xử lý được lỗi thoáng qua; lỗi kéo dài hơn thì nên hiện thông báo lỗi và để `NetworkStatus` lo việc phát hiện khi có mạng lại.

**"`link.onload` đủ rồi, cần gì sentinel?"** Ngày nay đa số trình duyệt hỗ trợ `onload` cho stylesheet. Sentinel vẫn hữu ích khi: CSS được nạp gián tiếp (`@import`, CSS-in-JS chèn `<style>`), bạn muốn chắc **rule** đã áp dụng (không chỉ file đã tải), hoặc kiểm tra microfrontend nào đã nạp CSS của nó. Ý tưởng cũng dùng được trong test: chờ tới khi một biến CSS có giá trị.

## Edge case và cạm bẫy

- **Reload trong iframe.** `location.assign()` trong iframe chỉ tải lại iframe, đúng như mong muốn (demo trong blog hoạt động như vậy). Nhưng `history.back()` trong iframe dùng chung lịch sử với trang cha: luôn kiểm tra `index` trước khi gọi.
- **Hash route.** Như đã nói, `location.assign()` tới URL chỉ khác phần `#…` không reload. Dùng `hardNavigate()`.
- **Service worker cache.** Reload để lấy bản mới vô ích nếu service worker vẫn trả về `index.html` cũ. Kết hợp với `registration.update()` và chiến lược network-first cho HTML.
- **Đếm điều hướng.** Facebook không đếm mọi lần, ví dụ điều hướng có `target: "self"` hay một số loại route thì bỏ qua. Mở/đóng một dialog có cập nhật URL không nên tính như một trang.
- **`beforeunload` trên mobile.** Safari iOS hầu như không hiện hộp thoại `beforeunload`. Đừng dựa vào nó để bảo vệ dữ liệu: **lưu nháp** vào `localStorage` / IndexedDB song song.
- **Preload trùng.** Gọi `loadScript` nhiều lần cho cùng URL thì chỉ preload một lần (Set `preloaded`). Bootloader còn dedupe ở cấp module (`silentDups`).
- **CORS và `crossOrigin`.** Preload với `crossorigin="anonymous"` mà thẻ thật không có (hoặc ngược lại) thì trình duyệt **tải hai lần**, vì "credentials mode" khác nhau. Facebook đặt cùng cờ `nc` cho cả hai thẻ; bản viết lại đặt `anonymous` cho preload, script và stylesheet.
- **Rule sentinel lúc build.** Rule phải nằm **cuối** mỗi file CSS. Với Vite, một plugin nhỏ là đủ (xem mục "Dùng trong dự án").
- **`importWithRetry` và bundler.** Thêm `?retry=n` vào URL chunk là việc của bundler, không dễ làm từ code ứng dụng. Thực tế phổ biến hơn: bắt lỗi chunk rồi **reload trang một lần** (có cờ trong `sessionStorage` để không lặp vô hạn).

## So với công cụ hiện đại

- **Vite** bắn sự kiện `vite:preloadError` trên `window` khi tải chunk động lỗi. Tài liệu của Vite gợi ý chính cách xử lý ở trên: nghe sự kiện đó và `window.location.reload()`. Cách này cùng tinh thần "reload khi có bản mới" của Facebook, vì lỗi chunk thường do vừa deploy (file cũ đã bị xoá khỏi CDN).
- **Navigation API** (`navigation.navigate()`, sự kiện `navigate` với `intercept()`, `navigation.entries()`, `navigation.canGoBack`) giải quyết gọn nhiều vấn đề ở đây: biết có thể back hay không mà không cần tự lưu `index`, chặn điều hướng trong cùng document. Chromium đã hỗ trợ từ lâu và các trình duyệt khác đang/đã bổ sung; tình trạng hiện tại (10/2026) xem ở [caniuse](https://caniuse.com/mdn-api_navigation) trước khi dựa hoàn toàn vào nó.
- **React Router / TanStack Router** lo phần khớp route và tải dữ liệu, nhưng không có sẵn reload theo số lần điều hướng hay phiên quá cũ. Bạn có thể gắn `reloadReason()` vào chỗ điều hướng (vd: `navigate` wrapper hoặc `<Link>` tuỳ biến).

## Dùng trong dự án

Báo "có bản mới" bằng một header từ server, gắn vào lớp fetch:

```ts
const router = createRouter({ maxNavigations: 50 });

const BUILD_ID = import.meta.env.VITE_BUILD_ID;
export async function api(input: RequestInfo, init?: RequestInit) {
  const res = await fetch(input, init);
  const serverBuild = res.headers.get('x-build-id');
  if (serverBuild && serverBuild !== BUILD_ID) router.markNewVersionAvailable();
  return res;
}

// Vite: chunk lỗi (thường do vừa deploy) -> reload, nhưng tối đa 1 lần mỗi 10 phút để không lặp vô hạn.
// Lưu thời điểm thay vì cờ true/false: cờ không bao giờ được xoá thì lần deploy sau tab này không tự phục hồi.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('reloaded-for-chunk-at') ?? 0);
  if (Date.now() - last < 10 * 60_000) return;
  sessionStorage.setItem('reloaded-for-chunk-at', String(Date.now()));
  event.preventDefault();
  location.reload();
});
```

Chèn rule sentinel vào cuối mỗi file CSS lúc build (plugin Vite, tên sentinel lấy theo tên file):

::: spoiler Xem plugin Vite chèn sentinel (bản phác)

```ts
import type { Plugin } from 'vite';
import { sentinelRule } from './src/lib/resilientLoader';

export function cssSentinel(): Plugin {
  return {
    name: 'css-sentinel',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          const name = file.fileName.replace(/^.*\//, '').replace(/\.css$/, '');
          file.source = `${file.source}\n${sentinelRule(name)}`;
        }
      }
    },
  };
}
```

:::

Chặn rời trang khi có thay đổi chưa lưu:

```tsx
useEffect(() => {
  if (!isDirty) return;
  return router.addUnloadHook(() => 'Bạn có thay đổi chưa lưu. Rời trang?');
}, [isDirty]);
```

## Kiểm thử

::: spoiler Ví dụ test Vitest (bản phác, không có trong repo)

Test router chạy được với jsdom; test loader cần trình duyệt thật vì jsdom không tải `<script>`, nên chạy nó bằng Vitest browser mode hoặc Playwright:

```ts
it('reload ở lần điều hướng thứ N+1', async () => {
  const forceReload = vi.fn();
  const router = createRouter({ maxNavigations: 2, forceReload });
  await router.navigate('/a');
  await router.navigate('/b');
  expect(forceReload).not.toHaveBeenCalled();
  await router.navigate('/c');
  expect(forceReload).toHaveBeenCalledWith('/c', 'navigation_limit');
  router.destroy();
});

it('ngắt retry khi nhiều file lỗi gần như cùng lúc', async () => {
  const events: string[] = [];
  const loader = createResilientLoader({ breakerWindowMs: 50, onEvent: (e) => events.push(e.type) });
  const broken = () => 'http://127.0.0.1:9/khong-ton-tai.js';
  await Promise.allSettled(['a', 'b', 'c'].map((name) => loader.loadScript(name, broken)));
  expect(events).toContain('breaker-open');
  expect(loader.isRetryEnabled()).toBe(false);
});
```

Phần CSS sentinel cần trình duyệt thật (jsdom không áp dụng stylesheet ngoài), nên test bằng Playwright: tải một stylesheet có rule sentinel, chờ promise resolve, kiểm tra `getComputedStyle` của phần tử mục tiêu.

:::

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
- **#20 Router SPA bền bỉ & tải chunk có retry** (bài này)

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




