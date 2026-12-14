---
title: 'Học từ Facebook #134: Phím tắt toàn trang theo lớp, và bộ lọc "đang gõ chữ thì thôi"'
description: 'Facebook có phím tắt một chữ cái: j/k chuyển bài, ? mở bảng trợ giúp. KeyEventController giữ một bảng keyCode → handler cho cả trang, bộ lọc mặc định bỏ phím có Ctrl/Alt/Meta, phím đang giữ và phím gõ trong ô nhập (trừ Esc, mũi tên khi ô còn trống). KeyboardShortcuts xếp các phím tắt thành lớp: mở modal thì tắt lớp trang, đóng thì bật lại; chuyển trang thì xoá những phím không đánh dấu giữ lại. Bài này đi qua cả hai tầng, một lỗi thứ tự toán tử, và chỗ token "vẫn sống" sau khi handler đã bị xoá.'
date: '2026-12-13T23:00'
series: facebook
seriesOrder: 134
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-keyboard-shortcut-layers.png
tags: ['facebook', 'keyboard', 'accessibility', 'events', 'javascript']
---

Facebook bản desktop có phím tắt một chữ cái: `j` và `k` để lướt bài, `?` (Shift + `/`) để mở bảng liệt kê phím tắt. Phím tắt một chữ cái tiện nhưng nguy hiểm: người dùng gõ "jjj" vào ô bình luận không được phép bị cuộn mất ba bài, và khi một hộp thoại đang mở thì `j` không được chuyển bài ở phía sau.

Code Facebook giải bài toán này bằng hai tầng:

- `KeyEventController`: một bảng `keyCode → danh sách handler` cho cả trang, cùng **bộ lọc mặc định** quyết định khi nào một phím được coi là phím tắt.
- `KeyboardShortcuts`: xếp phím tắt thành **lớp**. Modal mở thì đẩy lớp mới, lớp cũ tạm tắt; modal đóng thì bật lại.

> [!TIP]
> **Tóm tắt**
> - **Chỉ `keydown`**, bỏ khi có **Ctrl/Alt/Meta** (để Ctrl+F, Cmd+C của trình duyệt yên) và khi **`repeat`** (giữ `j` không cuộn ba mươi bài).
> - **Đang gõ trong ô nhập thì bỏ**, trừ một nhóm phím điều hướng (Esc, Enter, Tab, mũi tên, Backspace...) **khi ô còn trống**: Esc trong ô tìm kiếm trống vẫn đóng được hộp thoại.
> - **Checkbox, radio, nút** không tính là "đang gõ": phím tắt vẫn chạy khi chúng có focus.
> - **Lớp**: `pushLayer()` tắt (không gỡ) mọi phím của lớp trên cùng rồi mở lớp mới; `popLayer()` gỡ hẳn lớp trên cùng và bật lại lớp dưới. Phím tắt đăng ký luôn vào lớp trên cùng.
> - **Bảng trợ giúp** chỉ liệt kê lớp đầu tiên (lớp trang).
> - **Chuyển trang trong SPA** xoá mọi phím không có `persistOnTransition`. Token ở tầng trên vẫn báo `isActive()` sau khi handler đã bị xoá, nên bảng trợ giúp có thể còn liệt kê phím của trang cũ.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/keyboard-shortcuts" title="Demo keyboard-shortcuts" loading="lazy" style="height: 860px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/keyboard-shortcuts" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/keyboardShortcuts.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/keyboardShortcuts.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

`KeyEventController` (`26.js`) là một singleton. Lần đầu được dùng, nó gắn ba listener `keyup`, `keydown`, `keypress` lên `document` và giữ một object `handlers` với khoá là keyCode. Đăng ký một phím đi qua `registerKey(key, callback, filter, replace, preserve)`:

- `key` là tên ("SLASH", "ESCAPE", "j") được đổi ra **một hoặc nhiều** keyCode. Chữ số khớp cả hàng số lẫn bàn phím số; mũi tên có thêm mã 63232–63235 của Safari đời cũ.
- `filter` mặc định là `defaultFilter`.
- `preserve` trả về true thì handler sống qua lần chuyển trang.

`KeyboardShortcuts` (`28.js`) bọc lên trên: `register(key, handler, options)` tạo một `KeyboardShortcutToken`, đặt nó vào lớp trên cùng, và mặc định gọi `preventDefault()` sau handler. Nó tự đăng ký một phím: `SLASH` kèm điều kiện Shift, tức `?`, để bật bảng trợ giúp, với `persistOnTransition: true`.

Lớp được đẩy và gỡ theo `Layer`: một layer có behavior `ModalLayer` hiện lên thì `pushLayer()`, ẩn đi thì `popLayer()`. Component không cần biết gì về lớp; nó chỉ đăng ký phím lúc mở và để lớp tự dọn lúc đóng.

## Bên trong: bộ lọc mặc định

`defaultFilter` là ba điều kiện nối bằng `&&`:

```js
// rút gọn từ KeyEventController.defaultFilter
filterEventTypes:     type === "onkeydown"
filterEventModifiers: !(ctrlKey || altKey || metaKey || repeat)
filterEventTargets:   !isElementInteractive(target)
                      || (keyCode in SAFE && fieldIsEmpty(target))
```

Điều kiện thứ ba là phần tinh tế nhất. `SAFE` gồm Backspace, Tab, Enter, Esc, Space, bốn mũi tên và Delete. Một phím trong nhóm này vẫn được coi là phím tắt khi focus đang ở `<input>`/`<textarea>` có `value` rỗng, hoặc ở vùng contenteditable không có chữ. Lý do: ô tìm kiếm trong hộp thoại thường có focus sẵn; nếu Esc bị nuốt chỉ vì focus nằm trong ô đó, người dùng không đóng được hộp thoại bằng bàn phím. Khi ô đã có chữ, Esc và mũi tên thuộc về việc sửa chữ.

`isElementInteractive` quyết định thế nào là "đang gõ": `INPUT`, `TEXTAREA`, `SELECT`, `EMBED`, `OBJECT` hoặc contenteditable (đi ngược lên cha), **trừ** input kiểu `button`, `checkbox`, `radio`, `submit`. Tích một checkbox rồi bấm `j` vẫn chuyển bài.

Dòng đầu tiên của hàm này có một lỗi nhỏ:

```js
if (!a instanceof HTMLElement) return !1;
```

`!` chạy trước `instanceof`, nên biểu thức là `(!a) instanceof HTMLElement`, tức `false instanceof HTMLElement`, luôn sai. Dòng kiểm tra không bao giờ có tác dụng. Hậu quả nhẹ vì các bước sau đọc `nodeName` và đi ngược cha một cách an toàn với `document` hay text node, nhưng đó là đúng kiểu lỗi mà TypeScript hay ESLint (`no-unsafe-negation`) bắt được ngay.

## Bên trong: chạy handler

Khi có `keydown`, controller lấy danh sách theo `keyCode` (hoặc `which`) và chạy lần lượt mọi entry có `filter` trả true. Hai chi tiết:

- Handler **trả về `false`** thì sự kiện bị `kill` (chặn mặc định và lan truyền) và vòng lặp dừng. Trả về gì khác thì handler sau vẫn chạy.
- Mỗi handler được bọc trong `try { ... } catch (a) {}` rỗng. Lỗi trong phím tắt biến mất không dấu vết, kể cả trong console.

Mỗi lần một phím tắt chạy, controller còn tải và gọi một logger (`KeyEventTypedLogger`) ghi phím nào được dùng, kèm `isTrusted` để phân biệt phím thật với sự kiện do script tạo ra.

## Bên trong: lớp

`KeyboardShortcuts._tokenLayers` là mảng các mảng token. Ba thao tác:

```js
// rút gọn
pushLayer() { top()?.forEach(t => t.unregister()); layers.push([]); }
popLayer()  { layers.pop().forEach(t => t.remove()); top()?.forEach(t => t.register()); }
register()  { ...; top().push(token); }
```

`unregister()` gỡ handler khỏi controller nhưng token vẫn "active"; `remove()` gỡ handler và đánh dấu token chết. Nhờ phân biệt hai việc này, đóng modal khôi phục đúng tập phím của trang mà không phải đăng ký lại từ component.

`getShortcutInfos()` đọc **lớp đầu tiên** (`_tokenLayers[0]`), lấy các token active có `shortcutInfo`. Bảng trợ giúp vì vậy luôn liệt kê phím của trang, kể cả khi đang đứng trong modal.

## Bên trong: chuyển trang

Khi rời trang (`Run.onLeave`) hoặc bắt đầu điều hướng trong SPA, hai việc xảy ra ở hai tầng:

1. `KeyEventController.resetHandlers()` giữ lại các handler có `preserve()` true, xoá phần còn lại.
2. `KeyboardShortcuts._cleanup()` giữ lại các token có `isActive()` true.

Đọc code thì `isActive()` chỉ thành false khi có người gọi `remove()`. Bước 1 xoá handler của token không có `persistOnTransition`, nhưng không đụng tới cờ của token, nên bước 2 giữ token đó lại. Nếu component của trang cũ không tự `remove()`, bảng trợ giúp vẫn liệt kê phím của nó, và một lần `popLayer()` sau đó gọi `register()` lại cho token này: handler của trang cũ quay về. Bản viết lại đánh dấu luôn những token đó là đã gỡ khi chuyển trang.

## Viết lại

::: spoiler `src/lib/keyboardShortcuts.ts`: bộ lọc, keyCode, quản lý lớp
```ts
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
```
:::

## Đi qua code

- **Không cần DOM thật.** Phần tử và sự kiện được đọc qua các thuộc tính tối thiểu (`ElementLike`, `KeyEventLike`), nên test chạy được trong Node mà không cần jsdom. `HTMLElement` và `KeyboardEvent` thoả mãn hai kiểu này.
- **`keyCodesFor`** giữ cách đổi tên phím của bản gốc. `codeOf` thêm đường suy keyCode từ `e.key` cho sự kiện tạo bằng tay.
- **`isTypingTarget`** sửa lỗi `!a instanceof`, và **`defaultFilter`** thêm một điều kiện bản gốc không có: bỏ phím khi đang gõ bằng IME (`isComposing` hoặc keyCode 229).
- **`createShortcutManager`** gộp hai tầng của bản gốc làm một. Mỗi token có hai cờ: `listening` (đang nghe, tương ứng có handler trong controller) và `removed` (đã gỡ hẳn). `pushLayer` tắt `listening` của lớp trên cùng; `popLayer` gỡ lớp trên cùng và bật lại lớp dưới.
- **`navigate`** gỡ mọi token không có `persistOnTransition`, đặt cả `removed`, để `helpEntries` và `popLayer` không thấy chúng nữa.
- **`dispatch`** giữ quy ước "trả về false thì dừng", và gửi lỗi tới `onError` thay vì nuốt.

## Tại sao không làm cách khác?

**Mỗi component tự gắn `keydown` lên `document`.** Đơn giản cho đến khi có modal: component phía sau không biết mình đang bị che. Muốn đúng thì phải có một chỗ biết lớp nào đang ở trên cùng, tức là đúng thứ `KeyboardShortcuts` làm.

**Dùng `e.key` thay vì keyCode.** `e.key` đúng hơn với bố cục bàn phím khác Mỹ: trên bàn phím Pháp, phím ở vị trí "/" không ra "/". `keyCode` là thuộc tính cũ, MDN đánh dấu deprecated. Code này viết khi `e.key` chưa có ở mọi trình duyệt. Viết mới thì nên so `e.key` (chữ) và chỉ dùng `e.code` khi muốn đúng vị trí vật lý, như WASD trong game.

**Dùng `stopPropagation` trong modal để chặn phím.** Modal nằm sâu trong cây DOM, còn listener của trang thường ở `document`; chặn lan truyền từ modal có tác dụng nhưng làm hỏng mọi listener khác ở `document` (analytics, bộ lọc IME). Tắt theo lớp không đụng gì tới đường đi của sự kiện.

**Bảng trợ giúp liệt kê mọi lớp.** Trong modal, người dùng muốn biết Esc đóng modal, nên liệt kê lớp trên cùng có lý hơn. Bản gốc chọn lớp trang có lẽ vì bảng trợ giúp mở ra như một flyout ở dock, không phải trong modal.

## Edge case và cạm bẫy

- **Bố cục bàn phím.** `?` được đăng ký là `SLASH` + Shift, tức keyCode 191. Trên bàn phím Đức, `?` là Shift + ß, keyCode khác. Đăng ký theo `e.key === '?'` tránh được chuyện này.
- **Phím chết và IME.** Gõ tiếng Nhật trong một vùng không phải ô nhập (hiếm, nhưng có ở editor tự viết) phát `keydown` với keyCode 229. Bỏ qua 229 là cách rẻ nhất.
- **`repeat` bị bỏ.** Đúng với `j/k`, nhưng sai nếu bạn muốn giữ mũi tên để cuộn liên tục. Khi đó truyền `baseFilters` riêng.
- **Handler chạy theo thứ tự đăng ký.** Hai component cùng đăng ký `Esc` trong một lớp thì cả hai chạy, trừ khi cái đầu trả về `false`. Đó là chủ ý của bản gốc, nhưng dễ gây ra "Esc đóng hai thứ một lúc".
- **Lỗi bị nuốt.** Với bản gốc, một handler ném lỗi thì phím tắt "không làm gì" mà console không có gì. Khi debug phím tắt của trang khác, hãy nhớ khả năng này.
- **Ô trống chưa chắc là ô rỗng.** Contenteditable chỉ có `<br>` có `textContent` rỗng nhưng `innerHTML` khác rỗng. Bộ lọc dùng độ dài chữ, đúng với ý "người dùng chưa gõ gì".

## Dùng trong dự án

```ts
import { createShortcutManager } from './keyboardShortcuts';

const shortcuts = createShortcutManager();
const detach = shortcuts.attach(document as never);

shortcuts.register('j', () => feed.next(), { info: { keys: ['j'], description: 'Bài tiếp theo' } });
shortcuts.register('k', () => feed.prev(), { info: { keys: ['k'], description: 'Bài trước' } });
shortcuts.register('SLASH', () => help.toggle(), {
  filter: (e) => !!e.shiftKey,
  persistOnTransition: true,
  info: { keys: ['?'], description: 'Bảng phím tắt' },
});

function openDialog() {
  dialog.show();
  shortcuts.pushLayer();
  shortcuts.register('ESCAPE', () => closeDialog());
}

function closeDialog() {
  dialog.hide();
  shortcuts.popLayer(); // gỡ Esc của dialog, bật lại j/k
}

router.on('navigate', () => shortcuts.navigate());
```

Với React, đặt `pushLayer`/`popLayer` trong `useEffect` của component modal, và tạo manager một lần ở gốc ứng dụng, truyền xuống qua context.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createShortcutManager, defaultFilter, keyCodesFor } from './keyboardShortcuts';

const ev = (key: string, extra: object = {}) => ({ type: 'keydown', key, preventDefault() {}, stopPropagation() {}, ...extra });

describe('phím tắt theo lớp', () => {
  it('modal tắt phím của trang, đóng thì bật lại', () => {
    const log: string[] = [];
    const m = createShortcutManager();
    m.register('j', () => { log.push('next'); });
    m.dispatch(ev('j'));
    m.pushLayer();
    m.register('ESCAPE', () => { log.push('close'); m.popLayer(); });
    m.dispatch(ev('j'));
    m.dispatch(ev('Escape'));
    m.dispatch(ev('j'));
    expect(log).toEqual(['next', 'close', 'next']);
    expect(m.depth()).toBe(1);
  });

  it('bỏ phím khi đang gõ, giữ Esc khi ô trống', () => {
    const input = { nodeName: 'INPUT', type: 'text', value: '' };
    expect(defaultFilter(ev('j', { target: input }))).toBe(false);
    expect(defaultFilter(ev('Escape', { target: input }))).toBe(true);
    expect(defaultFilter(ev('Escape', { target: { ...input, value: 'x' } }))).toBe(false);
    expect(defaultFilter(ev('j', { target: { nodeName: 'INPUT', type: 'checkbox' } }))).toBe(true);
    expect(defaultFilter(ev('j', { repeat: true }))).toBe(false);
  });

  it('chữ số khớp cả hàng số và bàn phím số', () => {
    expect(keyCodesFor('1')).toEqual([49, 97]);
  });

  it('chuyển trang xoá phím không được giữ khỏi bảng trợ giúp', () => {
    const m = createShortcutManager();
    m.register('g', () => {}, { info: { keys: ['g'], description: 'tạm' } });
    m.register('SLASH', () => {}, { persistOnTransition: true, info: { keys: ['?'], description: 'trợ giúp' } });
    m.navigate();
    expect(m.helpEntries().map((i) => i.description)).toEqual(['trợ giúp']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`<dialog>` + `showModal()`** làm nền thành inert và tự đóng bằng Esc, nhưng không có gì cho phím tắt một chữ cái của trang. Lớp phím tắt vẫn cần, chỉ có phần Esc là trình duyệt lo.
- **`accesskey`** của HTML là phím tắt có sẵn nhưng phải kèm Alt (Windows) hoặc Ctrl+Option (macOS), khác nhau giữa trình duyệt, và hay đụng phím của trình đọc màn hình.
- **WCAG 2.1, tiêu chí 2.1.4 (Character Key Shortcuts)**: phím tắt một ký tự phải tắt được, đổi được, hoặc chỉ chạy khi thành phần liên quan có focus. Bộ lọc "đang gõ thì thôi" là một phần; trang nên có thêm nút tắt phím tắt trong cài đặt, như Gmail.
- **Thư viện**: `tinykeys` (nhỏ, theo `e.key`, có chuỗi phím như `g i`), `hotkeys-js` (có `scope`, gần với lớp ở đây), `react-hotkeys-hook` (có `enableOnFormTags` để làm điều ngược lại với bộ lọc mặc định).
- Trong series: [#8](/blogs/facebook-focus-trap) (focus trap và Esc theo layer), [#54](/blogs/facebook-focus-table-grid) (lưới phím mũi tên), [#98](/blogs/facebook-markdown-shortcuts-editor) (phím tắt trong editor).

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

- **#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"** (bài này)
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




