/**
 * Dropdown tự vẽ nhưng vẫn gửi form như `<select>` thật, và thoát được khỏi khung có `overflow`.
 *
 * Phần trạng thái (`SelectorModel`, không cần DOM):
 * - Danh sách lựa chọn được phản chiếu sang một `<select>` ẩn: phần tử 0 là "chưa chọn gì",
 *   lựa chọn thứ i ứng với option i + 1. Form gửi đi đúng giá trị mà không cần JS lúc submit.
 * - Chọn một: bấm vào lựa chọn đang chọn thì không bỏ chọn, chỉ đóng menu. Chọn nhiều: bấm là
 *   bật/tắt, menu vẫn mở. Người nghe `onSelect` trả `false` để huỷ lựa chọn.
 * - Nhãn nút ghép các lựa chọn bằng dấu phân cách (mặc định ", "); nhãn dài hơn `maxLabel` thì
 *   đặt cả nhãn vào `title`.
 * - `autosubmit`: đổi lựa chọn đánh dấu "bẩn"; khi menu đóng mà bẩn thì báo cần submit, một lần.
 * - Mở menu thì đặt focus vào lựa chọn đang chọn đầu tiên, không có thì lựa chọn bật đầu tiên.
 *
 * Phần DOM (`liftOutOfScroller`): nếu dropdown nằm trong một khung cuộn (không phải trang), nó bị
 * thay bằng một div giữ chỗ cùng class, cùng kích thước, ẩn đi; dropdown thật được chuyển vào một
 * lớp nổi gắn vào `document.body`, đặt ngay dưới (hoặc trên) chỗ giữ chỗ. Cuộn khung cha là đóng.
 * Đóng thì trả node về chỗ cũ.
 *
 * Ý tưởng từ SelectorDeprecated của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface SelectorOption {
  value: string;
  label: string;
  tooltip?: string;
  disabled?: boolean;
}

export interface SelectorConfig {
  options: SelectorOption[];
  multiple?: boolean;
  autosubmit?: boolean;
  delimiter?: string;
  maxLabel?: number;
  placeholder?: string;
  initial?: string[];
}

export interface ChooseResult {
  changed: boolean;
  cancelled: boolean;
  /** Menu có đóng sau lần bấm này không. */
  close: boolean;
  /** Đóng menu kéo theo submit form (autosubmit và có thay đổi). */
  submit: boolean;
}

export class SelectorModel {
  readonly options: SelectorOption[];
  readonly multiple: boolean;
  readonly autosubmit: boolean;
  private delimiter: string;
  private maxLabel: number;
  private placeholder: string;
  private checked = new Set<string>();
  private dirty = false;
  isOpen = false;
  onSelect?: (option: SelectorOption) => boolean | void;

  constructor(cfg: SelectorConfig) {
    this.options = cfg.options;
    this.multiple = !!cfg.multiple;
    this.autosubmit = !!cfg.autosubmit;
    this.delimiter = cfg.delimiter ?? ', ';
    this.maxLabel = cfg.maxLabel ?? 0;
    this.placeholder = cfg.placeholder ?? 'Chọn…';
    for (const v of cfg.initial ?? []) this.setSelected(v, true);
  }

  isSelected(value: string) {
    return this.checked.has(value);
  }

  /** Đặt trạng thái một lựa chọn. Chọn một: chọn cái mới thì bỏ cái cũ. */
  setSelected(value: string, on = true) {
    const opt = this.options.find((o) => o.value === value);
    if (!opt) return;
    const was = this.checked.has(value);
    if (on === was) return;
    if (on && !this.multiple) this.checked.clear();
    if (on) this.checked.add(value);
    else this.checked.delete(value);
  }

  /** Người dùng bấm vào một lựa chọn trong menu. */
  choose(value: string): ChooseResult {
    const opt = this.options.find((o) => o.value === value);
    if (!opt || opt.disabled) return { changed: false, cancelled: false, close: false, submit: false };
    const was = this.checked.has(value);
    if (this.onSelect?.(opt) === false) return { changed: false, cancelled: true, close: false, submit: false };
    let changed = false;
    if (this.multiple || !was) {
      this.setSelected(value, !was);
      changed = true;
      if (this.autosubmit) this.dirty = true;
    }
    const close = !this.multiple;
    const submit = close ? this.close() : false;
    return { changed, cancelled: false, close, submit };
  }

  open(): number {
    this.isOpen = true;
    return this.initialFocus();
  }

  /** Đóng menu. Trả true nếu cần submit form (autosubmit và có thay đổi). */
  close(): boolean {
    this.isOpen = false;
    if (this.autosubmit && this.dirty) {
      this.dirty = false;
      return true;
    }
    return false;
  }

  /** Chỉ số lựa chọn nhận focus khi mở menu, -1 nếu không có. */
  initialFocus(): number {
    const sel = this.options.findIndex((o) => this.checked.has(o.value));
    if (sel !== -1) return sel;
    return this.options.findIndex((o) => !o.disabled);
  }

  /** Trạng thái `selected` của từng option trong `<select>` ẩn, phần tử 0 là "chưa chọn". */
  nativeSelection(): boolean[] {
    const flags = this.options.map((o) => this.checked.has(o.value));
    return [!flags.some(Boolean), ...flags];
  }

  /** Giá trị form: chuỗi với chọn một, mảng với chọn nhiều. */
  value(): string | string[] {
    const vals = this.options.filter((o) => this.checked.has(o.value)).map((o) => o.value);
    return this.multiple ? vals : (vals[0] ?? '');
  }

  label(): { text: string; title?: string; tooltip: string } {
    const sel = this.options.filter((o) => this.checked.has(o.value));
    const text = sel.length ? sel.map((o) => o.label).join(this.multiple ? this.delimiter : '') : this.placeholder;
    const tooltip = sel.map((o) => o.tooltip ?? o.label).join(this.multiple ? this.delimiter : '');
    const title = this.maxLabel && text.length > this.maxLabel ? text : undefined;
    return { text, title, tooltip };
  }
}

/** Phím trên nút dropdown: lên, xuống, cách thì bật/tắt menu; Esc thì đóng và trả focus về nút. */
export function selectorKeyAction(key: string, isOpen: boolean): 'toggle' | 'close' | null {
  if (key === 'ArrowDown' || key === 'ArrowUp' || key === ' ') return 'toggle';
  if (key === 'Escape' && isOpen) return 'close';
  return null;
}

/** Phần tử cuộn gần nhất (overflow auto/scroll), hoặc null nếu chỉ có trang cuộn. */
export function scrollParentOf(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && p !== document.body && p !== document.documentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll|hidden|clip)/.test(s.overflow + s.overflowY + s.overflowX)) return p;
    p = p.parentElement;
  }
  return null;
}

export interface LiftOptions {
  placement?: 'below' | 'above';
  align?: 'left' | 'right';
  /** Bắt buộc dùng lớp nổi kể cả khi không có khung cuộn (như class uiSelectorUseLayer). */
  forceLayer?: boolean;
  onScrollAway?: () => void;
}

export interface Lifted {
  lifted: boolean;
  reposition(): void;
  restore(): void;
}

/**
 * Nếu `el` nằm trong khung cuộn: thay bằng chỗ giữ chỗ, chuyển `el` vào lớp nổi trên body.
 * `el` nên là cả khối dropdown (nút + menu) để menu thoát được `overflow` của khung.
 */
export function liftOutOfScroller(el: HTMLElement, opts: LiftOptions = {}): Lifted {
  const scroller = scrollParentOf(el);
  if (!scroller && !opts.forceLayer) return { lifted: false, reposition() {}, restore() {} };

  const rect = el.getBoundingClientRect();
  const holder = document.createElement('div');
  holder.className = el.className;
  holder.style.visibility = 'hidden';
  holder.style.width = `${rect.width}px`;
  holder.style.height = `${rect.height}px`;
  el.replaceWith(holder);

  const layer = document.createElement('div');
  layer.style.position = 'absolute';
  layer.style.zIndex = '1000';
  layer.appendChild(el);
  document.body.appendChild(layer);

  const reposition = () => {
    const r = holder.getBoundingClientRect();
    const x = window.scrollX + (opts.align === 'right' ? r.right - layer.offsetWidth : r.left);
    const y = window.scrollY + (opts.placement === 'above' ? r.bottom - layer.offsetHeight : r.top);
    layer.style.left = `${x}px`;
    layer.style.top = `${y}px`;
  };
  reposition();

  const onScroll = () => opts.onScrollAway?.();
  scroller?.addEventListener('scroll', onScroll, { passive: true });

  let done = false;
  return {
    lifted: true,
    reposition,
    restore() {
      if (done) return;
      done = true;
      scroller?.removeEventListener('scroll', onScroll);
      holder.replaceWith(el);
      layer.remove();
    },
  };
}
