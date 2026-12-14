---
title: 'Học từ Facebook #258: LRU với hai nút canh, khoá suy từ đối số, và xoá cả cache trong O(1) bằng số thế hệ'
description: 'Selector của Ads Manager giữ một cache LRU kết quả tính toán, và xoá sạch cache mỗi khi một store thay đổi, tức là rất thường xuyên. Duyệt và gỡ một nghìn nút mỗi lần như vậy là phí. LRUKeyedCache của Facebook chỉ tăng một con số thế hệ; nút cũ bị coi là hết hạn và được gỡ lười khi có ai chạm vào. Bài này đọc danh sách liên kết đôi có nút canh, cách xoá lười, cái giá về bộ nhớ, và viết lại có test.'
date: '2026-12-17T16:40'
series: facebook
seriesOrder: 258
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-lru-generation-clear.png
tags: ['facebook', 'cache', 'lru', 'data-structure', 'performance']
---

[#118](/blogs/facebook-expiring-lru-cache) đã đọc một LRU của Facebook dựa vào thứ tự chèn của `Map` và một bit "cơ hội thứ hai". Codebase còn một LRU khác, kiểu sách giáo khoa hơn: `Map` cộng danh sách liên kết đôi. Cái đáng đọc ở nó không phải phần LRU, mà là hàm `clear()` dài đúng một dòng.

Bối cảnh: các selector của Ads Manager (`adsCacheSelector`, `adsCreateSelector`) nhớ kết quả tính toán theo đối số trong một LRU. Khi bất kỳ store nào mà selector đọc thay đổi, mọi kết quả đã nhớ đều có thể sai, nên cache bị xoá:

```js
// adsCacheSelector (rút gọn, tên đặt lại)
const cache = new LRUKeyedCache(keyFn ?? ((a) => a));
const clear = () => cache.clear();
stores.forEach((s) => s.addListener(clear));
```

Store trong một ứng dụng Flux phát sự kiện thay đổi rất thường xuyên. Nếu `clear()` phải duyệt danh sách và gỡ từng nút, mỗi lần gõ phím trong một ô nhập có thể kéo theo việc gỡ hàng nghìn nút ở hàng chục selector.

> [!TIP]
> **Tóm tắt**
> - `Map` từ khoá tới nút, danh sách liên kết đôi giữ thứ tự dùng. Hai nút canh `head` và `tail` không bao giờ bị gỡ, nên thêm và gỡ không có nhánh "danh sách rỗng" hay "nút ở đầu".
> - Khoá tính từ đối số qua `keyFunction` (mặc định là chính đối số), sức chứa mặc định 1000.
> - Mỗi nút nhớ số thế hệ lúc tạo. `clear()` chỉ tăng `cacheVersion`. Đọc hoặc ghi một khoá mà nút có thế hệ cũ thì gỡ nút đó và coi như không có.
> - `get` và `set` đưa nút lên đầu; vượt sức chứa thì gỡ nút ngay trước `tail`.
> - Cái giá: sau `clear()`, giá trị cũ vẫn bị giữ trong bộ nhớ và vẫn chiếm chỗ trong sức chứa, tới khi bị chạm vào hoặc trôi xuống cuối.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/lru-generation" title="Demo LRU xoá theo thế hệ" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/lru-generation" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/lruGeneration.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/lruGeneration.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là cache ảnh đại diện giữ 4 mục, khoá là `người dùng:cỡ`. Bấm "an", "binh", "chi", "dung": bốn lần trượt, dòng danh sách hiện thứ tự từ mới tới cũ. Bấm "an" lần nữa: trúng, và "an" lên đầu. Bấm "em": "binh" (cũ nhất) bị đẩy ra, ô "Đã đẩy ra" tăng. Bấm "Xoá mềm": ô "Thế hệ" tăng, "Còn sống" về 0 nhưng "Trong Map" vẫn là 4, các mục trong danh sách bị gạch. Bấm "an": trượt (mục cũ bị gỡ ngay lúc đó), "Trong Map" vẫn 4 vì mục mới thế chỗ. Bấm thêm vài người khác để thấy mục hết hạn trôi xuống cuối và bị đẩy ra. "Xoá hẳn" thả cả `Map`.

## Facebook làm thế nào?

Nút và constructor:

```js
// LRUKeyedCache (rút gọn, tên đặt lại)
class Node { constructor(key, version, value) { this.next = null; this.prev = null; this.key = key; this.cacheVersion = version; this.value = value; } }

constructor(keyFunction, capacity = 1000) {
  this.cache = new Map();
  this.cacheVersion = 0;
  this.capacity = capacity;
  this.keyFunction = keyFunction;
  this.head = new Node('head', this.cacheVersion, null);
  this.tail = new Node('tail', this.cacheVersion, null);
  this.head.next = this.tail;
  this.tail.prev = this.head;
}
```

`set`, `get` và `clear`:

```js
// LRUKeyedCache (rút gọn)
set(arg, value) {
  const key = this.keyFunction(arg);
  let node = this.getLiveNode(key);
  if (node == null) { node = new Node(key, this.cacheVersion, value); this.cache.set(key, node); }
  else node.value = value;
  this.moveToFront(node);
  this.evictIfNeeded();
}
get(arg) {
  const node = this.getLiveNode(this.keyFunction(arg));
  if (node == null) return node;
  this.moveToFront(node);
  return node.value;
}
clear() { this.cacheVersion++; }
```

Phần xoá lười nằm ở `getLiveNode`:

```js
// LRUKeyedCache (rút gọn)
getLiveNode(key) {
  const node = this.cache.get(key);
  if (node == null) return node;
  if (node.cacheVersion != this.cacheVersion) { this.remove(key); return undefined; }
  return node;
}
moveToFront(node) { this.unlink(node); this.insertAfterHead(node); }
unlink(node) {
  if (node.prev != null) node.prev.next = node.next;
  if (node.next != null) node.next.prev = node.prev;
}
remove(key) { const node = this.cache.get(key); if (node === undefined) return; this.unlink(node); this.cache.delete(key); }
evictIfNeeded() { if (this.cache.size > this.capacity && this.tail.prev !== null) this.remove(this.tail.prev.key); }
```

Có thêm `getCacheSnapshot_DEBUG()` trả một bản sao của `Map` để xem trong lúc gỡ lỗi.

## Bên trong: xoá lười vẫn đúng vì sao

Bất biến cần giữ: sau `clear()`, mọi `get` đều trả `undefined` cho tới khi có `set` mới. Mọi đường đọc đều đi qua `getLiveNode`, và nút có thế hệ khác thế hệ hiện tại thì không bao giờ được trả về. Vậy dù nút cũ còn trong `Map` và trong danh sách, không ai đọc được giá trị cũ. Bất biến giữ.

Thứ hai: sức chứa. Nút hết hạn vẫn được đếm trong `cache.size`. Sau `clear()`, mỗi `set` khoá mới làm `size` vượt sức chứa một đơn vị, và nút ngay trước `tail` bị gỡ. Nút đó là nút ít được dùng nhất, và vì mọi nút sống mới đều được chèn ở đầu, nút cuối chắc chắn là nút hết hạn cho tới khi hết nút hết hạn. Sau đúng `capacity` lần `set` khoá mới (không tính các lần chạm vào khoá cũ, vốn tự gỡ nút cũ), mọi nút cũ đã đi khỏi `Map`. Không có trường hợp nút sống bị đẩy ra thay cho nút hết hạn.

Thứ ba: `set` một khoá đã có nút hết hạn. `getLiveNode` gỡ nút cũ, `set` tạo nút mới với thế hệ hiện tại. Không bao giờ có hai nút cho một khoá trong `Map`.

Hai nút canh là mẹo cổ điển. Nút đầu và nút cuối thật luôn có `prev` và `next` khác `null` (vì luôn có nút canh ở hai bên), nên `unlink` và chèn không cần kiểm tra biên. Hai kiểm tra `!= null` trong `unlink` chỉ để nút **mới tạo** (chưa có hàng xóm) đi qua `moveToFront` mà không lỗi.

## Viết lại

Bản viết lại giữ cấu trúc, thêm tham số kiểu cho đối số, giá trị và khoá, thêm `clear({ hard: true })` để thả bộ nhớ thật, và vài hàm để nhìn vào bên trong cho demo.

::: spoiler `src/lib/lruGeneration.ts`: Map + danh sách liên kết đôi, khoá từ đối số, xoá theo thế hệ
```ts /**
 * Cache LRU bằng Map + danh sách liên kết đôi có hai nút canh (head, tail), khoá tính từ đối số qua
 * `keyFn`, và `clear()` O(1) bằng cách tăng số thế hệ.
 *
 * - Mỗi nút nhớ thế hệ lúc được tạo. `clear()` chỉ tăng `generation`; nút cũ thành "hết hạn" và bị gỡ
 *   lười khi có ai chạm vào khoá đó (get hoặc set), hoặc khi nó trôi xuống cuối và bị đẩy ra.
 * - `get` và `set` đưa nút lên đầu. Vượt sức chứa thì bỏ nút ngay trước `tail`.
 * - Hai nút canh làm cho thêm và gỡ nút không cần nhánh "danh sách rỗng" hay "nút ở đầu".
 * - Cái giá: sau `clear()`, giá trị cũ vẫn nằm trong bộ nhớ tới khi bị đẩy ra. Với giá trị lớn (ảnh,
 *   cây DOM) thì gọi `clear({ hard: true })` để thả hẳn.
 *
 * Ý tưởng từ LRUKeyedCache của Facebook. Đây là bản viết lại.
 */

interface Node<K, V> {
  key: K;
  gen: number;
  value: V;
  prev: Node<K, V> | null;
  next: Node<K, V> | null;
}

export class LRUKeyedCache<A, V, K = string> {
  readonly capacity: number;
  generation = 0;
  evicted = 0;
  private keyFn: (a: A) => K;
  private map = new Map<K, Node<K, V>>();
  private head: Node<K, V>;
  private tail: Node<K, V>;

  constructor(keyFn: (a: A) => K, capacity = 1000) {
    this.keyFn = keyFn;
    this.capacity = capacity;
    this.head = { key: undefined as K, gen: 0, value: undefined as V, prev: null, next: null };
    this.tail = { key: undefined as K, gen: 0, value: undefined as V, prev: null, next: null };
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  set(arg: A, value: V) {
    const k = this.keyFn(arg);
    let n = this.live(k);
    if (!n) {
      n = { key: k, gen: this.generation, value, prev: null, next: null };
      this.map.set(k, n);
    } else n.value = value;
    this.toFront(n);
    if (this.map.size > this.capacity && this.tail.prev && this.tail.prev !== this.head) {
      this.remove(this.tail.prev.key);
      this.evicted++;
    }
  }

  get(arg: A): V | undefined {
    const n = this.live(this.keyFn(arg));
    if (!n) return undefined;
    this.toFront(n);
    return n.value;
  }

  clear(o: { hard?: boolean } = {}) {
    this.generation++;
    if (o.hard) {
      this.map.clear();
      this.head.next = this.tail;
      this.tail.prev = this.head;
    }
  }

  /** Nút còn sống của khoá; nút thuộc thế hệ cũ thì gỡ ngay và coi như không có. */
  private live(k: K): Node<K, V> | undefined {
    const n = this.map.get(k);
    if (!n) return undefined;
    if (n.gen !== this.generation) {
      this.remove(k);
      return undefined;
    }
    return n;
  }

  private unlink(n: Node<K, V>) {
    if (n.prev) n.prev.next = n.next;
    if (n.next) n.next.prev = n.prev;
  }

  private toFront(n: Node<K, V>) {
    this.unlink(n);
    n.prev = this.head;
    n.next = this.head.next;
    if (this.head.next) this.head.next.prev = n;
    this.head.next = n;
  }

  private remove(k: K) {
    const n = this.map.get(k);
    if (!n) return;
    this.unlink(n);
    this.map.delete(k);
  }

  /** Thứ tự từ mới tới cũ, kèm cờ hết hạn, để xem bên trong. */
  entries(): { key: K; value: V; stale: boolean }[] {
    const out: { key: K; value: V; stale: boolean }[] = [];
    for (let n = this.head.next; n && n !== this.tail; n = n.next) out.push({ key: n.key, value: n.value, stale: n.gen !== this.generation });
    return out;
  }

  get size() {
    return this.map.size;
  }

  get liveSize() {
    let c = 0;
    for (const n of this.map.values()) if (n.gen === this.generation) c++;
    return c;
  }
}
```
:::

## Đi qua code

**`LRUKeyedCache<A, V, K>`**: `A` là kiểu đối số, `V` kiểu giá trị, `K` kiểu khoá (mặc định chuỗi). `keyFn` bắt buộc; bản gốc cũng bắt buộc ở constructor, nơi gọi tự truyền hàm đồng nhất khi không có hàm riêng.

**Hai nút canh** có `key` và `value` ép kiểu `undefined`. Chúng không bao giờ vào `Map` nên không cần khoá thật.

**`set`** giống bản gốc, chỉ thêm điều kiện `tail.prev !== head` khi đẩy ra để cache sức chứa 0 không thử gỡ nút canh. Biến `evicted` đếm số lần đẩy ra cho demo.

**`live(k)`** là `getLiveNode`: nút thế hệ cũ thì gỡ và trả `undefined`.

**`clear({ hard })`**: không có `hard` thì chỉ tăng `generation` như bản gốc. Có `hard` thì xoá `Map` và nối lại hai nút canh, O(1) với phần danh sách, còn `Map.clear()` thì tuỳ engine nhưng thả được mọi giá trị cho bộ thu gom rác.

**`entries()`, `size`, `liveSize`** chỉ để nhìn vào. `liveSize` duyệt toàn bộ `Map` nên là O(n); đừng gọi nó trong đường nóng.

## Tại sao không làm cách khác?

- **Thay cả cache bằng một `Map` mới khi xoá.** Cũng O(1), và thả được bộ nhớ ngay. Nhưng danh sách liên kết cũ vẫn còn tham chiếu từ `head`, nên phải tạo lại cả nút canh. Thực ra đây chính là `clear({ hard: true })`. Bản gốc không làm vậy, tôi đoán vì giá trị trong cache selector nhỏ (kết quả tính toán) và việc tạo object mới mỗi lần store phát sự kiện tốn hơn giữ vài nút cũ.
- **Chỉ dùng `Map` (thứ tự chèn) như [#118](/blogs/facebook-expiring-lru-cache).** Ít code hơn: `delete` rồi `set` lại là đưa lên cuối, phần tử đầu tiên của `keys()` là cũ nhất. Danh sách liên kết cho phép gỡ một nút bất kỳ mà không cần tra `Map`, nhưng ở đây mọi thao tác đều đi qua `Map` trước, nên lợi thế đó không dùng tới.
- **`WeakMap` khoá theo object.** Tự thả khi đối số không còn được tham chiếu, nhưng không có sức chứa và không có LRU. Khoá của selector thường là chuỗi hoặc số, không dùng được `WeakMap`.
- **Bộ đếm thế hệ cho từng khoá** (đánh dấu khoá nào phụ thuộc store nào rồi chỉ xoá khoá đó). Chính xác hơn, nhưng phải theo dõi phụ thuộc, là cả một hệ thống như Reselect hay MobX.

## Edge case và cạm bẫy

- **Giữ bộ nhớ sau khi xoá.** Cache 1000 mục giá trị là danh sách 10 000 dòng: `clear()` không thả gì. Nếu sau đó cache ít được dùng, 1000 danh sách cũ nằm đó mãi. Với giá trị lớn, dùng `clear({ hard: true })` hoặc thả cả cache.
- **Mục hết hạn chiếm chỗ.** Ngay sau `clear()`, cache 1000 chỗ có 1000 mục hết hạn. Mục sống thứ nhất được thêm làm `size` là 1001, đẩy ra một mục hết hạn. Không sai, nhưng `size` không phản ánh số mục dùng được. Đừng dùng `size` để quyết định gì.
- **Khoá do `keyFunction` tạo ra va chạm.** Hàm khoá `JSON.stringify` cho `{a: 1, b: 2}` và `{b: 2, a: 1}` hai khoá khác nhau; hàm khoá chỉ lấy `id` cho hai đối số khác `size` cùng một khoá. Cache đúng tới đâu là do hàm khoá.
- **`clear()` gọi trong lúc đang đọc.** Một selector đọc cache, tính tiếp, store phát sự kiện ở giữa (đồng bộ, trong một `dispatch` lồng nhau), cache bị xoá, rồi selector `set` kết quả **đã tính trên dữ liệu cũ** với thế hệ mới. Kết quả cũ sống sót qua lần xoá. Thế hệ chỉ bảo vệ những gì đã có trước lần xoá. Tránh bằng cách đọc thế hệ trước khi tính và bỏ qua `set` nếu thế hệ đã đổi.
- **So sánh `!=` thay vì `!==`.** Bản gốc so thế hệ bằng `!=`. Cả hai đều là số nên không khác gì, nhưng là dấu hiệu code được viết nhanh.
- **Tràn số thế hệ.** `cacheVersion` là số JavaScript, tăng tới 2⁵³ trước khi mất chính xác. Một lần xoá mỗi mili giây thì mất gần 300 nghìn năm.

## Dùng trong dự án

Memo cho một hàm đắt, xoá khi dữ liệu nguồn đổi:

```ts
import { LRUKeyedCache } from './lruGeneration';

type Args = { campaignId: string; range: [number, number] };
const memo = new LRUKeyedCache<Args, Report>((a) => `${a.campaignId}:${a.range.join('-')}`, 200);

export function getReport(args: Args): Report {
  const hit = memo.get(args);
  if (hit) return hit;
  const gen = memo.generation;
  const r = computeReport(store.getState(), args);
  if (memo.generation === gen) memo.set(args, r); // không lưu kết quả tính trên dữ liệu cũ
  return r;
}
store.subscribe(() => memo.clear());
```

Dòng so `generation` trước khi `set` là phần thêm, để tránh cạm bẫy "xoá trong lúc đang tính" ở trên.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { LRUKeyedCache } from './lruGeneration';

const make = (cap = 3) => new LRUKeyedCache<{ id: number }, string, number>((a) => a.id, cap);

describe('LRUKeyedCache', () => {
  it('đẩy ra mục ít dùng nhất', () => {
    const c = make();
    [1, 2, 3].forEach((i) => c.set({ id: i }, `v${i}`));
    c.get({ id: 1 });
    c.set({ id: 4 }, 'v4');
    expect(c.get({ id: 2 })).toBeUndefined();
    expect(c.entries().map((e) => e.key)).toEqual([4, 1, 3]);
  });

  it('clear chỉ tăng thế hệ, mục cũ còn trong Map nhưng không đọc được', () => {
    const c = make();
    [1, 2, 3].forEach((i) => c.set({ id: i }, `v${i}`));
    c.clear();
    expect(c.size).toBe(3);
    expect(c.liveSize).toBe(0);
    expect(c.get({ id: 1 })).toBeUndefined();
    expect(c.size).toBe(2);
  });

  it('mục hết hạn bị đẩy ra trước mục sống', () => {
    const c = make();
    [1, 2, 3].forEach((i) => c.set({ id: i }, `v${i}`));
    c.clear();
    [4, 5, 6].forEach((i) => c.set({ id: i }, `v${i}`));
    expect(c.entries().map((e) => [e.key, e.stale])).toEqual([
      [6, false],
      [5, false],
      [4, false],
    ]);
  });

  it('set đè khoá hết hạn tạo nút mới', () => {
    const c = make();
    c.set({ id: 1 }, 'cũ');
    c.clear();
    c.set({ id: 1 }, 'mới');
    expect(c.get({ id: 1 })).toBe('mới');
    expect(c.size).toBe(1);
  });

  it('clear hard thả cả Map', () => {
    const c = make();
    c.set({ id: 1 }, 'v');
    c.clear({ hard: true });
    expect(c.size).toBe(0);
    expect(c.entries()).toEqual([]);
  });
});
```
:::

## So với thư viện và chuẩn web

- **lru-cache** (npm), theo tôi biết từ bản 7, dùng mảng chỉ số thay cho object nút để giảm áp lực bộ thu gom rác, có `max`, `maxSize` theo kích thước và `ttl`; `clear()` của nó xoá thật, và gọi `dispose` cho từng mục nếu bạn có đăng ký.
- **quick-lru** dùng hai `Map` luân phiên (cũ và mới) thay cho danh sách liên kết; khi `Map` mới đầy thì bỏ cả `Map` cũ.
- **Reselect** 4 mặc định nhớ một kết quả; bản 5 đổi mặc định sang `weakMapMemoize` và giữ `lruMemoize` có `maxSize`. Không có xoá theo sự kiện store, vì selector tự so đối số đầu vào.
- **Bộ đếm thế hệ** là mẫu quen thuộc ở nhiều nơi khác: bộ thu gom rác theo thế hệ, khoá phiên bản của cache CDN (đổi tiền tố khoá thay vì xoá từng mục), "epoch" trong cấu trúc dữ liệu không khoá.
- Trong series: [#118 LRU có hạn dùng bằng một bit](/blogs/facebook-expiring-lru-cache), [#139 bốn cái pool nhỏ](/blogs/facebook-object-canvas-pools), [#202 kho dữ liệu theo khoá](/blogs/facebook-keyed-callback-manager); ngoài series: [web lớn #44: LRU cache theo 3 cách](/blogs/web-lru-cache-three-ways).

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
- **#258 LRU xoá trong O(1) bằng số thế hệ** (bài này)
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




