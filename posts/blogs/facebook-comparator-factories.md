---
title: 'Học từ Facebook #283: Mười bốn hàm sắp xếp viết sẵn, hàm so sánh trả 1 cho hai giá trị null, và ghép comparator từ vài mảnh nhỏ'
description: 'ObjectSort của Facebook là một bộ hàm tạo comparator cho bảng: chuỗi tăng, chuỗi giảm, chuỗi có null, số, ngày, đọc từ innerHTML hay props.children. Bài này đọc bộ hàm đó, ba chỗ lệch (hai null so ra 1 nên phá quy tắc của sort, số thiếu bị coi là 0, đảo chiều bằng đổi dấu kéo null lên đầu), cách ghép comparator từ byKey, nullsLast, reverse, thenBy, và một hàm kiểm ba quy tắc mà Array.prototype.sort cần.'
date: '2026-12-23T17:50'
series: facebook
seriesOrder: 283
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-comparator-factories.png
tags: ['facebook', 'sorting', 'comparator', 'intl', 'javascript']
---

Bảng là thứ có mặt ở khắp các công cụ quản trị của Facebook: danh sách chiến dịch quảng cáo, danh sách thành viên nhóm, bảng báo cáo. Bấm tiêu đề cột là sắp xếp. Mỗi cột cần một hàm so sánh cho `Array.prototype.sort`, và các cột thì giống nhau: chuỗi, số, ngày, có khi có ô trống.

`ObjectSort` gom những hàm đó vào một chỗ: mười bốn hàm tạo comparator, mỗi hàm nhận tên trường và trả về `(a, b) => số`. Cách làm đơn giản và đọc dễ. Nhưng vì mỗi biến thể được viết riêng, vài quy tắc mà `sort` cần bị bỏ sót ở đúng những chỗ ít ai thử: ô trống và số thiếu.

> [!TIP]
> **Tóm tắt**
> - Mười bốn hàm: chuỗi (tăng, giảm, có null), số (tăng, giảm), ngày (tăng, giảm), và các biến thể đọc giá trị từ `innerHTML` của phần tử hoặc `props.children` của phần tử React.
> - Chuỗi so bằng `a.toLowerCase().localeCompare(b.toLowerCase())`; số bằng `(a || 0) - (b || 0)`; ngày qua `Date.parse` và `invariant` nếu ra `NaN`.
> - Chỗ lệch 1: hàm chuỗi có null trả `1` khi bên trái null, kể cả khi bên phải cũng null. `cmp(null, null)` là `1`, phá quy tắc "so với chính nó ra 0" và "đổi chỗ thì đổi dấu".
> - Chỗ lệch 2: `(a || 0)` gộp `undefined`, `null`, `NaN` và `0` làm một.
> - Chỗ lệch 3: bản "giảm dần" là bản "tăng dần" đổi dấu. Với cột có null, đổi dấu kéo null lên đầu.
> - Bản viết lại ghép comparator từ `byKey`, `nullsLast`, `reverse`, `thenBy`, dùng một `Intl.Collator` có `numeric: true`, và có `checkComparator` để kiểm.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/comparator-factories" title="Demo ghép hàm so sánh" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/comparator-factories" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/comparators.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/comparators.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là bảng bảy chiến dịch: hai dòng chưa đặt tên, một dòng chưa có số chi tiêu, một dòng chi tiêu `NaN`. Ở bản sửa, "Theo tên" xếp "Chiến dịch 1, chiến dịch 2, Chiến dịch 10" (so số trong chữ theo giá trị) và hai dòng chưa đặt tên luôn ở cuối, kể cả khi bấm "Đang tăng dần" để chuyển sang giảm dần. "Theo chi tiêu" để dòng thiếu số và dòng `NaN` ở cuối; hai dòng cùng 300đ thì xếp tiếp theo tên. Bấm "Bật lỗi gốc": theo tên, "Chiến dịch 10" đứng trước "chiến dịch 2", giảm dần thì hai dòng chưa đặt tên nhảy lên đầu, và ô "Vi phạm quy tắc so sánh" báo 3 (hai lần so null với chính nó, một cặp null đổi chỗ không đổi dấu). Theo chi tiêu, dòng thiếu số và dòng `NaN` đứng lẫn với dòng 0đ.

## Facebook làm thế nào?

Mười bốn hàm có cùng dáng. Rút gọn vài hàm tiêu biểu, đặt lại tên:

```js
// ObjectSort (rút gọn, tên đặt lại)
export function stringSort(field) {
  return (a, b) => {
    const x = a[field], y = b[field];
    invariant(typeof x === 'string' && typeof y === 'string', '...');
    return x.toLowerCase().localeCompare(y.toLowerCase());
  };
}
export function nullableStringSort(field) {
  return (a, b) => {
    const x = a[field], y = b[field];
    if (x == null) return 1;
    return y == null ? -1 : x.toLowerCase().localeCompare(y.toLowerCase());
  };
}
export function reverseStringSort(field) {
  return (a, b) => -stringSort(field)(a, b);      // viết lại thân hàm, cùng ý
}
export function numericSort(field) {
  return (a, b) => (a[field] || 0) - (b[field] || 0);
}
export function dateSort(field) {
  return (a, b) => {
    const x = Date.parse(a[field]), y = Date.parse(b[field]);
    invariant(!isNaN(x) && !isNaN(y), '...');
    return x === y ? 0 : x < y ? -1 : 1;
  };
}
export function cellInnerNumericSort(field) {
  return (a, b) => (+a[field].innerHTML || 0) - (+b[field].innerHTML || 0);
}
export function linkInnerStringSort(field) {
  return (a, b) => a[field].props.children.toLowerCase().localeCompare(b[field].props.children.toLowerCase());
}
```

Các hàm "giảm dần" trong bản gốc lặp lại thân hàm tăng dần và đổi dấu kết quả (`-x.localeCompare(y)`, `-((a||0) - (b||0))`); hàm ngày giảm dần đảo `-1` và `1`. Không có bản giảm dần cho chuỗi có null.

## Bên trong: ba quy tắc mà sort cần

`Array.prototype.sort(cmp)` chỉ cho kết quả xác định khi `cmp` là một "comparator nhất quán". Đặc tả ECMAScript liệt kê các điều kiện; ba điều thực tế nhất là:

1. **So với chính nó ra 0:** `cmp(a, a) === 0`.
2. **Đổi chỗ thì đổi dấu:** `cmp(a, b)` và `cmp(b, a)` trái dấu (hoặc cùng là 0).
3. **Bắc cầu:** `a < b` và `b < c` thì `a < c`.

Khi vi phạm, đặc tả nói thứ tự kết quả do engine tự định ("implementation-defined"). Thực tế là cùng một mảng có thể ra thứ tự khác nhau giữa các trình duyệt, hoặc khi mảng dài hơn một ngưỡng mà engine đổi thuật toán.

`nullableStringSort` vi phạm hai điều đầu với cặp (null, null): cả `cmp(null, null)` lẫn hai chiều của hai ô trống đều ra `1`. Với bảng có nhiều ô trống, thứ tự giữa chúng không xác định. Thường không ai thấy vì các ô trống trông giống nhau, nhưng nếu dòng có dữ liệu khác ở cột khác, thứ tự các dòng nhảy giữa các lần sắp.

`(a || 0)` không phá quy tắc nào, nhưng đổi nghĩa: dòng chưa có số, dòng `NaN` (ví dụ `+'1,234'` khi đọc `innerHTML` có dấu phẩy) và dòng có số 0 thật được coi là bằng nhau. Bảng chi tiêu xếp "chưa có dữ liệu" lẫn với "chi 0đ".

Đảo chiều bằng đổi dấu là đúng cho mọi comparator nhất quán, nhưng nó đảo luôn vị trí của ô trống. Người dùng bấm giảm dần để xem chiến dịch tên Z trước, và thấy một loạt dòng chưa đặt tên ở đầu.

Còn `toLowerCase().localeCompare()` so chữ số từng ký tự, nên "Chiến dịch 10" < "Chiến dịch 2". Và mỗi lần so tạo hai chuỗi mới, nhân với khoảng n log n lần so.

## Viết lại

::: spoiler `src/lib/comparators.ts`: ghép comparator từ mảnh nhỏ, kiểm ba quy tắc của sort
```ts /**
 * Ghép hàm so sánh cho `Array.prototype.sort` từ vài mảnh nhỏ, thay cho một đống hàm viết sẵn kiểu
 * "chuỗi tăng", "chuỗi giảm", "số tăng", "số giảm", "chuỗi có null"...
 *
 * - `byKey(get, cmp)`: so sánh theo một trường.
 * - `textCompare` dùng một `Intl.Collator` tạo một lần (không phân biệt hoa thường, so số trong chữ theo giá trị).
 * - `numberCompare`: `NaN` xếp sau mọi số. `dateCompare`: ngày không đọc được xếp sau.
 * - `nullsLast(cmp, dir)`: `null`, `undefined` và số `NaN` luôn ở cuối, kể cả khi đảo chiều; hai giá trị rỗng bằng
 *   nhau.
 * - `reverse(cmp)`: đảo chiều, trả `0` (không phải `-0`) khi bằng.
 * - `thenBy(...cmps)`: hoà thì so tiếp bằng hàm sau.
 * - `checkComparator(cmp, items)`: kiểm ba điều mà `sort` cần: `cmp(a, a) = 0`, đổi chỗ thì đổi dấu, và bắc cầu.
 *
 * Các hàm `legacy*` tái hiện hành vi của bản gốc: so chuỗi bằng `toLowerCase().localeCompare`, chuỗi có null trả
 * `1` cả khi hai bên đều null, số thiếu bị coi là `0` (`a || 0`), đảo chiều bằng cách đổi dấu.
 *
 * Ý tưởng từ ObjectSort của Facebook. Đây là bản viết lại.
 */

export type Compare<T> = (a: T, b: T) => number;

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export const textCompare: Compare<string> = (a, b) => collator.compare(a, b);

export const numberCompare: Compare<number> = (a, b) => {
  const na = Number.isNaN(a);
  const nb = Number.isNaN(b);
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  return a === b ? 0 : a < b ? -1 : 1;
};

export function parseDate(v: string | number | Date | null | undefined): number {
  if (v == null) return NaN;
  if (v instanceof Date) return v.getTime();
  return typeof v === 'number' ? v : Date.parse(v);
}

export const dateCompare: Compare<string | number | Date> = (a, b) => numberCompare(parseDate(a), parseDate(b));

export function byKey<T, V>(get: (item: T) => V, cmp: Compare<V>): Compare<T> {
  return (a, b) => cmp(get(a), get(b));
}

export function reverse<T>(cmp: Compare<T>): Compare<T> {
  return (a, b) => {
    const r = cmp(b, a);
    return r === 0 ? 0 : r;
  };
}

const isEmpty = (v: unknown) => v == null || (typeof v === 'number' && Number.isNaN(v));

/** Giá trị rỗng luôn ở cuối. `dir = 'desc'` đảo phần còn lại mà không kéo giá trị rỗng lên đầu. */
export function nullsLast<V>(cmp: Compare<V>, dir: 'asc' | 'desc' = 'asc'): Compare<V | null | undefined> {
  const inner = dir === 'desc' ? reverse(cmp) : cmp;
  return (a, b) => {
    const ea = isEmpty(a);
    const eb = isEmpty(b);
    if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
    return inner(a as V, b as V);
  };
}

export function thenBy<T>(...cmps: Compare<T>[]): Compare<T> {
  return (a, b) => {
    for (const cmp of cmps) {
      const r = cmp(a, b);
      if (r !== 0) return r;
    }
    return 0;
  };
}

// ---- Hành vi bản gốc ----

export function legacyString<T>(get: (item: T) => string): Compare<T> {
  return (a, b) => get(a).toLowerCase().localeCompare(get(b).toLowerCase());
}

export function legacyNullableString<T>(get: (item: T) => string | null | undefined): Compare<T> {
  return (a, b) => {
    const x = get(a);
    const y = get(b);
    if (x == null) return 1;
    return y == null ? -1 : x.toLowerCase().localeCompare(y.toLowerCase());
  };
}

export function legacyNumeric<T>(get: (item: T) => number | null | undefined): Compare<T> {
  return (a, b) => (get(a) || 0) - (get(b) || 0);
}

export function legacyReverse<T>(cmp: Compare<T>): Compare<T> {
  return (a, b) => -cmp(a, b);
}

// ---- Kiểm hàm so sánh ----

export interface ComparatorIssue {
  rule: 'reflexive' | 'antisymmetric' | 'transitive';
  detail: string;
}

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

export function checkComparator<T>(
  cmp: Compare<T>,
  items: readonly T[],
  label: (item: T) => string = (x) => String(x),
  limit = 5,
): ComparatorIssue[] {
  const issues: ComparatorIssue[] = [];
  const push = (i: ComparatorIssue) => {
    if (issues.length < limit) issues.push(i);
  };
  for (const a of items) {
    const r = cmp(a, a);
    if (r !== 0 && !Number.isNaN(r)) push({ rule: 'reflexive', detail: `so ${label(a)} với chính nó ra ${r}` });
    else if (Number.isNaN(r)) push({ rule: 'reflexive', detail: `so ${label(a)} với chính nó ra NaN` });
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const ab = sign(cmp(items[i], items[j]));
      const ba = sign(cmp(items[j], items[i]));
      if (ab !== -ba) {
        push({ rule: 'antisymmetric', detail: `${label(items[i])} và ${label(items[j])}: hai chiều đều ra ${ab}` });
      }
    }
  }
  for (const a of items) {
    for (const b of items) {
      for (const c of items) {
        if (sign(cmp(a, b)) < 0 && sign(cmp(b, c)) < 0 && sign(cmp(a, c)) >= 0) {
          push({ rule: 'transitive', detail: `${label(a)} < ${label(b)} < ${label(c)} nhưng ${label(a)} không < ${label(c)}` });
        }
      }
    }
  }
  return issues;
}
```
:::

## Đi qua code

- `textCompare` dùng một `Intl.Collator` tạo một lần với `sensitivity: 'base'` (bỏ qua hoa thường và dấu khi so bằng nhau) và `numeric: true` (so số trong chữ theo giá trị). Tạo collator một lần thay vì gọi `localeCompare` mỗi lần so: `localeCompare` có thể phải dựng lại dữ liệu ngôn ngữ ở mỗi lần gọi.
- `numberCompare` xếp `NaN` sau mọi số và coi hai `NaN` là bằng, nên vẫn nhất quán. `dateCompare` đổi ngày ra số rồi dùng `numberCompare`, nên ngày không đọc được đi cuối thay vì làm `invariant` ném lỗi giữa lúc sắp.
- `nullsLast(cmp, dir)` coi `null`, `undefined` và `NaN` là rỗng. Hai giá trị rỗng bằng nhau (quy tắc 1, 2). Hướng `desc` chỉ đảo phần không rỗng, nên ô trống ở cuối cả hai chiều.
- `reverse` đổi chỗ hai đối số thay vì đổi dấu kết quả, và trả `0` thay cho `-0`.
- `thenBy` cho tiêu chí phụ khi hoà; demo dùng tên làm tiêu chí phụ cho chi tiêu, nên hai dòng 300đ có thứ tự cố định.
- `checkComparator` thử cả ba quy tắc trên một mảng mẫu (O(n³) cho bắc cầu, chỉ dùng trong test và demo).
- Các hàm `legacy*` tái hiện ba hành vi của bản gốc để so sánh.

## Tại sao không làm cách khác?

- **Giữ mười bốn hàm viết sẵn.** Mỗi biến thể mới (giảm dần cho chuỗi có null, sắp theo hai cột) lại thêm một hàm và thêm một chỗ có thể sai. Ghép từ mảnh nhỏ thì mỗi quy tắc chỉ viết một lần.
- **Sắp theo giá trị đọc từ DOM.** Bản gốc có hàm đọc `innerHTML` và `props.children`, tức sắp theo thứ đã hiển thị. Giá trị hiển thị đã được định dạng ("1,2 triệu", "3 ngày trước") và không so được. Sắp theo dữ liệu gốc, rồi mới định dạng.
- **Thư viện bảng (TanStack Table).** Có sẵn `sortingFn` cho chữ, số, ngày và xử lý giá trị rỗng. Nếu đã dùng thư viện bảng thì nên dùng; các mảnh ở đây hữu ích khi tự sắp mảng.

## Edge case và cạm bẫy

- **`sort` không ổn định ở engine cũ.** Từ ES2019, `Array.prototype.sort` phải ổn định; trình duyệt cũ hơn không đảm bảo. `thenBy` với một khoá cuối duy nhất (id) cho thứ tự cố định dù engine nào.
- **Collator và ngôn ngữ.** `new Intl.Collator(undefined, …)` dùng ngôn ngữ của trình duyệt. Thứ tự chữ có dấu (á, à, â) khác nhau giữa các locale; truyền `'vi'` nếu bảng cần thứ tự tiếng Việt cố định.
- **`sensitivity: 'base'` coi "a" và "á" là bằng.** Khi đó tiêu chí phụ quyết định thứ tự; nếu cần phân biệt, dùng `'accent'`.
- **Ngày dạng chuỗi.** `Date.parse` với chuỗi không theo ISO 8601 cho kết quả tuỳ engine. Lưu ngày dạng ISO hoặc số mili giây.
- **Sắp mảng lớn.** Nếu khoá tốn công tính (parse ngày, chuẩn hoá chuỗi), tính trước một lần cho mỗi phần tử rồi sắp theo khoá đã tính (cách "decorate-sort-undecorate").

## Dùng trong dự án

```ts
import { byKey, dateCompare, nullsLast, numberCompare, textCompare, thenBy } from './lib/comparators';

type Campaign = { id: string; name: string | null; spend?: number; start?: string };

const columns = {
  name: (dir: 'asc' | 'desc') => byKey((c: Campaign) => c.name, nullsLast(textCompare, dir)),
  spend: (dir: 'asc' | 'desc') => byKey((c: Campaign) => c.spend, nullsLast(numberCompare, dir)),
  start: (dir: 'asc' | 'desc') => byKey((c: Campaign) => c.start, nullsLast(dateCompare, dir)),
};

function sortCampaigns(rows: Campaign[], col: keyof typeof columns, dir: 'asc' | 'desc') {
  return [...rows].sort(thenBy(columns[col](dir), byKey((c) => c.id, textCompare)));
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import {
  byKey,
  checkComparator,
  dateCompare,
  legacyNullableString,
  legacyNumeric,
  legacyReverse,
  nullsLast,
  numberCompare,
  reverse,
  textCompare,
  thenBy,
} from './comparators';

describe('comparators', () => {
  it('textCompare so số trong chữ và bỏ qua hoa thường', () => {
    expect(['item10', 'Item2', 'item1'].sort(textCompare)).toEqual(['item1', 'Item2', 'item10']);
    expect(textCompare('ABC', 'abc')).toBe(0);
  });

  it('nullsLast giữ rỗng ở cuối cả hai chiều', () => {
    const xs = ['b', null, 'a', undefined, 'c'];
    expect([...xs].sort(nullsLast(textCompare))).toEqual(['a', 'b', 'c', null, undefined]);
    expect([...xs].sort(nullsLast(textCompare, 'desc')).slice(0, 3)).toEqual(['c', 'b', 'a']);
  });

  it('bản gốc: hai null so ra 1, đảo chiều kéo null lên đầu', () => {
    type R = { n: string | null };
    const cmp = legacyNullableString<R>((r) => r.n);
    expect(cmp({ n: null }, { n: null })).toBe(1);
    const rows: R[] = [{ n: 'b' }, { n: null }, { n: 'a' }];
    expect(checkComparator(cmp, [...rows, { n: null }], (r) => String(r.n)).length).toBeGreaterThan(0);
    expect([...rows].sort(legacyReverse(cmp))[0].n).toBeNull();
  });

  it('bản gốc coi thiếu số và NaN bằng 0; bản sửa để chúng ở cuối', () => {
    type R = { v?: number };
    const rows: R[] = [{ v: 5 }, {}, { v: 0 }, { v: Number.NaN }];
    expect(legacyNumeric<R>((r) => r.v)({}, { v: 0 })).toBe(0);
    const sorted = [...rows].sort(byKey((r: R) => r.v, nullsLast(numberCompare)));
    expect(sorted.slice(0, 2).map((r) => r.v)).toEqual([0, 5]);
  });

  it('reverse trả 0 khi bằng, dateCompare để ngày hỏng ở cuối', () => {
    expect(Object.is(reverse(numberCompare)(3, 3), 0)).toBe(true);
    expect(['2026-12-02', 'không phải ngày', '2026-01-05'].sort(dateCompare)).toEqual(['2026-01-05', '2026-12-02', 'không phải ngày']);
  });

  it('thenBy phá hoà, comparator ghép qua cả ba quy tắc', () => {
    type R = { name: string | null; spend?: number };
    const rows: R[] = [{ name: 'b', spend: 3 }, { name: null }, { name: 'a', spend: 3 }, { name: null, spend: 1 }];
    const cmp = thenBy(
      byKey((r: R) => r.spend, nullsLast(numberCompare, 'desc')),
      byKey((r: R) => r.name, nullsLast(textCompare)),
    );
    expect([...rows].sort(cmp).map((r) => r.name)).toEqual(['a', 'b', null, null]);
    expect(checkComparator(cmp, rows)).toHaveLength(0);
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Intl.Collator`** với `numeric: true` là cách chuẩn cho "sắp tự nhiên" (natural sort); `localeCompare(b, locale, options)` nhận cùng tuỳ chọn nhưng không tái dùng được đối tượng.
- **`Array.prototype.toSorted`** (ES2023) trả mảng mới, thay cho `[...rows].sort(…)`.
- **Lodash `orderBy(rows, ['spend', 'name'], ['desc', 'asc'])`** ghép nhiều cột và chiều; nó không có chế độ "null luôn cuối" riêng cho chiều giảm.
- **TanStack Table** có `sortUndefined: 'last'` cho cột, cùng ý tưởng với `nullsLast`.
- Trong series: [sắp xếp tự nhiên](/blogs/facebook-natural-sort), [#264 merge sâu với chiến lược](/blogs/facebook-merge-deep-strategies), [#271 khoá cache từ props](/blogs/facebook-props-stringifier-key).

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
- **#283 Ghép hàm so sánh** (bài này)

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




