---
title: 'Học từ Facebook #300: Chặn bôi đen chữ theo vùng: tổ tiên gần nhất quyết định, class được đếm theo số chủ giữ, ô nhập luôn được chọn, nhưng ô soạn thảo thì bị chặn'
description: 'FBNoSelect của Facebook chặn bôi đen chữ trong các vùng kéo thả bằng cách nghe selectstart trên document và đi ngược cây DOM tìm class chặn hoặc class mở. Bài này đọc luật tổ tiên gần nhất, bảng đếm class, chốt quyết định một lần cho mỗi lần nhấn chuột, nhánh riêng cho Firefox, và viết lại với miễn trừ contenteditable, đi qua shadow DOM, và hàm gỡ chỉ trừ một lần.'
date: '2026-12-24T19:40'
series: facebook
seriesOrder: 300
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-no-select-zones.png
tags: ['facebook', 'dom', 'events', 'drag-and-drop', 'css']
---

Bạn nhấn giữ chuột trên một hàng của danh sách để kéo nó lên trên. Chuột di một chút trước khi thư viện kéo thả kịp nhận ra đó là thao tác kéo, và trình duyệt đã kịp làm việc mặc định của nó: bôi xanh chữ từ chỗ nhấn tới chỗ con trỏ. Kéo thêm một đoạn, nửa trang bị bôi xanh. Mọi giao diện kéo thả, thanh trượt, bảng kéo đổi độ rộng cột đều phải chặn chuyện này, nhưng không được chặn ở ô nhập bên trong, và thường phải chừa vài chỗ cho người dùng chép chữ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `FBNoSelect` là một singleton giữ luật chặn cho cả trang. Thành phần nào cần chặn thì đăng ký một class; thành phần nào cần mở lại bên trong vùng chặn thì đăng ký class mở. Mỗi khi trình duyệt sắp bắt đầu bôi đen, module đi ngược cây DOM từ chỗ nhấn và để tầng gần nhất có luật quyết định.

> [!TIP]
> **Tóm tắt**
> - Hai bảng đếm: class chặn và class mở. `add` tăng đếm, `remove` giảm, về 0 thì xoá. Nhiều thành phần cùng dùng một class thì class chỉ hết hiệu lực khi người cuối cùng gỡ.
> - `shouldBlock(target)` đi từ phần tử bị nhấn lên tới `document`. Mỗi tầng: có class chặn thì chặn, có class mở thì cho, là `input`, `select`, `textarea`, `object`, `embed` thì cho. Hết cây mà không gặp gì thì cho.
> - Nghe `selectstart` và chốt quyết định ở lần đầu tiên trong mỗi lần nhấn chuột; Firefox thì đặt `MozUserSelect: none` lên cả `body` lúc `mousedown`.
> - Không miễn `contenteditable`: ô soạn thảo nằm trong vùng chặn thì không bôi đen được chữ. Dừng ở ranh giới shadow DOM. Gỡ hai lần là trừ hai lần, làm mất đăng ký của thành phần khác.
> - Bản viết lại giữ luật tổ tiên gần nhất, miễn `contenteditable`, đi qua shadow root bằng `host`, dùng `composedPath()`, hàm gỡ chỉ trừ một lần, và xoá quyết định cũ cả khi bôi đen bằng bàn phím.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/no-select-zones" title="Demo Chặn bôi đen chữ theo vùng" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/no-select-zones" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/noSelectZones.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/noSelectZones.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Khung viền cam trong demo là vùng chặn (class `drag-zone`). Thử kéo chuột bôi đen dòng "Thanh kéo sắp xếp…": không bôi được. Mã đơn gạch chân chấm (class `selectable`), ô nhập và ô ghi chú `contenteditable` bên trong khung thì bôi được. Mỗi lần nhấn chuột, log ghi quyết định và tầng quyết định: nhấn vào mã đơn là "Cho bôi đen: class mở "selectable" (cách 0 tầng)", nhấn vào dòng chữ thường trong khung là "Chặn: class chặn "drag-zone" (cách 1 tầng)". Bấm "Bật lỗi gốc" rồi nhấn vào ô ghi chú: log đổi thành "Chặn", và bạn không bôi đen được chữ trong chính ô mình đang soạn. Nút "Gỡ hai lần" giả lập một thành phần thứ hai cũng giữ `drag-zone` rồi gỡ hai lần: ô "Chủ giữ "drag-zone"" ở bản mới vẫn là 1; ở bản gốc về 0, log báo vùng chặn biến mất dù bảng kéo vẫn cần.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// FBNoSelect (rút gọn, tên đặt lại)
const FREE_TAGS = ['input', 'select', 'textarea', 'object', 'embed'];

class NoSelect {
  installed = false;
  block = {};                     // class → số chủ giữ
  unblock = {};
  freeTags = [...FREE_TAGS];

  addBlockClass(c)    { this.install(); this.block[c] = (this.block[c] || 0) + 1; return this; }
  removeBlockClass(c) { this.install(); if (this.block[c] && --this.block[c] === 0) delete this.block[c]; return this; }
  // addUnblockClass, removeUnblockClass, addUnblockNodeType… tương tự

  shouldBlock(node) {
    if (!this.installed) return false;
    for (let n = node; n !== null && n !== document; n = n.parentNode) {
      if (n.classList) {
        for (const c in this.block) if (n.classList.contains(c)) return true;
        for (const c in this.unblock) if (n.classList.contains(c)) return false;
      }
      if (isNodeOfType(n, this.freeTags)) return false;
    }
    return false;
  }

  install() {
    if (this.installed) return;
    this.installed = true;
    if (isGecko()) {
      listen(document, 'mousedown', (e) => { if (this.shouldBlock(e.target)) document.body.style.MozUserSelect = 'none'; });
      listen(document, 'mouseup', () => { document.body.style.MozUserSelect = ''; });
    } else {
      let decided = false, blocking = false;
      listen(document, 'selectstart', (e) => {
        if (decided) { if (blocking) e.preventDefault(); return; }
        decided = true;
        blocking = this.shouldBlock(e.target);
        if (blocking) e.preventDefault();
      });
      listen(document, { mousedown: () => (decided = false), mouseup: () => (decided = false) });
    }
  }
}
export default new NoSelect();
```

Có thêm `addUnblockLayers()` đăng ký class mở `uiLayer`: mọi popup, hộp thoại của Facebook có class đó, nên mở popup bên trong một vùng chặn (ví dụ menu ngữ cảnh trên một thẻ kéo được) vẫn chọn được chữ trong popup.

## Bên trong: tổ tiên gần nhất và chốt một lần

**Tổ tiên gần nhất.** Luật này giống cách CSS kế thừa: phần tử con thừa hưởng luật của cha, trừ khi chính nó (hoặc một tổ tiên gần hơn) có luật riêng. Một vùng chặn lớn có thể chứa một vùng mở nhỏ, vùng mở đó lại chứa một vùng chặn nhỏ hơn, và kết quả đúng như mắt người đọc cấu trúc lồng nhau.

Thứ tự trong một tầng: class chặn được xét trước class mở. Phần tử có cả hai class thì bị chặn. Thẻ miễn trừ xét sau class, nên một `input` mang class chặn thì bị chặn; nhưng hiếm ai làm thế.

**Đếm số chủ giữ.** Hai thành phần độc lập cùng dùng class `drag-zone` (hai danh sách kéo thả trên cùng trang). Nếu bảng chỉ là một tập hợp, thành phần thứ nhất unmount và gỡ class thì danh sách thứ hai cũng mất chặn. Đếm tham chiếu giải quyết được chuyện đó, với điều kiện mỗi chủ gỡ đúng một lần. `removeBlockClass` không biết ai đang gỡ, nên một chủ lỡ gỡ hai lần (hiệu ứng dọn dẹp chạy hai lần, hay gỡ ở cả `componentWillUnmount` lẫn một callback) sẽ trừ luôn phần của chủ khác.

**Chốt một lần cho mỗi lần nhấn.** Theo tôi biết, một số trình duyệt phát `selectstart` nhiều lần trong một lần kéo, ví dụ khi con trỏ đi qua các phần tử khác nhau. Nếu quyết định lại mỗi lần theo `e.target` mới, một lần kéo bắt đầu trong vùng chặn nhưng đi ra ngoài có thể bắt đầu bôi đen giữa chừng. Cờ `decided` giữ quyết định đầu tiên tới khi nhả chuột hoặc nhấn lần sau.

**Nhánh Firefox.** Phiên bản Firefox cũ không có `selectstart` cho phần tử thường (theo tôi biết, Firefox thêm nó khá muộn), nên module đặt `MozUserSelect: none` lên cả `body` trong lúc giữ chuột. Hệ quả: trong lúc kéo, không chỉ vùng chặn mà cả trang đều không bôi đen được. Không sao với một thao tác kéo, nhưng nếu `mouseup` không tới (nhả chuột ngoài cửa sổ trình duyệt), trang có thể kẹt ở trạng thái không chọn được chữ tới lần nhả chuột sau.

**Không miễn ô soạn thảo.** Danh sách miễn trừ là thẻ form và plugin, chưa có `contenteditable`. Một ô soạn thảo giàu định dạng (Draft.js) đặt trong một thẻ kéo được thì người dùng không bôi đen được chữ mình gõ. Thêm `addUnblockClass` cho class của editor là cách vá thủ công.

**Shadow DOM.** Ở `document`, `e.target` của sự kiện từ trong shadow tree đã bị đổi thành phần tử chủ (host). Luật đặt bên trong shadow tree không được thấy; ngược lại, đi từ một nút bên trong shadow root lên bằng `parentNode` sẽ dừng ở `ShadowRoot` (có `parentNode` là `null`) và không thấy luật bên ngoài. Bundle tôi đọc có từ thời chưa dùng web component nên đây không phải lỗi lúc đó, chỉ là giới hạn khi đem dùng bây giờ.

## Viết lại

::: spoiler `src/lib/noSelectZones.ts`: chặn bôi đen theo vùng, tổ tiên gần nhất, miễn ô soạn thảo
```ts /**
 * Chặn bôi đen chữ theo vùng: vùng nào chặn, vùng nào mở lại, quyết định theo tổ tiên gần nhất.
 * Dùng cho thanh kéo, bảng kéo cột, danh sách kéo thả, nơi nhấn giữ chuột không nên bôi xanh cả trang.
 *
 * Viết lại từ FBNoSelect của Facebook. Bản gốc giữ hai bảng đếm class (chặn và mở lại) cùng danh sách
 * thẻ luôn được chọn (input, select, textarea, object, embed), nghe `selectstart` trên document và
 * đi ngược cây DOM từ phần tử bị bấm: tầng nào có class chặn thì chặn, có class mở thì cho, gặp thẻ
 * trong danh sách thì cho. `legacy: true` giữ đúng cách đó: không miễn `contenteditable`, dừng ở ranh
 * giới shadow DOM, gọi gỡ hai lần là trừ hai lần.
 */

/** Phần tối thiểu của một nút DOM mà bộ quyết định cần, để test không cần trình duyệt. */
export interface NodeLike {
  nodeType?: number;
  tagName?: string;
  classList?: { contains(c: string): boolean };
  isContentEditable?: boolean;
  parentNode?: NodeLike | null;
  /** Có ở ShadowRoot: phần tử chủ. */
  host?: NodeLike;
}

export interface Decision {
  blocked: boolean;
  /** Lý do ngắn, kèm tầng quyết định tính từ phần tử bị bấm (0 là chính nó). */
  reason: string;
  depth: number;
}

const DEFAULT_FREE_TAGS = ['input', 'select', 'textarea', 'object', 'embed'];

export class SelectionGuard {
  private block = new Map<string, number>();
  private unblock = new Map<string, number>();
  private freeTags = new Set(DEFAULT_FREE_TAGS);
  private readonly legacy: boolean;

  constructor(options: { legacy?: boolean } = {}) {
    this.legacy = !!options.legacy;
  }

  private add(table: Map<string, number>, cls: string): () => void {
    table.set(cls, (table.get(cls) ?? 0) + 1);
    let released = false;
    return () => {
      if (released && !this.legacy) return;
      released = true;
      const n = table.get(cls) ?? 0;
      if (n <= 1) table.delete(cls);
      else table.set(cls, n - 1);
    };
  }

  /** Thêm một vùng chặn theo class. Trả hàm gỡ; nhiều chủ cùng class thì đếm. */
  addBlockClass(cls: string): () => void {
    return this.add(this.block, cls);
  }

  addUnblockClass(cls: string): () => void {
    return this.add(this.unblock, cls);
  }

  addFreeTag(tag: string): void {
    this.freeTags.add(tag.toLowerCase());
  }

  /** Số chủ đang giữ một class chặn (để demo và test). */
  blockCount(cls: string): number {
    return this.block.get(cls) ?? 0;
  }

  private parentOf(node: NodeLike): NodeLike | null {
    if (node.parentNode) return node.parentNode;
    // Bản mới đi qua ranh giới shadow DOM: ShadowRoot không có parentNode nhưng có host.
    return this.legacy ? null : (node.host ?? null);
  }

  explain(target: NodeLike | null): Decision {
    let depth = 0;
    for (let n = target; n; n = this.parentOf(n), depth++) {
      if (n.nodeType === 9) break; // document
      const list = n.classList;
      if (list) {
        for (const c of this.block.keys()) if (list.contains(c)) return { blocked: true, reason: `class chặn "${c}"`, depth };
        for (const c of this.unblock.keys()) if (list.contains(c)) return { blocked: false, reason: `class mở "${c}"`, depth };
      }
      const tag = n.tagName?.toLowerCase();
      if (tag && this.freeTags.has(tag)) return { blocked: false, reason: `thẻ <${tag}>`, depth };
      if (!this.legacy && n.isContentEditable) return { blocked: false, reason: 'vùng soạn thảo (contenteditable)', depth };
    }
    return { blocked: false, reason: 'không có quy tắc nào', depth };
  }

  shouldBlock(target: NodeLike | null): boolean {
    return this.explain(target).blocked;
  }

  /**
   * Gắn vào một gốc (document hoặc phần tử): chặn `selectstart` khi cần.
   * Quyết định một lần cho mỗi lần nhấn chuột, như bản gốc: trình duyệt có thể phát
   * `selectstart` nhiều lần trong một lần kéo.
   */
  install(root: Document | HTMLElement): () => void {
    let decided: boolean | null = null;
    const reset = () => {
      decided = null;
    };
    const onSelectStart = (e: Event) => {
      if (decided === null) {
        const path = e.composedPath?.() ?? [];
        const target = (this.legacy ? e.target : (path[0] ?? e.target)) as NodeLike | null;
        decided = this.shouldBlock(target);
      }
      if (decided) e.preventDefault();
    };
    root.addEventListener('selectstart', onSelectStart);
    root.addEventListener('pointerdown', reset, true);
    root.addEventListener('pointerup', reset, true);
    // Bôi đen bằng phím (Shift + mũi tên) không có lần nhấn chuột nào để xoá quyết định cũ.
    if (!this.legacy) root.addEventListener('keydown', reset, true);
    return () => {
      root.removeEventListener('keydown', reset, true);
      root.removeEventListener('selectstart', onSelectStart);
      root.removeEventListener('pointerdown', reset, true);
      root.removeEventListener('pointerup', reset, true);
    };
  }
}
```
:::

## Đi qua code

**`NodeLike`.** Bộ quyết định chỉ cần `nodeType`, `tagName`, `classList.contains`, `isContentEditable`, `parentNode` và `host`. Khai báo kiểu tối thiểu giúp test bằng object thuần, không cần jsdom.

**`addBlockClass` trả hàm gỡ.** Thay vì `removeBlockClass(cls)` ai gọi cũng được, mỗi lần đăng ký trả một hàm gỡ riêng có cờ `released`. Gọi lần hai không làm gì. Đây là cách các API dọn dẹp hiện đại (`AbortController`, hàm trả từ `useEffect`) tránh lỗi gỡ hai lần. `legacy: true` bỏ cờ đó để demo.

**`explain(target)`** trả `{ blocked, reason, depth }`: không chỉ có chặn hay không, mà cả lý do và tầng quyết định. Đây là thứ bạn cần khi người dùng báo "không bôi đen được chữ ở chỗ X". Thứ tự xét mỗi tầng giữ như bản gốc (chặn, mở, thẻ miễn trừ), thêm `isContentEditable` làm miễn trừ cuối.

**`parentOf`** đi lên bằng `parentNode`; nếu không có (đang ở `ShadowRoot`) thì đi tiếp lên `host`. Kết hợp với `composedPath()[0]` (phần tử thật bên trong shadow tree, không bị đổi thành host) trong `install`, luật ở cả trong lẫn ngoài shadow tree đều được xét.

**`install(root)`** gắn vào `document` hoặc một phần tử gốc, trả hàm gỡ. Cờ `decided` như bản gốc, xoá ở `pointerdown` và `pointerup` (bắt cả chuột, bút, cảm ứng), thêm `keydown` cho bản mới: bôi đen bằng Shift + mũi tên không có lần nhấn chuột nào để xoá quyết định cũ, nên bản gốc có thể dùng quyết định của lần nhấn trước ở một vùng khác.

**Không có nhánh Firefox.** Firefox hiện có `selectstart` (theo tôi biết), nên một đường cho mọi trình duyệt.

## Tại sao không làm cách khác?

**Chỉ dùng CSS `user-select: none`.** Với vùng tĩnh, đây là cách đúng nhất: `.drag-zone { user-select: none }` và `.drag-zone .selectable, .drag-zone input, .drag-zone [contenteditable] { user-select: text }`. Không JavaScript, không sự kiện. Lý do vẫn cần một bộ quyết định bằng JavaScript: vùng chặn có thể chỉ cần trong lúc kéo (bật `user-select: none` lên `html` khi bắt đầu kéo, tắt khi thả), và lúc đó bạn cần biết điểm bắt đầu có nằm trong ô nhập hay không. Thêm nữa, `user-select` không kế thừa theo đúng nghĩa CSS; giá trị `auto` của con được tính theo cha, và các trình duyệt từng khác nhau ở trường hợp lồng nhau.

**`preventDefault` ở `mousedown`.** Chặn được bôi đen, nhưng cũng chặn luôn việc chuyển focus (ô nhập bên trong không nhận focus khi bấm) và một số thư viện kéo thả dựa vào hành vi mặc định đó. `selectstart` chỉ chặn đúng việc bôi đen.

**Một tập hợp class thay vì đếm.** Đơn giản hơn nhưng sai ngay khi hai thành phần độc lập dùng chung class.

**Pointer capture.** `element.setPointerCapture(id)` trong lúc kéo làm mọi sự kiện con trỏ đi về phần tử đó và giảm việc bôi đen ngoài ý muốn, nhưng không thay được việc chặn bôi đen khi chuột chưa di đủ xa để coi là kéo.

## Edge case và cạm bẫy

- **Bôi đen bằng nhấn đúp, nhấn ba.** Chọn cả từ hay cả đoạn cũng phát `selectstart`, nên cũng bị chặn trong vùng chặn. Nếu người dùng cần nhấn đúp để chọn mã đơn, đặt class mở cho phần tử đó.
- **Ctrl+A.** Chọn cả trang không bắt đầu từ một phần tử bị nhấn; `e.target` có thể là `body` hoặc phần tử có focus. Vùng chặn không ngăn được Ctrl+A, và thường cũng không nên.
- **Nút trên điện thoại.** Nhấn giữ trên điện thoại mở menu chọn chữ; `selectstart` có phát nhưng còn có `contextmenu` và callout của iOS (`-webkit-touch-callout: none`).
- **Nút văn bản là `e.target`.** `selectstart` có thể có target là một nút văn bản (Text). Nút văn bản không có `classList` hay `tagName`, vòng lặp đi qua nó lên phần tử cha. `NodeLike` cho phép mọi trường đều thiếu vì lý do này.
- **Thứ tự chặn trước mở.** Phần tử mang cả hai class thì bị chặn. Nếu bạn muốn ngược lại, đừng đặt hai class lên cùng một phần tử; lồng một phần tử con.
- **Trợ năng.** Chặn bôi đen trên chữ mà người dùng có thể muốn chép (tên, số điện thoại, mã lỗi) gây khó cho người dùng trình đọc màn hình và người dùng bàn phím. Chặn ở vùng thật sự kéo được, không chặn cả trang.

## Dùng trong dự án

```tsx
import { useEffect } from 'react';
import { SelectionGuard } from './lib/noSelectZones';

export const selectionGuard = new SelectionGuard();
selectionGuard.install(document);
selectionGuard.addUnblockClass('selectable');

export function SortableList({ children }: { children: React.ReactNode }) {
  useEffect(() => selectionGuard.addBlockClass('sortable-list'), []); // hàm gỡ trả thẳng cho useEffect
  return <ul className='sortable-list'>{children}</ul>;
}
```

Vì hàm gỡ chỉ trừ một lần, Strict Mode của React chạy hiệu ứng hai lần (gắn, gỡ, gắn) vẫn để lại đúng một đăng ký.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { SelectionGuard, type NodeLike } from './noSelectZones';

const el = (tag: string, classes: string[], parent: NodeLike | null, extra: Partial<NodeLike> = {}): NodeLike => ({
  tagName: tag.toUpperCase(),
  classList: { contains: (c) => classes.includes(c) },
  parentNode: parent,
  ...extra,
});
const doc: NodeLike = { nodeType: 9 };
const body = el('body', [], doc);
const zone = el('div', ['drag-zone'], body);
const row = el('div', [], zone);
const code = el('span', ['selectable'], zone);
const input = el('input', [], zone);
const editor = el('div', [], zone, { isContentEditable: true });

const make = (legacy = false) => {
  const g = new SelectionGuard({ legacy });
  g.addBlockClass('drag-zone');
  g.addUnblockClass('selectable');
  return g;
};

describe('SelectionGuard', () => {
  it('tổ tiên gần nhất quyết định', () => {
    const g = make();
    expect(g.explain(row)).toEqual({ blocked: true, reason: 'class chặn "drag-zone"', depth: 1 });
    expect(g.shouldBlock(code)).toBe(false);
    expect(g.shouldBlock(input)).toBe(false);
    expect(g.shouldBlock(body)).toBe(false);
  });

  it('ô soạn thảo: bản mới cho, bản gốc chặn', () => {
    expect(make().shouldBlock(editor)).toBe(false);
    expect(make(true).shouldBlock(editor)).toBe(true);
  });

  it('class chặn được xét trước class mở ở cùng tầng', () => {
    expect(make().shouldBlock(el('div', ['drag-zone', 'selectable'], body))).toBe(true);
  });

  it('gỡ hai lần: bản mới chỉ trừ một lần', () => {
    const g = make();
    const off = g.addBlockClass('drag-zone');
    off();
    off();
    expect(g.blockCount('drag-zone')).toBe(1);
    const l = make(true);
    const offL = l.addBlockClass('drag-zone');
    offL();
    offL();
    expect(l.blockCount('drag-zone')).toBe(0);
  });

  it('đi qua shadow root bằng host', () => {
    const inner = el('span', [], { host: zone } as NodeLike);
    expect(make().shouldBlock(inner)).toBe(true);
    expect(make(true).shouldBlock(inner)).toBe(false);
  });
});
```
:::

## So với thư viện và chuẩn web

- **CSS `user-select`** (CSS UI Level 4) là cách khai báo; `user-select: contain` từng được đặc tả để giới hạn vùng chọn nhưng theo tôi biết hỗ trợ rất hạn chế.
- **dnd-kit** và **react-beautiful-dnd** (nay là `@hello-pangea/dnd`) tự đặt `user-select: none` trong lúc kéo và có "ngưỡng kích hoạt" (di bao xa mới tính là kéo) để không chặn cú nhấp thường.
- **Sự kiện `selectstart`** có trong đặc tả Selection API, phát trên phần tử khi bắt đầu chọn; `selectionchange` phát trên `document` khi vùng chọn đổi.
- **`Event.composedPath()`** trả đường đi thật của sự kiện xuyên qua shadow DOM (với shadow root mở).
- Trong series: [kéo hay bấm? Ngưỡng vài pixel](/blogs/facebook-drag-click-threshold), [kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop), [phím tắt toàn trang theo lớp](/blogs/facebook-keyboard-shortcut-layers).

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
- **#300 Chặn bôi đen chữ theo vùng** (bài này)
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




