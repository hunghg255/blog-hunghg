/**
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
