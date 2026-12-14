/**
 * Nút "Thêm ảnh" dùng `<input type="file">` ẩn: chọn lại đúng tệp vừa chọn vẫn nhận được sự kiện,
 * biết khi người dùng bấm Huỷ, và kiểm lại `accept` sau khi chọn.
 *
 * Viết lại từ HTML5FilePicker của Facebook. Bản gốc đặt input trong suốt đè lên nút, sao chép
 * danh sách tệp ra mảng, và sau mỗi lần `change` thì thay input bằng một bản clone rỗng
 * (`cloneNode(false)`) để lần chọn sau, dù trùng tệp, vẫn phát `change`.
 * Bản viết lại đặt `input.value = ''` thay vì thay phần tử, nghe thêm sự kiện `cancel`,
 * và có hàm kiểm `accept` vì `accept` chỉ là gợi ý cho hộp thoại chọn tệp.
 */

export interface FileLike {
  name: string;
  type: string;
  size?: number;
}

/**
 * Tệp có khớp chuỗi `accept` không, theo cùng luật trình duyệt dùng để lọc hộp thoại:
 * `.ext` so đuôi tên (không phân biệt hoa thường), `image/*` so phần đầu MIME, còn lại so cả MIME.
 * Chuỗi rỗng là nhận mọi tệp. Tệp có `type` rỗng (hệ điều hành không biết) chỉ khớp được bằng đuôi.
 */
export function matchesAccept(file: FileLike, accept: string | undefined): boolean {
  const tokens = (accept ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((t) => {
    if (t.startsWith('.')) return name.endsWith(t) && name.length > t.length;
    if (!type) return false;
    if (t.endsWith('/*')) return type.startsWith(t.slice(0, -1));
    return type === t;
  });
}

export interface PickResult<F extends FileLike = File> {
  accepted: F[];
  rejected: F[];
}

export const splitByAccept = <F extends FileLike>(files: readonly F[], accept?: string): PickResult<F> => ({
  accepted: files.filter((f) => matchesAccept(f, accept)),
  rejected: files.filter((f) => !matchesAccept(f, accept)),
});

export interface FilePickerHandlers {
  onPick: (result: PickResult) => void;
  onCancel?: () => void;
}

/**
 * Gắn vào một input type=file có sẵn. Trả hàm gỡ.
 * Sau mỗi lần chọn: chụp danh sách tệp ra mảng rồi xoá value, nên chọn lại cùng tệp vẫn phát `change`.
 */
export function attachFilePicker(input: HTMLInputElement, handlers: FilePickerHandlers): () => void {
  const onChange = () => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) handlers.onCancel?.();
    else handlers.onPick(splitByAccept(files, input.accept));
  };
  const onCancel = () => handlers.onCancel?.();
  input.addEventListener('change', onChange);
  input.addEventListener('cancel', onCancel);
  return () => {
    input.removeEventListener('change', onChange);
    input.removeEventListener('cancel', onCancel);
  };
}

/**
 * Mở hộp thoại chọn tệp từ code (phải gọi trong trình xử lý click của người dùng).
 * Trả mảng rỗng khi người dùng huỷ, nếu trình duyệt có phát sự kiện `cancel`.
 */
export function pickFiles(options: { accept?: string; multiple?: boolean } = {}): Promise<PickResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (options.accept) input.accept = options.accept;
    input.multiple = !!options.multiple;
    const dispose = attachFilePicker(input, {
      onPick: (r) => {
        dispose();
        resolve(r);
      },
      onCancel: () => {
        dispose();
        resolve({ accepted: [], rejected: [] });
      },
    });
    if (typeof input.showPicker === 'function') input.showPicker();
    else input.click();
  });
}

// ---------------------------------------------------------------------------
// Mô phỏng cho demo và test: trình duyệt chỉ phát `change` khi lựa chọn khác lần trước.

export type ResetStrategy = 'keep' | 'clone' | 'clear-value';

export interface SimInput {
  /** Tên các tệp input đang giữ (giống `input.value`/`input.files`). */
  selection: readonly string[];
  /** Số phần tử input đã tạo (bản clone tính là phần tử mới). */
  elements: number;
}

export const newSimInput = (): SimInput => ({ selection: [], elements: 1 });

export interface SimOutcome {
  input: SimInput;
  /** Sự kiện mà trang nhận được: 'change', 'cancel' hoặc không có gì. */
  event: 'change' | 'cancel' | null;
}

const sameSelection = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Người dùng chọn `names` (rỗng là bấm Huỷ). `cancelEvent`: trình duyệt có phát `cancel` không.
 * Ghi chú: trình duyệt khác nhau về việc Huỷ có xoá lựa chọn cũ không; mô phỏng giả định là giữ.
 */
export function simulatePick(input: SimInput, names: readonly string[], strategy: ResetStrategy, cancelEvent = true): SimOutcome {
  if (names.length === 0) return { input, event: cancelEvent ? 'cancel' : null };
  if (sameSelection(input.selection, names)) return { input, event: null };
  const afterPick: SimInput = { ...input, selection: [...names] };
  if (strategy === 'keep') return { input: afterPick, event: 'change' };
  if (strategy === 'clone') return { input: { selection: [], elements: input.elements + 1 }, event: 'change' };
  return { input: { ...afterPick, selection: [] }, event: 'change' };
}
