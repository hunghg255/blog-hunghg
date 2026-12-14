/**
 * Placeholder "dính": gợi ý vẫn hiện khi ô đã có focus, chỉ biến mất khi ô có chữ.
 *
 * Viết lại từ StickyPlaceholderInput của Facebook. Bản gốc xoá thuộc tính placeholder, chèn một
 * div aria-hidden chứa chữ gợi ý, rồi bật/tắt class "rỗng" khi nghe keydown, keyup, paste và
 * focusout trên toàn trang. Mọi cách đổi giá trị không đi qua bàn phím (cắt bằng menu, kéo thả,
 * trình duyệt tự điền bằng chuột, gán bằng JS, form.reset) để class sai cho tới lần mất focus sau.
 *
 * Bản viết lại không cần JS: giữ thuộc tính placeholder (trình đọc màn hình vẫn đọc), làm trong
 * suốt chữ placeholder gốc và hiện lớp gợi ý bằng `:placeholder-shown`, vốn tính từ giá trị thật.
 * Phần mô phỏng bên dưới dùng cho demo và test: mỗi thao tác phát ra những sự kiện nào, và
 * mỗi cách theo dõi có cập nhật kịp hay không.
 */

/** CSS cho cấu trúc `<label class="sticky-ph"><input placeholder="…"><span class="sticky-ph__hint" aria-hidden="true">…</span></label>`. */
export const STICKY_PLACEHOLDER_CSS = `
.sticky-ph { display: grid; }
.sticky-ph > input, .sticky-ph > .sticky-ph__hint { grid-area: 1 / 1; }
.sticky-ph > input::placeholder { color: transparent; }
.sticky-ph__hint { pointer-events: none; align-self: center; padding-inline: 0.6em; opacity: 0; }
.sticky-ph > input:placeholder-shown + .sticky-ph__hint { opacity: 0.55; }
.sticky-ph > input:placeholder-shown:focus + .sticky-ph__hint { opacity: 0.35; }
`;

/** Ô có đang hiện chữ gợi ý không. Cần thuộc tính placeholder khác rỗng; thiếu thì dựa vào value. */
export function isShowingPlaceholder(input: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (input.placeholder && typeof input.matches === 'function') {
    try {
      return input.matches(':placeholder-shown');
    } catch {
      // trình duyệt quá cũ không biết selector này
    }
  }
  return input.value.length === 0;
}

/**
 * Bản gốc, lúc đăng ký: nếu value trùng chữ gợi ý (kiểu placeholder giả thời IE) thì xoá value.
 * Hệ quả phụ: người dùng thật sự gõ đúng chữ đó rồi trang render lại là mất dữ liệu.
 */
export function legacyRegisterValue(value: string, placeholder: string): string {
  return placeholder.length > 0 && value === placeholder ? '' : value;
}

export type Signal = 'keydown' | 'keyup' | 'paste' | 'cut' | 'drop' | 'input' | 'change' | 'reset' | 'focusout';

export type Strategy = 'legacy' | 'input-event' | 'css';

/** Sự kiện mỗi cách theo dõi có nghe. `css` không nghe gì: trạng thái tính từ value. */
export const LISTENS: Record<Exclude<Strategy, 'css'>, readonly Signal[]> = {
  legacy: ['keydown', 'keyup', 'paste', 'focusout'],
  'input-event': ['input', 'change', 'reset', 'focusout'],
};

export interface Action {
  id: string;
  label: string;
  apply: (value: string) => string;
  /** Sự kiện trình duyệt phát ra cho thao tác này (rút gọn, chỉ những cái liên quan). */
  signals: readonly Signal[];
}

export const ACTIONS: readonly Action[] = [
  { id: 'type', label: 'Gõ "An"', apply: (v) => v + 'An', signals: ['keydown', 'input', 'keyup'] },
  { id: 'backspace-all', label: 'Xoá hết bằng Backspace', apply: () => '', signals: ['keydown', 'input', 'keyup'] },
  { id: 'paste-menu', label: 'Dán bằng menu chuột phải', apply: (v) => v + 'Bình', signals: ['paste', 'input'] },
  { id: 'cut-menu', label: 'Cắt hết bằng menu chuột phải', apply: () => '', signals: ['cut', 'input'] },
  { id: 'drop', label: 'Kéo thả chữ vào ô', apply: (v) => v + 'Chi', signals: ['drop', 'input'] },
  { id: 'autofill', label: 'Chọn gợi ý tự điền bằng chuột', apply: () => 'an@example.com', signals: ['input', 'change'] },
  { id: 'js-set', label: 'Code gán input.value = ""', apply: () => '', signals: [] },
  { id: 'reset', label: 'form.reset()', apply: () => '', signals: ['reset'] },
  { id: 'blur', label: 'Bấm ra ngoài (mất focus)', apply: (v) => v, signals: ['focusout'] },
];

export interface FieldState {
  value: string;
  /** Giao diện đang nghĩ ô rỗng (đang hiện gợi ý) hay không. */
  shownEmpty: Record<Strategy, boolean>;
}

export const initialField = (value = ''): FieldState => ({
  value,
  shownEmpty: { legacy: value === '', 'input-event': value === '', css: value === '' },
});

/** Áp một thao tác; mỗi cách chỉ cập nhật cờ khi có sự kiện nó nghe. */
export function applyAction(state: FieldState, action: Action): FieldState {
  const value = action.apply(state.value);
  const empty = value === '';
  const next: Record<Strategy, boolean> = { ...state.shownEmpty, css: empty };
  for (const s of ['legacy', 'input-event'] as const) {
    if (action.signals.some((sig) => LISTENS[s].includes(sig))) next[s] = empty;
  }
  return { value, shownEmpty: next };
}

/** Các cách đang hiển thị sai so với giá trị thật. */
export function staleStrategies(state: FieldState): Strategy[] {
  const empty = state.value === '';
  return (Object.keys(state.shownEmpty) as Strategy[]).filter((s) => state.shownEmpty[s] !== empty);
}
