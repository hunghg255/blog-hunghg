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
