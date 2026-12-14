/**
 * Sinh @keyframes lúc chạy, viết lại theo module `KeyframeAnimation` của Facebook.
 *
 * Ý chính:
 * - Một thẻ <style> dùng chung cho cả trang, thêm luật bằng `sheet.insertRule` (không đụng innerHTML).
 * - Builder kiểu chuỗi: defineKeyframes(...).setDuration(...).setFinishedCallback(...).start().
 * - Ghi nhớ (memo): hai animation có cùng thân keyframes thì dùng chung một tên, không chèn thêm luật.
 *   Khoá memo là thân luật đã bỏ tên, viết thường, xoá khoảng trắng.
 * - Chạy lại một animation đã xong: bỏ class, đọc offsetWidth để ép trình duyệt tính lại style, thêm class.
 */

export type Frames = Record<number | string, Record<string, string | number>>;

export interface SheetLike {
  insertRule(rule: string, index: number): number;
  readonly cssRules: { readonly length: number };
}

export interface KeyframeOptions {
  /**
   * 'original': khoá memo của luật class là cả chuỗi luật, nhưng selector chỉ là tên animation.
   *   Hai animation cùng keyframes khác duration sẽ chèn hai luật `.tên {…}`; luật sau thắng cho CẢ HAI.
   * 'fixed': tên class gồm cả tên animation và mã băm của các thuộc tính, mỗi tổ hợp một class riêng.
   */
  mode?: 'original' | 'fixed';
  memoize?: boolean;
  /** Bỏ bước đọc offsetWidth khi chạy lại (để thấy vì sao nó cần). */
  skipReflow?: boolean;
}

const PREFIX = 'KeyframeAnimation-';
let uid = 0;

/** Mỗi sheet một bảng memo; bản gốc giữ trong biến static của class. */
const registries = new WeakMap<SheetLike, Map<string, string>>();
let sharedSheet: CSSStyleSheet | null = null;

export function getSharedSheet(doc: Document = document): CSSStyleSheet {
  if (!sharedSheet) {
    const style = doc.createElement('style');
    style.dataset.owner = 'runtime-keyframes';
    doc.head.appendChild(style);
    sharedSheet = style.sheet!;
  }
  return sharedSheet;
}

export function declarations(props: Record<string, string | number>): string {
  // Sắp xếp theo tên thuộc tính, nên thứ tự khai báo không làm hỏng memo.
  return Object.entries(props)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}: ${v};`)
    .join('');
}

export function buildKeyframesRule(name: string, frames: Map<number, string>): string {
  let body = '';
  for (const [pct, decl] of frames) body += `${pct}% {${decl}}`;
  return `@keyframes ${name} {${body}}`;
}

/** Bỏ phần "@keyframes tên {" ở đầu, viết thường, xoá mọi khoảng trắng. */
export function memoKey(rule: string): string {
  return rule.substring(rule.indexOf('{') + 1).toLowerCase().replace(/\s+/g, '');
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export class KeyframeAnimation {
  private readonly el: HTMLElement;
  private readonly sheet: SheetLike;
  private readonly opts: Required<KeyframeOptions>;
  private readonly frames = new Map<number, string>();
  private readonly props = new Map<string, string>();
  private finished = false;
  private started = false;
  private className = '';
  private onFinish?: (el: HTMLElement) => void;
  private listener?: (e: AnimationEvent) => void;

  constructor(el: HTMLElement, opts: KeyframeOptions = {}, sheet?: SheetLike) {
    this.el = el;
    this.sheet = sheet ?? getSharedSheet(el.ownerDocument);
    this.opts = { mode: 'original', memoize: true, skipReflow: false, ...opts };
    this.props.set('animation-name', PREFIX + ++uid);
    if (!registries.has(this.sheet)) registries.set(this.sheet, new Map());
  }

  private get memo() {
    return registries.get(this.sheet)!;
  }

  defineKeyframes(frames: Frames): this {
    for (const [k, v] of Object.entries(frames)) {
      const pct = parseFloat(k);
      if (!(pct >= 0 && pct <= 100)) throw new Error(`Mốc keyframe phải trong 0..100, nhận ${k}`);
      this.frames.set(pct, declarations(v));
    }
    return this;
  }
  setDuration(sec: number): this {
    this.props.set('animation-duration', `${sec}s`);
    return this;
  }
  setTimingFunction(v: string): this {
    this.props.set('animation-timing-function', v);
    return this;
  }
  setIterationCount(v: number | 'infinite'): this {
    this.props.set('animation-iteration-count', String(v));
    return this;
  }
  setFillMode(v: string): this {
    this.props.set('animation-fill-mode', v);
    return this;
  }
  setDelay(sec: number): this {
    this.props.set('animation-delay', `${sec}s`);
    return this;
  }
  setFinishedCallback(cb: (el: HTMLElement) => void): this {
    this.onFinish = cb;
    return this;
  }

  get animationName(): string {
    return this.props.get('animation-name')!;
  }

  /** Luật class: `.tên { animation-name: …; animation-duration: …; … }`. */
  private classRule(selector: string): string {
    let body = '';
    for (const [k, v] of this.props) body += `${k}: ${v};`;
    return `.${selector} {${body}}`;
  }

  start(): this {
    if (!this.props.has('animation-duration')) throw new Error('Cần setDuration trước khi start');
    if (this.finished) return this.restart();
    if (this.started) return this; // đang chạy: bản gốc thêm lại đúng class đó, không có tác dụng
    this.started = true;
    const kf = buildKeyframesRule(this.animationName, this.frames);
    const key = memoKey(kf);
    const { memoize, mode } = this.opts;
    if (memoize && this.memo.has(key)) {
      this.props.set('animation-name', this.memo.get(key)!);
    } else {
      this.sheet.insertRule(kf, this.sheet.cssRules.length);
      if (memoize) this.memo.set(key, this.animationName);
    }
    const name = this.animationName;
    const selector = mode === 'fixed' ? `${name}-${hash([...this.props].join(';'))}` : name;
    const rule = this.classRule(selector);
    if (!memoize || !this.memo.has(rule)) {
      this.sheet.insertRule(rule, this.sheet.cssRules.length);
      if (memoize) this.memo.set(rule, selector);
    }
    this.className = selector;
    this.listen();
    this.el.classList.add(selector);
    return this;
  }

  restart(): this {
    this.el.classList.remove(this.className);
    // Đọc một thuộc tính layout: trình duyệt phải tính lại style ngay, nên lần thêm class sau được coi là animation mới.
    if (!this.opts.skipReflow) void this.el.offsetWidth;
    this.finished = false;
    this.el.classList.add(this.className);
    return this;
  }

  private listen() {
    if (this.listener) return;
    this.listener = (e: AnimationEvent) => {
      // Bản gốc nghe animationend của bất kỳ animation nào nổi bọt lên phần tử (kể cả của phần tử con).
      if (this.opts.mode === 'fixed' && (e.target !== this.el || e.animationName !== this.animationName)) return;
      if (this.finished) return;
      this.finished = true;
      this.onFinish?.(this.el);
    };
    this.el.addEventListener('animationend', this.listener);
  }

  dispose() {
    if (this.listener) this.el.removeEventListener('animationend', this.listener);
    this.el.classList.remove(this.className);
  }
}

/** Số luật hiện có trong sheet dùng chung (cho demo). */
export function sheetRuleCount(sheet?: SheetLike): number {
  return (sheet ?? sharedSheet)?.cssRules.length ?? 0;
}

/** Danh sách luật dạng chữ (cho demo). */
export function sheetRules(): string[] {
  return sharedSheet ? Array.from(sharedSheet.cssRules, (r) => r.cssText) : [];
}
