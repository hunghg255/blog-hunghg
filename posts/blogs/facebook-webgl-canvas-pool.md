---
title: 'Học từ Facebook #266: Pool canvas cho ảnh 360 độ, giữ số WebGL context dưới giới hạn bằng cách giao lại canvas cũ'
description: 'Mỗi ảnh và video 360 độ trên bảng tin vẽ bằng WebGL, và mỗi canvas WebGL giữ một context mà trình duyệt chỉ cho mở một số có hạn. Facebook đặt một pool nhỏ giữa người xem và canvas: mỗi nhóm có giới hạn, đầy thì lấy canvas của người giữ lâu nhất, báo cho người đó dừng vẽ rồi giao chính canvas ấy cho người mới. Bài này đọc SphericalMediaCanvasPool, hai chỗ nhỏ (thứ tự FIFO và khoá ghép chuỗi), và viết lại có test.'
date: '2026-12-18T17:00'
series: facebook
seriesOrder: 266
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-webgl-canvas-pool.png
tags: ['facebook', 'webgl', 'canvas', 'performance', 'resource-pool']
---

[#153](/blogs/facebook-360-video-guide-path) đã đọc cách video 360 độ xoay góc nhìn theo mốc. Bài này lùi một bước, về chỗ mà mọi ảnh và video 360 độ đều cần trước khi vẽ được khung nào: một canvas có WebGL context.

Canvas thì rẻ, nhưng WebGL context thì không. Trình duyệt giới hạn số context hoạt động trên một trang; theo tôi biết, Chrome đặt mức khoảng 16, và khi vượt quá thì context cũ nhất bị làm mất, kèm cảnh báo "Too many active WebGL contexts" trong console. Một bảng tin cuộn qua vài chục bài 360 độ sẽ chạm mức đó rất nhanh nếu mỗi bài tạo canvas riêng. [#139](/blogs/facebook-object-canvas-pools) có một pool canvas cho animation, nhưng pool đó chỉ cất canvas rảnh để dùng lại. Pool ở bài này giải bài toán khác: **giới hạn cứng**, và lấy canvas từ người đang giữ khi đầy.

> [!TIP]
> **Tóm tắt**
> - `get(id, { canvasAttrs, beforeCanvasLost }, group)`: id đã có canvas thì trả lại canvas đó; nhóm chưa đầy thì tạo canvas mới; đầy thì lấy canvas của id vào hàng sớm nhất.
> - Trước khi giao lại, pool gọi `beforeCanvasLost()` của người giữ cũ để họ dừng vòng vẽ và thả tài nguyên GPU, rồi đổi kích thước và thuộc tính của canvas cho người mới.
> - Không tạo canvas mới thì không tạo context mới: số context của mỗi nhóm không vượt `limit`.
> - Giới hạn mặc định là 1 mỗi nhóm; `setLimit(n, group)` đổi nó.
> - Hàng đợi là FIFO: xem lại một ảnh không làm nó "mới" hơn. Khoá nội bộ là `id + group` nối thẳng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/gl-canvas-pool" title="Demo pool canvas WebGL" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/gl-canvas-pool" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/glCanvasPool.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/glCanvasPool.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Sáu thẻ "Ảnh 360", giới hạn mặc định là 2. Bấm "Xem" ở ảnh 1 rồi ảnh 2: hai canvas được tạo (#1, #2). Bấm "Xem" ở ảnh 3: không có canvas mới, ảnh 1 hiện "đã mất canvas" và canvas #1 chuyển sang ảnh 3. "Lần dùng lại" tăng, "Canvas đã tạo" đứng yên ở 2. Để thấy khác biệt FIFO và LRU: với "Kiểu lấy lại: FIFO", xem ảnh 1, ảnh 2, xem lại ảnh 1, rồi ảnh 3: ảnh 1 vẫn bị lấy dù vừa được xem. Đổi sang "LRU" và làm lại, lần này ảnh 2 bị lấy. Nút "−", "+" đổi giới hạn, "Trả hết" gỡ mọi canvas.

## Facebook làm thế nào?

Toàn bộ module, rút gọn và đổi tên:

```js
// SphericalMediaCanvasPool (rút gọn, tên đặt lại)
const DEFAULT_LIMIT = 1;
const DEFAULT_GROUP = 'default';
const keyOf = (id, group) => id + group;

class CanvasPool {
  entries = new Map();   // key -> { canvas, beforeCanvasLost }
  groups = new Map();    // group -> { queue: [key], limit }

  setLimit(limit, group = DEFAULT_GROUP) {
    const g = this.groups.get(group) || { queue: [], limit: 1 };
    g.limit = limit;
    this.groups.set(group, g);
  }

  get(id, { canvasAttrs, beforeCanvasLost }, group = DEFAULT_GROUP) {
    if (!id || !beforeCanvasLost) throw new Error('Missing required arguments.');
    const key = keyOf(id, group);
    const attrs = { ...canvasAttrs, 'data-id': canvasAttrs['data-id'] || id };
    const hit = this.entries.get(key);
    if (hit) return hit.canvas;
    const g = this.groups.get(group) || { queue: [], limit: DEFAULT_LIMIT };
    let canvas;
    if (g.queue.length < g.limit) {
      canvas = DOM.create('canvas', attrs);
    } else {
      const oldKey = g.queue.shift();
      const old = this.entries.get(oldKey);
      canvas = old.canvas;
      old.beforeCanvasLost();
      this.entries.delete(oldKey);
      canvas.className = attrs.className;
      canvas.width = attrs.width;
      canvas.height = attrs.height;
      canvas.setAttribute('data-id', attrs['data-id']);
    }
    g.queue.push(key);
    this.groups.set(group, g);
    this.entries.set(key, { canvas, beforeCanvasLost });
    return canvas;
  }

  release(id, group = DEFAULT_GROUP) {
    const key = keyOf(id, group);
    const e = this.entries.get(key);
    const g = this.groups.get(group);
    if (!e || !g || g.queue.length === 0) return false;
    g.queue.splice(g.queue.indexOf(key), 1);
    e.canvas.parentNode?.removeChild(e.canvas);
    return this.entries.delete(key);
  }
}
export default new CanvasPool();   // một pool dùng chung cho cả trang
```

## Bên trong: giao lại canvas thay vì tạo canvas

Ý chính nằm ở nhánh `else`. Khi nhóm đầy, pool không tạo canvas mới rồi để trình duyệt tự làm mất context cũ. Nó tự chọn ai mất (người vào hàng sớm nhất), báo trước cho người đó, rồi **giao chính phần tử canvas** cho người mới. WebGL context gắn với phần tử canvas, nên context cũng đi theo: người mới gọi `canvas.getContext('webgl')` nhận lại context đã có, không tạo cái mới.

So với để trình duyệt tự xử lý, cách này có ba lợi:

1. **Chủ động chọn người mất.** Trình duyệt chọn context cũ nhất của cả trang, có thể là trình phát đang được xem. Pool chọn trong nhóm, theo thứ tự người dùng mở.
2. **Báo trước.** `beforeCanvasLost` chạy đồng bộ trước khi canvas đổi chủ. Người giữ cũ hủy `requestAnimationFrame`, xoá texture, đánh dấu "cần canvas lại khi được xem". Nếu để trình duyệt làm mất context, người giữ chỉ biết qua sự kiện `webglcontextlost`, lúc mọi lời gọi GL đã thành không làm gì.
3. **Không tốn chi phí tạo context.** Tạo context mới, biên dịch shader, cấp bộ đệm là việc đắt. Giao lại canvas giữ được context, dù người mới vẫn phải nạp texture của mình.

Mỗi lần giao lại, pool gán lại `width` và `height`. Gán hai thuộc tính này, kể cả cùng giá trị, sẽ xoá bộ đệm vẽ của canvas, nên người mới không thấy khung hình cuối của người cũ. Phần tử canvas không được gỡ khỏi chỗ cũ ở bước này: người mới `appendChild` nó vào chỗ của mình, và `appendChild` một node đang ở trong DOM sẽ chuyển node đó sang chỗ mới.

Nhóm (`group`) cho phép chia hạn mức: ví dụ bảng tin một nhóm, trình xem ảnh toàn màn hình một nhóm, để mở trình xem không cướp canvas của bảng tin. Giới hạn mặc định chỉ là 1 canvas mỗi nhóm; theo tôi đoán, nơi dùng gọi `setLimit` theo bối cảnh. Tôi không thấy chỗ gọi pool này trong phần codebase tôi đọc, nên không biết các giới hạn thực tế.

## Viết lại

Bản viết lại tách việc tạo canvas và áp thuộc tính ra hai hàm truyền vào (dễ test, dùng được với `OffscreenCanvas`), thêm lựa chọn thứ tự LRU, sửa khoá ghép chuỗi, và đếm số canvas tạo mới, số lần dùng lại.

::: spoiler `src/lib/glCanvasPool.ts`: pool canvas có giới hạn theo nhóm, giao lại canvas cũ nhất
```ts /**
 * Pool canvas có giới hạn theo nhóm, lấy lại canvas cũ nhất khi đầy.
 *
 * Mỗi canvas WebGL giữ một context, và trình duyệt chỉ cho một số context hoạt động cùng lúc; vượt quá thì
 * context cũ nhất bị trình duyệt tự làm mất. Pool này giữ số canvas mỗi nhóm không quá `limit`: khi đầy, nó
 * lấy canvas của người giữ lâu nhất, gọi `beforeLost()` để người đó dừng vẽ và dọn tài nguyên, đổi thuộc tính
 * rồi giao chính canvas đó (cùng context của nó) cho người mới. Không tạo canvas mới thì không tạo context mới.
 *
 * - `get(id, opts, group)`: id đã giữ canvas thì trả lại canvas đó. Chưa đầy thì tạo mới. Đầy thì lấy lại.
 * - `release(id, group)`: trả canvas, gỡ khỏi DOM qua `detach`.
 * - Thứ tự lấy lại mặc định là FIFO như bản gốc (lần `get` lại không làm mới vị trí); `order: 'lru'` thì có.
 * - Khoá nội bộ ghép `group` và `id` bằng ký tự `\u0000`; bản gốc nối thẳng chuỗi nên `('ab','c')` và
 *   `('a','bc')` trùng nhau (`legacyKeyConcat: true` giữ cách đó).
 *
 * Ý tưởng từ SphericalMediaCanvasPool của Facebook. Đây là bản viết lại.
 */

export interface CanvasAttrs {
  width: number;
  height: number;
  className?: string;
}

export interface PoolOptions<C> {
  create: (attrs: CanvasAttrs) => C;
  /** Áp thuộc tính mới lên canvas được dùng lại. */
  apply: (canvas: C, attrs: CanvasAttrs, id: string) => void;
  /** Gỡ canvas khỏi DOM khi `release`. */
  detach?: (canvas: C) => void;
  defaultLimit?: number;
  order?: 'fifo' | 'lru';
  legacyKeyConcat?: boolean;
}

interface Entry<C> {
  id: string;
  canvas: C;
  beforeLost: () => void;
}

interface Group {
  queue: string[];
  limit: number;
}

export class GlCanvasPool<C> {
  created = 0;
  reused = 0;
  private entries = new Map<string, Entry<C>>();
  private groups = new Map<string, Group>();
  private o: PoolOptions<C>;

  constructor(o: PoolOptions<C>) {
    this.o = o;
  }

  private key(id: string, group: string) {
    return this.o.legacyKeyConcat ? id + group : group + '\u0000' + id;
  }

  private group(name: string): Group {
    let g = this.groups.get(name);
    if (!g) {
      g = { queue: [], limit: this.o.defaultLimit ?? 1 };
      this.groups.set(name, g);
    }
    return g;
  }

  setLimit(limit: number, group = 'default') {
    if (!(limit >= 1)) throw new RangeError('limit phải ≥ 1');
    this.group(group).limit = limit;
  }

  get(id: string, opts: { attrs: CanvasAttrs; beforeLost: () => void }, group = 'default'): C {
    if (!id || !opts.beforeLost) throw new Error('Thiếu id hoặc beforeLost');
    const k = this.key(id, group);
    const g = this.group(group);
    const hit = this.entries.get(k);
    if (hit) {
      if (this.o.order === 'lru') {
        g.queue.splice(g.queue.indexOf(k), 1);
        g.queue.push(k);
      }
      return hit.canvas;
    }
    let canvas: C;
    if (g.queue.length < g.limit) {
      canvas = this.o.create(opts.attrs);
      this.created++;
    } else {
      const oldKey = g.queue.shift()!;
      const old = this.entries.get(oldKey);
      if (!old) throw new Error('Pool không tìm thấy canvas cũ');
      canvas = old.canvas;
      old.beforeLost();
      this.entries.delete(oldKey);
      this.o.apply(canvas, opts.attrs, id);
      this.reused++;
    }
    g.queue.push(k);
    this.entries.set(k, { id, canvas, beforeLost: opts.beforeLost });
    return canvas;
  }

  release(id: string, group = 'default'): boolean {
    const k = this.key(id, group);
    const e = this.entries.get(k);
    const g = this.groups.get(group);
    if (!e || !g) return false;
    const i = g.queue.indexOf(k);
    if (i >= 0) g.queue.splice(i, 1);
    this.o.detach?.(e.canvas);
    return this.entries.delete(k);
  }

  has(id: string, group = 'default') {
    return this.entries.has(this.key(id, group));
  }

  /** Các id đang giữ canvas trong nhóm, cũ nhất trước. */
  holders(group = 'default'): string[] {
    return (this.groups.get(group)?.queue ?? []).map((k) => this.entries.get(k)!.id);
  }
}
```
:::

## Đi qua code

**`group(name)`** tạo nhóm khi cần với `defaultLimit` (mặc định 1 như bản gốc).

**`get`**: trúng thì trả canvas cũ; với `order: 'lru'`, đưa khoá xuống cuối hàng để lần lấy lại sau không chọn nó. Chưa đầy thì `create`. Đầy thì `shift` khoá đầu hàng, gọi `beforeLost` của người đó, xoá mục, `apply` thuộc tính mới. Cuối cùng đẩy khoá mới vào cuối hàng.

**`release`** tìm đúng vị trí trong hàng (kiểm `indexOf >= 0` trước khi `splice`), gọi `detach` để gỡ khỏi DOM, xoá mục. Canvas được thả hẳn: lần `get` sau sẽ tạo canvas mới nếu còn chỗ.

**`holders(group)`** trả danh sách id đang giữ canvas theo thứ tự sẽ bị lấy lại, để demo và test nhìn được hàng đợi.

## Tại sao không làm cách khác?

- **Mỗi trình phát một canvas, để trình duyệt lo.** Đơn giản nhất và chạy được khi số canvas ít. Khi vượt mức, trình duyệt chọn context cũ nhất trên **toàn trang**, có thể là của một thư viện bản đồ hay biểu đồ không liên quan.
- **Một canvas dùng chung, vẽ lần lượt từng ảnh rồi chép ra `<img>` hay canvas 2D.** Chỉ một context, nhưng mỗi khung phải chép điểm ảnh qua lại, không hợp với video hay ảnh xoay liên tục.
- **`OffscreenCanvas` trong worker.** Chuyển việc vẽ khỏi luồng chính, nhưng vẫn mỗi canvas một context, giới hạn vẫn còn.
- **LRU thay cho FIFO.** Hợp lý hơn cho "ảnh đang xem không bị lấy". Bản gốc chọn FIFO, có thể vì `get` với id đã có canvas thường chỉ được gọi khi dựng lại component, chứ không phải mỗi lần người dùng nhìn vào ảnh (suy luận). Bản viết lại để lựa chọn.

## Edge case và cạm bẫy

- **Khoá ghép chuỗi.** `id + group` không có dấu phân cách: id `"12"` ở nhóm `"3feed"` và id `"123"` ở nhóm `"feed"` cùng khoá `"123feed"`. Thực tế id là số và nhóm là chữ nên khó trùng, nhưng không có gì chặn. Bản viết lại ghép bằng `\u0000`.
- **`beforeLost` phải đồng bộ và nhanh.** Canvas đổi chủ ngay sau khi hàm trả về. Nếu người giữ cũ còn một khung đang chờ trong `requestAnimationFrame`, khung đó sẽ vẽ lên canvas của người mới. Hủy rAF và đặt cờ "đã mất" trong `beforeLost`.
- **Người giữ cũ còn giữ tham chiếu.** Sau khi mất canvas, biến `canvas` trong component cũ vẫn trỏ tới phần tử đó, giờ đang nằm ở chỗ khác. Mọi thao tác DOM lên nó (gỡ, đổi class) sẽ phá người mới. Component cũ phải coi tham chiếu đó là không còn của mình.
- **`release` khi id không có canvas.** Bản gốc trả `false`. Nhưng nếu khoá có trong bảng mà không có trong hàng (không xảy ra khi chỉ dùng qua API), `indexOf` trả -1 và `splice(-1, 1)` xoá phần tử **cuối** hàng. Bản viết lại kiểm tra trước.
- **Context vẫn có thể bị mất vì lý do khác.** GPU reset, tab nền lâu, driver lỗi: trình duyệt vẫn bắn `webglcontextlost`. Pool không thay được việc nghe sự kiện đó.
- **Giới hạn thật không biết trước.** Mức giới hạn khác nhau giữa trình duyệt và thiết bị, và không có API để hỏi. Đặt `limit` thấp hơn hẳn mức bạn nghĩ là an toàn.

## Dùng trong dự án

Một bảng tin có nhiều trình xem mô hình 3D, giới hạn 6 canvas, trình xem toàn màn hình có nhóm riêng:

```ts
import { GlCanvasPool } from './glCanvasPool';

export const pool = new GlCanvasPool<HTMLCanvasElement>({
  create: ({ width, height, className }) => Object.assign(document.createElement('canvas'), { width, height, className: className ?? '' }),
  apply: (c, { width, height }) => Object.assign(c, { width, height }),
  detach: (c) => c.remove(),
  order: 'lru',
});
pool.setLimit(6, 'feed');
pool.setLimit(1, 'lightbox');

function mountViewer(postId: string, slot: HTMLElement) {
  let frame = 0;
  const canvas = pool.get(postId, {
    attrs: { width: slot.clientWidth, height: slot.clientHeight },
    beforeLost: () => {
      cancelAnimationFrame(frame);
      slot.dataset.lost = 'true'; // hiện ảnh tĩnh, chờ người dùng xem lại
    },
  }, 'feed');
  slot.appendChild(canvas);
  const gl = canvas.getContext('webgl2')!;
  const loop = () => { draw(gl); frame = requestAnimationFrame(loop); };
  loop();
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { GlCanvasPool } from './glCanvasPool';

type Fake = { n: number; width: number; detached?: boolean };
function setup(o: { order?: 'fifo' | 'lru'; legacyKeyConcat?: boolean } = {}) {
  let n = 0;
  const lost: string[] = [];
  const pool = new GlCanvasPool<Fake>({
    create: (a) => ({ n: ++n, width: a.width }),
    apply: (c, a) => (c.width = a.width),
    detach: (c) => (c.detached = true),
    defaultLimit: 2,
    ...o,
  });
  const get = (id: string, w = 10, g?: string) => pool.get(id, { attrs: { width: w, height: 10 }, beforeLost: () => lost.push(id) }, g);
  return { pool, lost, get };
}

describe('GlCanvasPool', () => {
  it('cùng id trả cùng canvas, chưa đầy thì tạo mới', () => {
    const { pool, get } = setup();
    expect(get('a')).toBe(get('a'));
    expect(get('b').n).toBe(2);
    expect(pool.created).toBe(2);
  });

  it('đầy thì giao lại canvas của người vào sớm nhất, gọi beforeLost trước', () => {
    const { pool, lost, get } = setup();
    const a = get('a');
    get('b');
    const c = get('c', 99);
    expect(c).toBe(a);
    expect(c.width).toBe(99);
    expect(lost).toEqual(['a']);
    expect(pool.has('a')).toBe(false);
    expect(pool.holders()).toEqual(['b', 'c']);
    expect(pool.reused).toBe(1);
  });

  it('FIFO không làm mới vị trí khi get lại, LRU thì có', () => {
    const fifo = setup();
    fifo.get('a'); fifo.get('b'); fifo.get('a'); fifo.get('c');
    expect(fifo.lost).toEqual(['a']);
    const lru = setup({ order: 'lru' });
    lru.get('a'); lru.get('b'); lru.get('a'); lru.get('c');
    expect(lru.lost).toEqual(['b']);
  });

  it('nhóm có giới hạn riêng', () => {
    const { pool, get, lost } = setup();
    pool.setLimit(1, 'lightbox');
    get('a'); get('b');
    get('x', 10, 'lightbox');
    get('y', 10, 'lightbox');
    expect(lost).toEqual(['x']);
    expect(pool.holders()).toEqual(['a', 'b']);
  });

  it('release gỡ canvas và nhường chỗ', () => {
    const { pool, get } = setup();
    const a = get('a');
    get('b');
    expect(pool.release('a')).toBe(true);
    expect(a.detached).toBe(true);
    expect(pool.release('a')).toBe(false);
    expect(get('c').n).toBe(3);
  });

  it('khoá ghép thẳng như bản gốc thì hai cặp khác nhau trùng khoá', () => {
    const legacy = setup({ legacyKeyConcat: true });
    expect(legacy.get('12', 10, '3feed')).toBe(legacy.get('123', 10, 'feed'));
    const safe = setup();
    expect(safe.get('12', 10, '3feed')).not.toBe(safe.get('123', 10, 'feed'));
  });
});
```
:::

## So với thư viện và chuẩn web

- **Sự kiện `webglcontextlost` và `webglcontextrestored`**: cách chuẩn để biết context bị mất và dựng lại. Gọi `preventDefault()` trong `webglcontextlost` mới cho phép khôi phục.
- **Extension `WEBGL_lose_context`**: cho chủ động làm mất và khôi phục context, hữu ích để test đường xử lý mất context.
- **three.js** có `renderer.forceContextLoss()` và `dispose()` để thả context; theo tôi biết, việc giới hạn số renderer trên trang vẫn do ứng dụng tự lo.
- **Pool kết nối, pool worker** trong backend dùng đúng ý tưởng: tài nguyên đắt, giới hạn cứng, chọn ai phải nhường.
- Trong series: [#139 bốn cái pool nhỏ](/blogs/facebook-object-canvas-pools), [#153 đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path), [#258 LRU với hai nút canh](/blogs/facebook-lru-generation-clear).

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

- **#266 Pool canvas WebGL có giới hạn** (bài này)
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




