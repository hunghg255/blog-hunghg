/**
 * Theo dõi "người dùng đang ở đâu và vừa từ đâu tới" cho log: trang hiện tại, trang trước, ngăn
 * xếp lớp phủ (dialog, ảnh phóng to…) đang mở, và điểm vừa bấm trước khi rời trang.
 *
 * - `set(path)` khi chuyển trang: trang hiện tại thành trang nguồn, ngăn xếp lớp phủ xoá sạch.
 * - `openOverlay(view)` đẩy một lớp phủ (bỏ qua nếu trùng lớp trên cùng), hoặc thay lớp trên cùng.
 *   `closeOverlay(view)` tìm lần xuất hiện CUỐI của view và đóng nó cùng mọi lớp phía trên.
 *   Trang hiện tại ghi `topViewEndpoint` là lớp trên cùng; nguồn là bản sao trước khi đổi.
 * - Mỗi thay đổi báo cho người nghe. Một người nghe ném lỗi không chặn những người khác.
 * - Điểm bấm và trang hiện tại được ghi vào sessionStorage (không ghi khi chạy trong iframe), để
 *   trang mới sau khi tải lại vẫn biết người dùng tới từ đâu. Bản ghi cũ hơn 30 giây bị xoá.
 *
 * `restoreMode: 'facebook'` giữ đúng hành vi đọc lại của bản gốc: bản ghi quá hạn bị XOÁ khỏi
 * storage nhưng VẪN được nạp vào bộ nhớ (đánh dấu restored). `'fresh-only'` (mặc định) bỏ hẳn
 * bản ghi quá hạn.
 *
 * Ý tưởng từ ScriptPath của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface PageInfo {
  scriptPath: string;
  categoryToken?: string;
  extraData: Record<string, unknown>;
  topViewEndpoint?: string | null;
  restored?: boolean;
}

/** Mô tả điểm bấm. Bản gốc dùng một khoá duy nhất: { click } từ data-click, { tn } hoặc { class }. */
export type ClickPoint = Record<string, string | number>;

export interface PathChange {
  source: PageInfo | null;
  dest: PageInfo | null;
  cause?: 'open_overlay_view' | 'replace_overlay_view' | 'close_overlay_view';
  extraData?: unknown;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface NavigationPathOptions {
  storage?: StorageLike | null;
  now?: () => number;
  inIframe?: boolean;
  maxAgeMs?: number;
  restoreMode?: 'facebook' | 'fresh-only';
  onListenerError?: (e: unknown) => void;
  key?: string;
}

export class NavigationPath {
  private source: PageInfo | null = null;
  private dest: PageInfo | null = null;
  private overlays: string[] = [];
  private click: ClickPoint | null = null;
  private listeners = new Set<(c: PathChange) => void>();
  private storage: StorageLike | null;
  private now: () => number;
  private inIframe: boolean;
  private maxAgeMs: number;
  private key: string;
  private onListenerError: (e: unknown) => void;
  /** Kết quả lần đọc lại lúc khởi tạo, để demo hiển thị. */
  readonly restoreResult: 'none' | 'fresh' | 'stale-dropped' | 'stale-but-used';

  constructor(opts: NavigationPathOptions = {}) {
    this.storage = opts.storage ?? null;
    this.now = opts.now ?? Date.now;
    this.inIframe = opts.inIframe ?? false;
    this.maxAgeMs = opts.maxAgeMs ?? 30_000;
    this.key = opts.key ?? 'nav_path';
    this.onListenerError = opts.onListenerError ?? ((e) => console.error(e));
    this.restoreResult = this.restore(opts.restoreMode ?? 'fresh-only');
  }

  private restore(mode: 'facebook' | 'fresh-only'): NavigationPath['restoreResult'] {
    const raw = this.storage?.getItem(this.key);
    if (!raw) return 'none';
    let saved: { pageInfo: PageInfo | null; clickPoint: ClickPoint | null; time: number } | null = null;
    try {
      saved = JSON.parse(raw);
    } catch {
      return 'none';
    }
    if (!saved) return 'none';
    const stale = saved.time < this.now() - this.maxAgeMs;
    if (stale) {
      this.storage?.removeItem(this.key);
      if (mode === 'fresh-only') return 'stale-dropped';
    }
    this.dest = saved.pageInfo;
    this.click = saved.clickPoint;
    if (this.dest) this.dest.restored = true;
    return stale ? 'stale-but-used' : 'fresh';
  }

  private persist() {
    if (!this.storage || this.inIframe) return;
    try {
      this.storage.setItem(this.key, JSON.stringify({ pageInfo: this.dest, clickPoint: this.click, time: this.now() }));
    } catch {
      // storage đầy hoặc bị chặn: bỏ qua, giống setItemGuarded của bản gốc
    }
  }

  private notify(cause?: PathChange['cause'], extraData?: unknown) {
    const change: PathChange = { source: this.source, dest: this.dest, cause, extraData };
    for (const l of [...this.listeners]) {
      try {
        l(change);
      } catch (e) {
        this.onListenerError(e);
      }
    }
  }

  subscribe(listener: (c: PathChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(scriptPath: string, categoryToken?: string, extraData: Record<string, unknown> = {}) {
    this.source = this.dest;
    this.dest = { scriptPath, categoryToken, extraData };
    this.overlays = [];
    this.notify();
  }

  openOverlay(view: string, extraData?: unknown, opts: { replaceTop?: boolean } = {}) {
    if (!view) return;
    const n = this.overlays.length;
    if (n > 0 && this.overlays[n - 1] === view) return;
    this.source = this.dest ? { ...this.dest } : null;
    if (this.dest) this.dest.topViewEndpoint = view;
    if (opts.replaceTop && n > 0) {
      this.overlays[n - 1] = view;
      this.notify('replace_overlay_view', extraData);
    } else {
      this.overlays.push(view);
      this.notify('open_overlay_view', extraData);
    }
  }

  closeOverlay(view: string, extraData?: unknown) {
    const i = this.overlays.lastIndexOf(view);
    if (i === -1) return;
    this.source = this.dest ? { ...this.dest } : null;
    if (this.dest) this.dest.topViewEndpoint = i > 0 ? this.overlays[i - 1] : null;
    this.overlays = this.overlays.slice(0, i);
    this.notify('close_overlay_view', extraData);
  }

  /** Ghi điểm bấm (null để xoá) và lưu ngay xuống storage. */
  setClickPoint(p: ClickPoint | null) {
    this.click = p;
    this.persist();
  }

  /** Gọi khi trang sắp bị huỷ (pagehide). */
  shutdown() {
    this.persist();
  }

  getPageInfo() {
    return this.dest;
  }
  getSourcePageInfo() {
    return this.source;
  }
  getClickPoint() {
    return this.click;
  }
  getOverlays(): readonly string[] {
    return this.overlays;
  }
  /** Lớp phủ trên cùng, hoặc đường dẫn trang nếu không có lớp phủ nào. */
  getTopViewEndpoint() {
    const n = this.overlays.length;
    return n > 0 ? this.overlays[n - 1] : this.dest?.scriptPath;
  }
}

/** Storage trong bộ nhớ, cho test và demo. */
export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}
