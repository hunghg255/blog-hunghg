---
title: 'Học từ Facebook #210: Chèn nội dung phía trên chỗ đang đọc mà chữ không bị đẩy đi, bọc mọi thao tác DOM bằng một phép đo'
description: 'Bình luận vừa tải xong, một bài gợi ý được chèn, một đoạn được sửa: nếu chỗ thay đổi nằm phía trên chỗ người dùng đang đọc, cả trang bị đẩy xuống. ScrollAwareDOM của facebook.com bọc các hàm sửa DOM: đo chiều cao tài liệu trước và sau, rồi cuộn bù đúng phần chênh, nhưng chỉ khi phần bị sửa nằm hẳn phía trên khung nhìn. Nơi nghe có quyền từ chối, và modal dùng quyền đó để dời trang nền thay vì cuộn. Bài này đọc nó và viết lại để chạy trong một khung cuộn bất kỳ.'
date: '2026-12-15T10:40'
series: facebook
seriesOrder: 210
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-scroll-aware-dom.png
tags: ['facebook', 'scroll', 'dom', 'layout', 'javascript']
---

Đang đọc dở một bài trong bảng tin, bạn thấy chữ đột ngột trượt xuống nửa màn hình. Phía trên vừa có thứ gì đó được chèn vào: phần bình luận của bài trước vừa tải xong, một quảng cáo, một khối "Bài viết gợi ý". Trình duyệt giữ nguyên `scrollTop`, nên mọi thứ bên dưới chỗ chèn bị đẩy xuống đúng bằng chiều cao mới.

Ngày nay Chrome và Firefox có scroll anchoring (`overflow-anchor`) làm việc này tự động. Bản facebook.com cũ có từ trước đó, và có một module riêng: `ScrollAwareDOM` (trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)). Nó có cùng các hàm với module `DOM` (`setContent`, `appendContent`, `prependContent`, `insertBefore`, `insertAfter`, `replace`, `remove`, `empty`), nhưng mỗi hàm được bọc trong một phép đo.

> [!TIP]
> **Tóm tắt**
> - `monitor(target, fn)`: đo kích thước tài liệu, chạy `fn`, đo lại, cuộn trang thêm đúng phần chênh.
> - Chỉ bù khi phần tử đang hiển thị, mép trên của nó không nằm dưới thanh cố định ở đầu trang, và mép dưới chưa chạm đáy khung nhìn. Hoặc khi phần tử trước đó chưa hiển thị (vừa được chèn) và sau thao tác nằm phía trên.
> - Mỗi hàm bọc theo dõi một tham số: nội dung mới với các hàm chèn, chính phần tử với `setContent`, `remove`, `empty`. `replace` theo dõi phần tử mới nếu nó hiển thị, không thì phần tử cũ.
> - Trước khi cuộn, phát sự kiện `scroll` kèm phần chênh và phần tử. Nơi nghe trả `false` thì không cuộn. Modal dùng nó để dời trang nền đang bị cố định.
> - Safari trên Mac OS X 10.8 trở lên: bỏ qua, chỉ chạy thao tác.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/scroll-aware" title="Demo scroll-aware" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/scroll-aware" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/scrollAware.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/scrollAware.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hai khung đang dừng ở đoạn 15. Bấm "Chèn bài phía trên chỗ đang đọc": bài mới được chèn trước đoạn 5. Khung trái vẫn ở đoạn 15, khung phải bị đẩy về đoạn 13 hay 14 tuỳ chiều cao. "Làm đoạn 3 cao thêm" là thao tác sửa một phần tử có sẵn phía trên: cùng kết quả. "Chèn vào chỗ đang nhìn thấy" chèn ngay dưới đoạn 15: cả hai khung đều không bù, vì người dùng đang nhìn chỗ đó. Bật "Nơi nghe sự kiện từ chối bù" rồi chèn phía trên: khung trái cũng bị đẩy như khung phải.

## Facebook làm thế nào?

### Phép đo quanh thao tác

```js
// ScrollAwareDOM (rút gọn, đổi tên)
function startsBelowTop(el) {
  return getElementPosition(el).y > ViewportBounds.getTop();
}
function reachesBottom(el) {
  const bottom = getElementPosition(el).y + DOMDimensions.getElementDimensions(el).height;
  return bottom >= getViewportDimensions().height - ViewportBounds.getBottom();
}

const ScrollAwareDOM = {
  monitor(target, fn) {
    if (isAsyncScrollQuery()) return fn();
    const el = toNode(target);              // nhận cả HTML chưa gắn vào trang
    if (!el) return fn();
    const wasRendered = !!el.offsetParent;
    if (wasRendered && (startsBelowTop(el) || reachesBottom(el))) return fn();
    const before = Vector.getDocumentDimensions();
    const result = fn();
    if (wasRendered || (el.offsetParent && !startsBelowTop(el))) {
      const delta = Vector.getDocumentDimensions().sub(before);
      if (ScrollAwareDOM.inform('scroll', { delta, target: el }) !== false)
        delta.scrollElementBy(getDocumentScrollElement());
    }
    return result;
  },
  ...
};
```

`getElementPosition` trả toạ độ so với khung nhìn, nên `y > ViewportBounds.getTop()` nghĩa là "mép trên nằm dưới thanh xanh cố định ở đầu trang" (sổ ghi thanh cố định đã đọc ở [#176](/blogs/facebook-viewport-bounds-scroll)). `offsetParent` khác `null` là cách cũ để hỏi "phần tử có đang được vẽ không": phần tử chưa gắn vào trang, hoặc bị `display: none`, có `offsetParent` là `null`.

### Các hàm bọc

```js
// (rút gọn)
function wrap(argIndex, domFn) {
  return function () {
    const args = arguments;
    return ScrollAwareDOM.monitor(arguments[argIndex], () => domFn.apply(null, args));
  };
}

Object.assign(ScrollAwareDOM, {
  replace(oldEl, newContent) {
    let watch = toNode(newContent);
    if (!watch || CSS.hasClass(watch, 'hidden_elem')) watch = oldEl;
    return ScrollAwareDOM.monitor(watch, () => DOM.replace(oldEl, newContent));
  },
  prependContent: wrap(1, DOM.prependContent),
  insertAfter:    wrap(1, DOM.insertAfter),
  insertBefore:   wrap(1, DOM.insertBefore),
  setContent:     wrap(0, DOM.setContent),
  appendContent:  wrap(1, DOM.appendContent),
  remove:         wrap(0, DOM.remove),
  empty:          wrap(0, DOM.empty),
}, ArbiterMixin);
```

Với các hàm chèn, tham số thứ hai là nội dung mới; với `setContent`, `remove`, `empty`, tham số đầu là phần tử bị sửa. Đó là thứ được theo dõi.

### Ai từ chối

```js
// ModalLayer (rút gọn)
// Lúc mở modal, trang nền được cố định tại chỗ và dời lên bằng `top`.
data.listener = ScrollAwareDOM.subscribe('scroll', (_, e) => {
  if (DOMQuery.contains(pageEl, e.target)) {
    Style.set(pageEl, 'top', pageEl.offsetTop - e.delta.y + 'px');
    data.position = data.position.add(e.delta);
    return false;       // đừng cuộn window, window đang là của modal
  }
  return true;
});
```

Khi modal mở, trang nền được cố định và window cuộn nội dung modal (đã đọc ở [#11](/blogs/facebook-document-scroll-modal)). Nếu lúc đó bảng tin phía sau có thay đổi, cuộn window là cuộn nhầm modal. `ModalLayer` nghe sự kiện, dời trang nền bằng `top` thay cho cuộn, ghi lại phần dời để trả về đúng chỗ khi đóng modal, và trả `false`.

## Bên trong: ba quyết định nhỏ

**Đo cả tài liệu, không đo phần tử.** Phần chênh được tính bằng chiều cao tài liệu trước và sau, không phải chiều cao của phần tử. Cách này đúng cả khi thao tác làm thay đổi những thứ khác (một ảnh trong nội dung mới làm khối cha đổi cỡ, một thao tác xoá kéo theo margin gộp). Cái giá: nếu trong lúc `fn` chạy có thay đổi khác ở phía dưới (không liên quan), phần chênh của nó cũng bị bù nhầm. Vì `fn` chạy đồng bộ và layout chỉ được tính khi đo, cửa sổ cho chuyện đó rất hẹp.

**Chỉ bù khi phần tử nằm hẳn phía trên.** Phần tử có mép trên nằm dưới thanh cố định là phần tử người dùng đang thấy hoặc chưa cuộn tới: thay đổi ở đó không đẩy chỗ đang đọc đi (hoặc chính nó là chỗ đang đọc). Phần tử kéo dài tới đáy khung nhìn là phần tử đang bao lấy chỗ đọc: bù theo nó sẽ làm chữ đang đọc nhảy. Còn lại là phần tử nằm trọn phía trên, và chỉ trường hợp này được bù.

**Quyền từ chối.** Một module chung không thể biết mọi tình huống bố cục. Thay vì thêm cờ cho từng trường hợp, nó phát sự kiện trước khi cuộn và cho nơi nghe quyết định. Modal là ví dụ trong dump, và cách nó dùng cho thấy sự kiện còn để "làm việc bù theo cách khác", không chỉ để tắt.

## Viết lại

::: spoiler `src/lib/scrollAware.ts`: bọc thao tác DOM bằng phép đo và cuộn bù

```ts /**
 * Viết lại ý tưởng của `ScrollAwareDOM` (facebook.com): bọc các thao tác sửa DOM (chèn, thay, xoá,
 * đặt nội dung) để khi phần bị sửa nằm PHÍA TRÊN chỗ người dùng đang đọc, trang tự cuộn bù đúng phần
 * chiều cao vừa đổi, chữ đang đọc không bị đẩy đi. Cách làm: đo chiều cao tài liệu trước và sau thao
 * tác, rồi cuộn thêm đúng phần chênh. Chỉ bù khi:
 * - phần tử đang hiển thị (có offsetParent), mép trên của nó không nằm dưới thanh cố định ở đầu trang,
 *   và mép dưới chưa chạm tới đáy khung nhìn (tức là phần tử nằm hẳn phía trên chỗ đang đọc); hoặc
 * - phần tử trước đó chưa hiển thị (vừa được chèn), sau thao tác thì hiển thị và nằm phía trên.
 * Nơi nghe sự kiện "scroll" được quyền từ chối bằng cách trả về false. Trên Safari đời Mac OS X 10.8
 * trở lên (cuộn bất đồng bộ) thì bỏ qua, chỉ chạy thao tác.
 * Khác bản gốc: phép đo đi qua một `env` truyền vào, nên chạy được trong một khung cuộn bất kỳ chứ
 * không chỉ cả trang; bù theo chiều dọc (bản gốc cuộn theo cả hai chiều).
 */

export interface ScrollEnv<E> {
  /** true thì không bù (bản gốc: Safari cuộn bất đồng bộ) */
  isAsyncScroll(): boolean;
  /** chiều cao toàn bộ nội dung cuộn được */
  contentHeight(): number;
  scrollBy(dy: number): void;
  /** toạ độ mép trên so với đỉnh khung nhìn */
  top(el: E): number;
  height(el: E): number;
  viewportHeight(): number;
  /** phần bị thanh cố định che ở đầu và ở đáy */
  boundsTop(): number;
  boundsBottom(): number;
  /** phần tử đang được hiển thị (bản gốc: có offsetParent) */
  isRendered(el: E): boolean;
}

export interface ScrollInfo<E> {
  delta: number;
  target: E;
}

export function startsBelowTop<E>(el: E, env: ScrollEnv<E>): boolean {
  return env.top(el) > env.boundsTop();
}

export function reachesBottom<E>(el: E, env: ScrollEnv<E>): boolean {
  return env.top(el) + env.height(el) >= env.viewportHeight() - env.boundsBottom();
}

export function createScrollAware<E>(env: ScrollEnv<E>, onScroll?: (info: ScrollInfo<E>) => boolean | void) {
  function monitor<T>(target: E | null, mutate: () => T): T {
    if (env.isAsyncScroll() || target == null) return mutate();
    const wasRendered = env.isRendered(target);
    if (wasRendered && (startsBelowTop(target, env) || reachesBottom(target, env))) return mutate();
    const before = env.contentHeight();
    const result = mutate();
    if (wasRendered || (env.isRendered(target) && !startsBelowTop(target, env))) {
      const delta = env.contentHeight() - before;
      if (onScroll?.({ delta, target }) !== false && delta !== 0) env.scrollBy(delta);
    }
    return result;
  }

  return {
    monitor,
    /** thao tác có nội dung mới: theo dõi nội dung mới (giống prependContent, insertBefore...) */
    insert<T>(content: E, mutate: () => T): T {
      return monitor(content, mutate);
    },
    /** thao tác trên phần tử có sẵn: theo dõi chính nó (giống setContent, remove, empty) */
    change<T>(el: E, mutate: () => T): T {
      return monitor(el, mutate);
    },
    /** thay phần tử cũ bằng mới: theo dõi phần tử mới nếu nó hiển thị, không thì theo dõi phần tử cũ */
    replace<T>(oldEl: E, newEl: E | null, isHidden: (el: E) => boolean, mutate: () => T): T {
      const watch = newEl == null || isHidden(newEl) ? oldEl : newEl;
      return monitor(watch, mutate);
    },
  };
}

/** env cho một khung cuộn thật trên trang */
export function elementScrollEnv(scroller: HTMLElement, opts: { boundsTop?: number; boundsBottom?: number; asyncScroll?: boolean } = {}): ScrollEnv<HTMLElement> {
  return {
    isAsyncScroll: () => opts.asyncScroll ?? false,
    contentHeight: () => scroller.scrollHeight,
    // 'instant': bỏ qua scroll-behavior: smooth của CSS, phép bù phải tức thì
    scrollBy: (dy) => scroller.scrollBy({ top: dy, behavior: 'instant' }),
    top: (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
    height: (el) => el.getBoundingClientRect().height,
    viewportHeight: () => scroller.clientHeight,
    boundsTop: () => opts.boundsTop ?? 0,
    boundsBottom: () => opts.boundsBottom ?? 0,
    isRendered: (el) => el.isConnected && el.offsetParent !== null,
  };
}
```

:::

## Đi qua code

- **`ScrollEnv<E>`** gom mọi phép đo vào một giao diện. Bản gốc gọi thẳng `getElementPosition`, `Vector.getDocumentDimensions`, `ViewportBounds`. Tách ra thì cùng logic chạy được cho cả trang, cho một khung cuộn (`elementScrollEnv`), hoặc cho test với số giả.
- **`startsBelowTop` và `reachesBottom`** giữ đúng phép so của bản gốc (`>` và `>=`).
- **`monitor`** giữ nguyên thứ tự kiểm tra. Bản viết lại chỉ bù theo chiều dọc; bản gốc trừ hai vector và cuộn cả chiều ngang, điều chỉ có ý nghĩa khi trang cuộn ngang.
- **`insert`, `change`, `replace`** thay cho tám hàm bọc. Không còn khái niệm "tham số thứ mấy": người gọi nói rõ phần tử nào được theo dõi.
- **`elementScrollEnv`** đo theo `getBoundingClientRect` của khung cuộn, coi "đang hiển thị" là `isConnected && offsetParent !== null`.

## Tại sao không làm cách khác?

**Dùng `overflow-anchor` của trình duyệt.** Ngày nay là lựa chọn đầu tiên: không cần code, xử lý cả ảnh tải chậm và thay đổi do CSS. Hạn chế: trình duyệt tự chọn phần tử làm neo theo heuristic, Safari có một thời gian dài không hỗ trợ (tình trạng hiện tại: xem [caniuse](https://caniuse.com/css-overflow-anchor)), và không có chỗ để "từ chối" hay "bù theo cách khác" như modal ở trên. [#16](/blogs/facebook-chat-scroller) đã bàn lý do khung chat của Messenger tắt nó và tự neo.

**Neo theo một phần tử (ghi vị trí của chữ đang đọc trước, khôi phục sau).** Đây là cách của [#16](/blogs/facebook-chat-scroller): chọn tin nhắn đầu tiên đang thấy, ghi `offsetTop`, sau khi chèn thì cuộn sao cho nó về chỗ cũ. Chính xác hơn vì không phụ thuộc thay đổi nào khác. Nhưng phải biết "đang đọc phần tử nào", điều dễ trong danh sách tin nhắn và khó hơn trong một trang có đủ loại khối. Đo chiều cao tài liệu thì không cần biết gì.

**`MutationObserver` + `ResizeObserver` theo dõi cả trang.** Bắt được mọi thay đổi, kể cả thay đổi không đi qua module này. Nhưng các callback chạy sau khi layout đã đổi và có thể sau khi trình duyệt vẽ một khung hình, nên người dùng có thể thấy một lần giật. Bọc thao tác thì đo và bù trong cùng một đoạn đồng bộ, trước khi trình duyệt vẽ.

## Edge case và cạm bẫy

- **Thay đổi không đi qua module.** Ảnh trong nội dung mới tải xong sau đó, font web đổi, CSS bật một lớp: những thay đổi này không được bù. Module chỉ bảo vệ các thao tác đi qua nó.
- **Đo làm layout chạy đồng bộ.** Đọc vị trí và chiều cao trước và sau buộc trình duyệt tính layout hai lần trong một thao tác. Gọi trong vòng lặp hàng trăm lần thì tốn ([#56](/blogs/facebook-read-then-write-dom) bàn chuyện đọc trước ghi sau). Với vài thao tác mỗi lần tải thêm nội dung thì không sao.
- **Phần tử kéo dài qua cả khung nhìn.** Một khối cao hơn màn hình, mép trên ở phía trên, mép dưới ở dưới đáy: `reachesBottom` đúng, nên không bù. Nếu khối đó cao thêm ở phía trên chỗ đang đọc (ví dụ bình luận được chèn ở đầu một bài dài đang đọc dở), chữ vẫn bị đẩy. Quy tắc chỉ dựa trên vị trí phần tử, không biết thay đổi xảy ra ở phần nào của nó.
- **Phát hiện Safari bằng User-Agent.** `isAsyncScrollQuery` trả `true` cho Safari 6 trở lên trên Mac OS X 10.8 trở lên. Tôi đoán lý do là đọc vị trí cuộn lúc đó không đồng bộ với những gì đang vẽ (cuộn trên luồng riêng), nên phép bù sẽ sai; mã nguồn không ghi chú. Kiểu phát hiện này cũng bắt cả những phiên bản Safari về sau, kể cả khi vấn đề đã hết.
- **Nội dung mới bị ẩn.** `replace` kiểm tra lớp `hidden_elem` của nội dung mới; nếu bị ẩn thì theo dõi phần tử cũ, vì phần tử bị ẩn không có vị trí để so.

## Dùng trong dự án

```ts
import { createScrollAware, elementScrollEnv, type ScrollEnv } from './scrollAware';

// cả trang
const pageEnv: ScrollEnv<HTMLElement> = {
  ...elementScrollEnv(document.documentElement, { boundsTop: 56 }),
  top: (el) => el.getBoundingClientRect().top,
  viewportHeight: () => window.innerHeight,
  scrollBy: (dy) => window.scrollBy(0, dy),
};
const feed = createScrollAware(pageEnv);

async function loadComments(post: HTMLElement) {
  const html = await fetchComments(post.dataset.id!);
  const box = document.createElement('div');
  box.innerHTML = html;
  feed.insert(box, () => post.append(box));
}
```

Nếu ứng dụng dùng React, các thay đổi DOM đi qua React chứ không qua hàm của mình. Có thể bọc `flushSync(() => setState(...))` trong `monitor`, với phần tử được theo dõi là khung chứa (vì phần tử mới chưa tồn tại lúc gọi).

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createScrollAware, type ScrollEnv } from './scrollAware';

type El = { top: number; h: number; rendered: boolean };

function setup(onScroll?: () => boolean | void) {
  const s = { content: 2000, scrolled: 0 };
  const env: ScrollEnv<El> = {
    isAsyncScroll: () => false,
    contentHeight: () => s.content,
    scrollBy: (d) => (s.scrolled += d),
    top: (e) => e.top,
    height: (e) => e.h,
    viewportHeight: () => 600,
    boundsTop: () => 0,
    boundsBottom: () => 0,
    isRendered: (e) => e.rendered,
  };
  return { s, sa: createScrollAware(env, onScroll) };
}

describe('scrollAware', () => {
  it('phần tử nằm hẳn phía trên: bù đúng phần chênh', () => {
    const { s, sa } = setup();
    sa.change({ top: -300, h: 100, rendered: true }, () => (s.content += 50));
    expect(s.scrolled).toBe(50);
  });

  it('phần tử đang thấy hoặc bao lấy chỗ đọc: không bù', () => {
    const { s, sa } = setup();
    sa.change({ top: 100, h: 100, rendered: true }, () => (s.content += 50));
    sa.change({ top: -300, h: 2000, rendered: true }, () => (s.content += 50));
    expect(s.scrolled).toBe(0);
  });

  it('nội dung vừa chèn và nằm phía trên: bù', () => {
    const { s, sa } = setup();
    const el = { top: -500, h: 80, rendered: false };
    sa.insert(el, () => {
      s.content += 80;
      el.rendered = true;
    });
    expect(s.scrolled).toBe(80);
  });

  it('nơi nghe trả false thì không cuộn', () => {
    const { s, sa } = setup(() => false);
    sa.change({ top: -300, h: 100, rendered: true }, () => (s.content += 10));
    expect(s.scrolled).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **CSS Scroll Anchoring (`overflow-anchor`).** Chuẩn của trình duyệt cho đúng bài toán này, bật mặc định ở Chrome và Firefox. Tắt bằng `overflow-anchor: none` khi tự xử lý.
- **Danh sách ảo (TanStack Virtual, react-virtuoso).** Các thư viện này đều phải giải bài toán giữ chỗ, vì phần tử được đo dần khi cuộn tới và chiều cao thật khác chiều cao ước lượng. TanStack Virtual có tuỳ chọn `shouldAdjustScrollPositionOnItemSizeChange` để quyết định có bù khi một mục đổi cỡ hay không, cùng ý với quyền từ chối ở đây.
- **`scrollBy` với `behavior: 'instant'`.** Khi bù, phải cuộn tức thì. Nếu trang đặt `scroll-behavior: smooth` trong CSS thì `scrollBy` không kèm `behavior` (và cả phép gán `scrollTop`) sẽ cuộn mượt, người dùng thấy chữ trôi. `elementScrollEnv` của bản viết lại vì thế gọi `scrollBy({ top, behavior: 'instant' })`.
- Trong series: [#16 khung chat không giật khi tải tin cũ](/blogs/facebook-chat-scroller), [#11 modal cuộn bằng window](/blogs/facebook-document-scroll-modal), [#176 sổ ghi thanh cố định](/blogs/facebook-viewport-bounds-scroll), [#56 đọc trước ghi sau](/blogs/facebook-read-then-write-dom).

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
- **#210 Giữ chỗ đọc khi DOM đổi phía trên** (bài này)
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




