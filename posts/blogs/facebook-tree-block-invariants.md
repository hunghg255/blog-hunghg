---
title: 'Học từ Facebook #262: Kiểm tra cây khối lưu phẳng, mọi con trỏ cha, con, anh, em phải có con trỏ ngược và cây phải nối liền'
description: 'Draft.js lưu cây khối (danh sách lồng nhau, bảng) thành một Map phẳng, mỗi khối giữ khoá của cha, danh sách con, anh và em. Mỗi thao tác sửa phải cập nhật bốn loại con trỏ cho khớp nhau, và chỉ cần quên một cái là cây hỏng âm thầm. DraftTreeInvariants là bộ kiểm tra dùng trong test: từng khối khớp với hàng xóm, và đi theo thứ tự tài liệu phải gặp đủ mọi khối. Bài này đọc nó, chỉ ra hai chỗ nó ném lỗi hoặc lặp mãi, và viết lại có test.'
date: '2026-12-18T16:20'
series: facebook
seriesOrder: 262
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-tree-block-invariants.png
tags: ['facebook', 'draft-js', 'tree', 'data-structure', 'testing']
---

Ba bài trước về Draft.js đã đọc cây khối từ phía người dùng nó: [#207](/blogs/facebook-draft-rekey-block-tree) đổi khoá khi dán một đoạn cây, [#225](/blogs/facebook-draft-tree-remove-range) xoá một vùng chọn và chỉ ra ba chỗ con trỏ anh em bị lệch. Bài này đọc công cụ mà chính Draft.js dùng để bắt những lỗi như vậy: `DraftTreeInvariants`.

Nhắc lại cấu trúc: thay vì lồng khối trong khối, Draft.js giữ một `OrderedMap` phẳng từ khoá tới khối. Mỗi khối có `parent` (khoá cha hoặc `null`), `children` (danh sách khoá con), `prevSibling` và `nextSibling`. Một danh sách hai cấp có bốn loại con trỏ, mỗi loại có con trỏ ngược. Thao tác sửa cây phải cập nhật tất cả, nếu không cây vẫn hiển thị được một lúc rồi hỏng ở thao tác sau.

> [!TIP]
> **Tóm tắt**
> - `isValidBlock(block, map)` kiểm tra sáu điều: cha có mình trong danh sách con; mọi con trỏ cha về mình; anh trỏ em về mình; em trỏ anh về mình; anh và em không cùng một khối; khối có chữ thì không có con.
> - `isConnectedTree(map)`: đúng một khối không có cha và không có anh; đi theo thứ tự tài liệu (xuống con đầu, sang em, hết em thì về em của tổ tiên gần nhất) phải đếm được đúng `map.size` khối.
> - `isValidTree(map)`: mọi khối hợp lệ rồi mới kiểm tra nối liền.
> - Trả `false` và in cảnh báo, không ném lỗi, nên dùng được trong `expect(...).toBe(true)`.
> - Hai chỗ hở: con trỏ tới khoá không có làm nó ném lỗi; gọi riêng `isConnectedTree` trên cây có vòng anh em thì lặp mãi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/tree-invariants" title="Demo kiểm tra cây khối" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/tree-invariants" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/treeInvariants.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/treeInvariants.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là một ghi chú có tiêu đề, một danh sách hai cấp và một đoạn cuối, hiển thị cả anh và em của mỗi khối. Mỗi nút làm hỏng một chỗ trên cây gốc. "Bỏ con trỏ cha → con" xoá `m2` khỏi danh sách con của `ds`: lỗi nằm ở `m2`. "Bỏ con trỏ em → anh" làm `m3` quên anh của nó: lỗi báo ở `m2`, vì `m2` là khối trỏ sang `m3` mà không có trả lời. "Khối có con mà có chữ" vi phạm luật chỉ lá có chữ. "Thêm khối lạc" thêm một khối không cha, không anh: từng khối đều hợp lệ, nhưng có hai khối đầu tiên. "Vòng anh em" cho `m2b` trỏ em về `m2a`: bộ kiểm tra từng khối bắt được, và dòng thứ tự tài liệu cho thấy lượt đi bị dừng vì gặp lại `m2a`. Khối nào lượt đi không tới được thì mờ đi.

## Facebook làm thế nào?

Draft.js là mã nguồn mở (MIT), nên đoạn dưới đây bám khá sát bản gốc, chỉ rút gọn thông báo:

```js
// DraftTreeInvariants (rút gọn)
isValidBlock(block, map) {
  const key = block.getKey();
  const parentKey = block.getParentKey();
  if (parentKey != null && !map.get(parentKey).getChildKeys().includes(key)) return warn('missing parent -> child');
  if (!block.getChildKeys().map((k) => map.get(k)).every((c) => c.getParentKey() === key)) return warn('missing child -> parent');
  const prev = block.getPrevSiblingKey();
  if (prev != null && map.get(prev).getNextSiblingKey() !== key) return warn("missing nextSibling on prevSibling");
  const next = block.getNextSiblingKey();
  if (next != null && map.get(next).getPrevSiblingKey() !== key) return warn("missing prevSibling on nextSibling");
  if (next !== null && prev !== null && prev === next) return warn('two-node cycle');
  if (block.text != '' && block.getChildKeys().size > 0) return warn('leaf node has children');
  return true;
},
```

Phần đi theo thứ tự tài liệu dùng một ngăn xếp các "em đang chờ":

```js
// DraftTreeInvariants.isConnectedTree (rút gọn)
const firsts = map.toArray().filter((b) => b.getParentKey() == null && b.getPrevSiblingKey() == null);
if (firsts.length !== 1) return warn('not connected');
let key = firsts[0].getKey(), seen = 0;
const pending = [];
while (key != null) {
  const b = map.get(key);
  if (b.getChildKeys().size > 0) {
    if (b.getNextSiblingKey() != null) pending.unshift(b.getNextSiblingKey());
    const first = b.getChildKeys().map((k) => map.get(k)).find((c) => c.getPrevSiblingKey() == null);
    if (first == null) return warn('no first child');
    key = first.getKey();
  } else key = b.getNextSiblingKey() != null ? b.getNextSiblingKey() : pending.shift();
  seen++;
}
return seen === map.size || warn('not connected');
```

`isValidTree` chạy `isValidBlock` cho mọi khối, rồi `isConnectedTree`.

## Bên trong: hai lớp kiểm tra bổ sung cho nhau

Kiểm tra từng khối là kiểm tra **cục bộ**: mỗi con trỏ có con trỏ ngược. Nó không thấy được những lỗi chỉ lộ ra khi nhìn cả cây: một khối hợp lệ hoàn toàn nhưng không nối với phần còn lại (demo "Thêm khối lạc"), hay một vòng dài mà mọi con trỏ đều khớp nhau.

Kiểm tra nối liền là kiểm tra **toàn cục**: bắt đầu từ khối đầu tiên duy nhất, đi đúng thứ tự mà trình soạn thảo sẽ hiển thị, và đếm. Đếm được ít hơn `map.size` nghĩa là có khối không ai trỏ tới theo lối đi chính thống. Phép đếm đơn giản này thay được cho việc kiểm tra "mỗi khối được thăm đúng một lần", với điều kiện không có vòng.

Thứ tự trong `isValidTree` là quan trọng: kiểm tra cục bộ trước. Theo suy luận của tôi, một khi mọi con trỏ đều có con trỏ ngược, một dãy em bắt đầu từ khối không có anh không thể rẽ vào một vòng (khối trong vòng đã có anh khác), nên lượt đi không bao giờ vào vòng. Vòng hai khối (`prev === next`) là trường hợp duy nhất lọt qua được các kiểm tra con trỏ ngược, nên có kiểm tra riêng.

Luật "khối có chữ thì không có con" phản ánh mô hình của Draft.js: chỉ lá mới mang nội dung, khối cha chỉ là vỏ. [#199](/blogs/facebook-draft-block-tree-leaves) đọc cách lá được hiển thị.

## Viết lại

Bản viết lại dùng object và `Map` thường thay cho Immutable.js, trả về **lý do** (chuỗi) thay vì `false` để test in được thông báo có ích, coi con trỏ tới khoá không tồn tại là một lý do, và thêm tập đã thăm cho lượt đi. Có thêm `fromNested` để dựng cây có đủ con trỏ từ dạng lồng nhau.

::: spoiler `src/lib/treeInvariants.ts`: kiểm tra con trỏ ngược và tính nối liền của cây khối phẳng
```ts /**
 * Kiểm tra một cây khối lưu phẳng (Map khoá → khối) mà mỗi khối giữ con trỏ tới cha, danh sách con, anh
 * liền trước và em liền sau: mọi con trỏ phải có con trỏ ngược khớp, và cả cây phải nối thành một.
 *
 * - `checkBlock`: cha có mình trong danh sách con; mọi con trỏ cha về mình; anh trỏ "em" về mình và em
 *   trỏ "anh" về mình; anh và em không cùng một khối; khối có chữ thì không có con (chỉ lá mới có chữ).
 * - `checkConnected`: đúng một khối không có cha và không có anh (khối đầu tiên); đi theo thứ tự tài
 *   liệu (con đầu, rồi em, hết em thì quay về em của tổ tiên) phải gặp đủ mọi khối.
 * - `checkTree`: mọi khối hợp lệ rồi mới kiểm tra nối liền.
 * - Trả lý do (chuỗi) thay vì `false` + cảnh báo trong console.
 * - Bản gốc tra khối theo khoá rồi gọi phương thức luôn, nên một con trỏ tới khoá không tồn tại làm nó
 *   ném lỗi thay vì trả "không hợp lệ"; ở đây đó là một lý do. Bản gốc chạy `isConnectedTree` một mình
 *   trên cây có vòng anh em thì lặp mãi; ở đây có tập đã thăm.
 *
 * Ý tưởng từ DraftTreeInvariants của Draft.js (MIT). Đây là bản viết lại.
 */

export interface TreeBlock {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prev: string | null;
  next: string | null;
}

export type BlockMap = Map<string, TreeBlock>;

export function checkBlock(b: TreeBlock, map: BlockMap): string | null {
  const k = b.key;
  if (b.parent != null) {
    const p = map.get(b.parent);
    if (!p) return `${k}: cha ${b.parent} không tồn tại`;
    if (!p.children.includes(k)) return `${k}: thiếu con trỏ cha → con`;
  }
  for (const ck of b.children) {
    const c = map.get(ck);
    if (!c) return `${k}: con ${ck} không tồn tại`;
    if (c.parent !== k) return `${k}: thiếu con trỏ con → cha`;
  }
  if (b.prev != null) {
    const p = map.get(b.prev);
    if (!p) return `${k}: anh ${b.prev} không tồn tại`;
    if (p.next !== k) return `${k}: anh không trỏ em về mình`;
  }
  if (b.next != null) {
    const n = map.get(b.next);
    if (!n) return `${k}: em ${b.next} không tồn tại`;
    if (n.prev !== k) return `${k}: em không trỏ anh về mình`;
  }
  if (b.prev != null && b.prev === b.next) return `${k}: vòng hai nút`;
  if (b.text !== '' && b.children.length > 0) return `${k}: lá có con`;
  return null;
}

/** Thứ tự tài liệu từ khối đầu tiên; dừng khi gặp lại một khối hoặc con trỏ hỏng. */
export function walk(map: BlockMap): { order: string[]; error: string | null } {
  const firsts = [...map.values()].filter((b) => b.parent == null && b.prev == null);
  if (firsts.length !== 1) return { order: [], error: `có ${firsts.length} khối đầu tiên, cần đúng 1` };
  const order: string[] = [];
  const seen = new Set<string>();
  const stack: string[] = [];
  let key: string | null | undefined = firsts[0].key;
  while (key != null) {
    if (seen.has(key)) return { order, error: `gặp lại ${key}: có vòng` };
    seen.add(key);
    order.push(key);
    const b = map.get(key);
    if (!b) return { order, error: `khối ${key} không tồn tại` };
    if (b.children.length > 0) {
      if (b.next != null) stack.unshift(b.next);
      const first = b.children.map((c) => map.get(c)).find((c) => c && c.prev == null);
      if (!first) return { order, error: `${key} không có con đầu` };
      key = first.key;
    } else key = b.next != null ? b.next : stack.shift();
  }
  return { order, error: null };
}

export function checkConnected(map: BlockMap): string | null {
  const { order, error } = walk(map);
  if (error) return error;
  if (order.length !== map.size) return `đi được ${order.length} khối, cây có ${map.size}`;
  return null;
}

export function checkTree(map: BlockMap): string | null {
  for (const b of map.values()) {
    const r = checkBlock(b, map);
    if (r) return r;
  }
  return checkConnected(map);
}

export interface Nested {
  key: string;
  text?: string;
  children?: Nested[];
}

/** Dựng Map phẳng có đủ con trỏ từ cây lồng nhau (danh sách khối gốc). */
export function fromNested(roots: Nested[]): BlockMap {
  const map: BlockMap = new Map();
  const add = (list: Nested[], parent: string | null) => {
    list.forEach((n, i) => {
      map.set(n.key, {
        key: n.key,
        text: n.children?.length ? '' : (n.text ?? ''),
        parent,
        children: (n.children ?? []).map((c) => c.key),
        prev: i > 0 ? list[i - 1].key : null,
        next: i < list.length - 1 ? list[i + 1].key : null,
      });
      add(n.children ?? [], n.key);
    });
  };
  add(roots, null);
  return map;
}
```
:::

## Đi qua code

**`TreeBlock`**: `key`, `text`, `parent`, `children`, `prev`, `next`. Không có con trỏ thì là `null`.

**`checkBlock(b, map)`** theo đúng thứ tự sáu điều của bản gốc, chèn thêm kiểm tra "khối được trỏ tới có tồn tại không" trước mỗi lần tra.

**`walk(map)`** là lượt đi của `isConnectedTree`, tách riêng để demo hiển thị được thứ tự. Nó trả về `order` đã đi được và `error` nếu phải dừng: số khối đầu tiên khác 1, gặp lại một khối, khối không tồn tại, hoặc khối cha không có con đầu.

**`checkConnected`** so độ dài `order` với `map.size`. **`checkTree`** chạy `checkBlock` cho mọi khối rồi `checkConnected`.

**`fromNested(roots)`** dựng Map từ mảng cây lồng nhau, tự điền `prev`/`next` theo vị trí và xoá chữ của khối có con.

## Tại sao không làm cách khác?

- **Lưu cây lồng nhau thật (khối chứa mảng khối con).** Không có con trỏ để lệch. Nhưng Draft.js cần một danh sách phẳng có thứ tự để tìm khối theo khoá nhanh và tính vùng chọn qua nhiều khối; tôi đoán một phần lý do nữa là giữ tương thích với mô hình phẳng có từ trước khi Draft.js có cây. Con trỏ là cái giá cho những thứ đó.
- **Chỉ lưu `parent` và suy ra phần còn lại.** Anh em suy ra được từ thứ tự trong `children` của cha. Ít dữ liệu dư thừa hơn, nhưng mỗi lần hỏi "em của khối này" phải tra cha rồi tìm vị trí. Draft.js chọn lưu dư để đọc nhanh, và bộ kiểm tra này là cách giữ phần dư nhất quán.
- **Kiểm tra trong mọi thao tác ở bản chạy thật.** Chạy cả cây sau mỗi phím gõ là O(n) mỗi lần. Draft.js dùng bộ kiểm tra trong test của các thao tác cây, đó là chỗ hợp lý.

## Edge case và cạm bẫy

- **Con trỏ tới khoá không tồn tại (bản gốc).** `map.get(parentKey).getChildKeys()` với khoá không có trong Map là gọi phương thức trên `undefined`: ném `TypeError` thay vì trả `false`. Trong test thì vẫn thấy hỏng, nhưng thông báo không nói gì về cây.
- **Gọi riêng `isConnectedTree` trên cây có vòng (bản gốc).** Một danh sách có con đầu `x`, `x.next = y`, `y.next = x`: lượt đi đổi qua lại giữa `x` và `y` mãi, vì không có tập đã thăm và điều kiện dừng chỉ là `key == null`. `isValidTree` không gặp chuyện này vì kiểm tra từng khối đã bắt được (`x.prev` không trỏ về `y`). Bản viết lại dừng khi gặp lại một khối.
- **Thứ tự `children` không khớp thứ tự anh em.** Bộ kiểm tra tìm con đầu là khối con có `prev == null`, rồi đi theo `next`, không nhìn thứ tự trong mảng `children`. Hai thứ tự lệch nhau vẫn qua được kiểm tra, trong khi code khác (hiển thị theo `children`) sẽ ra thứ tự khác. Bản viết lại giữ nguyên hành vi này; muốn chặt hơn thì so `order` với thứ tự lồng nhau suy ra từ `children`.
- **Khối cha có chữ rỗng mà không có con.** Hợp lệ theo bộ kiểm tra, là một khối rỗng bình thường.
- **So sánh `!=` với chuỗi chữ.** `block.text != ''` của bản gốc coi `null`/`undefined` là khác rỗng; với Draft.js chữ luôn là chuỗi nên không sao.

## Dùng trong dự án

Kiểm tra cây sau mỗi thao tác trong test thuộc tính (property-based):

```ts
import fc from 'fast-check';
import { checkTree, fromNested } from './treeInvariants';
import { indent, outdent, moveBlock } from './treeOps';

it('mọi chuỗi thao tác giữ cây hợp lệ', () => {
  fc.assert(
    fc.property(fc.array(fc.tuple(fc.constantFrom(indent, outdent, moveBlock), fc.nat(9))), (ops) => {
      let map = fromNested(sampleDoc);
      for (const [op, i] of ops) {
        map = op(map, [...map.keys()][i % map.size]);
        expect(checkTree(map)).toBeNull();
      }
    }),
  );
});
```

Lý do trả về dạng chuỗi giúp fast-check in ra ngay thao tác nào làm hỏng con trỏ nào.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { checkBlock, checkConnected, checkTree, fromNested, walk } from './treeInvariants';

const doc = () =>
  fromNested([
    { key: 'a', text: 'Tiêu đề' },
    { key: 'list', children: [{ key: 'l1', text: 'một' }, { key: 'l2', text: 'hai' }] },
    { key: 'b', text: 'cuối' },
  ]);

describe('treeInvariants', () => {
  it('cây dựng từ fromNested hợp lệ và đi đúng thứ tự tài liệu', () => {
    const m = doc();
    expect(checkTree(m)).toBeNull();
    expect(walk(m).order).toEqual(['a', 'list', 'l1', 'l2', 'b']);
  });

  it('bắt con trỏ ngược bị thiếu', () => {
    const m = doc();
    m.get('l2')!.prev = null;
    expect(checkTree(m)).toBe('l1: em không trỏ anh về mình');
  });

  it('khối có chữ thì không được có con', () => {
    const m = doc();
    m.get('list')!.text = 'x';
    expect(checkBlock(m.get('list')!, m)).toBe('list: lá có con');
  });

  it('con trỏ tới khoá không tồn tại là một lý do, không ném lỗi', () => {
    const m = doc();
    m.get('l1')!.parent = 'zz';
    expect(checkBlock(m.get('l1')!, m)).toBe('l1: cha zz không tồn tại');
  });

  it('khối lạc làm cây không nối liền', () => {
    const m = doc();
    m.set('x', { key: 'x', text: 'lạc', parent: null, children: [], prev: null, next: null });
    expect(checkConnected(m)).toBe('có 2 khối đầu tiên, cần đúng 1');
  });

  it('lượt đi dừng ở vòng anh em thay vì lặp mãi', () => {
    const m = fromNested([{ key: 'r', children: [{ key: 'x' }, { key: 'y' }] }]);
    m.get('y')!.next = 'x';
    expect(walk(m).error).toBe('gặp lại x: có vòng');
  });
});
```
:::

## So với thư viện và chuẩn web

- **ProseMirror** lưu tài liệu là cây lồng nhau bất biến và kiểm tra theo schema (`node.check()`), nên không có con trỏ ngược để lệch.
- **Lexical** (cũng của Meta, kế nhiệm Draft.js) lưu node trong một Map phẳng với `__parent`, `__prev`, `__next`, `__first`, `__last`: cùng bài toán con trỏ ngược. Theo tôi biết nó có kiểm tra tương tự trong chế độ phát triển.
- **DOM** chính là một cây có `parentNode`, `previousSibling`, `nextSibling`, `firstChild`: trình duyệt giữ chúng nhất quán thay bạn.
- Trong series: [#199 cây lá của khối chữ](/blogs/facebook-draft-block-tree-leaves), [#207 đổi khoá khi dán đoạn cây](/blogs/facebook-draft-rekey-block-tree), [#225 xoá vùng chọn trong cây khối](/blogs/facebook-draft-tree-remove-range).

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
- **#262 Kiểm tra bất biến cây khối Draft.js** (bài này)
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




