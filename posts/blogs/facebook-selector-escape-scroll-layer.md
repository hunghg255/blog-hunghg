---
title: 'Học từ Facebook #230: Dropdown thoát khỏi khung cuộn bằng một div giữ chỗ, và select ẩn để form vẫn gửi đúng'
description: 'SelectorDeprecated là dropdown tự vẽ của Facebook đời cũ, dùng cho nút chọn quyền riêng tư. Khi nằm trong khung có overflow, nó thay chính mình bằng một div vô hình cùng kích thước rồi chuyển node thật ra lớp nổi; cuộn khung là đóng. Lựa chọn được phản chiếu sang một select ẩn có option 0 là "chưa chọn", và data-autosubmit gửi form khi menu đóng.'
date: '2026-12-16T13:00'
series: facebook
seriesOrder: 230
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-selector-escape-scroll-layer.png
tags: ['facebook', 'dropdown', 'forms', 'dom', 'accessibility']
---

Dropdown tự vẽ có hai bài toán mà `<select>` của trình duyệt giải sẵn. Một là menu phải hiện được ra ngoài khung chứa: đặt dropdown trong một hộp `overflow: auto` (khung bình luận, dialog cuộn được) thì menu `position: absolute` bị hộp cắt mất. Hai là form: `<select>` thật tự gửi giá trị khi submit, còn một danh sách `<div>` thì không.

Module `SelectorDeprecated` trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) (bundle `245.js`) là dropdown đời cũ của Facebook, nằm dưới `PrivacySelector` (nút "Công khai / Bạn bè / Chỉ mình tôi") và `DynamicIconSelector`. Cách nó giải hai bài toán trên rất "thủ công" nhưng đáng đọc: thay chính mình bằng một div giữ chỗ để thoát khung cuộn, và giữ một `<select>` ẩn luôn khớp với menu.

> [!TIP]
> **Tóm tắt**
> - Khi mở, nếu phần tử cuộn gần nhất không phải trang (hoặc có class `uiSelectorUseLayer`), dropdown tạo một `div` cùng class, cùng kích thước, ẩn đi, rồi `DOM.replace` chính nó bằng div đó. Node thật được đưa vào một `ContextualLayer` dùng chung, lấy div giữ chỗ làm điểm neo, ở trên hoặc dưới, căn trái hoặc phải theo class.
> - Cuộn khung cha là đóng menu. Đóng thì gỡ listener cuộn, trả node về chỗ cũ, ẩn lớp nổi.
> - Lựa chọn được phản chiếu sang một `<select>` ẩn: lựa chọn thứ i ứng với `options[i + 1]`, `options[0]` là "chưa chọn" và được chọn khi không có gì.
> - Chọn một: bấm lại lựa chọn đang chọn không bỏ chọn, chỉ đóng menu. Chọn nhiều: bấm là bật/tắt, menu không đóng. Người nghe `select` trả `false` để huỷ.
> - `data-autosubmit`: đổi lựa chọn thì đánh dấu "bẩn"; khi menu đóng mà bẩn thì bấm nút `input.submitButton` bên trong rồi xoá dấu.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/selector-layer" title="Demo dropdown thoát khung cuộn" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/selector-layer" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/selectorMenu.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/selectorMenu.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Dropdown nằm trong một khung cao 140px có `overflow: auto`. Tắt "Nâng lên lớp nổi" rồi mở menu: menu bị khung cắt, phải cuộn mới thấy hết. Bật lại: menu thoát ra ngoài, và khi bạn cuộn khung thì menu đóng. Bật "Tự gửi form khi đóng" rồi chọn một quyền khác: log ghi một lần gửi form với giá trị lấy từ `<select>` ẩn. Bật "Chọn nhiều" để thấy menu không đóng sau mỗi lần bấm và nhãn nút ghép bằng dấu phẩy.

## Facebook làm thế nào?

Mọi thứ chạy qua `Toggler`, cơ chế bật/tắt flyout chung của trang. Khi một flyout trong `.uiSelector` hiện ra, module làm phần "nâng lên":

```js
// SelectorDeprecated, khi menu mở (rút gọn, đổi tên biến)
const scroller = Style.getScrollParent(selector);
const inScroller = scroller !== window && scroller !== getDocumentScrollElement();
if (inScroller || CSS.hasClass(selector, 'uiSelectorUseLayer')) {
  if (inScroller) listeners.push(Event.listen(scroller, 'scroll', () => toggler.hide()));
  placeholder = DOM.create('div', { className: selector.className });
  CSS.addClass(placeholder, 'invisible_elem');
  Vector.getElementDimensions(selector).setElementDimensions(placeholder);
  DOM.replace(selector, placeholder);
  sharedLayer().setContext(placeholder).setContent(selector)
    .setPosition(bottomUp ? 'above' : 'below').setAlignment(right ? 'right' : 'left').show();
}
```

Div giữ chỗ có cùng class nên vẫn chiếm đúng bố cục (margin, `display: inline-block`…), và cùng kích thước nên dòng chữ xung quanh không nhảy. Class `invisible_elem` làm nó vô hình. Node thật, gồm cả nút lẫn menu, chuyển sang lớp nổi gắn vào `body`, nên không còn hộp `overflow` nào cắt được menu.

Khi đóng, mọi thứ đi ngược lại:

```js
// khi menu đóng (rút gọn)
if (placeholder) {
  while (listeners.length) listeners.pop().remove();
  DOM.replace(placeholder, selector);
  sharedLayer().hide();
  placeholder = null;
}
if (isAutosubmit(selector) && DataStore.get(selector, 'dirty')) {
  DOM.scry(selector, 'input.submitButton')[0]?.click();
  DataStore.remove(selector, 'dirty');
}
```

Lớp nổi (`ContextualLayer`) và biến `placeholder` là biến cấp module, dùng chung cho mọi dropdown. Vì vậy mỗi lúc chỉ một dropdown được mở ở chế độ nổi, điều hợp lý với menu.

### Select ẩn

Menu là danh sách item của `MenuDeprecated`. Kèm theo là một `<select>` thật trong cùng khối. Hàm `updateSelector` đồng bộ hai bên mỗi lần lựa chọn đổi:

```js
// đồng bộ menu sang <select> ẩn (rút gọn)
const items = getOptions(selector), checked = getSelectedOptions(selector);
const native = findSelect(selector).options;
items.forEach((item, i) => { native[i + 1].selected = checked.includes(item); });
native[0].selected = checked.length === 0;
```

`getOptionValue(item)` cũng đi đường này: lấy vị trí của item trong menu rồi đọc `native[index + 1].value`. Giá trị thật chỉ sống trong `<select>`, menu chỉ là phần nhìn. Submit form không cần JS: trình duyệt tự gửi `<select name=...>`.

## Bên trong: chọn, huỷ, nhãn và phím

Người dùng bấm một item thì `MenuDeprecated` phát sự kiện `select`. Handler của selector làm theo thứ tự:

1. Bỏ qua nếu item không phải lựa chọn của menu đang mở.
2. Phát `select` của chính selector; người nghe trả `false` là dừng ở đây (menu vẫn mở).
3. Nếu là chọn nhiều, hoặc item chưa được chọn: đổi trạng thái, phát `toggle`, `change`, và `Form/change` trên `Arbiter` (để các phần khác của form biết), đánh dấu `dirty` nếu có autosubmit.
4. Nếu là chọn một, hoặc item không mang class `uiSelectorOption` (một dòng khác trong menu): đóng menu.

Điều kiện ở bước 3 làm cho việc bấm lại lựa chọn đang chọn trong chế độ chọn một không làm gì ngoài đóng menu. Không có trạng thái "không chọn gì" do người dùng bấm.

`setSelected(value, on)` ở chế độ chọn một bỏ chọn item cũ trước khi chọn item mới, rồi gọi `updateSelector`. `updateSelector` còn đặt nhãn nút: các nhãn được chọn ghép bằng `data-delimiter` (mặc định `", "`) nếu là chọn nhiều. Nếu nhãn dài hơn `data-length`, cả nhãn được đặt vào `title` để rê chuột xem đủ. Tooltip ghép theo cùng cách nhưng ưu tiên `data-tooltip` của từng item.

Bàn phím được bắt bằng một listener `keydown` trên `document.body`, gắn một lần cho cả trang: mũi tên lên, xuống và phím cách trên nút thì bật/tắt menu; Esc khi đang có menu mở thì đóng và trả focus về nút. Lúc mở, focus vào item đang chọn đầu tiên, không có thì item bật đầu tiên. `aria-expanded` của nút được cập nhật theo.

Menu có thể chưa có sẵn. Nút có thuộc tính `ajaxify` thì menu được tải bằng `AsyncRequest` khi người dùng rê chuột lên nút (sự kiện `mouseover` cũng gắn một lần trên body), và trong lúc chờ có một menu giả với class `loading`. Tôi đoán ý đồ là tải trước: rê chuột thường đi trước cú bấm một chút.

## Viết lại

::: spoiler `src/lib/selectorMenu.ts`: mô hình lựa chọn và hàm nâng dropdown ra lớp nổi

```ts /**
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
```

:::

## Đi qua code

- `SelectorModel` không đụng DOM, nên test được trong Node. Nó giữ một `Set` giá trị đang chọn, `choose(value)` làm đúng bốn bước trên và trả về `{ changed, cancelled, close, submit }`. `submit` là kết quả của `close()`, nên dấu "bẩn" chỉ được tiêu một lần.
- `nativeSelection()` trả mảng cờ cho `<select>` ẩn, phần tử 0 là "chưa chọn". Demo đặt `option.selected` theo mảng này sau mỗi lần render.
- `label()` trả nhãn, `title` khi nhãn dài, và tooltip. Chọn một thì không cần dấu phân cách.
- `selectorKeyAction` gói quy tắc phím. Esc chỉ có tác dụng khi menu đang mở, giống bản gốc kiểm tra `if (h)`.
- `liftOutOfScroller` là phần DOM. `scrollParentOf` đi lên cây tìm phần tử có `overflow` khác `visible`. Tôi tính cả `hidden` và `clip` vì chúng cũng cắt menu; bản gốc gọi `Style.getScrollParent`, tôi không đọc kỹ hàm đó nên không khẳng định nó xét những giá trị nào.
- Div giữ chỗ giữ class và đo bằng `getBoundingClientRect`. Lớp nổi đặt `position: absolute` theo toạ độ trang. Tôi căn lớp nổi trùng với chỗ giữ chỗ để nút đứng yên, còn bản gốc giao cho `ContextualLayer` với `position: 'below'`; tôi đoán CSS của `.uiSelectorContextualLayer` bù lại khoảng dịch, nhưng không có CSS trong bundle để kiểm tra.
- Trong demo, React vẫn coi khối dropdown là con của khung cuộn trong khi DOM đã chuyển nó đi. Vì vậy `restore()` chạy trong cleanup của `useLayoutEffect`: cleanup này chạy trước khi React gỡ node, nên node đã về chỗ cũ khi React tìm nó.

## Tại sao không làm cách khác?

**Portal ngay từ đầu.** Cách hiện đại là render menu bằng portal vào `body` và tính vị trí theo nút. Facebook đời này dùng HTML do server render, dropdown là một khối DOM có sẵn chứa cả nút, menu và `<select>`. Chuyển cả khối đi là cách ít đụng chạm nhất: không phải tách menu khỏi nút, không phải sửa HTML ở server.

**Chỉ chuyển menu, để nút tại chỗ.** Khi đó `<select>` ẩn hoặc menu rời khỏi form. Chuyển cả khối cũng làm `<select>` rời form trong lúc menu mở, nhưng nó về chỗ trước khi autosubmit bấm nút gửi, vì việc trả node chạy trước đoạn autosubmit trong handler đóng.

**Không dùng `<select>` ẩn, đọc giá trị từ menu lúc submit.** Cần JS chặn submit, và mọi form khác trên trang (gửi bằng `AsyncRequest` từ dữ liệu form) phải biết về dropdown. `<select>` ẩn biến dropdown thành một trường form bình thường.

**Đóng menu khi cuộn thay vì đi theo.** Đi theo khung cuộn nghĩa là cập nhật vị trí ở mỗi sự kiện cuộn, và menu vẫn trôi ra ngoài phần nhìn thấy của khung. Đóng thì đơn giản và không có trạng thái lạ.

## Edge case và cạm bẫy

- **Cuộn trong lớp nổi không đóng menu.** Listener gắn vào khung cha cũ; menu dài tự cuộn bên trong lớp nổi không kích hoạt nó. Đó là điều đúng, nhưng nếu bạn gắn listener cuộn ở cấp `document` với `capture` thì sẽ đóng nhầm.
- **Cuộn trang không đóng menu.** Chỉ khung cuộn gần nhất được nghe. Lớp nổi dùng toạ độ trang nên vẫn đúng chỗ khi trang cuộn, nhưng một khung cuộn ở tầng cao hơn thì không được nghe.
- **Một lớp nổi cho cả trang.** Mở dropdown thứ hai khi dropdown nổi đầu tiên chưa đóng sẽ ghi đè `placeholder`. `Toggler` đóng flyout cũ khi mở flyout mới nên thực tế ít gặp, nhưng code tự viết không có `Toggler` thì phải tự đảm bảo.
- **Chỉ số lệch một.** Mọi chỗ đọc `<select>` đều cộng 1. Ai thêm option vào `<select>` từ server mà quên option rỗng ở đầu là mọi giá trị lệch một vị trí.
- **`setEnabled(false)` khi menu đang mở** đóng menu trước rồi mới vô hiệu nút. Nút có class `uiButtonDisabled` thì lần mở bị huỷ ngay (`return false` cho `Toggler`).
- **Autosubmit chỉ chạy khi đóng.** Chọn nhiều với autosubmit: tick ba ô là một lần gửi khi menu đóng, không phải ba lần. Đó là lý do dấu "bẩn" tồn tại.

## Dùng trong dự án

Với React hiện đại, portal là lựa chọn mặc định. Mẹo div giữ chỗ hữu ích khi bạn phải sống chung với DOM có sẵn (widget nhúng, trang server render, thư viện không phải React):

```ts
import { liftOutOfScroller, SelectorModel } from './lib/selectorMenu';

const model = new SelectorModel({ options, autosubmit: true, initial: ['friends'] });
let lifted = null;

button.addEventListener('click', () => {
  if (!model.isOpen) {
    model.open();
    lifted = liftOutOfScroller(root, { onScrollAway: () => closeMenu(model.close()) });
  } else closeMenu(model.close());
});

function closeMenu(submit: boolean) {
  lifted?.restore();
  if (submit) form.requestSubmit();
}
```

Nếu cần `<select>` ẩn, đặt `hidden` thay vì `display: none` bằng CSS để rõ ý, và giữ option rỗng ở đầu cho trạng thái "chưa chọn". Một cách khác là dùng [form-associated custom element](https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/setFormValue) với `ElementInternals.setFormValue`, không cần phần tử ẩn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { SelectorModel, selectorKeyAction } from './selectorMenu';

const options = [
  { value: 'public', label: 'Công khai' },
  { value: 'friends', label: 'Bạn bè' },
  { value: 'only_me', label: 'Chỉ mình tôi', disabled: true },
];

describe('SelectorModel', () => {
  it('chọn một: bấm lại lựa chọn đang chọn chỉ đóng menu', () => {
    const m = new SelectorModel({ options, initial: ['friends'] });
    m.open();
    expect(m.choose('friends')).toEqual({ changed: false, cancelled: false, close: true, submit: false });
    expect(m.value()).toBe('friends');
  });

  it('select ẩn: phần tử 0 là "chưa chọn"', () => {
    const m = new SelectorModel({ options });
    expect(m.nativeSelection()).toEqual([true, false, false, false]);
    m.choose('public');
    expect(m.nativeSelection()).toEqual([false, true, false, false]);
  });

  it('autosubmit: gửi một lần khi menu đóng sau thay đổi', () => {
    const m = new SelectorModel({ options, autosubmit: true, initial: ['friends'] });
    m.open();
    expect(m.choose('public').submit).toBe(true);
    m.open();
    expect(m.close()).toBe(false);
  });

  it('chọn nhiều: bật/tắt, không đóng, nhãn dài vào title', () => {
    const m = new SelectorModel({ options, multiple: true, maxLabel: 10 });
    m.choose('public');
    const r = m.choose('friends');
    expect(r.close).toBe(false);
    expect(m.label()).toMatchObject({ text: 'Công khai, Bạn bè', title: 'Công khai, Bạn bè' });
  });

  it('người nghe trả false thì huỷ', () => {
    const m = new SelectorModel({ options });
    m.onSelect = () => false;
    expect(m.choose('public').cancelled).toBe(true);
    expect(m.value()).toBe('');
  });

  it('focus khi mở: lựa chọn đang chọn, không có thì lựa chọn bật đầu tiên', () => {
    expect(new SelectorModel({ options, initial: ['friends'] }).open()).toBe(1);
    expect(new SelectorModel({ options }).open()).toBe(0);
  });

  it('phím: Esc chỉ đóng khi đang mở', () => {
    expect(selectorKeyAction('Escape', false)).toBeNull();
    expect(selectorKeyAction('Escape', true)).toBe('close');
    expect(selectorKeyAction('ArrowDown', false)).toBe('toggle');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Floating UI, Radix Select, Headless UI Listbox** render menu bằng portal và tính vị trí theo nút, có xử lý lật khi thiếu chỗ. Radix Select còn render một `<select>` ẩn khi nằm trong form, cùng ý tưởng với bản này.
- **Popover API và CSS anchor positioning** (`popover`, `position-anchor`) đưa phần tử lên top layer của trình duyệt, không còn bị `overflow` của tổ tiên cắt. Đây là lời giải gốc cho bài toán thứ nhất mà không cần di chuyển DOM.
- **`<select>` có thể tuỳ biến** (`appearance: base-select`) đang được chuẩn hoá: giữ hành vi form của `<select>` thật mà vẽ được như dropdown tự làm.
- Trong series: [#12 định vị popover và tooltip](/blogs/facebook-popover-tooltip), [#75 popover tự lật](/blogs/facebook-popover-auto-flip), [#146 popover nằm cuối trang nhưng Tab đi đúng thứ tự](/blogs/facebook-popover-inline-tab-order), [#174 ngữ cảnh log theo cây DOM khi menu nằm ở chỗ khác](/blogs/facebook-dom-log-context).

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

- **#230 Menu chọn thoát khỏi khung cuộn** (bài này)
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




