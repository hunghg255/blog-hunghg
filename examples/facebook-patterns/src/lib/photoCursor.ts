/**
 * Viết lại ý tưởng của `PhotoViewState` (trình xem ảnh của facebook.com): con trỏ lật qua một album
 * mà client mới có một CỬA SỔ ảnh liền nhau `[offset, offset + length)`.
 * - được lật tới vị trí trong cửa sổ, hoặc lố MỘT ô ra ngoài mỗi phía (để chạm vào đó thì đi tải);
 *   album đã "vòng" (tải đủ, lật vòng tròn) thì lật thoải mái;
 * - mỗi lần lật: ảnh tại vị trí mới chưa có thì báo đang tải, có rồi mà chưa tải trước thì tải trước;
 *   rồi nhìn tiếp BUFFER_SIZE = 4 ảnh theo hướng vừa lật: vượt cửa sổ thì xin máy chủ thêm 4 ảnh từ con
 *   trỏ ở mép, còn trong cửa sổ thì tải trước các ảnh đó (bỏ qua ảnh đã tải trước);
 * - album đảo chiều (`reverse`) đổi nghĩa nút trước, sau.
 * `PhotoStore` (giữ cửa sổ, con trỏ phân trang, cờ "vòng") không có trong dump; phần đó ở đây là một
 * kho giả lập trong bộ nhớ và các tên là suy đoán từ cách `PhotoViewState` gọi nó.
 * Khác bản gốc: không có sự kiện, trả về danh sách việc phải làm (tải trước id nào, xin thêm phía nào)
 * để code gọi tự thực hiện; vị trí sau khi vòng được đưa về trong album.
 */

export const BUFFER_SIZE = 4;

export interface PhotoWindow {
  offset: number;
  length: number;
}

export interface AlbumSource {
  /** Cửa sổ đã có. */
  range(): PhotoWindow;
  /** Ảnh tại vị trí, nếu đã có. */
  at(index: number): string | undefined;
  /** Album đã tải đủ và lật vòng tròn. */
  looped(): boolean;
  /** Tổng số ảnh, chỉ dùng khi looped. */
  total(): number;
}

export type CursorAction =
  | { type: 'preload'; ids: string[] }
  | { type: 'fetch'; direction: 'forward' | 'backward'; fromIndex: number; count: number }
  | { type: 'loading'; index: number };

export class PhotoCursor {
  position: number;
  readonly reverse: boolean;
  readonly preventPreload: boolean;
  private readonly src: AlbumSource;
  private readonly preloaded = new Set<string>();

  constructor(src: AlbumSource, opts: { position?: number; reverse?: boolean; preventPreload?: boolean } = {}) {
    this.src = src;
    this.position = opts.position ?? 0;
    this.reverse = opts.reverse ?? false;
    this.preventPreload = opts.preventPreload ?? false;
  }

  isPreloaded(id: string): boolean {
    return this.preloaded.has(id);
  }

  /** Đánh dấu đã tải trước (code gọi gọi khi ảnh tải xong). */
  markPreloaded(id: string): void {
    this.preloaded.add(id);
  }

  isValidMovement(delta: number): boolean {
    if (this.src.looped()) return true;
    const r = this.src.range();
    const target = this.position + delta;
    const last = r.offset + r.length - 1;
    return target >= r.offset - 1 && target <= last + 1;
  }

  private normalize(i: number): number {
    if (!this.src.looped()) return i;
    const n = this.src.total();
    return ((i % n) + n) % n;
  }

  /** Lần mở đầu: ảnh hiện tại và 4 ảnh theo hướng xem. */
  open(): CursorAction[] {
    const acts: CursorAction[] = [];
    const id = this.src.at(this.position);
    if (id && !this.isPreloaded(id)) acts.push({ type: 'preload', ids: [id] });
    acts.push(...this.lookAhead(!this.reverse));
    return acts;
  }

  forward(): CursorAction[] | null {
    return this.page(this.reverse ? -1 : 1);
  }

  backward(): CursorAction[] | null {
    return this.page(this.reverse ? 1 : -1);
  }

  /** null nếu không được lật. */
  page(delta: number): CursorAction[] | null {
    if (!this.isValidMovement(delta)) return null;
    this.position = this.normalize(this.position + delta);
    const acts: CursorAction[] = [];
    const id = this.src.at(this.position);
    if (!id) acts.push({ type: 'loading', index: this.position });
    else if (!this.isPreloaded(id)) acts.push({ type: 'preload', ids: [id] });
    acts.push(...this.lookAhead(delta > 0));
    return acts;
  }

  private lookAhead(forward: boolean): CursorAction[] {
    if (this.preventPreload) return [];
    const r = this.src.range();
    const looped = this.src.looped();
    if (forward) {
      const last = r.offset + r.length - 1;
      const want = this.position + BUFFER_SIZE;
      if (want > last && !looped) return [{ type: 'fetch', direction: 'forward', fromIndex: last, count: BUFFER_SIZE }];
      return this.preloadRange(this.position + 1, want);
    }
    const want = this.position - BUFFER_SIZE;
    if (want < r.offset && !looped) return [{ type: 'fetch', direction: 'backward', fromIndex: r.offset, count: BUFFER_SIZE }];
    return this.preloadRange(want, this.position - 1);
  }

  private preloadRange(from: number, to: number): CursorAction[] {
    const ids: string[] = [];
    for (let i = from; i <= to; i++) {
      const id = this.src.at(this.normalize(i));
      if (id && !this.isPreloaded(id) && !ids.includes(id)) ids.push(id);
    }
    return ids.length ? [{ type: 'preload', ids }] : [];
  }
}

/** Kho giả lập: album `total` ảnh, đã có cửa sổ [offset, offset+length), tải thêm theo trang. */
export class FakeAlbum implements AlbumSource {
  readonly totalCount: number;
  win: PhotoWindow;
  constructor(totalCount: number, win: PhotoWindow) {
    this.totalCount = totalCount;
    this.win = win;
  }
  range() { return this.win; }
  at(i: number) {
    return i >= this.win.offset && i < this.win.offset + this.win.length && i >= 0 && i < this.totalCount ? `p${i}` : undefined;
  }
  looped() { return this.win.offset === 0 && this.win.length >= this.totalCount; }
  total() { return this.totalCount; }
  /** Thực hiện một lần xin thêm; trả về số ảnh mới. */
  fetch(direction: 'forward' | 'backward', count: number): number {
    if (direction === 'forward') {
      const end = Math.min(this.totalCount, this.win.offset + this.win.length + count);
      const added = end - (this.win.offset + this.win.length);
      this.win = { offset: this.win.offset, length: end - this.win.offset };
      return added;
    }
    const start = Math.max(0, this.win.offset - count);
    const added = this.win.offset - start;
    this.win = { offset: start, length: this.win.length + added };
    return added;
  }
}
