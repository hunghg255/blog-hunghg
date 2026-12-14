/**
 * Hồi sinh payload JSON từ server: server không gửi được hàm, Map, Set hay phần tử DOM qua JSON, nên nó
 * gửi "dấu" (marker), là object có một khoá đặc biệt, và client thay mỗi dấu bằng giá trị sống.
 *
 * - `{ __m: 'Tên' }` thành module `Tên`; thêm `__lazy: true` thì thành hàm, chỉ nạp module ở lần gọi đầu.
 * - `{ __jsr: ref }`, `{ __dr: ref }`: tham chiếu tới tài nguyên tải sau (do `ctx.resource` dựng).
 * - `{ __rc: [tên | null, mã] }`: module chọn theo điều kiện ở server; ghi "đã thấy" mã đó đúng một lần.
 * - `{ __e: id }` thành phần tử theo id, `{ __rel: 1 }` thành phần tử gốc của yêu cầu.
 * - `{ __bbox: x }` thành `x` và KHÔNG duyệt tiếp vào trong: phần dữ liệu đã đóng gói, không chứa dấu.
 * - Object thường: duyệt con trước, rồi `__map` thành `Map`, `__set` thành `Set` (nên dấu nằm trong
 *   cặp khoá/giá trị cũng được hồi sinh).
 * - Thay tại chỗ: hàm nhận object cha và khoá. Bản gốc gọi không có khoá thì ghi vào khoá `undefined`,
 *   nên nơi gọi phải bọc payload trong `{ data: payload }`. `reviveValue` ở đây làm sẵn việc bọc đó.
 *
 * Ý tưởng từ replaceTransportMarkers của Facebook. Đây là bản viết lại.
 */

export interface ReviveContext {
  requireModule: (name: string) => unknown;
  relativeTo?: unknown;
  getElement?: (id: string) => unknown;
  resource?: (kind: 'jsr' | 'deferred', ref: unknown) => unknown;
  onExposure?: (id: string) => void;
}

type Holder = Record<string | number, unknown>;

export class Reviver {
  private ctx: ReviveContext;
  private exposed = new Set<string>();
  visited = 0;

  constructor(ctx: ReviveContext) {
    this.ctx = ctx;
  }

  /** Hồi sinh `holder[key]` tại chỗ. */
  revive(holder: Holder, key: string | number) {
    this.visited++;
    const v = holder[key];
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) this.revive(v as unknown as Holder, i);
      return;
    }
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, any>;
    const c = this.ctx;
    if (o.__m) {
      const name = o.__m as string;
      if (o.__lazy) {
        let done = false;
        let mod: unknown;
        holder[key] = () => (done ? mod : ((done = true), (mod = c.requireModule(name))));
      } else holder[key] = c.requireModule(name);
    } else if (o.__jsr) holder[key] = c.resource ? c.resource('jsr', o.__jsr) : o.__jsr;
    else if (o.__dr) holder[key] = c.resource ? c.resource('deferred', o.__dr) : o.__dr;
    else if (o.__rc) {
      const [name, id] = o.__rc as [string | null, string | undefined];
      holder[key] = name === null ? null : c.requireModule(name);
      if (id && !this.exposed.has(id)) {
        this.exposed.add(id);
        c.onExposure?.(id);
      }
    } else if (o.__e) holder[key] = c.getElement ? c.getElement(o.__e) : null;
    else if (o.__rel) holder[key] = c.relativeTo;
    else if (o.__bbox) holder[key] = o.__bbox;
    else {
      for (const k in o) this.revive(o, k);
      if (o.__map) holder[key] = new Map(o.__map);
      else if (o.__set) holder[key] = new Set(o.__set);
    }
  }

  /** Hồi sinh cả một giá trị, kể cả khi chính nó là một dấu. */
  reviveValue<T = unknown>(value: unknown): T {
    const box: Holder = { data: value };
    this.revive(box, 'data');
    return box.data as T;
  }
}
