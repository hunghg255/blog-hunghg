/**
 * Toạ độ trên trang có gắn hệ quy chiếu: điểm theo khung nhìn (viewport) và điểm theo tài liệu
 * (document) là hai kiểu khác nhau, còn độ dời (kích thước, khoảng cách) là kiểu thứ ba không có hệ.
 *
 * Viết lại từ DOMVector/BasicVector của Facebook. `LegacyDomVector` giữ cách cũ: một class duy nhất
 * với trường `domain` ('pure' | 'viewport' | 'document'), cộng trừ tự đổi hệ toán hạng thứ hai,
 * đọc vị trí cuộn lúc đổi hệ, tên hệ sai thì lặng lẽ trả (0, 0).
 */

export type Space = 'viewport' | 'document';

export interface Point<S extends Space> {
  readonly kind: 'point';
  readonly space: S;
  readonly x: number;
  readonly y: number;
}

/** Độ dời: kích thước, khoảng cách, bước kéo. Không thuộc hệ nào. */
export interface Vec {
  readonly kind: 'vec';
  readonly x: number;
  readonly y: number;
}

export interface Scroll {
  readonly x: number;
  readonly y: number;
}

const SPACES: readonly Space[] = ['viewport', 'document'];

function assertFinite(x: number, y: number, what: string) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError(`${what}: toạ độ phải là số hữu hạn, nhận (${x}, ${y})`);
}

export function point<S extends Space>(space: S, x: number, y: number): Point<S> {
  if (!SPACES.includes(space)) throw new RangeError(`Hệ toạ độ không hợp lệ: "${String(space)}"`);
  assertFinite(x, y, 'point');
  return { kind: 'point', space, x, y };
}

export function vec(x: number, y: number): Vec {
  assertFinite(x, y, 'vec');
  return { kind: 'vec', x, y };
}

/** Điểm + độ dời = điểm cùng hệ. */
export function translate<S extends Space>(p: Point<S>, v: Vec): Point<S> {
  return point(p.space, p.x + v.x, p.y + v.y);
}

/** Điểm − điểm (cùng hệ) = độ dời từ `from` tới `to`. Khác hệ thì TS báo lỗi, chạy JS thì ném. */
export function between<S extends Space>(from: Point<S>, to: Point<S>): Vec {
  if (from.space !== to.space) throw new TypeError(`Không trừ hai điểm khác hệ: ${from.space} và ${to.space}`);
  return vec(to.x - from.x, to.y - from.y);
}

export function distance<S extends Space>(a: Point<S>, b: Point<S>): number {
  const d = between(a, b);
  return Math.hypot(d.x, d.y);
}

export const scale = (v: Vec, k: number): Vec => vec(v.x * k, v.y * k);
export const plus = (a: Vec, b: Vec): Vec => vec(a.x + b.x, a.y + b.y);

/**
 * Đổi hệ với vị trí cuộn truyền vào (chụp một lần cho cả phép tính), không đọc window ngầm.
 * document → viewport: trừ scroll; viewport → document: cộng scroll.
 */
export function toSpace<T extends Space>(p: Point<Space>, target: T, scroll: Scroll): Point<T> {
  if (!SPACES.includes(target)) throw new RangeError(`Hệ toạ độ không hợp lệ: "${String(target)}"`);
  if (p.space === target) return p as Point<T>;
  const sign = p.space === 'document' ? -1 : 1;
  return point(target, p.x + sign * scroll.x, p.y + sign * scroll.y);
}

/** Chụp vị trí cuộn hiện tại của trang (dùng ở trình duyệt). */
export function readScroll(win: Pick<Window, 'scrollX' | 'scrollY'> = window): Scroll {
  return { x: win.scrollX, y: win.scrollY };
}

/** Góc trên trái của phần tử theo khung nhìn, và kích thước của nó là độ dời. */
export function elementBox(el: Element): { origin: Point<'viewport'>; size: Vec } {
  const r = el.getBoundingClientRect();
  return { origin: point('viewport', r.left, r.top), size: vec(r.width, r.height) };
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại): một class cho mọi thứ.

export type LegacyDomain = 'pure' | 'viewport' | 'document' | string;

export class LegacyDomVector {
  x: number;
  y: number;
  domain: LegacyDomain;
  getScroll: () => Scroll;

  constructor(x: number, y: number, domain: LegacyDomain | undefined, getScroll: () => Scroll) {
    this.x = x;
    this.y = y;
    this.domain = domain || 'pure';
    this.getScroll = getScroll;
  }

  derive(x: number, y: number, domain?: LegacyDomain): LegacyDomVector {
    return new LegacyDomVector(x, y, domain || this.domain, this.getScroll);
  }

  add(b: LegacyDomVector | number | string, y?: number | string): LegacyDomVector {
    let bx: number | string;
    let by: number | string;
    if (b instanceof LegacyDomVector) {
      // chỉ đổi hệ toán hạng thứ hai, và chỉ khi nó không "pure"
      const c = b.domain !== 'pure' ? b.convertTo(this.domain) : b;
      bx = c.x;
      by = c.y;
    } else {
      bx = b;
      by = y as number | string;
    }
    // BasicVector.add gọi parseFloat: "10px" thành 10
    return this.derive(this.x + parseFloat(String(bx)), this.y + parseFloat(String(by)));
  }

  mul(k: number): LegacyDomVector {
    return this.derive(this.x * k, this.y * k);
  }

  /** sub(b) = add(b.mul(-1)): b bị đổi dấu **trước** khi đổi hệ. */
  sub(b: LegacyDomVector): LegacyDomVector {
    return this.add(b.mul(-1));
  }

  convertTo(target: LegacyDomain): LegacyDomVector {
    if (target != 'pure' && target != 'viewport' && target != 'document') return this.derive(0, 0);
    if (target == this.domain) return this.derive(this.x, this.y, this.domain);
    if (target == 'pure') return this.derive(this.x, this.y);
    if (this.domain == 'pure') return this.derive(0, 0);
    const s = this.getScroll();
    return this.domain == 'document'
      ? this.derive(this.x - s.x, this.y - s.y, target)
      : this.derive(this.x + s.x, this.y + s.y, target);
  }

  toString(): string {
    return `(${this.x}, ${this.y}) ${this.domain}`;
  }
}
