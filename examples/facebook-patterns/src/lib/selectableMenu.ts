/**
 * Menu chọn một hoặc chọn nhiều, dạng hàm thuần: bản viết lại ý tưởng của SelectableMenu và
 * MenuSelectableItem (Facebook). Viết lại từ đầu.
 * Các hàm `legacy*` mô phỏng hành vi bản gốc để so sánh trong demo và bài viết.
 */

export type Mode = 'single' | 'multiple';

export interface MenuItem<V> {
  value: V;
  label: string;
  disabled?: boolean;
}

export interface ClickResult<V> {
  selected: V[];
  /** Danh sách đã chọn có đổi không (để quyết định có phát sự kiện change). */
  changed: boolean;
  /** Menu có nên đóng sau cú click này không. */
  close: boolean;
  /** Lý do click không có tác dụng, nếu có. */
  rejected?: 'disabled' | 'vetoed';
}

export interface ClickOptions<V> {
  /** Chọn nhiều mà vẫn đóng menu sau mỗi lần bấm. Mặc định false. */
  closeOnSelectMultiple?: boolean;
  /** Trả false để huỷ thay đổi (ví dụ: bắt buộc giữ ít nhất một mục). */
  beforeChange?: (next: readonly V[], prev: readonly V[]) => boolean;
}

const same = <V>(a: readonly V[], b: readonly V[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/** Giữ thứ tự theo danh sách mục, không theo thứ tự bấm, để kết quả ổn định. */
function ordered<V>(items: readonly MenuItem<V>[], set: ReadonlySet<V>): V[] {
  return items.filter((it) => set.has(it.value)).map((it) => it.value);
}

export function clickItem<V>(
  items: readonly MenuItem<V>[],
  selected: readonly V[],
  value: V,
  mode: Mode,
  options: ClickOptions<V> = {},
): ClickResult<V> {
  const item = items.find((it) => Object.is(it.value, value));
  if (!item || item.disabled) return { selected: [...selected], changed: false, close: false, rejected: 'disabled' };
  let next: V[];
  if (mode === 'single') {
    if (selected.length === 1 && Object.is(selected[0], value)) return { selected: [...selected], changed: false, close: true };
    next = [value];
  } else {
    const set = new Set(selected);
    if (set.has(value)) set.delete(value);
    else set.add(value);
    next = ordered(items, set);
  }
  if (options.beforeChange && options.beforeChange(next, selected) === false) {
    return { selected: [...selected], changed: false, close: false, rejected: 'vetoed' };
  }
  return { selected: next, changed: !same(next, selected), close: mode === 'single' || Boolean(options.closeOnSelectMultiple) };
}

export interface SetValueResult<V> {
  selected: V[];
  changed: boolean;
  /** Giá trị được yêu cầu nhưng không chọn được: không có trong menu, bị khoá, hoặc thừa ở chế độ chọn một. */
  ignored: V[];
}

/**
 * Đặt giá trị từ code. Mục bị khoá đang chọn vẫn giữ nguyên trạng thái: code không lặng lẽ đổi thứ người dùng không đổi được.
 * Nếu mọi giá trị yêu cầu đều bị bỏ qua thì không đổi gì; `setValue([])` vẫn xoá các mục không khoá.
 */
export function setValue<V>(items: readonly MenuItem<V>[], selected: readonly V[], wanted: V | readonly V[], mode: Mode): SetValueResult<V> {
  const list = (Array.isArray(wanted) ? wanted : [wanted]) as V[];
  const ignored: V[] = [];
  const set = new Set<V>();
  for (const it of items) if (it.disabled && selected.some((v) => Object.is(v, it.value))) set.add(it.value);
  for (const v of list) {
    const item = items.find((it) => Object.is(it.value, v));
    if (!item || item.disabled || (mode === 'single' && set.size >= 1 && !set.has(v))) ignored.push(v);
    else set.add(v);
  }
  // Yêu cầu có giá trị mà không giá trị nào chọn được: giữ nguyên thay vì xoá sạch lựa chọn hiện tại.
  if (list.length > 0 && ignored.length === list.length) return { selected: [...selected], changed: false, ignored };
  const next = ordered(items, set);
  return { selected: next, changed: !same(next, selected), ignored };
}

/** Luôn trả mảng, ở cả hai chế độ, để nơi dùng không phải rẽ nhánh theo kiểu dữ liệu. */
export function selectionOf<V>(items: readonly MenuItem<V>[], selected: readonly V[]): MenuItem<V>[] {
  return items.filter((it) => selected.some((v) => Object.is(v, it.value)));
}

/** Vai trò ARIA đúng cho từng chế độ. */
export const roleFor = (mode: Mode) => (mode === 'single' ? 'menuitemradio' : 'menuitemcheckbox');

/* ---------------- Mô phỏng bản gốc ---------------- */

export interface LegacyItem<V> extends MenuItem<V> {
  selected: boolean;
}

export interface LegacyClick {
  /** Số lần phát sự kiện change. */
  changeEvents: number;
  closed: boolean;
}

/** select() từ chối khi bị khoá; deselect() thì không kiểm. Chế độ chọn một luôn đóng menu, kể cả khi select() thất bại. */
export function legacyClickItem<V>(items: LegacyItem<V>[], value: V, multiple: boolean, closeOnSelectWithMultiple = false): LegacyClick {
  const item = items.find((it) => it.value === value);
  if (!item) return { changeEvents: 0, closed: false };
  const select = () => (item.disabled ? false : ((item.selected = true), undefined));
  const deselect = () => ((item.selected = false), undefined);
  let changeEvents = 0;
  if (multiple) {
    const r = item.selected ? deselect() : select();
    if (r !== false) changeEvents++;
    return { changeEvents, closed: closeOnSelectWithMultiple };
  }
  if (!item.selected && select() !== false) {
    for (const other of items) if (other !== item && other.selected) other.selected = false;
    changeEvents++;
  }
  return { changeEvents, closed: true };
}

/** setValue bản gốc: so bằng ===, mục khoá không chọn được thì bỏ qua lặng lẽ, và luôn phát change. */
export function legacySetValue<V>(items: LegacyItem<V>[], wanted: V | V[]): { changeEvents: number } {
  const list = Array.isArray(wanted) ? wanted : [wanted];
  for (const it of items) {
    if (list.includes(it.value)) {
      if (!it.disabled) it.selected = true;
    } else if (it.selected) it.selected = false;
  }
  return { changeEvents: 1 };
}

/** getSelection bản gốc: chọn nhiều trả mảng, chọn một trả phần tử đầu (hoặc undefined). */
export function legacyGetSelection<V>(items: LegacyItem<V>[], multiple: boolean): LegacyItem<V>[] | LegacyItem<V> | undefined {
  const picked = items.filter((it) => it.selected);
  return multiple ? picked : picked[0];
}
