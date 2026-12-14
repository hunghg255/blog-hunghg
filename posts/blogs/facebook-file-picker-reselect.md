---
title: 'Học từ Facebook #299: Nút "Thêm ảnh" dùng input file ẩn: thay input bằng bản clone để chọn lại cùng tệp vẫn có change, và accept chỉ là gợi ý'
description: 'HTML5FilePicker của Facebook đặt một input type=file trong suốt vào nút "Thêm ảnh", sao danh sách tệp ra mảng và thay input bằng một bản clone rỗng sau mỗi lần chọn. Bài này đọc vì sao cần clone, cái giá của việc thay phần tử, những gì nó không xử lý (bấm Huỷ, kiểm accept), và viết lại với value = "", sự kiện cancel và một hàm kiểm accept theo đúng luật của trình duyệt.'
date: '2026-12-24T19:30'
series: facebook
seriesOrder: 299
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-file-picker-reselect.png
tags: ['facebook', 'forms', 'files', 'upload', 'dom']
---

Người dùng bấm "Thêm ảnh", chọn `a.jpg`, trang hiện ảnh xem trước. Họ xoá ảnh đó khỏi bài viết, đổi ý, bấm "Thêm ảnh" lần nữa và chọn lại đúng `a.jpg`. Không có gì xảy ra. Không phải lỗi mạng hay lỗi code tải lên: trình duyệt không phát sự kiện `change`, vì với nó, ô chọn tệp vẫn đang giữ `a.jpg` và lựa chọn mới y hệt lựa chọn cũ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `HTML5FilePicker` là phần nối nút "Thêm ảnh" với hộp thoại chọn tệp của hệ điều hành. Nó xử lý chuyện trên bằng một cách hơi lạ: sau mỗi lần chọn, nó vứt ô nhập đi và thay bằng một bản sao rỗng.

> [!TIP]
> **Tóm tắt**
> - Một `<input type="file">` (tạo mới hoặc lấy từ cấu hình) được đặt vào trong nút, kèm một `<label>` ẩn có `for` trỏ tới nó; nhấn Enter trên nút thì gọi `input.click()`.
> - Ở `change`: chép `input.files` ra mảng (`Array.from`), gắn mã tải lên cho từng tệp, báo sự kiện, rồi `cloneNode(false)` ô nhập và thay ô cũ bằng bản clone. Bản clone có `accept`, `multiple` nhưng không có tệp nào, nên lần chọn sau, dù trùng tệp, vẫn phát `change`.
> - Không xử lý bấm Huỷ, và tin vào `accept`: người dùng chọn "Tất cả tệp" trong hộp thoại thì tệp sai loại vẫn vào.
> - Bản viết lại: chụp tệp ra mảng rồi `input.value = ''` (giữ nguyên phần tử, giữ focus và listener), nghe `cancel`, kiểm lại `accept` sau khi chọn với cùng luật của trình duyệt.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/file-picker-reselect" title="Demo Ô chọn tệp: chọn lại cùng tệp, bấm Huỷ" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/file-picker-reselect" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/filePicker.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/filePicker.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Nút "Thêm ảnh…" ở đầu demo là ô chọn tệp thật, dùng bản viết lại với `accept="image/*,.heic"`. Chọn một ảnh, rồi chọn lại đúng ảnh đó: dòng "Đã nhận … lần change" vẫn tăng, và log ghi tên tệp. Bấm Huỷ trong hộp thoại thì log ghi "Người dùng bấm Huỷ" nếu trình duyệt của bạn có sự kiện `cancel`. Hàng nút tiếp theo là mô phỏng ba cách xử lý sau mỗi lần chọn: "Không làm gì", "Thay bằng clone (bản gốc)", "value = '' (bản mới)". Bấm lần lượt "Chọn a.jpg", "Chọn lại a.jpg", "Chọn b.png", "Bấm Huỷ": ô "Không làm gì" dừng ở 2 change vì lần chọn lại không có sự kiện; hai cách kia có 3 change, nhưng cách clone đã tạo 4 phần tử còn cách `value = ''` vẫn là 1. Danh sách cuối cho thấy năm tệp mẫu có khớp `accept` không: `IMG_0042.HEIC` có MIME rỗng vẫn khớp nhờ đuôi `.heic`, còn tệp tên đúng `.heic` thì không.

## Facebook làm thế nào?

Constructor dựng ô nhập và gắn vào nút, `_bindInput` gắn listener. Rút gọn, tên đặt lại:

```js
// HTML5FilePicker (rút gọn, tên đặt lại)
function FilePicker(button, config) {
  if (!hasFileAPI()) return config.fallbackFunction?.call(this);
  const input = config.input || create('input', { type: 'file', className: 'hiddenFile' });
  if ('accept' in config) input.accept = config.accept;
  if ('multiple' in config) input.multiple = config.multiple;
  const label = create('label', { className: 'accessible_elem', for: getOrCreateId(input) }, input.title);
  button.append(create('div', { className: 'fileWrap' }, [label, input]));
  this.bindInput(input);
  button.onkeydown = (e) => { if (e.keyCode === ENTER) { this.input.click(); e.stopPropagation(); } };
}

FilePicker.prototype.bindInput = function (input) {
  this.cleanup();                               // gỡ onclick/onchange của ô cũ
  input.onclick = () => this.informOnce('BEGIN') && this.inform('SELECT_START');
  input.onchange = () => {
    this.inform('SELECTED', {
      files: Array.from(this.input.files).map((f) => ((f.uploadID = newUploadId()), f)),
    });
    this.bindInput(this.input.cloneNode(false));  // ô mới, rỗng
  };
  if (this.input) replace(this.input, input);   // thay ô cũ trong DOM
  this.input = input;
};
```

`informOnce('BEGIN')` là cờ `_beginInformed`: sự kiện "bắt đầu chọn tệp" chỉ báo một lần trong đời của picker, dùng cho log phễu tải ảnh. Mỗi lần bấm vào ô thì báo `SELECT_START`.

## Bên trong: vì sao chọn lại cùng tệp không có change

Đặc tả HTML nói `change` của ô chọn tệp phát khi người dùng **đổi** lựa chọn. Chọn đúng tệp đang được giữ không phải là đổi, nên không có sự kiện. Phần lớn ứng dụng không gặp chuyện này vì sau khi chọn, họ đọc tệp và không bao giờ cần chọn lại cùng tệp. Ứng dụng đăng ảnh thì gặp: người dùng xoá ảnh khỏi bài nháp rồi thêm lại, hoặc tải lên thất bại và họ thử lại.

Có hai cách làm ô "quên" lựa chọn:

1. **Thay phần tử.** `cloneNode(false)` sao chép thuộc tính (`type`, `accept`, `multiple`, `class`, `id`) nhưng không sao chép trạng thái tệp đã chọn. Thay ô cũ bằng bản clone là có một ô sạch. Đây là cách của Facebook. Nó chạy ở mọi trình duyệt, kể cả những trình duyệt rất cũ không cho gán `value` của ô chọn tệp.
2. **Gán `input.value = ''`.** Đặc tả cho phép gán chuỗi rỗng vào `value` của ô chọn tệp (gán chuỗi khác thì ném lỗi), và việc đó xoá lựa chọn. Theo tôi biết, mọi trình duyệt hiện nay đều làm đúng.

Cách 1 có giá:

- **Listener gắn từ ngoài mất.** `cloneNode` không sao chép listener gắn bằng `addEventListener`. Facebook dùng `onclick`/`onchange` và gắn lại trong `bindInput`, nên ổn; nhưng code khác giữ tham chiếu tới ô cũ (React ref, một thư viện kéo thả) sẽ trỏ vào phần tử đã bị gỡ.
- **`id` trùng trong lúc thay.** Bản clone có cùng `id`; `<label for>` vẫn trỏ đúng sau khi thay. Ổn, nhưng chỉ vì thay xong ngay.
- **Focus mất.** Nếu ô đang có focus (người dùng dùng bàn phím), thay phần tử làm focus rơi về `body`.

**Chép `files` ra mảng trước khi thay.** `input.files` là `FileList`, gắn với ô nhập. Facebook chép ra mảng ngay trong `onchange` rồi mới thay ô. Cách viết lại cũng phải làm thế: sau `input.value = ''`, `input.files` rỗng.

**Gắn `uploadID` lên chính đối tượng `File`.** `File` là object thường nên gán thêm thuộc tính được. Tiện, nhưng hai lần chọn cùng một tệp trả về hai đối tượng `File` khác nhau, nên mã tải lên cũng khác; không dùng nó để khử trùng lặp được.

**Chỉ Enter.** `onkeydown` trên nút chỉ xử lý Enter. Nếu phần tử nhận focus là chính ô nhập, Space cũng mở hộp thoại theo mặc định của trình duyệt; nếu là nút bọc ngoài (một `div` có `tabindex`), Space không làm gì.

## Viết lại

::: spoiler `src/lib/filePicker.ts`: chọn lại cùng tệp, nghe cancel, kiểm accept, kèm mô phỏng cho demo
```ts /**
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
```
:::

## Đi qua code

**`attachFilePicker(input, handlers)`** nghe `change` và `cancel` trên một ô có sẵn. Ở `change`: `Array.from(input.files ?? [])`, rồi `input.value = ''`, rồi gọi `onPick` với tệp đã chia theo `accept`. Thứ tự quan trọng: chụp trước, xoá sau. Một số trình duyệt (theo tôi biết, Chrome từng làm vậy) phát `change` với danh sách rỗng khi người dùng bấm Huỷ sau khi đã có lựa chọn trước đó; nhờ luôn xoá `value`, trường hợp đó gần như không còn, và nếu có thì được coi là huỷ.

**`cancel`.** Sự kiện `cancel` trên ô chọn tệp phát khi người dùng đóng hộp thoại mà không chọn gì. Theo tôi biết, Chrome, Firefox và Safari bản mới đều đã có; trình duyệt cũ không phát, nên `onCancel` là tuỳ chọn và code không được dựa vào nó để dọn trạng thái quan trọng.

**`matchesAccept(file, accept)`.** Tách `accept` theo dấu phẩy, bỏ khoảng trắng, chữ thường. Ba loại mục: `.ext` so đuôi tên tệp (không phân biệt hoa thường, và tên phải dài hơn đuôi, nên tệp tên đúng `.heic` không khớp), `type/*` so phần đầu MIME, còn lại so cả MIME. `accept` rỗng nhận mọi tệp. Tệp có `type` rỗng (hệ điều hành không biết loại, hay gặp với HEIC trên Windows) chỉ khớp được bằng đuôi. Đây là cùng luật trình duyệt dùng để lọc hộp thoại, nhưng chạy lại sau khi chọn, vì người dùng có thể chọn "Tất cả tệp", kéo thả, hoặc dán.

**`splitByAccept`** trả `{ accepted, rejected }` để giao diện báo tệp nào bị bỏ và vì sao, thay vì im lặng.

**`pickFiles(options)`** mở hộp thoại từ code, trả `Promise`. Dùng `input.showPicker()` nếu có (theo tôi biết, đây là API mới, chỉ chạy trong một thao tác của người dùng như click), không thì `input.click()`. Ô nhập tạo ra không cần gắn vào DOM.

**Mô phỏng.** `simulatePick` mô hình hoá luật "chỉ phát `change` khi lựa chọn khác", với ba chiến lược `keep`, `clone`, `clear-value`, và đếm số phần tử đã tạo.

## Tại sao không làm cách khác?

**Giữ cách clone.** Vẫn đúng, và nếu bạn phải hỗ trợ trình duyệt rất cũ thì đó là lựa chọn an toàn. Nhưng với React, ô nhập do React quản lý; thay phần tử bằng tay làm React mất dấu nó. `value = ''` không động vào cây DOM.

**`showOpenFilePicker` (File System Access API).** Trả `FileSystemFileHandle`, có Promise sẵn và biết huỷ (Promise bị từ chối với `AbortError`). Nhưng theo tôi biết, API này chỉ có ở các trình duyệt dựa trên Chromium; Firefox và Safari chưa có. Dùng nó làm đường nâng cấp, không làm đường chính.

**Đọc `files` ở `input` thay vì `change`.** Ô chọn tệp có phát `input`, nhưng cùng luật "chỉ khi đổi"; không giải quyết chuyện chọn lại.

**So tên và kích thước để đoán "chọn lại".** Không cần: sau khi xoá `value`, mỗi lần chọn đều là "đổi". Còn chuyện khử trùng lặp tệp đã có trong bài nháp là việc của tầng trên, nên so `name`, `size`, `lastModified` ở đó.

## Edge case và cạm bẫy

- **Gán chuỗi khác rỗng vào `value`** của ô chọn tệp ném `InvalidStateError`. Chỉ gán `''`.
- **`accept` không phải bảo mật.** Kiểm ở client chỉ để báo lỗi sớm. Máy chủ phải kiểm lại, và kiểm nội dung (byte đầu tệp) chứ không chỉ đuôi hay MIME do trình duyệt đoán.
- **MIME do hệ điều hành đoán.** `file.type` lấy từ đuôi tệp theo bảng của hệ điều hành; đổi tên `virus.exe` thành `virus.jpg` là có `image/jpeg`.
- **`capture` trên điện thoại.** `<input accept="image/*" capture="environment">` mở thẳng camera. Hành vi khác nhau giữa các trình duyệt; với `capture`, người dùng có thể không chọn được ảnh có sẵn.
- **Thư mục.** `webkitdirectory` cho chọn cả thư mục; `files` khi đó có `webkitRelativePath`. `accept` không lọc được tệp trong thư mục đã chọn, nên `splitByAccept` càng cần.
- **Kéo thả và dán.** Hai đường này không đi qua ô nhập nên không có `accept`; dùng `splitByAccept` cho `DataTransfer.files` để mọi đường vào cùng một luật.

## Dùng trong dự án

```tsx
import { useEffect, useRef } from 'react';
import { attachFilePicker } from './lib/filePicker';

export function AddPhotoButton({ onFiles, onRejected }: { onFiles: (f: File[]) => void; onRejected: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(
    () =>
      attachFilePicker(ref.current!, {
        onPick: ({ accepted, rejected }) => {
          if (accepted.length) onFiles(accepted);
          if (rejected.length) onRejected(rejected);
        },
      }),
    [onFiles, onRejected],
  );
  return (
    <label className='btn'>
      Thêm ảnh
      <input ref={ref} type='file' accept='image/*,.heic' multiple className='visually-hidden' />
    </label>
  );
}
```

`<label>` bọc ô nhập nên bấm vào chữ "Thêm ảnh" mở hộp thoại; ô nhập vẫn nhận focus bằng Tab, và Enter hay Space mở hộp thoại theo mặc định.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { matchesAccept, newSimInput, simulatePick, splitByAccept, type ResetStrategy } from './filePicker';

const seq = (strategy: ResetStrategy, ...picks: string[][]) => {
  let input = newSimInput();
  const events: (string | null)[] = [];
  for (const p of picks) {
    const out = simulatePick(input, p, strategy);
    input = out.input;
    events.push(out.event);
  }
  return { input, events };
};

describe('filePicker', () => {
  it('chọn lại cùng tệp: giữ nguyên thì mất change', () => {
    expect(seq('keep', ['a.jpg'], ['a.jpg']).events).toEqual(['change', null]);
    expect(seq('clear-value', ['a.jpg'], ['a.jpg']).events).toEqual(['change', 'change']);
  });

  it('clone tạo phần tử mới mỗi lần, value = "" thì không', () => {
    expect(seq('clone', ['a.jpg'], ['a.jpg'], ['b.png']).input.elements).toBe(4);
    expect(seq('clear-value', ['a.jpg'], ['a.jpg'], ['b.png']).input.elements).toBe(1);
  });

  it('bấm Huỷ là cancel', () => {
    expect(seq('clear-value', ['a.jpg'], []).events).toEqual(['change', 'cancel']);
  });

  it('accept: đuôi, MIME có *, MIME đủ', () => {
    expect(matchesAccept({ name: 'beach.JPG', type: 'image/jpeg' }, 'image/*,.heic')).toBe(true);
    expect(matchesAccept({ name: 'IMG_0042.HEIC', type: '' }, 'image/*,.heic')).toBe(true);
    expect(matchesAccept({ name: 'scan.pdf', type: 'application/pdf' }, 'image/*,.heic')).toBe(false);
    expect(matchesAccept({ name: '.heic', type: '' }, '.heic')).toBe(false);
    expect(matchesAccept({ name: 'x.bin', type: '' }, '')).toBe(true);
  });

  it('chia tệp theo accept', () => {
    const r = splitByAccept([{ name: 'a.png', type: 'image/png' }, { name: 'b.mp4', type: 'video/mp4' }], 'image/*');
    expect(r.accepted.map((f) => f.name)).toEqual(['a.png']);
    expect(r.rejected.map((f) => f.name)).toEqual(['b.mp4']);
  });
});
```
:::

## So với thư viện và chuẩn web

- **react-dropzone** xử lý cả kéo thả lẫn hộp thoại, kiểm `accept` bằng gói `attr-accept` với luật tương tự, và theo tài liệu của nó có thể dùng `showOpenFilePicker` khi bật tuỳ chọn.
- **Uppy** và **FilePond** là bộ tải lên đầy đủ (xem trước, tải tiếp, nén ảnh); nếu bạn tự dựng ô nhập cho chúng, chuyện chọn lại cùng tệp vẫn là việc của bạn, nên kiểm lại trong bản bạn dùng.
- **HTML Living Standard** mô tả `accept`, `multiple`, `capture`, việc gán `value = ''`, và sự kiện `cancel` cho ô chọn tệp.
- **File System Access API** (`showOpenFilePicker`) cho handle đọc ghi lâu dài, hiện chỉ ở trình duyệt dựa trên Chromium theo tôi biết.
- Trong series: [hàng đợi tải ảnh có thu nhỏ](/blogs/facebook-photo-upload-queue), [upload video tiếp tục được khi rớt mạng](/blogs/facebook-resumable-upload), [thanh tiến trình giả bằng một hàm mũ](/blogs/facebook-fake-progress-file-size).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- **#299 Ô chọn tệp: chọn lại cùng tệp** (bài này)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




