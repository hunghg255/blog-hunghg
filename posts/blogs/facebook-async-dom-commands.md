---
title: 'Học từ Facebook #268: Server gửi kèm danh sách lệnh DOM, client áp từng lệnh quanh phần tử đã gửi request'
description: 'Trước React, nhiều tương tác trên Facebook trả về không chỉ dữ liệu mà cả một danh sách lệnh: thêm nội dung vào đây, ẩn cái kia, thay cái nọ. Mỗi lệnh tìm phần tử đích bắt đầu từ phần tử đã gửi request. Bài này đọc AsyncDOM và chỗ AsyncRequest gọi nó, hai rủi ro (lệnh eval, và lỗi ở một lệnh làm dừng các lệnh sau), rồi viết lại với adapter thay được, không có eval, có test.'
date: '2026-12-18T17:20'
series: facebook
seriesOrder: 268
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-async-dom-commands.png
tags: ['facebook', 'dom', 'server-driven-ui', 'security', 'legacy']
---

Hãy nghĩ tới nút "Thích" trên Facebook trước thời React. Bấm nút, trình duyệt gửi request, và khi trả lời về, nhiều thứ trên trang phải đổi cùng lúc: số lượt thích tăng, chữ "Thích" thành "Bỏ thích", dòng "Bạn và 3 người khác" hiện ra. Client có thể tự biết từng thay đổi, nhưng như thế mọi logic hiển thị phải viết hai lần, ở server (lần render đầu) và ở client (khi cập nhật).

Facebook chọn để server quyết luôn. Response mang theo một danh sách lệnh DOM, và module `AsyncDOM` áp chúng: "thêm đoạn HTML này vào cuối `.comments`", "đổi nội dung `.count`", "ẩn `.empty`". Đây là một dạng server-driven UI rất sớm, cùng họ với htmx và Turbo Streams ngày nay. [#260](/blogs/facebook-transport-marker-revive) đọc cách response nối lại các hàm và phần tử; bài này đọc phần lệnh DOM đi cùng response đó.

> [!TIP]
> **Tóm tắt**
> - Mỗi lệnh là `[lệnh, selector, theoPhầnTửGốc, nộiDung]`.
> - Phần tử đích: nếu cờ thứ ba bật và request có `relativeTo` (phần tử đã gửi request) thì bắt đầu từ đó, không thì từ `document.documentElement`; có selector thì lấy phần tử khớp đầu tiên trong phạm vi.
> - Lệnh: `hide`, `show`, `setContent`, `appendContent`, `prependContent`, `insertAfter`, `insertBefore`, `remove`, `replace`, và `eval`.
> - Bản gốc chỉ ghi cảnh báo khi không thấy phần tử rồi vẫn gọi lệnh trên `null`; lỗi đó làm dừng cả các lệnh sau.
> - Bản viết lại bỏ qua lệnh thiếu phần tử, từ chối `eval` trừ khi bạn tự cấp một hàm xử lý, và chèn chuỗi như chữ thường.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/async-dom" title="Demo lệnh DOM từ server" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/async-dom" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/asyncDom.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/asyncDom.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Khung bình luận bắt đầu với "0 bình luận", dòng "Chưa có bình luận nào" và mẹo "Mẹo: viết bình luận đầu tiên!". Bấm "Gửi bình luận": "server" trả về bốn lệnh (thêm "Bình luận số 1" vào danh sách, đổi số đếm, ẩn dòng trống, gỡ mẹo), và nhật ký liệt kê từng lệnh. Bật "Thêm lệnh sai selector" rồi gửi tiếp: lệnh `setContent .badge` không thấy phần tử, có một cảnh báo, các lệnh sau vẫn chạy. Bấm "Bật lỗi gốc" (nút đổi thành "Đang dùng lỗi gốc") rồi gửi: lần này lệnh thiếu phần tử làm dừng cả vòng, bình luận mới không được thêm. "Thêm lệnh eval" cho thấy lệnh `eval` bị từ chối. "Làm lại" dựng lại khung.

## Facebook làm thế nào?

Module gốc rất ngắn. Rút gọn, đặt lại tên:

```js
// AsyncDOM (rút gọn, tên đặt lại)
function invoke(ops, relativeTo) {
  for (const [cmd, selector, useRelative, content] of ops) {
    let el = (useRelative && relativeTo) || null;
    if (selector) el = DOM.scry(el || document.documentElement, selector)[0];
    if (cmd !== 'eval' && !el) logger.warn('Could not find element for %s, selector %s', cmd, selector);
    switch (cmd) {
      case 'eval':           new Function(content).apply(el); break;
      case 'hide':           CSS.hide(el); break;
      case 'show':           CSS.show(el); break;
      case 'setContent':     DOM.setContent(el, content); break;
      case 'appendContent':  DOM.appendContent(el, content); break;
      // prependContent, insertAfter, insertBefore, remove, replace tương tự
      default:               logger.warn('Invalid command %s', cmd);
    }
  }
}
```

Phía gọi là lớp request bất đồng bộ. Khi xử lý phần JavaScript của response, nó làm theo thứ tự sau (rút gọn):

```js
// AsyncRequest._handleJSResponse (rút gọn, tên đặt lại)
const relativeTo = this.getRelativeTo();     // phần tử đã gửi request, nếu có
const { domops, jsmods } = payload;
runPreDisplayModules(jsmods);                // define, instances, markup
if (domops) {
  ErrorGuard.applyWithGuard(AsyncDOM.invoke, null, [domops, relativeTo], { errorType: 'warn' });
}
runRemainingModules(jsmods);                 // require, các lời gọi còn lại
```

`CSS.hide` của Facebook là thêm class `hidden_elem`, không đổi `style`. `DOM.setContent` và nhóm tương tự nhận được cả HTML đã được server đánh dấu an toàn lẫn node DOM.

## Bên trong: tìm phần tử từ chỗ người dùng bấm

Điểm hay nhất là cờ thứ ba. Một trang có thể có hai mươi bài viết, mỗi bài có một `.count` riêng. Nếu lệnh tìm từ gốc tài liệu, `.count` sẽ khớp bài đầu tiên. Với cờ bật, lệnh tìm từ `relativeTo`, phần tử đã gửi request (thường là form hoặc vùng bao bài viết), nên server chỉ cần gửi selector cục bộ như `.count`, không cần biết id của từng bài. Đây cũng là lý do lệnh không có selector vẫn có nghĩa: `['hide', null, true]` là "ẩn chính phần tử đã gửi request".

Thứ tự trong `_handleJSResponse` cũng có lý do. Các module "trước khi hiển thị" (khai báo module, dựng instance, chuẩn bị markup) chạy trước, để nội dung mà lệnh DOM chèn vào đã có những thứ nó cần. Phần còn lại của `jsmods` chạy sau, khi DOM đã ở trạng thái mới, để code gắn sự kiện thấy phần tử vừa chèn. Có một chi tiết nữa tôi thấy trong code: nếu danh sách lệnh có bất kỳ lệnh `eval` nào, response không đi đường hiển thị sớm, chắc vì không đoán được lệnh đó sẽ làm gì với trang (suy luận).

Toàn bộ `invoke` được bọc trong `ErrorGuard` với mức `warn`: lỗi được ghi và không làm vỡ phần xử lý response. Nhưng vì bọc cả vòng lặp, lỗi ở lệnh thứ hai làm các lệnh thứ ba, thứ tư không chạy.

## Viết lại

Bản viết lại tách thao tác DOM ra một adapter (dùng được với DOM thật, với cây giả trong test, hay với một thư viện khác), bỏ qua lệnh không thấy phần tử thay vì để lỗi ném ra, và mặc định từ chối `eval`.

::: spoiler `src/lib/asyncDom.ts`: áp danh sách lệnh DOM từ server, tìm phần tử quanh phần tử đã gửi request
```ts /**
 * Áp một danh sách lệnh thao tác DOM do server gửi về cùng response.
 *
 * Mỗi lệnh là `[lệnh, selector, theoPhầnTửGốc, nộiDung]`. Phần tử đích tìm như sau: nếu cờ thứ ba bật và có
 * `relativeTo` (phần tử đã gửi request) thì bắt đầu từ đó, không thì từ gốc tài liệu; có selector thì lấy phần
 * tử đầu tiên khớp trong phạm vi đó. Lệnh: `hide`, `show`, `setContent`, `appendContent`, `prependContent`,
 * `insertAfter`, `insertBefore`, `remove`, `replace`.
 *
 * Khác bản gốc:
 * - Bản gốc có lệnh `eval` chạy chuỗi từ server bằng `new Function`. Ở đây `eval` bị từ chối, trừ khi truyền
 *   `onEval` (ví dụ tra tên hàm trong một bảng cho phép).
 * - Bản gốc chỉ cảnh báo khi không thấy phần tử rồi vẫn thao tác trên `null`; lỗi đó ném ra và cả vòng lặp
 *   dừng, các lệnh sau không chạy. Ở đây lệnh đó bị bỏ qua và các lệnh sau vẫn chạy (`legacyStopOnMissing`
 *   giữ cách gốc).
 *
 * Ý tưởng từ AsyncDOM của Facebook. Đây là bản viết lại.
 */

export type DomCommand =
  | 'eval'
  | 'hide'
  | 'show'
  | 'setContent'
  | 'appendContent'
  | 'prependContent'
  | 'insertAfter'
  | 'insertBefore'
  | 'remove'
  | 'replace';

export type DomOp<C> = [cmd: DomCommand | string, selector: string | null, relative: boolean, content?: C];

export interface DomAdapter<E, C> {
  root: E;
  query(scope: E, selector: string): E | null;
  hide(el: E): void;
  show(el: E): void;
  setContent(el: E, c: C): void;
  appendContent(el: E, c: C): void;
  prependContent(el: E, c: C): void;
  insertAfter(el: E, c: C): void;
  insertBefore(el: E, c: C): void;
  remove(el: E): void;
  replace(el: E, c: C): void;
}

export interface DomOpsResult {
  applied: number;
  warnings: string[];
}

export function invokeDomOps<E, C>(
  ops: DomOp<C>[],
  relativeTo: E | null,
  a: DomAdapter<E, C>,
  o: { onEval?: (code: C | undefined, el: E | null) => void; legacyStopOnMissing?: boolean } = {},
): DomOpsResult {
  const warnings: string[] = [];
  let applied = 0;
  for (const [cmd, selector, relative, content] of ops) {
    let el: E | null = (relative && relativeTo) || null;
    if (selector) el = a.query(el ?? a.root, selector);
    if (cmd === 'eval') {
      if (!o.onEval) {
        warnings.push('Từ chối lệnh eval');
        continue;
      }
      o.onEval(content, el);
      applied++;
      continue;
    }
    if (!el) {
      warnings.push(`Không thấy phần tử cho lệnh ${cmd} (selector: ${selector})`);
      if (o.legacyStopOnMissing) break;
      continue;
    }
    switch (cmd) {
      case 'hide':
      case 'show':
      case 'remove':
        a[cmd](el);
        break;
      case 'setContent':
      case 'appendContent':
      case 'prependContent':
      case 'insertAfter':
      case 'insertBefore':
      case 'replace':
        a[cmd](el, content as C);
        break;
      default:
        warnings.push(`Lệnh không hợp lệ: ${cmd}`);
        continue;
    }
    applied++;
  }
  return { applied, warnings };
}

/** Adapter cho DOM thật. Chuỗi được chèn như chữ thường (text node), không phải HTML. */
export function browserDomAdapter(doc: Document): DomAdapter<Element, Node | string> {
  const node = (c: Node | string) => (typeof c === 'string' ? doc.createTextNode(c) : c);
  return {
    root: doc.documentElement,
    query: (scope, sel) => scope.querySelector(sel),
    hide: (el) => el.classList.add('hidden_elem'),
    show: (el) => el.classList.remove('hidden_elem'),
    setContent: (el, c) => el.replaceChildren(node(c)),
    appendContent: (el, c) => el.append(node(c)),
    prependContent: (el, c) => el.prepend(node(c)),
    insertAfter: (el, c) => el.after(node(c)),
    insertBefore: (el, c) => el.before(node(c)),
    remove: (el) => el.remove(),
    replace: (el, c) => el.replaceWith(node(c)),
  };
}
```
:::

## Đi qua code

**Tìm đích.** `(relative && relativeTo) || null`, rồi có selector thì `query(el ?? root, selector)`. Giống bản gốc, kể cả trường hợp cờ bật mà không có `relativeTo`: khi đó tìm từ gốc.

**`eval`.** Không có `onEval` thì ghi cảnh báo và bỏ qua. Có thì gọi `onEval(content, el)` và để bạn quyết định: tra trong một bảng hàm cho phép, hoặc bỏ qua.

**Thiếu phần tử.** Ghi cảnh báo rồi `continue`. Với `legacyStopOnMissing`, `break` để giả lập lỗi ném ra trong bản gốc.

**Lệnh lạ.** Cảnh báo, không tính vào `applied`.

**`browserDomAdapter`** dùng các API DOM hiện đại (`append`, `prepend`, `after`, `before`, `replaceWith`, `replaceChildren`) và biến chuỗi thành text node.

## Tại sao không làm cách khác?

- **Server trả dữ liệu, client tự render.** Đây là hướng React và Facebook đã đi sau này. Một nguồn logic hiển thị duy nhất ở client, nhưng phải gửi code render xuống trước.
- **Server trả một khối HTML thay toàn bộ vùng.** Đơn giản, nhưng mất trạng thái trong vùng (ô nhập đang gõ, vị trí cuộn, video đang chạy). Lệnh nhỏ chỉ đụng đúng chỗ cần đổi.
- **Gửi JavaScript để client chạy.** Lệnh `eval` chính là đường này. Linh hoạt nhất, nhưng biến mọi response thành code chạy với toàn quyền trên trang, và không dùng được với Content Security Policy chặn `unsafe-eval`.
- **Selector toàn cục với id riêng cho từng phần tử.** Chạy được, nhưng server phải sinh và nhớ id cho mọi thứ. Tìm quanh `relativeTo` tránh việc đó.

## Edge case và cạm bẫy

- **`eval` là cửa hậu.** `new Function(content)` chạy bất cứ thứ gì server gửi. Nếu kẻ tấn công chèn được dữ liệu vào response (qua một lỗ hổng phía server, hoặc response bị cache sai), họ chạy được code. Hãy thay `eval` bằng tên hành động tra trong bảng cho phép.
- **Chuỗi thành HTML.** Bản gốc chấp nhận HTML đã được server đánh dấu an toàn. Bản viết lại chèn chuỗi như chữ thường; muốn chèn HTML, truyền node đã dựng sẵn (từ `<template>` hoặc một hàm làm sạch). Đừng đổi adapter sang `innerHTML` với chuỗi từ response.
- **Selector chỉ lấy phần tử đầu tiên.** `scry(...)[0]`. Muốn ẩn tất cả các `.badge` thì phải gửi nhiều lệnh, hoặc thêm một lệnh `hideAll`.
- **Thứ tự lệnh quan trọng.** `remove` một phần tử rồi `setContent` vào con của nó: lệnh sau không thấy phần tử nếu tìm từ `relativeTo` đã bị gỡ. Server phải sắp lệnh đúng thứ tự.
- **`relativeTo` đã bị gỡ khỏi trang.** Người dùng có thể đóng hộp thoại trước khi response về. `querySelector` trên phần tử đã gỡ vẫn chạy và trả về con của nó, nên lệnh sẽ áp lên cây đã rời trang mà không báo gì. Kiểm `relativeTo.isConnected` trước khi gọi nếu điều này quan trọng.
- **Một lỗi làm dừng các lệnh sau** (bản gốc). Một selector đổi tên ở phía client làm hỏng một lệnh và kéo theo cả loạt. Bản viết lại tách từng lệnh.

## Dùng trong dự án

Một form bình luận kiểu "enhance" cho trang render ở server, không dùng framework:

```ts
import { browserDomAdapter, invokeDomOps, type DomOp } from './asyncDom';

const ACTIONS: Record<string, (el: Element | null) => void> = {
  focusInput: (el) => el?.querySelector('textarea')?.focus(),
  confetti: () => import('./confetti').then((m) => m.burst()),
};

document.addEventListener('submit', async (e) => {
  const form = e.target as HTMLFormElement;
  if (!form.matches('[data-async]')) return;
  e.preventDefault();
  const res = await fetch(form.action, { method: 'POST', body: new FormData(form) });
  const { ops } = (await res.json()) as { ops: DomOp<string>[] };
  const scope = form.closest('[data-scope]') ?? form;
  if (!scope.isConnected) return;
  const r = invokeDomOps(ops, scope, browserDomAdapter(document), {
    onEval: (name) => ACTIONS[name ?? '']?.(scope), // "eval" chỉ là tên hành động
  });
  if (r.warnings.length) console.warn(r.warnings);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it, vi } from 'vitest';
import { invokeDomOps, type DomAdapter } from './asyncDom';

// Cây giả: mỗi nút có tên, class, nội dung chữ và con
type N = { cls: string; text: string; hidden?: boolean; kids: N[] };
const n = (cls: string, kids: N[] = [], text = ''): N => ({ cls, text, kids });
function find(scope: N, cls: string): N | null {
  for (const k of scope.kids) {
    if (k.cls === cls) return k;
    const f = find(k, cls);
    if (f) return f;
  }
  return null;
}
function adapter(root: N): DomAdapter<N, string> {
  return {
    root,
    query: (s, sel) => find(s, sel.slice(1)),
    hide: (el) => (el.hidden = true),
    show: (el) => (el.hidden = false),
    setContent: (el, c) => (el.text = c),
    appendContent: (el, c) => el.kids.push(n('li', [], c)),
    prependContent: (el, c) => el.kids.unshift(n('li', [], c)),
    insertAfter: () => {},
    insertBefore: () => {},
    remove: (el) => (el.cls = 'removed'),
    replace: (el, c) => (el.text = c),
  };
}

describe('invokeDomOps', () => {
  it('tìm phần tử bắt đầu từ relativeTo khi cờ bật', () => {
    const postA = n('post', [n('count', [], '1')]);
    const postB = n('post', [n('count', [], '5')]);
    const root = n('root', [postA, postB]);
    invokeDomOps([['setContent', '.count', true, '6']], postB, adapter(root));
    expect(postA.kids[0].text).toBe('1');
    expect(postB.kids[0].text).toBe('6');
  });

  it('cờ tắt thì tìm từ gốc và lấy phần tử đầu tiên', () => {
    const postA = n('post', [n('count', [], '1')]);
    const root = n('root', [postA, n('post', [n('count')])]);
    invokeDomOps([['setContent', '.count', false, '9']], null, adapter(root));
    expect(postA.kids[0].text).toBe('9');
  });

  it('không selector thì thao tác trên chính relativeTo', () => {
    const form = n('form');
    invokeDomOps([['hide', null, true]], form, adapter(n('root', [form])));
    expect(form.hidden).toBe(true);
  });

  it('thiếu phần tử thì bỏ qua lệnh đó, chế độ gốc thì dừng cả vòng', () => {
    const list = n('comments');
    const root = n('root', [list]);
    const ops: [string, string, boolean, string][] = [['setContent', '.badge', true, 'x'], ['appendContent', '.comments', true, 'hi']];
    const r = invokeDomOps(ops, root, adapter(root));
    expect(r.applied).toBe(1);
    expect(r.warnings).toHaveLength(1);
    expect(list.kids).toHaveLength(1);
    const r2 = invokeDomOps(ops, root, adapter(root), { legacyStopOnMissing: true });
    expect(r2.applied).toBe(0);
    expect(list.kids).toHaveLength(1);
  });

  it('eval bị từ chối, trừ khi có onEval', () => {
    const root = n('root');
    expect(invokeDomOps([['eval', null, true, 'alert(1)']], root, adapter(root)).warnings[0]).toContain('eval');
    const onEval = vi.fn();
    invokeDomOps([['eval', null, true, 'focusInput']], root, adapter(root), { onEval });
    expect(onEval).toHaveBeenCalledWith('focusInput', root);
  });

  it('lệnh lạ chỉ cảnh báo', () => {
    const root = n('root', [n('x')]);
    const r = invokeDomOps([['explode', '.x', true]], root, adapter(root));
    expect(r.applied).toBe(0);
    expect(r.warnings[0]).toContain('explode');
  });
});
```
:::

## So với thư viện và chuẩn web

- **htmx** (`hx-swap`, `hx-target` với `closest`, `find`) và **Turbo Streams** (`<turbo-stream action="append" target="...">`): cùng ý tưởng server gửi lệnh thay đổi DOM, Turbo còn có đúng các hành động append, prepend, replace, remove, before, after.
- **Phoenix LiveView** gửi bản vá DOM qua WebSocket, client dùng morphdom để áp.
- **Content Security Policy** với `script-src` không có `'unsafe-eval'` chặn `new Function`, tức chặn lệnh `eval` của bản gốc.
- **Trusted Types** cho phép buộc mọi lần gán HTML phải đi qua một hàm làm sạch, thay cho dấu "đã an toàn" phía server.
- Trong series: [#260 nối lại marker trong response](/blogs/facebook-transport-marker-revive), [#20 router SPA nạp lại khi lỗi](/blogs/facebook-spa-router-resilient-loading).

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

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- **#268 Lệnh DOM gửi kèm response** (bài này)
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




