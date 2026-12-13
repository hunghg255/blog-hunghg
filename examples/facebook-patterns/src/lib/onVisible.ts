/**
 * Gọi hàm khi một phần tử cuộn tới gần màn hình, kiểu trước khi có IntersectionObserver.
 *
 * - Một danh sách chung cho mọi phần tử đang chờ, một bộ lắng nghe scroll/resize chung.
 *   Mỗi lần kiểm tra chia hai pha: đọc vị trí của *tất cả* rồi mới quyết định và gọi hàm,
 *   để không xen kẽ đọc layout với ghi DOM.
 * - Mặc định nới vùng nhìn thêm `buffer` = 300px ở cả trên lẫn dưới.
 * - Chế độ thường chỉ hỏi "mép trên phần tử đã lên quá mép dưới vùng nhìn (cộng buffer) chưa":
 *   phần tử đã cuộn qua phía trên cũng tính. Hợp cho cuộn vô hạn: mốc ở cuối danh sách đã tới
 *   hoặc đã qua thì tải thêm.
 * - `strict` đòi phần tử nằm trọn trong vùng nhìn đã nới. `inverse` gọi khi phần tử *không* thấy.
 *   `scrollArea` thêm điều kiện phần tử nằm trong khung cuộn riêng.
 * - Phần tử nằm trong khối bị ẩn thì bỏ qua; gọi xong thì tự gỡ (một lần), `reset` để chờ lại.
 * - Hàm được gọi với một cờ: phần tử đã thấy ngay ở lần đo đầu tiên hay không. Bản gốc nhận ra
 *   "lần đo đầu" bằng `isNaN(chiều cao cũ)`: chưa đo là undefined (NaN), nhưng `reset` gán null,
 *   và isNaN(null) là false, nên sau reset cờ này không bao giờ bật.
 * - Bộ lắng nghe chung được gắn khi danh sách rỗng và tạo phần tử mới, gỡ khi một lượt kiểm tra
 *   thấy danh sách rỗng. Bản gốc không gắn lại khi `reset`: nếu mọi phần tử đã gọi xong và bộ
 *   lắng nghe đã bị gỡ, phần tử reset chỉ được kiểm tra đúng một lần ngay lúc đó rồi nằm im.
 *   Ở đây `onFirst`/`onEmpty` đóng vai gắn/gỡ; `faithful: false` sửa cả hai lỗi.
 *
 * Ý tưởng từ OnVisible của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface Viewport {
  scrollY: number;
  height: number;
  /** phần bị che ở trên (thanh cố định), cộng vào mép trên vùng nhìn */
  topInset: number;
}

export interface Box {
  top: number;
  height: number;
  hidden?: boolean;
}

export interface WatchOptions {
  buffer?: number;
  strict?: boolean;
  inverse?: boolean;
  /** khung cuộn riêng chứa phần tử (toạ độ trang) */
  scrollArea?: () => { top: number; height: number };
}

export function isVisible(box: Box, vp: Viewport, o: WatchOptions & { area?: { top: number; height: number } } = {}): boolean {
  const buffer = o.buffer ?? 300;
  const bottomEdge = vp.scrollY + vp.height + buffer;
  if (!(bottomEdge > box.top)) return false;
  const topEdge = vp.scrollY + vp.topInset - buffer;
  let vis = !o.strict || (topEdge < box.top && bottomEdge > box.top + box.height);
  if (vis && o.area) {
    const areaBottom = o.area.top + o.area.height + buffer;
    vis = box.top >= o.area.top - buffer && box.top < areaBottom;
  }
  return vis;
}

export interface Watch {
  readonly id: number;
  readonly options: WatchOptions;
  removed: boolean;
  /** undefined: chưa đo lần nào; null: vừa reset */
  height: number | null | undefined;
  box: Box | null;
  remove(): void;
  reset(): void;
}

type Measure = (id: number) => Box | null;

export class OnVisibleRegistry {
  private watches: (Watch & { handler: (firstCheck: boolean) => void })[] = [];
  private nextId = 1;
  private measure: Measure;
  private viewport: () => Viewport;
  private onEmpty: () => void;
  private onFirst: () => void;
  private faithful: boolean;
  private attached = false;

  /** `faithful: false` sửa lỗi cờ lần đo đầu sau reset. `onFirst`/`onEmpty` để gắn và gỡ bộ lắng nghe chung. */
  constructor(o: { measure: Measure; viewport: () => Viewport; onFirst?: () => void; onEmpty?: () => void; faithful?: boolean }) {
    this.measure = o.measure;
    this.viewport = o.viewport;
    this.onFirst = o.onFirst ?? (() => {});
    this.onEmpty = o.onEmpty ?? (() => {});
    this.faithful = o.faithful ?? true;
  }

  get size(): number {
    return this.watches.length;
  }

  /** Bộ lắng nghe chung có đang gắn không (người dùng nên chỉ gọi check() khi true). */
  get listening(): boolean {
    return this.attached;
  }

  private attach() {
    this.attached = true;
    this.onFirst();
  }

  watch(handler: (firstCheck: boolean) => void, options: WatchOptions = {}): Watch {
    const reg = this;
    const w = {
      id: this.nextId++,
      options,
      handler,
      removed: false,
      height: undefined as number | null | undefined,
      box: null as Box | null,
      remove() {
        w.removed = true;
      },
      reset() {
        w.height = reg.faithful ? null : undefined;
        w.removed = false;
        if (!reg.watches.includes(w)) reg.watches.push(w);
        // bản gốc chỉ kiểm tra một lần ở đây, không gắn lại bộ lắng nghe
        if (!reg.faithful && !reg.attached) reg.attach();
      },
    };
    // bản gốc: chỉ gắn khi danh sách rỗng VÀ chưa gắn
    if (this.faithful ? this.watches.length === 0 && !this.attached : !this.attached) this.attach();
    this.watches.push(w);
    return w;
  }

  /** Một lượt kiểm tra: pha đọc cho tất cả, rồi pha quyết định. Trả về id những phần tử đã gọi. */
  check(): number[] {
    if (this.watches.length === 0) {
      if (this.attached) {
        this.attached = false;
        this.onEmpty();
      }
      return [];
    }
    // pha đọc
    const vp = this.viewport();
    const firstMeasured = new Set<number>();
    const measuredCount = this.watches.length;
    for (const w of this.watches) {
      const prev = w.height;
      // như bản gốc: isNaN(undefined) là true, isNaN(null) là false
      if (isNaN(prev as unknown as number)) firstMeasured.add(w.id);
      w.box = this.measure(w.id);
      w.height = w.box ? w.box.height : NaN;
    }
    // pha quyết định, đi từ cuối để xoá tại chỗ
    const fired: number[] = [];
    for (let i = Math.min(this.watches.length, measuredCount) - 1; i >= 0; i--) {
      const w = this.watches[i];
      if (!w.box || w.removed) {
        this.watches.splice(i, 1);
        continue;
      }
      if (w.box.hidden) continue;
      const area = w.options.scrollArea?.();
      const vis = isVisible(w.box, vp, { ...w.options, area });
      if (w.options.inverse ? !vis : vis) {
        w.remove();
        w.handler(firstMeasured.has(w.id));
        fired.push(w.id);
      }
    }
    return fired;
  }
}
