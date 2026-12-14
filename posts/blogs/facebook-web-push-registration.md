---
title: 'Học từ Facebook #147: Web Push không chỉ là subscribe một lần, đồng bộ mỗi lần tải trang và bấm thông báo thì về đúng tab'
description: 'Đăng ký Web Push trông như ba dòng: xin quyền, pushManager.subscribe, gửi endpoint lên server. Mã thật của Facebook cho thấy phần khó nằm ở sau: endpoint đổi mà không báo, người dùng chặn trong cài đặt trình duyệt, server và trình duyệt lệch nhau, và bấm vào thông báo thì phải hỏi tab đang mở có chịu chuyển trang không. Bài này đọc PushRegistration và các module đi kèm, chỉ ra hai lỗi nhỏ, rồi viết lại thành một bộ đăng ký có bảng quyết định khi tải trang và một vòng hỏi đáp qua MessageChannel.'
date: '2026-12-14T01:10'
series: facebook
seriesOrder: 147
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-web-push-registration.png
tags: ['facebook', 'web-push', 'service-worker', 'notifications', 'pwa']
---

Hướng dẫn Web Push nào cũng có cùng ba bước: xin quyền thông báo, gọi `registration.pushManager.subscribe()`, gửi `endpoint` và hai khoá lên server. Làm xong là có thông báo.

Rồi vài tuần sau, một số người dùng không nhận được gì nữa. Có người đã chặn thông báo trong cài đặt trình duyệt, server không biết và vẫn gửi. Có người được push service cấp endpoint mới, server vẫn giữ endpoint cũ. Có người bấm vào thông báo, trình duyệt mở **thêm** một tab trong khi tab Facebook đang mở sẵn, hoặc tệ hơn, chuyển tab đang có bài viết soạn dở sang trang khác.

Mã Facebook xử lý những chuyện đó trong một nhóm module: `PushRegistration` (trong `18.js`), `PushRegistrationUtils`, `BrowserPushMessageHandler`, `BrowserPushVisibilityChanger` và `ServiceWorkerRegistration`. Bài này đọc chúng và viết lại phần dùng được ở mọi trang.

> [!TIP]
> **Tóm tắt**
> - **Xin quyền và đăng ký service worker cùng lúc**: `Promise.all` của hai việc, để hộp hỏi quyền không phải đợi service worker cài xong.
> - **Đồng bộ mỗi lần tải trang**: còn subscription thì gửi lại cho server (endpoint có thể đã đổi); mất subscription mà quyền vẫn còn thì đăng ký lại không hỏi; server tưởng đang bật mà trình duyệt đã chặn thì báo server tắt.
> - **Endpoint chuẩn hoá**: Chrome đời cũ tách `subscriptionId` khỏi `endpoint`, phải nối lại.
> - **Bấm thông báo**: service worker gửi lệnh "chuyển trang" tới cửa sổ qua cổng `MessageChannel`; cửa sổ từ chối nếu đang có thay đổi chưa lưu, chỉ nhận URL hợp lệ, và trả lời qua cổng đó.
> - **Hai lỗi nhỏ**: cờ "đang đăng ký" không bao giờ được hạ khi thành công; hàm huỷ đăng ký gọi báo tắt **ngay**, không đợi `unsubscribe` xong.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/web-push" title="Demo web-push" loading="lazy" style="height: 980px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/web-push" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/webPush.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/webPush.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo chỉ **đọc** khả năng thật của trình duyệt bạn (có `PushManager` không, quyền đang là gì) và không bật hộp hỏi quyền. Phần đăng ký dùng một môi trường mô phỏng để bạn bấm "push service đổi endpoint" hay "chặn trong cài đặt" mà không cần server push thật. Phần bấm thông báo dùng `MessageChannel` thật giữa hai "tab" giả.

## Facebook làm thế nào?

### Đăng ký service worker một lần

`ServiceWorkerRegistration` giữ **promise** đăng ký trong biến module, nên mọi nơi gọi đều nhận cùng một promise, không đăng ký lại. Nó đăng ký với `updateViaCache: 'all'`, tức là để cache HTTP quyết định lúc nào tải lại script service worker. Cùng module còn cài đặt phương thức thanh toán cho Facebook Pay qua service worker, phần đó không liên quan ở đây.

### PushRegistration.register

Luồng đăng ký:

1. Chạy song song: đăng ký service worker và `Notification.requestPermission`. Bản gốc dùng dạng callback của `requestPermission` (dạng trả promise ra đời sau, một số trình duyệt cũ chỉ có callback).
2. Quyền khác `granted` thì dừng.
3. `pushManager.subscribe({ userVisibleOnly: true })`. Khoá `applicationServerKey` (VAPID) chỉ được thêm khi một cờ tính năng (gatekeeper) bật.
4. Gửi endpoint đã chuẩn hoá cùng `appId` lên server.

Một cờ nội bộ đánh dấu "đang đăng ký" để hai lần bấm liền nhau không subscribe hai lần. Cờ được hạ khi lỗi, nhưng **không được hạ khi thành công**. Hệ quả: trong cùng một lần tải trang, sau một lần đăng ký thành công, mọi lần gọi đăng ký sau đều bị bỏ qua, kể cả khi người dùng vừa tắt rồi bật lại.

### Kiểm tra khi tải trang

Hàm kiểm tra (`isPushRegistered` và phần gọi nó) chạy khi trang tải:

- Có subscription: nếu tham số gọi hàm cho phép thì gửi lại endpoint cho server. Push service có quyền đổi endpoint bất cứ lúc nào, và server có thể đã xoá bản ghi (ví dụ sau khi gửi thất bại). Gửi lại rẻ hơn nhiều so với để lệch. Nếu không gửi lại, hàm bật `BrowserPushVisibilityChanger` để báo service worker khi tab hiện.
- Không có subscription, nhưng server nói máy này đang bật: nếu quyền vẫn là `granted` thì đăng ký lại; nếu không thì báo server tắt để server ngừng gửi.
- Chính việc đọc subscription lỗi: báo server tắt (nếu server đang tưởng bật), và theo một tham số khác thì gỡ luôn service worker đang điều khiển trang.

Hàm cũng đăng ký trình xử lý tin nhắn chuyển trang (`BrowserPushMessageHandler.registerRedirectHandler`) ngay đầu, nói ở phần sau.

### Huỷ đăng ký

`unregisterPushOnly` lấy subscription, gọi `unsubscribe()`, rồi báo server tắt. Mã gốc viết phần sau dạng `.then(d.$5(a, c, !0))`: biểu thức trong `then` được **gọi ngay** để lấy giá trị truyền vào, thay vì truyền một hàm. Báo tắt chạy song song với `unsubscribe`, không đợi. Thường không sao, nhưng nếu `unsubscribe` thất bại thì server đã tưởng là tắt.

### Chuẩn hoá endpoint

`PushRegistrationUtils.normalizeSubscriptionEndpoint`: nếu subscription có `subscriptionId` riêng và `endpoint` chưa kết thúc bằng id đó thì nối vào. Đây là di sản của Chrome thời đầu hỗ trợ Push, khi id còn nằm ở thuộc tính riêng.

### Bấm vào thông báo

Script service worker không nằm trong bộ mã (nó được phục vụ riêng), nhưng phía cửa sổ thì có:

- `BrowserPushMessageHandler` nghe `message` từ service worker. Chỉ nhận tin từ `navigator.serviceWorker.controller` hoặc cùng origin.
- Với lệnh `REDIRECT`, nó gọi `window.onbeforeunload()` để xem trang có muốn chặn rời đi không (có thay đổi chưa lưu). Chỉ khi hàm đó trả `undefined` mới coi là đồng ý.
- Nó trả lời `ACK` qua `ports[0]` của sự kiện, tức là cổng `MessageChannel` mà service worker gửi kèm, rồi kiểm scheme và tên miền của URL trước khi chuyển trang.
- `BrowserPushVisibilityChanger` gửi `WINDOW_VISIBLE` cho service worker khi tab hiện, để service worker biết tab nào đang được xem.

## Bên trong: vì sao phải hỏi tab trước khi chuyển

Trong `notificationclick`, service worker có thể lấy danh sách cửa sổ bằng `clients.matchAll({ type: 'window' })` và gọi `client.navigate(url)`. Nhưng `navigate` không hỏi trang: bài viết soạn dở mất luôn. Gửi một tin nhắn và đợi trả lời cho phép **trang tự quyết**: trang biết mình có thay đổi chưa lưu, service worker thì không.

`MessageChannel` biến tin nhắn một chiều thành hỏi đáp: service worker giữ `port1`, gửi `port2` kèm tin. Trang trả lời trên `port2`, câu trả lời về đúng người hỏi, không lẫn với tin nhắn khác. Nếu trang không trả lời (tab đang treo, phiên bản cũ không có handler), service worker hết giờ đợi và chuyển sang tab khác hoặc mở cửa sổ mới.

## Viết lại

::: spoiler `src/lib/webPush.ts`: bộ đăng ký có bảng quyết định, hỏi đáp chuyển trang qua MessageChannel

```ts
/**
 * Web Push phía trang: đăng ký, đồng bộ lại với server mỗi lần tải trang,
 * và bắt tay "bấm thông báo thì mở đúng tab" giữa service worker và cửa sổ.
 * Ý tưởng từ PushRegistration, PushRegistrationUtils, BrowserPushMessageHandler
 * của Facebook; đây là bản viết lại, không phải mã của Meta.
 */

export type Permission = 'default' | 'granted' | 'denied';

/** Phần của PushSubscription mà ta cần. Chrome rất cũ còn có subscriptionId tách riêng. */
export interface SubscriptionLike {
  endpoint: string;
  subscriptionId?: string;
  toJSON?: () => { keys?: Record<string, string> };
  unsubscribe?: () => Promise<boolean>;
}

/** Chrome trước khi gộp: endpoint không chứa subscriptionId, phải nối vào. */
export function normalizeEndpoint(sub: SubscriptionLike): string {
  const { endpoint, subscriptionId } = sub;
  if (subscriptionId && !endpoint.endsWith('/' + subscriptionId)) return endpoint + '/' + subscriptionId;
  return endpoint;
}

/** Dữ liệu gửi server: endpoint chuẩn hoá và hai khoá p256dh/auth để mã hoá payload. */
export function registrationPayload(sub: SubscriptionLike, appId: string) {
  return {
    appId,
    endpoint: normalizeEndpoint(sub),
    keys: sub.toJSON?.().keys ?? null,
  };
}

/** Khoá VAPID dạng base64url -> Uint8Array cho applicationServerKey. */
export function urlBase64ToUint8Array(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type SyncAction =
  /** Có subscription: gửi lại cho server (endpoint có thể đã đổi, server có thể đã xoá). */
  | 'resend'
  /** Không có subscription nhưng quyền đã cấp: đăng ký lại, không hỏi người dùng. */
  | 'resubscribe'
  /** Người dùng muốn nhận nhưng trình duyệt chặn hoặc chưa cấp: báo server tắt. */
  | 'report-disabled'
  | 'nothing';

/**
 * Bảng quyết định khi tải trang, theo isPushRegistered của bản gốc.
 * `serverWantsPush`: server đang tin là máy này bật thông báo.
 */
export function decideOnLoad(s: { permission: Permission; hasSubscription: boolean; serverWantsPush: boolean }): SyncAction {
  if (s.hasSubscription) return 'resend';
  if (!s.serverWantsPush) return 'nothing';
  return s.permission === 'granted' ? 'resubscribe' : 'report-disabled';
}

export interface PushEnv {
  permission: () => Permission;
  requestPermission: () => Promise<Permission>;
  getSubscription: () => Promise<SubscriptionLike | null>;
  subscribe: (opts: { userVisibleOnly: true; applicationServerKey?: Uint8Array }) => Promise<SubscriptionLike>;
  send: (path: 'register' | 'disable', body: unknown) => Promise<void>;
}

export function createPushRegistrar(env: PushEnv, cfg: { appId: string; vapidKey?: string }) {
  let inFlight: Promise<SubscriptionLike> | null = null;

  /** Một lần đăng ký tại một thời điểm; lần gọi thứ hai dùng chung promise. */
  function register(): Promise<SubscriptionLike> {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      const perm = env.permission() === 'default' ? await env.requestPermission() : env.permission();
      if (perm !== 'granted') throw new Error('Người dùng không cấp quyền thông báo');
      const sub = await env.subscribe({
        userVisibleOnly: true,
        ...(cfg.vapidKey ? { applicationServerKey: urlBase64ToUint8Array(cfg.vapidKey) } : {}),
      });
      await env.send('register', registrationPayload(sub, cfg.appId));
      return sub;
    })().finally(() => {
      // Bản gốc không bao giờ hạ cờ "đang đăng ký" khi thành công.
      inFlight = null;
    });
    return inFlight;
  }

  async function syncOnLoad(serverWantsPush: boolean): Promise<SyncAction> {
    let sub: SubscriptionLike | null = null;
    try {
      sub = await env.getSubscription();
    } catch {
      if (serverWantsPush) await env.send('disable', { appId: cfg.appId, fromBrowserSettings: false });
      return serverWantsPush ? 'report-disabled' : 'nothing';
    }
    const action = decideOnLoad({ permission: env.permission(), hasSubscription: !!sub, serverWantsPush });
    if (action === 'resend' && sub) await env.send('register', registrationPayload(sub, cfg.appId));
    else if (action === 'resubscribe') await register();
    else if (action === 'report-disabled') await env.send('disable', { appId: cfg.appId, fromBrowserSettings: false });
    return action;
  }

  /** Tắt: chờ unsubscribe xong rồi mới báo server (bản gốc gọi cả hai cùng lúc). */
  async function unregister(): Promise<boolean> {
    const sub = await env.getSubscription();
    if (!sub) return false;
    await sub.unsubscribe?.();
    await env.send('disable', { appId: cfg.appId, fromBrowserSettings: true });
    return true;
  }

  return { register, syncOnLoad, unregister };
}

/* ---------- Bấm thông báo: SW hỏi cửa sổ có chịu chuyển trang không ---------- */

export interface RedirectRequest {
  command: 'redirect';
  url: string;
}

export interface RedirectAck {
  command: 'ack';
  success: boolean;
}

/** Chỉ cho chuyển tới http(s) cùng origin. Bản gốc kiểm scheme và tên miền Facebook. */
export function isAllowedRedirect(url: string, origin: string): boolean {
  try {
    const u = new URL(url, origin);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === origin;
  } catch {
    return false;
  }
}

/**
 * Phía cửa sổ: trả lời yêu cầu chuyển trang qua cổng MessageChannel.
 * Từ chối nếu đang có thay đổi chưa lưu, để SW mở cửa sổ mới thay vì đè lên.
 */
export function answerRedirect(
  req: RedirectRequest,
  port: { postMessage: (m: RedirectAck) => void },
  win: { hasUnsavedChanges: () => boolean; origin: string; navigate: (url: string) => void },
): boolean {
  const ok = !win.hasUnsavedChanges() && isAllowedRedirect(req.url, win.origin);
  port.postMessage({ command: 'ack', success: ok });
  if (ok) win.navigate(req.url);
  return ok;
}

export interface ClientLike {
  id: string;
  visibilityState: 'visible' | 'hidden';
  focused: boolean;
  postMessage: (msg: RedirectRequest, transfer: MessagePort[]) => void;
  focus?: () => Promise<unknown>;
}

/** Hỏi một cửa sổ qua MessageChannel, hết giờ coi như từ chối. */
export function askClient(client: ClientLike, url: string, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => {
      ch.port1.close();
      resolve(false);
    }, timeoutMs);
    ch.port1.onmessage = (e: MessageEvent<RedirectAck>) => {
      clearTimeout(timer);
      ch.port1.close();
      resolve(e.data?.command === 'ack' && e.data.success === true);
    };
    client.postMessage({ command: 'redirect', url }, [ch.port2]);
  });
}

/**
 * Phía service worker (notificationclick): thử các cửa sổ đang mở, cửa sổ
 * đang focus rồi tới đang hiện trước; không cửa sổ nào nhận thì mở cửa sổ mới.
 */
export async function routeNotificationClick(
  clients: ClientLike[],
  url: string,
  openWindow: (url: string) => Promise<unknown>,
  timeoutMs = 1000,
): Promise<{ via: 'existing' | 'new'; clientId?: string }> {
  const ranked = clients
    .slice()
    .sort((a, b) => Number(b.focused) - Number(a.focused) || Number(b.visibilityState === 'visible') - Number(a.visibilityState === 'visible'));
  for (const c of ranked) {
    if (await askClient(c, url, timeoutMs)) {
      await c.focus?.();
      return { via: 'existing', clientId: c.id };
    }
  }
  await openWindow(url);
  return { via: 'new' };
}
```

:::

## Đi qua code

- **`decideOnLoad`** là bảng quyết định thuần, bốn kết quả: `resend`, `resubscribe`, `report-disabled`, `nothing`. Tách ra để kiểm thử từng ô mà không cần trình duyệt.
- **`createPushRegistrar(env, cfg)`** nhận một `env` gồm năm hàm (đọc quyền, xin quyền, lấy và tạo subscription, gửi server). Trong trình duyệt, `env` bọc `Notification` và `pushManager`; trong test hay demo, `env` là đối tượng giả.
- **`register`** giữ một promise `inFlight`: lần gọi thứ hai trong lúc đang chạy nhận lại promise đó. `finally` hạ cờ cả khi thành công lẫn thất bại, sửa lỗi của bản gốc.
- **`syncOnLoad`** đọc subscription; nếu chính việc đọc lỗi (service worker hỏng) mà server đang tưởng bật thì báo tắt. Sau đó làm theo `decideOnLoad`.
- **`unregister`** `await` `unsubscribe()` rồi mới báo server, sửa lỗi gọi ngay của bản gốc. Tham số `fromBrowserSettings` phân biệt người dùng tắt trong trang với trình duyệt chặn, để server thống kê hoặc không hỏi lại.
- **`answerRedirect`** là phía cửa sổ: từ chối khi có thay đổi chưa lưu hoặc URL không hợp lệ, luôn trả lời (để service worker khỏi đợi hết giờ), rồi mới chuyển trang.
- **`askClient`** là phía service worker cho một cửa sổ: tạo `MessageChannel`, gửi `port2`, đợi trả lời hoặc hết giờ, đóng cổng.
- **`routeNotificationClick`** sắp cửa sổ theo đang focus rồi đang hiện, hỏi lần lượt, cửa sổ đầu tiên đồng ý thì focus nó; không ai đồng ý thì `openWindow`. Thứ tự ưu tiên này là lựa chọn của bản viết lại, vì mã service worker của Facebook không có trong bộ mã.

## Tại sao không làm cách khác?

- **Chỉ subscribe một lần, lưu cờ "đã đăng ký" trong localStorage.** Cờ đó không biết endpoint đã đổi hay người dùng đã chặn. Nguồn sự thật là `pushManager.getSubscription()` và `Notification.permission`, đọc lại mỗi lần tải trang.
- **Nghe sự kiện `pushsubscriptionchange` trong service worker.** Đặc tả có sự kiện này để báo endpoint đổi, nhưng hỗ trợ không đồng đều giữa các trình duyệt. Gửi lại khi tải trang là lưới an toàn chạy ở mọi nơi; có thể dùng cả hai.
- **Hỏi quyền ngay khi tải trang.** Trình duyệt ngày càng chặn hoặc thu nhỏ hộp hỏi quyền không đi kèm thao tác người dùng. Bản gốc chỉ xin quyền trong `register`, gọi từ nút bật.
- **`client.navigate()` thẳng.** Mất dữ liệu chưa lưu, và không cho trang kiểm tra URL.

## Edge case và cạm bẫy

- **`userVisibleOnly: true` là bắt buộc trên Chrome**: mỗi push phải hiện một thông báo. Service worker nhận push rồi im lặng có thể bị trình duyệt hiện thông báo mặc định thay.
- **`applicationServerKey`**: Chrome hiện nay đòi khoá VAPID khi subscribe. Đổi khoá VAPID thì subscription cũ phải huỷ và tạo lại; subscribe với khoá khác khi đang có subscription sẽ lỗi.
- **Quyền `denied` là vĩnh viễn với trang.** Trang không thể hỏi lại; chỉ người dùng mở cài đặt trình duyệt mới đổi được. Đừng hiện nút "bật" như thể bấm là được.
- **Safari trên iOS** chỉ hỗ trợ Web Push cho web app đã thêm vào màn hình chính. Kiểm tra `'PushManager' in window` và chế độ hiển thị trước khi hiện nút.
- **Hết giờ đợi trả lời.** Hỏi lần lượt từng cửa sổ, mỗi cửa sổ tốn tối đa một khoảng hết giờ. Trình duyệt chỉ cho mở cửa sổ mới trong lúc xử lý cú click thông báo, nên tổng thời gian đợi phải ngắn; dùng `event.waitUntil` cho toàn bộ chuỗi.
- **Kiểm tra nguồn tin nhắn.** Phía cửa sổ chỉ nhận lệnh từ service worker của mình (`event.source` là controller) và chỉ chuyển tới URL cùng origin. Một lệnh chuyển trang tuỳ ý là lỗ hổng open redirect.
- **`onbeforeunload` gọi trực tiếp.** Bản gốc gọi hàm gán ở `window.onbeforeunload`. Trang dùng `addEventListener('beforeunload', …)` thì cách đó không thấy; tốt hơn là trang tự cung cấp một hàm "có thay đổi chưa lưu không" như `hasUnsavedChanges` trong bản viết lại.

## Dùng trong dự án

```ts
const reg = await navigator.serviceWorker.register('/sw.js');
const registrar = createPushRegistrar(
  {
    permission: () => Notification.permission,
    requestPermission: () => Notification.requestPermission(),
    getSubscription: () => reg.pushManager.getSubscription(),
    subscribe: (o) => reg.pushManager.subscribe(o),
    send: (path, body) => fetch(`/api/push/${path}`, { method: 'POST', body: JSON.stringify(body) }).then(() => {}),
  },
  { appId: 'web', vapidKey: VAPID_PUBLIC_KEY },
);

// Mỗi lần tải trang, sau khi biết server có đang bật cho máy này không:
await registrar.syncOnLoad(serverSaysEnabled);

// Nút "Bật thông báo":
button.onclick = () => registrar.register();
```

Trong service worker:

```ts
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) =>
      routeNotificationClick(list as unknown as ClientLike[], url, (u) => self.clients.openWindow(u), 800),
    ),
  );
});
```

`WindowClient` có `focused` và `visibilityState`, đúng hai thứ `routeNotificationClick` dùng để sắp xếp.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { createPushRegistrar, decideOnLoad, normalizeEndpoint } from './webPush';

test('bảng quyết định khi tải trang', () => {
  expect(decideOnLoad({ permission: 'granted', hasSubscription: true, serverWantsPush: false })).toBe('resend');
  expect(decideOnLoad({ permission: 'granted', hasSubscription: false, serverWantsPush: true })).toBe('resubscribe');
  expect(decideOnLoad({ permission: 'denied', hasSubscription: false, serverWantsPush: true })).toBe('report-disabled');
  expect(decideOnLoad({ permission: 'default', hasSubscription: false, serverWantsPush: false })).toBe('nothing');
});

test('nối subscriptionId kiểu Chrome cũ', () => {
  expect(normalizeEndpoint({ endpoint: 'https://push/send', subscriptionId: 'abc' })).toBe('https://push/send/abc');
  expect(normalizeEndpoint({ endpoint: 'https://push/send/abc', subscriptionId: 'abc' })).toBe('https://push/send/abc');
});

test('hai lần bấm liền dùng chung một lần đăng ký, lần sau tạo mới', async () => {
  let subs = 0;
  const env = {
    permission: () => 'granted' as const,
    requestPermission: async () => 'granted' as const,
    getSubscription: async () => null,
    subscribe: async () => ({ endpoint: `e${++subs}` }),
    send: async () => {},
  };
  const r = createPushRegistrar(env, { appId: 'x' });
  const [a, b] = await Promise.all([r.register(), r.register()]);
  expect(a).toBe(b);
  await r.register();
  expect(subs).toBe(2);
});
```

:::

Phần `routeNotificationClick` kiểm thử được trong Node vì Node có `MessageChannel`: tạo vài client giả, mỗi client trả lời qua `answerRedirect` hoặc im lặng, rồi kiểm tra cửa sổ nào được chọn.

## So với thư viện và chuẩn web

- **Push API và Notifications API** là chuẩn W3C; `pushsubscriptionchange` có trong đặc tả Push API nhưng nên kiểm tra hỗ trợ trên trình duyệt mục tiêu.
- **Firebase Cloud Messaging (bản web)** bọc việc subscribe và quản lý token, và có cơ chế làm mới token; phía service worker vẫn phải tự xử lý `notificationclick`.
- Trong series: [#48](/blogs/facebook-realtime-publish-snapshot) (snapshot và push thời gian thực), [#83](/blogs/facebook-tab-subdomain-lease-longpoll) (chia việc giữa các tab), [#136](/blogs/facebook-cross-tab-events) (phát sự kiện sang tab khác).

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
- **#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab** (bài này)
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




