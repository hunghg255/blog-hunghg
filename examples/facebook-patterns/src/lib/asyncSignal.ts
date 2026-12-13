/**
 * Viết lại ý tưởng của `AsyncSignal` + `NonBlockingIFrame` (facebook.com): gửi một tín hiệu nhỏ lên máy
 * chủ bằng cách tải một ảnh có query, mà không làm trang chậm "load xong".
 * - Dữ liệu được gắn vào query, thêm một số ngẫu nhiên `asyncSignal` (1..10000) để không trúng cache;
 * - chỉ gửi tới địa chỉ của chính mình (danh sách host cho phép), địa chỉ ngoài thì ném lỗi;
 * - ảnh chỉ được tạo SAU khi trang đã load, để không giữ sự kiện load và vòng quay của tab;
 * - cách thứ hai (`NonBlockingIFrame`): tạo một iframe trống, ẩn, rồi tạo ảnh bằng `Image` của chính
 *   iframe đó. Iframe chỉ được tạo một lần và dùng chung. Bản cũ dùng nhánh này thay cho việc chờ load
 *   (truyền `waitForLoad` trả promise đã xong);
 * - hàm báo kết quả được gọi đúng một lần: thành công, lỗi, hoặc hết giờ (báo false).
 * Khác bản gốc: các phần phụ thuộc trình duyệt (tạo ảnh, chờ load, iframe) được truyền vào để kiểm thử;
 * khi có `navigator.sendBeacon` thì có thể dùng thay ảnh (bản gốc không có nhánh này).
 */

export type Data = Record<string, string | number | boolean | null | undefined>;

export function appendQuery(url: string, data: Data): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (v == null) continue;
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  }
  if (!parts.length) return url;
  const hashAt = url.indexOf('#');
  const base = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  return base + (base.includes('?') ? '&' : '?') + parts.join('&') + hash;
}

/** Host được phép: đúng tên, hoặc tên con khi viết ".example.com". */
export function isAllowedHost(url: string, allowed: readonly string[], base = 'https://example.invalid'): boolean {
  let host: string;
  try {
    const u = new URL(url, base);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return allowed.some((a) => {
    const name = a.toLowerCase();
    return name.startsWith('.') ? host === name.slice(1) || host.endsWith(name) : host === name;
  });
}

/** Một "ảnh" tối thiểu: đủ để Image thật và ảnh giả trong test cùng dùng được. */
export interface ImageLike {
  onload: ((this: any, ev: any) => any) | null;
  onerror: ((this: any, ev: any) => any) | null;
  onabort: ((this: any, ev: any) => any) | null;
  src: string;
}

export type ImageLoader = (src: string) => Promise<void>;

export function loadWith(make: () => ImageLike): ImageLoader {
  return (src) =>
    new Promise((resolve, reject) => {
      const img = make();
      img.onload = () => resolve();
      img.onerror = img.onabort = () => reject(new Error('image failed: ' + src));
      img.src = src;
    });
}

/** Promise xong khi trang đã load. Dùng chung một promise cho mọi tín hiệu. */
export function afterLoad(doc: Document = document, win: Window = window): Promise<void> {
  if (doc.readyState === 'complete') return Promise.resolve();
  return new Promise((resolve) => win.addEventListener('load', () => resolve(), { once: true }));
}

/**
 * Iframe ẩn dùng chung, như `NonBlockingIFrame`: tạo một lần, đợi nó "complete", rồi tạo ảnh bằng
 * constructor `Image` của cửa sổ con.
 */
export function nonBlockingImageLoader(doc: Document = document): { load: ImageLoader; frame: () => HTMLIFrameElement | null } {
  let frame: HTMLIFrameElement | null = null;
  let ready: Promise<HTMLIFrameElement> | null = null;
  const getFrame = () => {
    if (ready) return ready;
    frame = doc.createElement('iframe');
    frame.className = 'nonBlockingIframe';
    frame.width = frame.height = '0';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: 'absolute', left: '-1000px', border: '0' });
    doc.body.appendChild(frame);
    const f = frame;
    f.contentDocument!.open();
    f.contentDocument!.close();
    ready =
      f.contentDocument!.readyState === 'complete'
        ? Promise.resolve(f)
        : new Promise((resolve) => {
            f.contentWindow!.onload = () => resolve(f);
          });
    return ready;
  };
  return {
    load: (src) => getFrame().then((f) => loadWith(() => new (f.contentWindow as Window & typeof globalThis).Image())(src)),
    frame: () => frame,
  };
}

export interface SignalEnv {
  allowedHosts: readonly string[];
  /** gốc để hiểu địa chỉ tương đối; mặc định location.href */
  base?: string;
  loadImage: ImageLoader;
  /** promise chờ trang load; dùng chung */
  waitForLoad: () => Promise<void>;
  random?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

export interface SendOptions {
  /** gọi đúng một lần với true (ảnh tải xong) hoặc false (lỗi hay hết giờ) */
  onDone?: (ok: boolean) => void;
  timeoutMs?: number;
}

/** Gửi một tín hiệu. Trả URL thật sẽ được tải (để log và test). */
export function sendSignal(env: SignalEnv, url: string, data: Data = {}, opts: SendOptions = {}): string {
  const base = env.base ?? globalThis.location?.href;
  if (!isAllowedHost(url, env.allowedHosts, base)) throw new Error(`'${url}' is an external URL, signals only go to our own hosts`);
  const rand = env.random ?? Math.random;
  const full = appendQuery(url, { ...data, asyncSignal: ((rand() * 1e4) | 0) + 1 });
  let called = false;
  const once = (ok: boolean) => {
    if (called) return;
    called = true;
    opts.onDone?.(ok);
  };
  env
    .waitForLoad()
    .then(() => env.loadImage(full))
    .then(
      () => once(true),
      () => once(false),
    );
  if (opts.timeoutMs != null) (env.setTimer ?? setTimeout)(() => once(false), opts.timeoutMs);
  return full;
}

/** Nhánh hiện đại: sendBeacon không giữ load và vẫn đi khi đóng tab. Trả false nếu trình duyệt từ chối. */
export function sendBeaconSignal(nav: Pick<Navigator, 'sendBeacon'>, url: string, data: Data, allowedHosts: readonly string[]): boolean {
  if (!isAllowedHost(url, allowedHosts)) throw new Error(`'${url}' is an external URL`);
  return nav.sendBeacon(appendQuery(url, data));
}
