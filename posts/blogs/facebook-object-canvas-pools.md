---
title: 'Học từ Facebook #139: Bốn cái pool nhỏ, object, khung hình, canvas và kích thước ảnh'
description: 'SimpleObjectsPool tái dùng object để không tạo rác ở mỗi khung hình; PersistentAnimationFrame dùng nó cho một requestAnimationFrame không bao giờ treo khi tab ẩn; KeyframesCanvasPool giữ canvas đã cấp phát cho trình phát animation cảm xúc; CachedDOMImageSizePool gộp các lần hỏi kích thước cùng một ảnh. Bài này đi qua cả bốn và ba lỗi nhỏ: id của rAF và setTimeout trùng nhau, ảnh lỗi được lưu thành 0×0, và cache chỉ dọn mục quá hạn nên vượt giới hạn mà không co lại.'
date: '2026-12-13T23:50'
series: facebook
seriesOrder: 139
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-object-canvas-pools.png
tags: ['facebook', 'performance', 'canvas', 'cache', 'animation']
---

"Pool" là một trong những mẫu cũ nhất của lập trình hiệu năng: thay vì tạo rồi bỏ, giữ lại để lần sau dùng tiếp. Trong JavaScript ít người nghĩ tới nó vì garbage collector lo hết, cho tới khi một animation 60 khung hình mỗi giây giật lên mỗi vài giây vì GC dọn hàng nghìn object nhỏ, hoặc một trang cuộn vô tận tạo hàng trăm `<canvas>` mà không bao giờ trả lại bộ nhớ đồ hoạ.

Bundle Facebook có bốn cái pool nhỏ, mỗi cái vài chục dòng, giải bốn bài khác nhau.

> [!TIP]
> **Tóm tắt**
> - **`SimpleObjectsPool(Class)`**: `get()` lấy từ mảng hoặc `new Class()`, `put(x)` đẩy lại mảng (chỉ kiểm tra `instanceof`). Không giới hạn, không reset, trả hai lần cùng một object thì hai người sau nhận chung.
> - **`PersistentAnimationFrame`**: tab đang hiện thì dùng `requestAnimationFrame`, tab ẩn thì `setTimeout` 16 ms; đổi trạng thái hiển thị thì **gọi ngay** mọi callback đang chờ. Object yêu cầu lấy từ pool. Id trả về là id gốc của rAF hoặc setTimeout, hai bộ đếm riêng nên có thể trùng.
> - **`KeyframesCanvasPool`**: canvas có kích thước vật lý (× tỉ lệ điểm ảnh) và kích thước CSS; `freeAll()` trả hết về pool sau mỗi lượt phát; `resizeAll()` khi đổi zoom.
> - **`CachedDOMImageSizePool(max, ttl)`**: hỏi kích thước ảnh theo `src`, nhiều người hỏi cùng lúc chỉ tải một lần. Ảnh lỗi được lưu thành **0×0**. Vượt `max` thì 5 giây sau mới dọn, và chỉ dọn mục **quá hạn**, nên mục còn hạn thì giữ hết.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/pools" title="Demo pools" loading="lazy" style="height: 860px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/pools" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/pools.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/pools.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Facebook làm thế nào?

### SimpleObjectsPool

Toàn bộ module (`187.js`) là một lớp với một constructor, một mảng và hai phương thức. `get()` lấy phần tử cuối mảng, mảng rỗng thì `new` một cái mới từ lớp được truyền vào. `put(x)` kiểm tra `x instanceof` lớp đó (sai thì `invariant` ném lỗi) rồi đẩy vào mảng.

Không có giới hạn kích thước, không có hàm reset: người dùng pool tự xoá trạng thái trước khi trả.

### PersistentAnimationFrame

Đây là người dùng chính của `SimpleObjectsPool`. Mỗi yêu cầu khung hình là một object có `callback`, `hidden`, id gốc và id dạng chuỗi. Gọi `request(cb)`:

1. Lần đầu tiên, đăng ký nghe `Visibility` (cả HIDDEN lẫn VISIBLE).
2. Lấy một object từ pool, gán callback, ghi lại tab đang ẩn hay hiện.
3. Ẩn thì `setTimeout(fire, 16)`, hiện thì `requestAnimationFrame(fire)`.
4. Ghi object vào một bảng theo `String(id)` và trả về id gốc.

Khi `fire` chạy: gọi callback, xoá khỏi bảng, xoá các trường, trả object về pool. Khi trạng thái hiển thị đổi: với mọi yêu cầu đang chờ, huỷ lịch cũ rồi **gọi callback ngay**.

### KeyframesCanvasPool

Trình phát animation cảm xúc (Keyframes, bài [#27](/blogs/facebook-keyframes-loop-cubic-bezier)) vẽ mỗi lớp hình lên một canvas riêng. Pool giữ hai danh sách: canvas rảnh và canvas đang dùng. Mỗi kích thước có ba con số: `logical` (CSS), `physical` (logical × tỉ lệ điểm ảnh) và `intrinsic` (kích thước gốc của file animation). `getCanvas()` lấy canvas rảnh hoặc tạo mới với kích thước vật lý; `clearAllAllocated()` xoá hình trên mọi canvas đang dùng, xoá vùng lớn nhất giữa vật lý và gốc; `freeAll()` dồn hết về danh sách rảnh; `resizeAll()` áp kích thước mới cho cả hai danh sách.

### CachedDOMImageSizePool

Một object `{ [src]: { width, height, lastAccessTime } }` cộng hai bảng callback đang chờ theo `src`. `get(src, cb)`: có trong cache thì cập nhật `lastAccessTime` và gọi `cb` ngay; đang tải thì thêm `cb` vào hàng chờ; chưa có thì tạo hàng chờ và gọi `getDOMImageSize`. Khi tải xong, `set` ghi vào cache rồi gọi mọi callback đang chờ.

Hai chỗ trong bundle khởi tạo nó với `(1000, 10 phút)` và `(1000, 30 phút)`: tối đa 1000 mục, mục không ai đọc quá thời hạn thì được phép xoá.

`getDOMImageSize` tạo một `<img>`, đặt `position: absolute` ở toạ độ `-5000px` với `clip`, chèn vào đầu `body`, và đọc `naturalWidth`/`naturalHeight` khi `load`. Lỗi tải thì gọi callback với `(0, 0)`.

## Bên trong: vì sao rAF cần "không ngủ"

Trình duyệt **dừng hẳn** `requestAnimationFrame` khi tab ẩn. Với animation thì đó là điều tốt. Nhưng nhiều code dùng rAF như "chạy sau khi trình duyệt vẽ xong" chứ không để vẽ: đo bố cục sau khi DOM đổi, gộp nhiều cập nhật vào một nhịp, đánh dấu một tác vụ đã xong. Nếu tab ẩn ngay lúc đó, callback treo cho tới khi người dùng quay lại, có thể là vài giờ, và mọi thứ chờ nó cũng treo theo.

`PersistentAnimationFrame` sửa bằng hai việc: tab ẩn thì dùng `setTimeout` (tab nền thường bị trình duyệt giãn hẹn giờ ra, ở Chrome là tối thiểu khoảng 1 giây một lần, nhưng vẫn chạy); và yêu cầu đã đặt bằng rAF lúc tab còn hiện thì được **gọi ngay** khi tab chuyển sang ẩn, không để treo.

Pool ở đây có lý do: một animation có thể gọi `request` ở mỗi khung hình, 60 lần mỗi giây. Một object mới mỗi lần không phải chuyện lớn, nhưng tái dùng thì GC không phải làm gì.

## Bên trong: ba lỗi nhỏ

**Id của hai bộ đếm.** `requestAnimationFrame` và `setTimeout` có hai dãy id độc lập, đều bắt đầu từ số nhỏ. `PersistentAnimationFrame` trả về id gốc và tra bảng bằng `String(id)`. Kịch bản: yêu cầu A dùng rAF, nhận id 5, đã chạy xong. Tab chuyển sang ẩn, yêu cầu B dùng `setTimeout`, cũng nhận id 5. Code giữ id cũ của A gọi `cancel(5)`, bảng có `"5"` là B, và B bị huỷ. Demo tái hiện bằng hai bộ đếm giả bắt đầu cùng số.

**0×0 là một kết quả hợp lệ.** Ảnh 404, ảnh bị chặn, hay URL hết hạn đều về `(0, 0)` và được `set` vào cache như kích thước thật. Trong 10 hoặc 30 phút sau, mọi lần hỏi ảnh đó đều nhận 0×0 ngay, kể cả khi lỗi chỉ là mạng chập chờn một lần. Người gọi cũng không phân biệt được "ảnh lỗi" với "ảnh 0×0".

**Giới hạn không co lại.** `set` kiểm tra `count > max` rồi gọi một hàm dọn đã `debounce` 5 giây. Hàm dọn chỉ xoá các mục có `lastAccessTime` cũ hơn thời hạn. Nếu 1500 ảnh đều được xem trong 10 phút qua, không mục nào quá hạn, cache giữ cả 1500, và mỗi lần `set` sau đó lại hẹn một lần dọn không xoá được gì. `max` thực chất là "ngưỡng bắt đầu kiểm tra hạn dùng", không phải giới hạn.

Thêm một chi tiết vui: chuỗi CSS của ảnh ẩn được rút gọn bằng `.replace(/\s+/, " ")`, thiếu cờ `g`, nên chỉ cụm khoảng trắng đầu tiên bị thay. Vô hại vì CSS bỏ qua khoảng trắng thừa.

## Viết lại

::: spoiler `src/lib/pools.ts`: pool object, rAF không ngủ, pool canvas, cache kích thước ảnh
```ts
/**
 * Ba kiểu "pool" nhỏ: tái dùng object, tái dùng canvas, và cache kích thước
 * ảnh có gộp yêu cầu đang chạy. Kèm requestAnimationFrame "không ngủ" khi tab ẩn.
 *
 * Viết lại từ ý tưởng của SimpleObjectsPool, PersistentAnimationFrame,
 * KeyframesCanvasPool, CachedDOMImageSizePool và getDOMImageSize trong code
 * Facebook.
 */

// ------------------------------------------------------------------ object pool

export function createObjectPool<T extends object>(create: () => T, opts: { reset?: (x: T) => void; max?: number } = {}) {
  const free: T[] = [];
  const inPool = new Set<T>();
  const stats = { created: 0, reused: 0, dropped: 0 };
  return {
    get(): T {
      const x = free.pop();
      if (x) {
        inPool.delete(x);
        stats.reused++;
        return x;
      }
      stats.created++;
      return create();
    },
    /**
     * Trả về pool. Bản gốc chỉ kiểm tra `instanceof`; trả cùng một object
     * hai lần thì hai người get() sau sẽ nhận chung một object. Ở đây chặn.
     */
    put(x: T) {
      if (inPool.has(x)) throw new Error('object đã ở trong pool');
      opts.reset?.(x);
      if (opts.max != null && free.length >= opts.max) {
        stats.dropped++;
        return;
      }
      free.push(x);
      inPool.add(x);
    },
    size: () => free.length,
    stats: () => ({ ...stats }),
  };
}

// ------------------------------------------------- rAF không ngủ khi tab ẩn

export interface FrameEnv {
  raf: (cb: () => void) => number;
  caf: (id: number) => void;
  setTimeout: (cb: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
  isHidden: () => boolean;
  /** Đăng ký nghe đổi trạng thái hiển thị. */
  onVisibilityChange: (cb: () => void) => void;
}

/**
 * request(cb) luôn gọi cb, kể cả khi tab ẩn (lúc đó rAF bị trình duyệt dừng
 * hẳn): tab ẩn thì dùng setTimeout 16 ms, và mỗi lần đổi trạng thái hiển
 * thị thì gọi ngay mọi callback đang chờ thay vì để chúng treo.
 *
 * Các object yêu cầu được lấy từ pool để không tạo rác ở mỗi khung hình.
 *
 * Bản gốc trả về chính id của rAF hoặc setTimeout và tra theo String(id).
 * Hai bộ đếm này độc lập và đều bắt đầu từ số nhỏ, nên id có thể trùng: một
 * lời cancel muộn cho id rAF đã chạy xong có thể huỷ nhầm một setTimeout mới
 * cùng số. Ở đây dùng bộ đếm riêng. Đặt `legacyIds: true` để thấy lỗi đó.
 */
export function createPersistentFrame(env: FrameEnv, opts: { legacyIds?: boolean } = {}) {
  interface Req {
    cb: (() => void) | null;
    hidden: boolean;
    nativeId: number;
    key: string;
  }
  const pending = new Map<string, Req>();
  const pool = createObjectPool<Req>(() => ({ cb: null, hidden: false, nativeId: 0, key: '' }), {
    reset: (r) => {
      r.cb = null;
      r.key = '';
    },
  });
  let nextId = 1;
  let listening = false;

  const finish = (r: Req) => {
    pending.delete(r.key);
    pool.put(r);
  };

  function request(cb: () => void): number {
    if (!listening) {
      listening = true;
      env.onVisibilityChange(flushAll);
    }
    const r = pool.get();
    r.cb = cb;
    r.hidden = env.isHidden();
    const fire = () => {
      const fn = r.cb;
      finish(r);
      fn?.();
    };
    r.nativeId = r.hidden ? env.setTimeout(fire, 16) : env.raf(fire);
    const id = opts.legacyIds ? r.nativeId : nextId++;
    r.key = String(id);
    pending.set(r.key, r);
    return id;
  }

  function cancelReq(r: Req) {
    if (r.hidden) env.clearTimeout(r.nativeId);
    else env.caf(r.nativeId);
    finish(r);
  }

  function cancel(id: number) {
    const r = pending.get(String(id));
    if (r) cancelReq(r);
  }

  /** Đổi trạng thái hiển thị: huỷ lịch cũ, gọi ngay mọi callback đang chờ. */
  function flushAll() {
    for (const r of [...pending.values()]) {
      const fn = r.cb;
      cancelReq(r);
      fn?.();
    }
  }

  return { request, cancel, pendingCount: () => pending.size, poolStats: () => pool.stats() };
}

// ------------------------------------------------------------------ canvas pool

export interface CanvasSize {
  /** Kích thước CSS (px). */
  width: number;
  height: number;
  /** Tỉ lệ điểm ảnh, thường là window.devicePixelRatio. */
  dpr: number;
}

export interface PooledCanvas<C, X> {
  canvas: C;
  ctx: X;
}

/**
 * Pool canvas cho trình phát animation: mỗi lớp hình cần một canvas riêng,
 * phát xong thì freeAll() để lượt sau dùng lại, không tạo canvas mới.
 * Canvas mới và canvas lấy lại đều có cùng kích thước vật lý = CSS × dpr.
 */
export function createCanvasPool<C extends { width: number; height: number; style: { width: string; height: string } }, X extends { clearRect(x: number, y: number, w: number, h: number): void }>(
  size: CanvasSize,
  make: () => PooledCanvas<C, X>,
) {
  let free: PooledCanvas<C, X>[] = [];
  let used: PooledCanvas<C, X>[] = [];
  let created = 0;
  const apply = (p: PooledCanvas<C, X>) => {
    p.canvas.width = Math.round(size.width * size.dpr);
    p.canvas.height = Math.round(size.height * size.dpr);
    p.canvas.style.width = size.width + 'px';
    p.canvas.style.height = size.height + 'px';
  };
  return {
    get(): PooledCanvas<C, X> {
      let p = free.pop();
      if (!p) {
        p = make();
        created++;
        apply(p);
      }
      used.push(p);
      return p;
    },
    /** Xoá hình trên mọi canvas đang dùng (giữ nguyên việc cấp phát). */
    clearAllUsed() {
      for (const p of used) p.ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
    },
    /** Trả tất cả về pool. Bản gốc không xoá hình lúc này, người lấy sau tự xoá. */
    freeAll() {
      free = [...used, ...free];
      used = [];
    },
    /** Đổi kích thước (ví dụ khi đổi zoom làm dpr thay đổi) cho cả hai danh sách. */
    resize(next: Partial<CanvasSize>) {
      Object.assign(size, next);
      free.forEach(apply);
      used.forEach(apply);
    },
    stats: () => ({ created, free: free.length, used: used.length }),
  };
}

// ----------------------------------------------------- cache kích thước ảnh

export interface ImageSize {
  width: number;
  height: number;
}

export interface ImageSizeCacheOptions {
  /** Tải ảnh và trả về kích thước thật (naturalWidth/naturalHeight). */
  load: (src: string) => Promise<ImageSize>;
  maxEntries: number;
  ttlMs: number;
  now?: () => number;
  /**
   * Chạy như bản gốc: lỗi tải được lưu thành 0×0 (và giữ tới hết hạn), và
   * vượt maxEntries chỉ dọn mục quá hạn, mục còn hạn thì giữ hết dù cache đã đầy.
   */
  legacy?: boolean;
}

/**
 * Hỏi kích thước ảnh theo src, có cache.
 * - Nhiều người hỏi cùng một src trong khi ảnh đang tải chỉ tải một lần
 *   (bản gốc giữ mảng callback theo src, ở đây giữ promise).
 * - Mỗi lần đọc cập nhật thời điểm dùng gần nhất.
 * - Vượt maxEntries thì dọn: bỏ mục quá hạn trước, rồi nếu vẫn đầy thì bỏ
 *   mục dùng lâu nhất. Bản gốc chỉ có bước đầu, chạy trễ 5 giây bằng debounce.
 */
export function createImageSizeCache(opts: ImageSizeCacheOptions) {
  const now = opts.now ?? Date.now;
  /** Map giữ thứ tự chèn; đọc thì xoá rồi chèn lại để mục mới dùng nằm cuối. */
  const cache = new Map<string, ImageSize & { at: number }>();
  const inflight = new Map<string, Promise<ImageSize>>();
  const stats = { loads: 0, hits: 0, joined: 0 };

  function sweep() {
    const t = now();
    for (const [k, v] of cache) if (t - v.at > opts.ttlMs) cache.delete(k);
    if (opts.legacy) return;
    while (cache.size > opts.maxEntries) cache.delete(cache.keys().next().value!);
  }

  function put(src: string, size: ImageSize) {
    if (cache.size >= opts.maxEntries) sweep();
    cache.set(src, { ...size, at: now() });
    if (!opts.legacy && cache.size > opts.maxEntries) sweep();
  }

  async function get(src: string): Promise<ImageSize> {
    if (!src) return { width: 0, height: 0 };
    const hit = cache.get(src);
    if (hit) {
      stats.hits++;
      hit.at = now();
      cache.delete(src);
      cache.set(src, hit);
      return { width: hit.width, height: hit.height };
    }
    const running = inflight.get(src);
    if (running) {
      stats.joined++;
      return running;
    }
    stats.loads++;
    const p = opts
      .load(src)
      .then((size) => {
        put(src, size);
        return size;
      })
      .catch((err) => {
        if (opts.legacy) {
          put(src, { width: 0, height: 0 });
          return { width: 0, height: 0 };
        }
        throw err;
      })
      .finally(() => inflight.delete(src));
    inflight.set(src, p);
    return p;
  }

  return { get, size: () => cache.size, has: (src: string) => cache.has(src), stats: () => ({ ...stats }) };
}

/** Bộ tải dùng trong trình duyệt. */
export function browserImageLoader(src: string): Promise<ImageSize> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('không tải được ' + src));
    img.src = src;
  });
}
```
:::

## Đi qua code

- **`createObjectPool(create, { reset, max })`** nhận hàm tạo thay vì lớp, có `reset` chạy khi trả về, `max` để không giữ quá nhiều, và một `Set` để chặn trả cùng object hai lần.
- **`createPersistentFrame(env)`** nhận môi trường (rAF, setTimeout, trạng thái ẩn) để test bằng đồng hồ giả. Id trả về là bộ đếm riêng, không bao giờ trùng. `legacyIds: true` dùng lại id gốc để thấy lỗi huỷ nhầm.
- **`createCanvasPool(size, make)`** tính kích thước vật lý bằng `Math.round(css × dpr)`; `resize` đổi `size` và áp cho mọi canvas.
- **`createImageSizeCache({ load, maxEntries, ttlMs })`** dùng `Map` theo thứ tự chèn làm LRU: đọc thì xoá và chèn lại cuối. Yêu cầu đang chạy là một promise dùng chung. Lỗi tải thì reject và **không** lưu. Vượt giới hạn thì xoá mục quá hạn rồi xoá mục dùng lâu nhất cho tới khi về đúng giới hạn. `legacy: true` chạy như bản gốc.

## Tại sao không làm cách khác?

**Không pool gì cả.** Với phần lớn code, đúng. V8 có GC thế hệ dành cho object sống ngắn, và một pool sai (quên reset, trả hai lần) gây lỗi khó tìm hơn nhiều so với vài mili giây GC. Pool đáng làm khi đo được: một vòng lặp nóng tạo object mỗi khung hình, hoặc tài nguyên đắt như canvas và WebGL context.

**Pool canvas bằng `OffscreenCanvas`.** Vẽ trong worker và chuyển kết quả về. Hợp với khung hình nặng; với animation cảm xúc nhỏ, chi phí qua lại giữa luồng có thể lớn hơn phần tiết kiệm.

**Kích thước ảnh từ server.** Cách tốt nhất: API trả kèm `width`/`height` của ảnh, trình duyệt giữ chỗ đúng kích thước ngay từ đầu, không nhảy bố cục. Pool này có ích khi trong tay chỉ có URL, ví dụ ảnh dán từ ngoài hoặc ảnh xem trước liên kết.

**`img.decode()`.** `const img = new Image(); img.src = src; await img.decode()` trả promise khi ảnh đã tải và giải mã, sạch hơn `onload`/`onerror` và không cần chèn vào DOM. Bản gốc chèn ảnh vào DOM và còn nghe cả `onreadystatechange`, dấu vết của thời phải hỗ trợ trình duyệt cũ.

## Edge case và cạm bẫy

- **Object trong pool vẫn giữ tham chiếu.** Quên xoá `callback` thì closure cũ (và mọi thứ nó bắt) sống mãi trong pool. Bản gốc `delete` từng trường; bản viết lại có `reset`.
- **Gọi callback ngay khi đổi trạng thái.** Callback chạy **trong** handler `visibilitychange`, không phải trong khung hình. Code vẽ trong callback có thể chạy khi tab vừa ẩn, lúc trình duyệt sẽ không vẽ nữa.
- **Tỉ lệ điểm ảnh đổi.** Kéo cửa sổ sang màn hình khác hoặc đổi zoom làm `devicePixelRatio` đổi. Canvas cũ vẫn ở độ phân giải cũ, hình mờ hoặc tốn bộ nhớ. Nghe `matchMedia('(resolution: Xdppx)')` rồi gọi `resize`.
- **Canvas quá lớn.** Mỗi trình duyệt có giới hạn kích thước và tổng bộ nhớ canvas (iOS Safari giới hạn chặt). Pool giữ canvas mãi thì nên có `max` và cách giải phóng (đặt `width = height = 0`).
- **Cache theo `src`.** Hai URL khác nhau (thêm `?v=2`) là hai mục. URL có chữ ký hết hạn thì mục cũ không bao giờ được dùng lại, chỉ chiếm chỗ.

## Dùng trong dự án

```ts
import { createImageSizeCache, browserImageLoader, createPersistentFrame } from './pools';

const sizes = createImageSizeCache({ load: browserImageLoader, maxEntries: 500, ttlMs: 10 * 60_000 });

async function placeholderFor(src: string) {
  try {
    const { width, height } = await sizes.get(src);
    return { aspectRatio: `${width} / ${height}` };
  } catch {
    return { aspectRatio: '16 / 9' }; // ảnh lỗi: dùng tỉ lệ mặc định, lần sau thử lại
  }
}

const frame = createPersistentFrame({
  raf: (cb) => requestAnimationFrame(cb),
  caf: (id) => cancelAnimationFrame(id),
  setTimeout: (cb, ms) => window.setTimeout(cb, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  isHidden: () => document.visibilityState === 'hidden',
  onVisibilityChange: (cb) => document.addEventListener('visibilitychange', cb),
});

// "chạy sau khi vẽ xong", không treo khi người dùng chuyển tab
frame.request(() => markRendered('feed'));
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createObjectPool, createImageSizeCache } from './pools';

describe('object pool', () => {
  it('tái dùng và chặn trả hai lần', () => {
    const pool = createObjectPool(() => ({ v: 0 }), { reset: (o) => (o.v = 0) });
    const a = pool.get();
    a.v = 5;
    pool.put(a);
    expect(pool.get()).toBe(a);
    expect(a.v).toBe(0);
    pool.put(a);
    expect(() => pool.put(a)).toThrow();
  });
});

describe('cache kích thước ảnh', () => {
  const sizes: Record<string, [number, number]> = { a: [10, 20], b: [30, 40], c: [50, 60] };
  const load = async (src: string) => {
    if (!sizes[src]) throw new Error('404');
    return { width: sizes[src][0], height: sizes[src][1] };
  };

  it('gộp các lần hỏi cùng lúc', async () => {
    let calls = 0;
    const cache = createImageSizeCache({ load: (s) => (calls++, load(s)), maxEntries: 10, ttlMs: 1e6 });
    await Promise.all([cache.get('a'), cache.get('a'), cache.get('a')]);
    expect(calls).toBe(1);
  });

  it('không lưu lỗi, bản gốc thì lưu 0×0', async () => {
    const fixed = createImageSizeCache({ load, maxEntries: 10, ttlMs: 1e6 });
    await expect(fixed.get('x')).rejects.toThrow();
    expect(fixed.has('x')).toBe(false);
    const legacy = createImageSizeCache({ load, maxEntries: 10, ttlMs: 1e6, legacy: true });
    expect(await legacy.get('x')).toEqual({ width: 0, height: 0 });
    expect(legacy.has('x')).toBe(true);
  });

  it('giữ đúng giới hạn, bỏ mục dùng lâu nhất', async () => {
    const cache = createImageSizeCache({ load, maxEntries: 2, ttlMs: 1e6 });
    await cache.get('a');
    await cache.get('b');
    await cache.get('a'); // a mới dùng
    await cache.get('c');
    expect([cache.has('a'), cache.has('b'), cache.has('c')]).toEqual([true, false, true]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Object pool** là mẫu quen thuộc trong game engine (Phaser có `Group` tái dùng sprite, three.js khuyên tái dùng `Vector3` trong vòng lặp). Trên web thường gặp ở thư viện animation và vật lý.
- **`requestAnimationFrame`** dừng ở tab ẩn theo đặc tả HTML (chỉ chạy khi tài liệu cần vẽ). **`scheduler.postTask`** và **`requestIdleCallback`** (bài [#109](/blogs/facebook-request-idle-callback-polyfill)) là các cách lên lịch khác, có quy tắc riêng ở tab nền.
- **`HTMLImageElement.decode()`** và thuộc tính **`width`/`height`** trên `<img>` (trình duyệt tự tính `aspect-ratio`) giải phần lớn nhu cầu "biết kích thước ảnh trước khi tải".
- **LRU có hạn dùng**: `lru-cache` (npm) có cả `max` lẫn `ttl`, và có tuỳ chọn gộp lần tải đang chạy (`fetchMethod`).
- Trong series: [#27](/blogs/facebook-keyframes-loop-cubic-bezier) (vòng rAF chung của Keyframes), [#33](/blogs/facebook-jpeg-resize-worker-pool) (pool Web Worker), [#105](/blogs/facebook-dispose-leak-bugs) (dọn dẹp cho đúng), [#118](/blogs/facebook-expiring-lru-cache) (LRU có hạn dùng).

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
- **#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh** (bài này)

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




