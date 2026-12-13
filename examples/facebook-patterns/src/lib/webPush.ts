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
