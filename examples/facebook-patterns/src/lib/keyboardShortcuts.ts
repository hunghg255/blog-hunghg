/**
 * Phím tắt toàn trang theo lớp: modal mở thì phím tắt của trang tạm tắt,
 * modal đóng thì bật lại; bỏ qua phím khi người dùng đang gõ chữ.
 *
 * Viết lại từ ý tưởng của KeyEventController, KeyboardShortcuts,
 * KeyboardShortcutToken và isElementInteractive trong code Facebook.
 * Không phụ thuộc DOM thật để chạy được trong Node: phần tử và sự kiện
 * được đọc qua các thuộc tính tối thiểu (nodeName, type, value...).
 */

/** Phần tử tối thiểu mà bộ lọc cần đọc. HTMLElement thỏa mãn kiểu này. */
export interface ElementLike {
  nodeName: string;
  type?: string;
  value?: string;
  contentEditable?: string;
  textContent?: string | null;
  parentElement?: ElementLike | null;
}

/** Sự kiện phím tối thiểu. KeyboardEvent thỏa mãn kiểu này. */
export interface KeyEventLike {
  type: string;
  key?: string;
  keyCode?: number;
  which?: number;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  /** Đang gõ bằng bộ gõ IME (tiếng Nhật, tiếng Việt kiểu Telex của hệ điều hành...). */
  isComposing?: boolean;
  target?: unknown;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

/** Tên phím → các keyCode. Mũi tên có thêm mã 6323x của Safari đời cũ. */
const NAMED: Record<string, number[]> = {
  BACKSPACE: [8],
  TAB: [9],
  RETURN: [13],
  ENTER: [13],
  ESCAPE: [27],
  SPACE: [32],
  PAGE_UP: [33],
  PAGE_DOWN: [34],
  END: [35],
  HOME: [36],
  LEFT: [37, 63234],
  UP: [38, 63232],
  RIGHT: [39, 63235],
  DOWN: [40, 63233],
  DELETE: [46],
  COMMA: [188],
  PERIOD: [190],
  SLASH: [191],
  '/': [191],
  '-': [189],
  '=': [187],
  '[': [219],
  ']': [221],
  '`': [192],
};

/** Phím vẫn được nghe khi con trỏ nằm trong ô nhập, NẾU ô đó đang trống. */
const SAFE_IN_EMPTY_FIELD = new Set([8, 9, 13, 27, 32, 37, 38, 39, 40, 46, 63232, 63233, 63234, 63235]);

/**
 * Chuỗi tên phím → danh sách keyCode. Chữ số khớp cả hàng số (48–57) lẫn
 * bàn phím số (96–105), nên đăng ký "1" là nghe được cả hai.
 */
export function keyCodesFor(key: string | number): number[] {
  const s = String(key);
  if (/^[0-9]$/.test(s)) {
    const n = Number(s);
    return [48 + n, 96 + n];
  }
  const named = NAMED[s.toUpperCase()];
  if (named) return named;
  return [s.toUpperCase().charCodeAt(0)];
}

function isElementLike(x: unknown): x is ElementLike {
  return typeof x === 'object' && x !== null && typeof (x as ElementLike).nodeName === 'string';
}

/** Đi ngược lên cha, có phần tử contenteditable là true. */
export function isContentEditable(el: unknown): boolean {
  let cur: unknown = el;
  while (isElementLike(cur)) {
    if (cur.contentEditable === 'true' || cur.contentEditable === 'plaintext-only') return true;
    cur = cur.parentElement;
  }
  return false;
}

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'EMBED', 'OBJECT']);
const NOT_TYPING_INPUTS = new Set(['button', 'checkbox', 'radio', 'submit']);

/**
 * Phần tử "đang nhận phím" của người dùng: ô nhập, select, contenteditable.
 * Ô checkbox/radio/nút thì không, để phím tắt vẫn chạy khi chúng có focus.
 *
 * Bản gốc mở đầu bằng `if (!a instanceof HTMLElement) return false`. Toán
 * tử `!` chạy trước `instanceof`, nên biểu thức là `false instanceof ...`,
 * luôn sai, và dòng kiểm tra đó không bao giờ có tác dụng. Ở đây kiểm tra
 * kiểu đúng thứ tự.
 */
export function isTypingTarget(el: unknown): boolean {
  if (!isElementLike(el)) return false;
  const name = el.nodeName.toUpperCase();
  if (name === 'INPUT' && NOT_TYPING_INPUTS.has((el.type ?? 'text').toLowerCase())) return false;
  return TYPING_TAGS.has(name) || isContentEditable(el);
}

function fieldIsEmpty(el: ElementLike): boolean {
  const name = el.nodeName.toUpperCase();
  if (name === 'INPUT' || name === 'TEXTAREA') return (el.value ?? '').length === 0;
  if (isContentEditable(el)) return (el.textContent ?? '').length === 0;
  return false;
}

export function codeOf(e: KeyEventLike): number {
  if (e.keyCode) return e.keyCode;
  if (e.which) return e.which;
  // Sự kiện tạo bằng tay chỉ có key: suy ra keyCode từ tên phím.
  if (e.key) {
    if (e.key === 'Escape') return 27;
    if (e.key === 'Enter') return 13;
    if (e.key.startsWith('Arrow')) return keyCodesFor(e.key.slice(5))[0];
    if (e.key === ' ') return 32;
    if (e.key === '?') return 191;
    return keyCodesFor(e.key)[0];
  }
  return 0;
}

/**
 * Bộ lọc mặc định, giống bản gốc:
 * - chỉ keydown;
 * - bỏ khi có Ctrl/Alt/Meta (để Ctrl+F, Cmd+C... của trình duyệt yên) và
 *   khi phím đang được giữ (repeat), để giữ "j" không cuộn 30 bài;
 * - đang gõ trong ô nhập thì bỏ, trừ vài phím điều hướng khi ô còn trống.
 */
export function defaultFilter(e: KeyEventLike): boolean {
  if (e.type !== 'keydown') return false;
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return false;
  // Bản gốc không xét IME. Phím Esc lúc đang chọn chữ trong bộ gõ là để huỷ
  // phần đang gõ, không phải để đóng modal.
  if (e.isComposing || e.keyCode === 229) return false;
  const t = e.target;
  if (!isTypingTarget(t)) return true;
  return SAFE_IN_EMPTY_FIELD.has(codeOf(e)) && fieldIsEmpty(t as ElementLike);
}

export type ShortcutHandler = (e: KeyEventLike) => void | boolean;

export interface ShortcutInfo {
  keys: string[];
  description: string;
}

export interface RegisterOptions {
  /** Thêm điều kiện sau bộ lọc mặc định (ví dụ yêu cầu Shift cho "?"). */
  filter?: (e: KeyEventLike) => boolean;
  /** Thay bộ lọc mặc định. */
  baseFilters?: Array<(e: KeyEventLike) => boolean>;
  /** Mặc định phím tắt chặn hành vi mặc định của trình duyệt. */
  allowDefault?: boolean;
  /** Giữ lại khi chuyển trang trong SPA. */
  persistOnTransition?: boolean;
  /** Có thì hiện trong bảng trợ giúp. */
  info?: ShortcutInfo;
}

export interface ShortcutToken {
  readonly key: string;
  /** Gỡ hẳn. */
  remove(): void;
  isActive(): boolean;
  info?: ShortcutInfo;
}

interface InternalToken extends ShortcutToken {
  listening: boolean;
  persist: boolean;
  codes: number[];
  matches(e: KeyEventLike): boolean;
  run(e: KeyEventLike): boolean | void;
  removed: boolean;
}

export interface ShortcutManagerOptions {
  /** Bản gốc nuốt mọi lỗi trong handler bằng catch rỗng. Ở đây báo ra ngoài. */
  onError?: (err: unknown, key: string) => void;
}

export function createShortcutManager(opts: ShortcutManagerOptions = {}) {
  const onError = opts.onError ?? ((err) => console.error(err));
  /** layers[0] là trang; mỗi modal đẩy thêm một lớp. Chỉ lớp trên cùng nghe phím. */
  let layers: InternalToken[][] = [[]];
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const top = () => layers[layers.length - 1];

  function register(key: string, handler: ShortcutHandler, o: RegisterOptions = {}): ShortcutToken {
    const base = o.baseFilters ?? [defaultFilter];
    const token: InternalToken = {
      key,
      info: o.info,
      persist: !!o.persistOnTransition,
      codes: keyCodesFor(key),
      listening: true,
      removed: false,
      isActive: () => !token.removed,
      remove() {
        if (token.removed) return;
        token.removed = true;
        token.listening = false;
        layers = layers.map((l) => l.filter((t) => t !== token));
        notify();
      },
      matches(e) {
        if (!token.listening || !token.codes.includes(codeOf(e))) return false;
        for (const f of base) if (!f(e)) return false;
        return !o.filter || o.filter(e);
      },
      run(e) {
        const r = handler(e);
        if (!o.allowDefault) e.preventDefault?.();
        return r;
      },
    };
    top().push(token);
    notify();
    return token;
  }

  /** Mở modal: tắt (không gỡ) mọi phím tắt của lớp hiện tại, mở lớp mới. */
  function pushLayer() {
    for (const t of top()) t.listening = false;
    layers.push([]);
    notify();
  }

  /** Đóng modal: gỡ hẳn lớp trên cùng, bật lại lớp bên dưới. */
  function popLayer() {
    if (layers.length === 1) return;
    const popped = layers.pop()!;
    for (const t of popped) {
      t.removed = true;
      t.listening = false;
    }
    for (const t of top()) if (!t.removed) t.listening = true;
    notify();
  }

  /**
   * Chuyển trang trong SPA: gỡ mọi phím tắt không có persistOnTransition.
   * Bản gốc xoá handler ở tầng KeyEventController nhưng token vẫn báo
   * isActive(), nên lớp quản lý giữ chúng lại; ở đây đánh dấu removed
   * luôn để bảng trợ giúp và popLayer không "hồi sinh" chúng.
   */
  function navigate() {
    for (const layer of layers) for (const t of layer) if (!t.persist) {
      t.removed = true;
      t.listening = false;
    }
    layers = layers.map((l) => l.filter((t) => !t.removed));
    if (layers.length === 0) layers = [[]];
    notify();
  }

  /**
   * Chạy các handler khớp theo thứ tự đăng ký. Handler trả về false thì
   * dừng: không chạy handler sau, chặn cả lan truyền sự kiện.
   * Trả về số handler đã chạy.
   */
  function dispatch(e: KeyEventLike): number {
    let ran = 0;
    for (const t of [...top()]) {
      if (!t.matches(e)) continue;
      ran++;
      let r: boolean | void;
      try {
        r = t.run(e);
      } catch (err) {
        onError(err, t.key);
        continue;
      }
      if (r === false) {
        e.preventDefault?.();
        e.stopPropagation?.();
        break;
      }
    }
    return ran;
  }

  /** Bảng trợ giúp chỉ lấy lớp trang, như bản gốc. */
  function helpEntries(): ShortcutInfo[] {
    return layers[0].filter((t) => !t.removed && t.info).map((t) => t.info!);
  }

  function snapshot() {
    return layers.map((l) => l.map((t) => ({ key: t.key, listening: t.listening })));
  }

  /** Gắn vào document (hoặc phần tử khác). Trả về hàm gỡ. */
  function attach(target: { addEventListener: (t: string, f: (e: KeyEventLike) => void) => void; removeEventListener: (t: string, f: (e: KeyEventLike) => void) => void }) {
    const fn = (e: KeyEventLike) => {
      dispatch(e);
    };
    target.addEventListener('keydown', fn);
    return () => target.removeEventListener('keydown', fn);
  }

  function subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { register, pushLayer, popLayer, navigate, dispatch, helpEntries, snapshot, attach, subscribe, depth: () => layers.length };
}

export type ShortcutManager = ReturnType<typeof createShortcutManager>;
