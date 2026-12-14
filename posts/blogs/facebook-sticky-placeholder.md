---
title: 'Học từ Facebook #298: Placeholder vẫn hiện khi đã focus: nghe phím bỏ sót cắt bằng chuột, kéo thả, tự điền và gán bằng JS, còn :placeholder-shown thì không bỏ sót gì'
description: 'StickyPlaceholderInput của Facebook giữ chữ gợi ý trong ô nhập cả khi người dùng đã bấm vào, bằng một div phủ lên và một class "rỗng" bật tắt theo keydown, keyup, paste, focusout. Bài này đọc cách nó thay ô nhập trong DOM, những thao tác làm class đó sai, việc xoá thuộc tính placeholder khiến trình đọc màn hình mất gợi ý, và viết lại chỉ bằng CSS.'
date: '2026-12-24T19:20'
series: facebook
seriesOrder: 298
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-sticky-placeholder.png
tags: ['facebook', 'forms', 'css', 'accessibility', 'dom']
---

Placeholder mặc định của trình duyệt biến mất ngay khi ô nhập có focus ở một số trình duyệt cũ, và chắc chắn biến mất khi gõ ký tự đầu tiên. Ô "Tìm bạn bè" của Facebook muốn khác: bấm vào ô, chữ gợi ý vẫn còn (mờ hơn), chỉ khi có chữ mới ẩn. Kiểu "placeholder dính" này hay gặp ở ô tìm kiếm và ô soạn tin, nơi người dùng bấm vào rồi mới nghĩ gõ gì.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `StickyPlaceholderInput` làm việc đó bằng JavaScript: chép chữ gợi ý ra một `div` riêng đặt đè lên ô, xoá thuộc tính `placeholder` gốc, rồi bật tắt class `uiStickyPlaceholderEmptyInput` mỗi khi giá trị có thể đã đổi. "Có thể đã đổi" được đoán bằng bốn sự kiện, và đó là chỗ cách này hụt.

> [!TIP]
> **Tóm tắt**
> - Một listener trên `document.documentElement` nghe `keydown`, `keyup`, `paste`, `focusout`; sau `setTimeout(0)` thì bật class "rỗng" theo `value.length` của ô nhập trong khung.
> - Mọi cách đổi giá trị không qua bốn sự kiện đó để class sai: cắt bằng menu chuột phải, kéo thả chữ, chọn gợi ý tự điền bằng chuột, gán `input.value` bằng code, `form.reset()`. Class chỉ đúng lại khi ô mất focus.
> - Lúc đăng ký, ô đang focus thì đợi `blur` mới bọc, vì `DOM.replace` gỡ ô ra khỏi cây làm mất focus. Nếu `value` trùng chữ gợi ý thì `value` bị xoá.
> - Thuộc tính `placeholder` bị đặt rỗng và `div` gợi ý có `aria-hidden`, nên trình đọc màn hình không còn đọc gợi ý.
> - Bản viết lại: giữ `placeholder` cho trình đọc màn hình, làm trong suốt chữ gốc, hiện lớp gợi ý bằng `input:placeholder-shown + .hint`. Không JavaScript, không có sự kiện nào để bỏ sót.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/sticky-placeholder" title="Demo Placeholder vẫn hiện khi đã focus" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/sticky-placeholder" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/stickyPlaceholder.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/stickyPlaceholder.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Ô "Tìm bạn bè" ở đầu demo dùng bản viết lại. Bấm vào ô thì gợi ý vẫn hiện, mờ hơn; gõ, dán, kéo thả chữ vào đều làm gợi ý ẩn ngay. Nút "Gán bằng JS" đổi `value` từ code mà không phát sự kiện nào, và gợi ý vẫn cập nhật đúng. Hàng nút bên dưới là mô phỏng: mỗi nút là một thao tác, kèm những sự kiện trình duyệt phát cho thao tác đó. Ba ô thống kê là ba cách theo dõi: "Bản gốc (phím)", "Nghe input", "CSS :placeholder-shown", mỗi ô ghi "hiện gợi ý" hay "ẩn gợi ý" và thêm "(sai)" nếu lệch với "Giá trị thật". Bấm "Gõ "An"" rồi "Cắt hết bằng menu chuột phải": bản gốc ghi "ẩn gợi ý (sai)" cho tới khi bấm "Bấm ra ngoài (mất focus)". "Code gán input.value = """ làm cả bản gốc lẫn "Nghe input" sai. Nút "Gõ đúng "Tìm bạn bè" rồi render lại" cho thấy bản gốc xoá giá trị trùng chữ gợi ý.

## Facebook làm thế nào?

Module là một object có `init`, `registerInput`, `manipulateInput` và vài hàm đọc ghi. Rút gọn, tên đặt lại:

```js
// StickyPlaceholderInput (rút gọn, tên đặt lại)
function onMaybeChanged(e) {
  const input = e.target;
  if (!isNodeOfType(input, ['input', 'textarea'])) return;
  const wrap = closestByClass(input, 'uiStickyPlaceholderInput');
  if (wrap) setTimeout(() => toggleClass(wrap, 'uiStickyPlaceholderEmptyInput', !input.value.length), 0);
}

const Sticky = {
  init() {
    Sticky.init = () => {};                 // chỉ gắn listener một lần
    listen(document.documentElement, { keydown: onMaybeChanged, keyup: onMaybeChanged,
                                       paste: onMaybeChanged, focusout: onMaybeChanged });
  },
  registerInput(input) {
    Sticky.init();
    const text = input.getAttribute('placeholder') || '';
    if (!text) return;
    if (document.activeElement === input) once(input, 'blur', () => Sticky.wrap(input, text));
    else Sticky.wrap(input, text);
  },
  wrap(input, text) {
    const hint = div({ className: 'placeholder', 'aria-hidden': 'true' }, text);
    const box = div({ className: 'uiStickyPlaceholderInput' }, hint);
    listen(hint, 'click', () => input.focus());
    if (input.value === text) input.value = '';
    input.setAttribute('placeholder', '');
    replace(input, box);                     // gỡ ô khỏi cây, chèn khung vào chỗ đó
    box.appendChild(input);
    toggleClass(box, 'uiStickyPlaceholderEmptyInput', !input.value.length);
  },
};
```

Còn `setPlaceholderText`, `getPlaceholderText`, `update` (bật lại class theo giá trị hiện tại, cho code tự gọi sau khi gán `value`) và `getVisibleText` (trả chữ gợi ý nếu ô rỗng, ngược lại trả `value`). CSS của Facebook, không nằm trong module, đặt `div.placeholder` đè lên ô và hiện nó khi khung có class rỗng.

## Bên trong: đoán giá trị đổi bằng sự kiện bàn phím

Cốt lõi là câu hỏi "giá trị ô nhập đổi lúc nào". Bản gốc trả lời bằng bốn sự kiện:

- `keydown` và `keyup`: mọi lần gõ, kể cả Backspace, Delete, Ctrl+V, Ctrl+X, Ctrl+Z. `setTimeout(0)` cần thiết vì ở `keydown`, ký tự chưa vào `value`.
- `paste`: dán bằng menu chuột phải hay menu Edit không có phím nào.
- `focusout`: lưới an toàn. Lỡ bỏ sót gì thì mất focus sẽ sửa.

Danh sách đó đúng cho người dùng bàn phím, nhưng giá trị còn đổi theo nhiều đường khác. Theo những gì tôi biết về trình duyệt hiện nay:

| Thao tác | Sự kiện liên quan | Bản gốc thấy? |
| --- | --- | --- |
| Cắt bằng menu chuột phải | `cut`, `input` | Không |
| Kéo thả chữ vào ô | `drop`, `input` | Không |
| Chọn gợi ý tự điền bằng chuột | `input`, `change` | Không |
| Hoàn tác bằng menu Edit | `input` | Không |
| Gán `input.value = …` từ code | không có | Không |
| `form.reset()` | `reset` trên form | Không |

Sự kiện `input` (cùng với `beforeinput`) sinh ra đúng để trả lời câu hỏi này: nó phát sau mọi thay đổi do người dùng, bất kể từ bàn phím, chuột, IME hay menu. Nhưng `input` cũng không phát khi code gán `value`, và `form.reset()` chỉ phát `reset` trên form, trước khi các ô thật sự trở về giá trị mặc định.

Hai chi tiết khác trong `wrap`:

**Đợi `blur` khi ô đang focus.** `replace(input, box)` gỡ ô khỏi cây DOM. Một phần tử bị gỡ ra thì mất focus, kể cả khi được gắn lại ngay. Nếu bọc lúc người dùng đang gõ, con trỏ biến mất. Nên module đợi người dùng tự rời ô rồi mới bọc. Hệ quả: ô có `autofocus` không có placeholder dính cho tới lần rời ô đầu tiên.

**`value === text` thì xoá.** Đây là dấu vết của placeholder giả thời trình duyệt chưa hỗ trợ thuộc tính `placeholder`: chữ gợi ý được ghi thẳng vào `value`. Khi chuyển sang placeholder dính, giá trị trùng chữ gợi ý bị coi là "chữ gợi ý cũ" và xoá. Nếu người dùng thật sự gõ đúng "Tìm bạn bè" và trang render lại ô, dữ liệu đó mất.

## Viết lại

::: spoiler `src/lib/stickyPlaceholder.ts`: CSS :placeholder-shown, cùng mô phỏng sự kiện cho demo và test
```ts /**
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
```
:::

## Đi qua code

**`STICKY_PLACEHOLDER_CSS` là toàn bộ bản viết lại.** Cấu trúc HTML là một `label.sticky-ph` chứa `input` có `placeholder` và một `span.sticky-ph__hint` có `aria-hidden`. CSS grid đặt hai phần tử chồng lên cùng một ô (`grid-area: 1 / 1`). Chữ placeholder gốc được làm trong suốt (`::placeholder { color: transparent }`) chứ không bị xoá. Lớp gợi ý hiện khi `input:placeholder-shown`, mờ hơn khi ô còn có thêm `:focus`, và có `pointer-events: none` để bấm xuyên qua vào ô.

**Vì sao `:placeholder-shown` không bỏ sót.** Đây là pseudo-class tính từ trạng thái: trình duyệt khớp nó khi ô đang hiện placeholder, tức khi `value` rỗng (và có thuộc tính `placeholder`). Trình duyệt tính lại style sau mọi thay đổi `value`, kể cả gán từ code và reset form, nên không có sự kiện nào cần nghe.

**Trình đọc màn hình vẫn đọc gợi ý.** Vì `placeholder` vẫn còn, cây trợ năng của trình duyệt vẫn có nó (thường làm mô tả hoặc tên dự phòng của ô). Lớp `span` có `aria-hidden` để không bị đọc hai lần. Tốt hơn nữa là có `<label>` thật cho ô; placeholder không thay được label.

**`isShowingPlaceholder(input)`** cho code JavaScript cần biết trạng thái (ví dụ `getVisibleText` của bản gốc): hỏi `input.matches(':placeholder-shown')`, rơi về `value.length === 0` nếu thiếu thuộc tính hoặc trình duyệt không biết selector.

**`legacyRegisterValue`** giữ hành vi xoá giá trị trùng gợi ý để demo và test.

**Phần mô phỏng.** `ACTIONS` liệt kê thao tác, giá trị sau thao tác và sự kiện phát ra. `LISTENS` ghi mỗi cách nghe gì. `applyAction` cập nhật cờ "đang hiện gợi ý" của một cách chỉ khi có sự kiện cách đó nghe; riêng `css` luôn tính từ giá trị. `staleStrategies` trả những cách đang sai. Đây là mô hình rút gọn để thấy lỗi, không phải trình giả lập trình duyệt.

## Tại sao không làm cách khác?

**Giữ JavaScript nhưng nghe `input`.** Sửa được hầu hết các dòng trong bảng, nhưng vẫn sai khi code gán `value` (React gán `value` của ô có điều khiển như vậy) và khi reset form. Bạn sẽ phải nhớ gọi `update()` sau mỗi lần gán, đúng như API `update` của bản gốc. CSS không cần nhớ.

**`MutationObserver` lên thuộc tính `value`.** Không được: thuộc tính `value` trong HTML là giá trị mặc định, còn giá trị hiện tại là thuộc tính DOM `.value`, không phải attribute, và đổi nó không sinh mutation nào.

**Ghi đè setter `value` trên `HTMLInputElement.prototype`.** Bắt được gán từ code, nhưng sửa prototype toàn cục ảnh hưởng mọi ô trên trang và các thư viện form (React cũng đọc setter gốc của prototype để theo dõi giá trị). Quá đắt cho một chữ gợi ý.

**Nhãn nổi (floating label) thay vì placeholder dính.** Material Design đưa chữ gợi ý lên làm nhãn nhỏ phía trên khi ô có focus hoặc có chữ. Kỹ thuật CSS giống hệt (`:placeholder-shown` cùng `:focus`), chỉ khác vị trí. Nhãn nổi tốt hơn về trợ năng vì chữ gợi ý không biến mất khi có chữ.

## Edge case và cạm bẫy

- **Cần thuộc tính `placeholder` không rỗng.** `:placeholder-shown` không khớp nếu ô không có `placeholder`. Mẹo phổ biến cho nhãn nổi là `placeholder=" "` (một dấu cách).
- **Tự điền ở Chrome.** Khi rê chuột qua gợi ý tự điền, Chrome hiện chữ xem trước trong ô nhưng `value` vẫn rỗng (theo tôi biết, để trang không đọc được trước khi người dùng chọn). Lúc đó ô có thể trông như chồng hai chữ. Selector `:autofill` (hay `:-webkit-autofill`) giúp ẩn lớp gợi ý trong trạng thái này.
- **Textarea nhiều dòng.** Căn lớp gợi ý theo `align-self: start` và cùng `padding`, `line-height` với textarea, không phải `center`.
- **Chữ gợi ý dài hơn ô.** Lớp `span` cần `overflow: hidden; white-space: nowrap; text-overflow: ellipsis` như placeholder gốc.
- **Đổi chữ gợi ý từ code.** Phải đổi cả `placeholder` lẫn `span`, như `setPlaceholderText` của bản gốc đổi `div.placeholder`.
- **Ô số và ô ngày.** `type="date"` không hiện placeholder ở nhiều trình duyệt, nên `:placeholder-shown` không đáng tin ở đó.

## Dùng trong dự án

```tsx
import { STICKY_PLACEHOLDER_CSS } from './lib/stickyPlaceholder';

export function SearchBox() {
  return (
    <>
      <style>{STICKY_PLACEHOLDER_CSS}</style>
      <label className='sticky-ph'>
        <span className='visually-hidden'>Tìm bạn bè</span>
        <input type='search' placeholder='Tìm theo tên hoặc email' />
        <span className='sticky-ph__hint' aria-hidden='true'>Tìm theo tên hoặc email</span>
      </label>
    </>
  );
}
```

Với cấu trúc trên, `span.visually-hidden` là nhãn thật cho trình đọc màn hình. Nó nằm trước `input`, nên selector `input + .sticky-ph__hint` vẫn đúng.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { ACTIONS, applyAction, initialField, legacyRegisterValue, staleStrategies } from './stickyPlaceholder';

const play = (...ids: string[]) =>
  ids.reduce((f, id) => applyAction(f, ACTIONS.find((a) => a.id === id)!), initialField());

describe('stickyPlaceholder', () => {
  it('gõ phím: cả ba cách đều đúng', () => {
    expect(staleStrategies(play('type'))).toEqual([]);
    expect(staleStrategies(play('type', 'backspace-all'))).toEqual([]);
  });

  it('cắt bằng menu: bản gốc sai tới khi mất focus', () => {
    expect(staleStrategies(play('type', 'cut-menu'))).toEqual(['legacy']);
    expect(staleStrategies(play('type', 'cut-menu', 'blur'))).toEqual([]);
  });

  it('gán bằng code: chỉ CSS đúng', () => {
    const f = play('type', 'js-set');
    expect(f.value).toBe('');
    expect(staleStrategies(f)).toEqual(['legacy', 'input-event']);
  });

  it('tự điền bằng chuột và kéo thả: nghe input là đủ', () => {
    expect(staleStrategies(play('autofill'))).toEqual(['legacy']);
    expect(staleStrategies(play('drop'))).toEqual(['legacy']);
  });

  it('bản gốc xoá giá trị trùng chữ gợi ý', () => {
    expect(legacyRegisterValue('Tìm bạn bè', 'Tìm bạn bè')).toBe('');
    expect(legacyRegisterValue('Tìm bạn', 'Tìm bạn bè')).toBe('Tìm bạn');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`:placeholder-shown`** có trong Selectors Level 4; theo tôi biết, Chrome, Firefox và Safari đã hỗ trợ từ nhiều năm nay, Edge thì từ khi chuyển sang Chromium.
- **Sự kiện `input` và `beforeinput`** (Input Events Level 2) có `inputType` như `insertFromPaste`, `insertFromDrop`, `deleteByCut`, `historyUndo`, cho biết giá trị đổi bằng cách nào.
- **MUI TextField** và **Material Web** dùng nhãn nổi; MUI theo dõi trạng thái "có chữ" bằng state React, còn nhiều bộ CSS thuần (Bootstrap 5 `form-floating`) dùng `:placeholder-shown`.
- **WAI**: hướng dẫn trợ năng khuyên không dùng placeholder thay nhãn, vì chữ gợi ý thường có độ tương phản thấp và biến mất khi gõ.
- Trong series: [ô bình luận tự giãn bằng một textarea gương](/blogs/facebook-textarea-autosize-mirror), [Smart Compose, gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text), [phát hiện chế độ tương phản cao](/blogs/facebook-high-contrast-detect).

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
- **#298 Placeholder vẫn hiện khi đã focus** (bài này)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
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




