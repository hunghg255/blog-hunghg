---
title: 'Học từ Facebook #312: Menu chọn một và chọn nhiều: select() kiểm mục bị khoá còn deselect() thì không, setValue luôn phát change, và getSelection đổi kiểu theo chế độ'
description: 'SelectableMenu và MenuSelectableItem là cặp lớp menu có dấu tick của Facebook, dùng cho cả kiểu chọn một (sắp xếp bình luận) lẫn chọn nhiều (bộ lọc). Bài này đọc cách chúng xử lý click, đặt giá trị từ code và trả lựa chọn, chỉ ra bốn chỗ bất đối xứng: bỏ chọn được mục đang khoá, chọn một vẫn đóng menu khi bấm mục khoá, setValue phát change kể cả khi không đổi gì và xoá luôn mục khoá, getSelection lúc trả mảng lúc trả object, cùng vai trò ARIA chung cho hai chế độ. Bản viết lại là vài hàm thuần trả về lựa chọn mới, có đổi hay không, có đóng hay không, và lý do từ chối.'
date: '2026-12-24T21:40'
series: facebook
seriesOrder: 312
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-selectable-menu-modes.png
tags: ['facebook', 'menu', 'accessibility', 'state', 'javascript']
---

Menu "Sắp xếp bình luận" cho chọn một trong vài mục: Phù hợp nhất, Mới nhất. Menu lọc trong một nhóm cho tick nhiều mục cùng lúc. Trông giống nhau, cùng một dấu tick, nhưng luật khác nhau: chọn một thì bấm là đóng, chọn nhiều thì menu ở lại để bấm tiếp. Và cả hai có thể có mục bị khoá: một tuỳ chọn chưa mở cho tài khoản này, một bộ lọc do quản trị viên bật.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `SelectableMenu` (kế thừa `Menu`) và `MenuSelectableItem` (kế thừa `MenuItem`) gánh cả hai kiểu bằng một cờ cấu hình `multiple`. Code ngắn và đọc dễ; điều đáng học là những chỗ hai đường đi không đối xứng.

> [!TIP]
> **Tóm tắt**
> - Mục có `select()` và `deselect()`. `select()` trả `false` nếu mục bị khoá; `deselect()` không kiểm gì.
> - Chọn nhiều: bấm mục đang tick thì `deselect()`, nên mục khoá đang tick bỏ tick được bằng tay. Chọn một: nếu mục chưa chọn và `select()` thành công thì bỏ chọn các mục khác, rồi luôn đóng menu, kể cả khi bấm mục khoá và không có gì đổi.
> - `setValue` chọn mục có trong danh sách, bỏ chọn mọi mục còn lại kể cả mục khoá, bỏ qua lặng lẽ mục khoá không chọn được, và luôn phát `change`.
> - `getSelection()` trả mảng khi chọn nhiều, trả phần tử đầu (hoặc `undefined`) khi chọn một. Mục luôn mang vai trò `menuitemcheckbox`, kể cả trong menu chọn một.
> - Bản viết lại: `clickItem` và `setValue` là hàm thuần trả `{ selected, changed, close, rejected }`, mục khoá bất biến theo cả hai chiều, `selectionOf` luôn trả mảng, `roleFor` chọn `menuitemradio` hay `menuitemcheckbox`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/selectable-menu-modes" title="Demo Menu chọn một và chọn nhiều" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/selectable-menu-modes" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/selectableMenu.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/selectableMenu.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hai cột là cùng một menu chạy song song: "Bản gốc (role menuitemcheckbox cho cả hai chế độ)" bên trái, bản mới bên phải. Ở "Chọn nhiều", bấm "Bài ghim (khoá, quản trị viên bật)": bản gốc bỏ tick và phát một sự kiện change, bản mới ghi "từ chối (mục bị khoá)". Bỏ tick lần lượt tới mục cuối: bản mới ghi "từ chối (phải giữ ít nhất một mục)" vì demo cài một `beforeChange`. Bấm "setValue(["video", "link"]) từ code": bản gốc bỏ luôn Bài ghim, bản mới giữ nó. Ở "Chọn một", bấm "Tất cả (đang khoá)": bản gốc không đổi gì nhưng vẫn đóng menu, ô "Lần đóng menu (gốc / mới)" chỉ tăng bên trái; "setValue("all") từ code" làm bản gốc mất luôn lựa chọn hiện tại. Ô "getSelection() bản gốc trả" đổi giữa "mảng" và "object" khi đổi chế độ.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// MenuSelectableItem (rút gọn, tên đặt lại)
class SelectableItem extends MenuItem {
  constructor(data) { super(data); this.ariaRole = 'menuitemcheckbox'; this.selected = !!data.selected; }
  select() {
    if (this.isDisabled()) return false;
    this.root.classList.add(SELECTED_CLASS);
    this.anchor.setAttribute('aria-checked', 'true');
    this.selected = true;
  }
  deselect() {
    this.root.classList.remove(SELECTED_CLASS);
    this.anchor.setAttribute('aria-checked', 'false');
    this.selected = false;
  }
}

// SelectableMenu (rút gọn, tên đặt lại)
class SelectableMenu extends Menu {
  handleItemClick(item, event) {
    if (this.inform('itemclick', { item, event })) return;     // nơi dùng có thể chặn
    if (this.config.multiple) {
      const r = item.isSelected() ? item.deselect() : item.select();
      if (r !== false) this.inform('change', this.getSelection());
      if (this.config.closeOnSelectWithMultiple) this.done();
    } else {
      if (!item.isSelected() && item.select() !== false) {
        this.items.forEach((o) => o !== item && o.isSelected() && o.deselect());
        this.inform('change', this.getSelection());
      }
      this.done();                                             // luôn đóng
    }
    return item.handleClick(event);
  }

  setValue(value) {
    const wanted = toArray(value);
    this.items.forEach((it) => {
      if (wanted.includes(it.getValue())) it.select();
      else if (it.isSelected()) it.deselect();
    });
    this.inform('change', this.getSelection());               // luôn phát
  }

  getSelection() {
    const picked = this.items.filter((it) => it.isSelected()).map((it) => ({ label: it.getLabel(), value: it.getValue(), item: it }));
    return this.config.multiple ? picked : picked[0];
  }

  focusAnItem() {                                             // mở menu thì focus mục đang chọn
    return this.items.some((it) => it.isSelected() && this.focusItem(it) !== false) || super.focusAnItem();
  }
}
```

## Bên trong: bốn chỗ không đối xứng

**Khoá một chiều.** Ý nghĩa thường gặp của "mục bị khoá" là người dùng không đổi được trạng thái của nó. Ở đây khoá chỉ chặn chiều bật: `select()` kiểm `isDisabled()`, `deselect()` thì không. Trong menu chọn nhiều, bộ lọc "Bài ghim" do quản trị viên bật và khoá lại vẫn bỏ tick được bằng một cú bấm. Tôi đoán `deselect()` không kiểm vì nó cũng được gọi nội bộ (bỏ chọn các mục khác trong chế độ chọn một, và trong `setValue`), nơi cần ép trạng thái về đúng; nhưng chính vì dùng chung, đường bấm tay cũng đi qua nó.

**Chọn một luôn đóng.** `this.done()` nằm ngoài nhánh `if`. Bấm mục khoá: `select()` trả `false`, không có gì đổi, menu vẫn đóng. Người dùng bấm vào một tuỳ chọn xám, menu biến mất, không có phản hồi nào cho biết vì sao. Bấm lại mục đang chọn cũng đóng, nhưng trường hợp đó hợp lý: đó là "giữ nguyên, xong".

**`setValue` phát change mọi lúc, và xoá mục khoá.** Gọi `setValue` với đúng giá trị đang có vẫn phát `change`; nơi nghe lưu cấu hình hay gửi request sẽ làm việc thừa. Mục không có trong danh sách bị `deselect()`, mà `deselect()` không kiểm khoá, nên code gọi `setValue(['video', 'link'])` lặng lẽ bỏ "Bài ghim" đang khoá. Mục khoá có trong danh sách thì `select()` trả `false` và bị bỏ qua mà không báo. Ở chế độ chọn một, `setValue('all')` với `all` bị khoá: `all` không chọn được, mục đang chọn bị bỏ, menu không còn lựa chọn nào.

**Hai kiểu dữ liệu, một vai trò.** `getSelection()` trả mảng hoặc object tuỳ cấu hình, nên mọi nơi dùng phải biết menu đang ở chế độ nào. Phía khả năng tiếp cận, mục luôn là `menuitemcheckbox`; theo WAI-ARIA, nhóm mục loại trừ lẫn nhau nên là `menuitemradio` để trình đọc màn hình báo "một trong ba".

Một điểm đáng giữ: `focusAnItem` đưa focus vào mục đang chọn khi menu mở, thay vì mục đầu tiên. Người dùng bàn phím mở "Sắp xếp" là thấy ngay mình đang ở đâu.

## Viết lại

::: spoiler `src/lib/selectableMenu.ts`: hàm thuần cho click, setValue và lựa chọn, cùng bản mô phỏng hành vi gốc
```ts /**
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
```
:::

## Đi qua code

**`clickItem(items, selected, value, mode, options)`** không giữ trạng thái: nhận danh sách mục và lựa chọn hiện tại (mảng giá trị), trả lựa chọn mới. Mục không có hoặc bị khoá thì trả `rejected: 'disabled'` và `close: false`, theo cả hai chiều bật và tắt. Chọn một mà bấm lại mục đang chọn thì đóng mà không đổi. Chọn nhiều thì bật tắt trong một `Set` rồi xếp lại theo thứ tự mục (`ordered`), để `['video', 'photo']` và `['photo', 'video']` không bị coi là khác nhau chỉ vì thứ tự bấm.

**`beforeChange(next, prev)`** là chỗ cho luật của nơi dùng, ví dụ "giữ ít nhất một bộ lọc". Trả `false` thì `rejected: 'vetoed'`. Bản gốc có sự kiện `itemclick` chặn được trước khi xử lý; `beforeChange` khác ở chỗ nó thấy kết quả sẽ ra sao.

**`changed`** so mảng mới với mảng cũ bằng `Object.is` từng phần tử, nên nơi gọi chỉ phát `change` khi thật sự đổi. **`close`** là `true` cho chọn một (kể cả bấm lại mục đang chọn), và cho chọn nhiều chỉ khi bật `closeOnSelectMultiple`.

**`setValue(items, selected, wanted, mode)`** bắt đầu từ các mục khoá đang chọn (giữ nguyên), thêm từng giá trị yêu cầu nếu có trong menu, không khoá, và còn chỗ ở chế độ chọn một. Giá trị không thêm được vào `ignored` để nơi gọi biết. Nếu yêu cầu có giá trị mà không giá trị nào chọn được, hàm trả nguyên lựa chọn cũ thay vì xoá sạch; `setValue([])` vẫn là cách xoá các mục không khoá.

**`selectionOf`** luôn trả mảng mục, ở cả hai chế độ. **`roleFor`** trả `menuitemradio` cho chọn một và `menuitemcheckbox` cho chọn nhiều; `aria-checked` đi theo `selected`, `aria-disabled` theo `disabled`.

Các hàm `legacy*` mô phỏng hành vi gốc trên mảng mục có cờ `selected`, chỉ để demo và test so được hai bản trên cùng thao tác.

## Tại sao không làm cách khác?

**Hai component riêng cho chọn một và chọn nhiều.** Rõ ràng hơn về kiểu dữ liệu, và nhiều thư viện làm vậy (radio group và checkbox group). Gộp chung có lợi khi giao diện giống hệt nhau; điều kiện là giao diện lập trình không đổi kiểu theo cờ. Bản viết lại giữ chung một hàm nhưng dữ liệu luôn là mảng.

**Lớp mục tự giữ trạng thái và tự sửa DOM.** Bản gốc để mục tự thêm class và `aria-checked`. Trong React, trạng thái nằm ở component cha và DOM theo sau; một hàm thuần trả lựa chọn mới hợp với cách đó, và test được không cần DOM.

**Cho phép bỏ chọn mục khoá nhưng hiện cảnh báo.** Có trường hợp mục khoá chỉ có nghĩa là "không tự bật được" (ví dụ một tính năng trả phí đã bật sẵn, người dùng được tắt). Khi đó nên mô tả bằng hai cờ riêng (`canSelect`, `canDeselect`) thay vì để bất đối xứng ngầm trong code.

## Edge case và cạm bẫy

- **Giá trị không phải chuỗi.** Bản gốc so bằng `includes` (SameValueZero), bản viết lại dùng `Object.is`. Với object làm giá trị, cả hai so theo tham chiếu; dùng id chuỗi cho chắc.
- **Danh sách mục đổi khi lựa chọn còn giữ giá trị cũ.** `ordered` lọc theo `items`, nên giá trị không còn trong menu tự rơi ra ở lần click kế tiếp; nếu cần báo, so `selected` với `items` khi danh sách đổi.
- **Chọn một bắt buộc có giá trị.** `clickItem` không cho bỏ chọn ở chế độ chọn một (bấm lại chỉ đóng). Muốn có trạng thái "không chọn gì", thêm một mục riêng cho nó.
- **Phím tắt.** Space trên `menuitemcheckbox` bật tắt mà không đóng menu, Enter thường chọn rồi đóng; nên cho `closeOnSelectMultiple` phụ thuộc vào phím đã dùng.
- **`focusAnItem` khi mục đang chọn bị khoá.** Mục `aria-disabled` vẫn focus được theo khuyến nghị ARIA, nên giữ nguyên hành vi focus vào mục đang chọn.

## Dùng trong dự án

```tsx
import { useState } from 'react';
import { clickItem, roleFor, type MenuItem } from './lib/selectableMenu';

const FILTERS: MenuItem<string>[] = [
  { value: 'photo', label: 'Ảnh' },
  { value: 'video', label: 'Video' },
  { value: 'pinned', label: 'Bài ghim', disabled: true },
];

export function FilterMenu({ onChange }: { onChange: (values: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>(['photo', 'pinned']);
  return (
    <div role='menu' aria-label='Lọc bài viết'>
      {FILTERS.map((it) => (
        <div
          key={it.value}
          role={roleFor('multiple')}
          aria-checked={selected.includes(it.value)}
          aria-disabled={it.disabled || undefined}
          tabIndex={-1}
          onClick={() => {
            const r = clickItem(FILTERS, selected, it.value, 'multiple', { beforeChange: (next) => next.length > 0 });
            if (r.changed) {
              setSelected(r.selected);
              onChange(r.selected);
            }
          }}
        >
          {it.label}
        </div>
      ))}
    </div>
  );
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { clickItem, legacyClickItem, legacyGetSelection, legacySetValue, roleFor, setValue, type MenuItem } from './selectableMenu';

const sort: MenuItem<string>[] = [
  { value: 'relevant', label: 'Phù hợp nhất' },
  { value: 'newest', label: 'Mới nhất' },
  { value: 'all', label: 'Tất cả', disabled: true },
];
const filters: MenuItem<string>[] = [
  { value: 'photo', label: 'Ảnh' },
  { value: 'video', label: 'Video' },
  { value: 'link', label: 'Liên kết' },
  { value: 'pinned', label: 'Bài ghim', disabled: true },
];
const legacy = (items: MenuItem<string>[], on: string[]) => items.map((it) => ({ ...it, selected: on.includes(it.value) }));

describe('selectableMenu', () => {
  it('bản gốc bỏ tick được mục khoá, bản mới từ chối', () => {
    const old = legacy(filters, ['photo', 'pinned']);
    expect(legacyClickItem(old, 'pinned', true).changeEvents).toBe(1);
    expect(old.find((it) => it.value === 'pinned')?.selected).toBe(false);
    expect(clickItem(filters, ['photo', 'pinned'], 'pinned', 'multiple')).toMatchObject({ changed: false, rejected: 'disabled' });
  });

  it('chọn một: bản gốc đóng menu khi bấm mục khoá, bản mới giữ menu mở', () => {
    expect(legacyClickItem(legacy(sort, ['relevant']), 'all', false)).toEqual({ changeEvents: 0, closed: true });
    expect(clickItem(sort, ['relevant'], 'all', 'single').close).toBe(false);
    expect(clickItem(sort, ['relevant'], 'newest', 'single')).toMatchObject({ selected: ['newest'], changed: true, close: true });
  });

  it('chọn nhiều giữ thứ tự theo menu và cho phép chặn bằng beforeChange', () => {
    expect(clickItem(filters, ['video'], 'photo', 'multiple').selected).toEqual(['photo', 'video']);
    expect(clickItem(filters, ['photo'], 'photo', 'multiple', { beforeChange: (n) => n.length > 0 }).rejected).toBe('vetoed');
  });

  it('setValue: bản gốc xoá mục khoá và luôn phát change, bản mới giữ mục khoá và báo bỏ qua', () => {
    const old = legacy(filters, ['photo', 'pinned']);
    expect(legacySetValue(old, ['video', 'link']).changeEvents).toBe(1);
    expect(old.filter((it) => it.selected).map((it) => it.value)).toEqual(['video', 'link']);
    expect(setValue(filters, ['photo', 'pinned'], ['video', 'link'], 'multiple').selected).toEqual(['video', 'link', 'pinned']);
    expect(setValue(sort, ['relevant'], 'all', 'single')).toEqual({ selected: ['relevant'], changed: false, ignored: ['all'] });
    expect(setValue(sort, ['relevant'], 'relevant', 'single').changed).toBe(false);
  });

  it('getSelection bản gốc đổi kiểu, vai trò ARIA theo chế độ', () => {
    expect(Array.isArray(legacyGetSelection(legacy(sort, ['relevant']), false))).toBe(false);
    expect(Array.isArray(legacyGetSelection(legacy(filters, ['photo']), true))).toBe(true);
    expect(roleFor('single')).toBe('menuitemradio');
    expect(roleFor('multiple')).toBe('menuitemcheckbox');
  });
});
```
:::

## So với thư viện và chuẩn web

- **WAI-ARIA**: `menuitemradio` cho nhóm loại trừ lẫn nhau, `menuitemcheckbox` cho mục bật tắt độc lập, cả hai dùng `aria-checked`; mục khoá dùng `aria-disabled` và vẫn nhận focus.
- **Radix UI** DropdownMenu tách `RadioGroup`/`RadioItem` (có `value` và `onValueChange`) khỏi `CheckboxItem` (có `checked` và `onCheckedChange`), và mỗi mục có `onSelect` với `event.preventDefault()` để giữ menu mở.
- **React Aria** `useMenu` với `selectionMode: 'single' | 'multiple'` và `disabledKeys`; theo tôi biết lựa chọn luôn là một tập khoá, không đổi kiểu theo chế độ.
- **`<select multiple>`** của HTML: theo tôi biết, người dùng không bấm trực tiếp được vào `option` có `disabled`, nên không bật cũng không tắt nó bằng tay; code thì đổi được `selected`.
- Trong series: [Menu "nhảy tới vùng" bằng Alt + /](/blogs/facebook-landmark-nav-menu), [Lưới phím mũi tên 2D, focus không cuộn trang](/blogs/facebook-focus-table-grid), [Pressable, press-out và focus-visible tự viết](/blogs/facebook-pressable).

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
- **#312 Menu chọn một và chọn nhiều** (bài này)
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




