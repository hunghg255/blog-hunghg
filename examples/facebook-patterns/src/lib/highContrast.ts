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
