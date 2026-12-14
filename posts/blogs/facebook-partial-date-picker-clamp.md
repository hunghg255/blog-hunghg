---
title: 'Học từ Facebook #246: Bộ chọn ngày điền dần, kẹp theo từng tầng và mốc trên của một ngày chưa đủ'
description: 'Ngày sinh, ngày bắt đầu làm việc, năm tốt nghiệp: Facebook cho bạn chọn chỉ năm, năm và tháng, hoặc đủ cả ba ô. ProgressiveDatepickerMixin kẹp giá trị vào khoảng cho phép theo từng tầng năm, tháng, ngày, và tính mốc lớn nhất mà một ngày điền dở có thể là. Bài này đọc phép kẹp (kèm một lỗi khi giới hạn dưới và trên cùng năm), cách đổi ngày điền dở thành mốc thời gian, chỗ mốc trên lúc loại trừ lúc bao gồm, và cái bẫy new Date(0, 0, 0).'
date: '2026-12-17T14:40'
series: facebook
seriesOrder: 246
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-partial-date-picker-clamp.png
tags: ['facebook', 'date', 'forms', 'react', 'validation']
---

Nhiều form trên Facebook hỏi về một mốc thời gian mà người dùng không nhớ chính xác: bạn bắt đầu làm ở công ty này năm nào, tháng nào; bạn tốt nghiệp năm nào. Ép người dùng chọn đủ ngày, tháng, năm thì họ chọn bừa. Cho phép bỏ trống tháng và ngày thì dữ liệu trung thực hơn, nhưng ứng dụng phải xử lý được một "ngày" chỉ có năm.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `ProgressiveDatepickerMixin` là phần logic dùng chung của bộ chọn ba ô năm, tháng, ngày. "Progressive" ở đây nghĩa là điền dần: ô sau chỉ có nghĩa khi ô trước đã chọn. Mixin giữ state `{year, month, day}` (0 là chưa chọn), kẹp state vào khoảng `[minTime, maxTime]` mỗi lần đổi, và cho component bên ngoài hỏi các mốc thời gian.

> [!TIP]
> **Tóm tắt**
> - Kẹp theo từng tầng: năm nhỏ hơn hoặc bằng năm min thì đặt bằng năm min, rồi mới xét tháng (có tháng và nhỏ hơn hoặc bằng tháng min thì đặt bằng tháng min), rồi ngày. Ngược lại với max. Cuối cùng ngày vượt số ngày của tháng thì kéo về ngày cuối tháng.
> - Chưa có năm thì xoá cả tháng và ngày; chưa có tháng thì xoá ngày.
> - Nhánh max nằm sau `else`, nên khi min và max cùng năm, giới hạn trên không bao giờ được áp dụng.
> - Mốc của ngày điền dở: thiếu ngày lấy mùng 1, thiếu tháng lấy tháng 1. Mốc lớn nhất có thể: chỉ năm thì là mùng 1 tháng 1 năm sau (loại trừ), có năm và tháng thì là 0 giờ ngày cuối tháng (bao gồm, thiếu gần trọn một ngày).
> - Thiếu ô nào thì "ngày không tự sửa" trả `new Date(0, 0, 0).getTime()`: năm 1899, và tính bằng mili giây trong khi nhánh còn lại tính bằng giây.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/partial-date" title="Demo bộ chọn ngày điền dần có giới hạn" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/partial-date" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/partialDate.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/partialDate.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Ba ô chọn trong demo không bị cắt theo giới hạn, để bạn chọn được giá trị nằm ngoài khoảng và thấy phép kẹp. Ở khoảng "Khác năm" (15/3/2018 tới 20/9/2024), bấm "Thử 25/11/2024": kết quả bị kéo về 20/9/2024. Bấm "Thử 31/2/2023": ngày bị kéo về 28. Chuyển sang "Cùng năm" (10/3/2024 tới 20/8/2024) rồi bấm "Thử 25/11/2024" lần nữa: giá trị giữ nguyên 25/11/2024 dù vượt giới hạn trên. "Bỏ tháng" xoá luôn ngày, "Xoá hết" về trống. Bốn ô số liệu cho thấy giá trị, đã đủ ba ô chưa, mốc trên kiểu gốc và mốc loại trừ. Khung bên dưới liệt kê các lựa chọn đúng nên có sau khi cắt theo giới hạn, và tên ô form có tiền tố.

## Facebook làm thế nào?

Phép kẹp:

```js
// ProgressiveDatepickerMixin._getValidDate (rút gọn)
_getValidDate({ year, month, day }, min = this.minDate(), max = this.maxDate()) {
  if (!year) return { year: 0, month: 0, day: 0 };
  if (year <= min.getFullYear()) {
    year = min.getFullYear();
    if (month && month <= min.getMonth() + 1) {
      month = min.getMonth() + 1;
      if (day && day < min.getDate()) day = min.getDate();
    }
  } else if (year >= max.getFullYear()) {
    year = max.getFullYear();
    if (month && month >= max.getMonth() + 1) {
      month = max.getMonth() + 1;
      if (day && day > max.getDate()) day = max.getDate();
    }
  }
  if (!month) day = 0;
  else if (day && day > DateConsts.getDaysInMonth(year, month)) day = DateConsts.getDaysInMonth(year, month);
  return { year, month, day };
}
```

Các mốc thời gian:

```js
// ProgressiveDatepickerMixin (rút gọn)
_getCurrentDate() {
  const { year, month, day } = this.state;
  return new Date(year, month ? month - 1 : 0, year && !day ? 1 : day).getTime();
},
getCurrentDateInSeconds() { return this._getCurrentDate() / 1000; },
getCurrentDateWithoutAutoCorrection() {
  const { year, month, day } = this.state;
  return year === 0 || month === 0 || day === 0 ? new Date(0, 0, 0).getTime() : this.getCurrentDateInSeconds();
},
getMaxPossibleDateInSeconds() {
  const d = { ...this.state };
  if (!d.day) d.month ? (d.month += 1) : d.year && ((d.year += 1), (d.day = 1));
  return new Date(d.year, d.month ? d.month - 1 : 0, d.day).getTime() / 1000;
},
```

Tên ô form, kiểm tra props, và kẹp lại khi giới hạn đổi:

```js
// ProgressiveDatepickerMixin (rút gọn)
_getDayName() {
  return this.props.inputDayName ?? (this.props.inputPrefix === '' ? 'day' : this.props.inputPrefix + '_day');
},
propTypes: {
  initialDay: (p) => p.initialDay && !(p.initialYear && p.initialMonth)
    ? new Error('A valid initialYear and initialMonth must be provided if initialDay is set.') : null,
  initialMonth: (p) => p.initialMonth && !p.initialYear
    ? new Error('A valid initialYear must be provided if initialMonth is set.') : null,
  minTimeUnit: oneOf(['day', 'month', 'year']),
},
UNSAFE_componentWillReceiveProps(next) {
  next.setDateTo != null
    ? this.setState(next.setDateTo)
    : this.setState(this._getValidDate(this.state, new Date(next.minTime * 1000), new Date(next.maxTime * 1000)));
},
```

## Bên trong: một ngày có ba mức chính xác

**Kẹp theo tầng thay vì so mốc.** Cách thẳng nhất là đổi `{year, month, day}` thành mốc thời gian rồi `Math.min`, `Math.max`. Nhưng với ngày điền dở, mốc đó là mốc giả (mùng 1 tháng 1), và kẹp mốc giả có thể biến "năm 2018" thành "15/3/2018", tức là tự điền thêm thông tin người dùng không chọn. Kẹp theo tầng chỉ đụng tới ô đã có giá trị: năm 2018 vẫn là năm 2018; tháng 1 năm 2018 mới bị kéo lên tháng 3.

**Ô sau phụ thuộc ô trước.** Không có năm thì tháng và ngày vô nghĩa (tháng 2 có 28 hay 29 ngày?), nên bị xoá. Không có tháng thì ngày bị xoá. Kiểm tra `propTypes` dùng cùng quy tắc cho giá trị khởi tạo.

**Mốc trên là để so khoảng.** Với một "ngày" chỉ có năm 2020, câu hỏi "ngày này có sau 1/6/2020 không" không có câu trả lời có hay không, chỉ có "có thể". Component dùng mốc dưới (`getCurrentDateInSeconds`) và mốc trên (`getMaxPossibleDateInSeconds`) để biểu diễn khoảng mà ngày điền dở có thể rơi vào. Tôi đoán chỗ dùng là kiểm tra "ngày kết thúc phải sau ngày bắt đầu" giữa hai bộ chọn, nhưng chỗ gọi không có trong đoạn code này.

**Mốc trên không nhất quán.** Chỉ có năm: tăng năm, đặt ngày 1, ra mùng 1 tháng 1 năm sau, một mốc loại trừ. Có năm và tháng: tăng tháng, giữ ngày bằng 0, và `new Date(y, m, 0)` là ngày cuối của tháng trước đó, tức 0 giờ ngày cuối tháng đang chọn, một mốc bao gồm thiếu gần trọn một ngày. Ai so `<` với mốc này sẽ loại nhầm cả ngày cuối tháng.

**`new Date(0, 0, 0)`.** Năm có giá trị 0 đến 99 bị `Date` hiểu là 1900 đến 1999, và ngày 0 là ngày cuối tháng trước, nên `new Date(0, 0, 0)` là 31/12/1899. `getCurrentDateWithoutAutoCorrection` trả giá trị này (bằng mili giây) cho ngày thiếu ô, trong khi nhánh đủ ô trả giây. Người gọi phải nhận ra một số âm rất lớn là "chưa đủ"; dễ nhầm.

## Viết lại

::: spoiler `src/lib/partialDate.ts`: kẹp theo tầng, mốc dưới, mốc trên kiểu gốc và mốc loại trừ
```ts /**
 * Bộ chọn ngày ba ô (năm, tháng, ngày) cho phép điền dần: chỉ năm, năm và tháng, hoặc đủ cả ba. Giá
 * trị 0 nghĩa là ô đó chưa chọn.
 *
 * - `clampPartialDate` giữ ngày trong [min, max] theo từng tầng: năm ≤ năm min thì kéo lên năm min,
 *   rồi mới xét tháng, rồi ngày; tương tự với max. Ngày lớn hơn số ngày của tháng thì kéo về ngày
 *   cuối tháng. Chưa có tháng thì xoá ngày; chưa có năm thì xoá cả tháng lẫn ngày.
 * - `toDate`: thiếu ngày mà có năm thì lấy mùng 1; thiếu tháng thì lấy tháng 1.
 * - `upperBound`: mốc lớn nhất mà ngày điền dở có thể là. Đây là chỗ bản gốc không nhất quán: chỉ có
 *   năm thì trả mùng 1 tháng 1 năm sau (mốc loại trừ), có năm và tháng thì trả 0 giờ ngày cuối tháng
 *   (mốc bao gồm, thiếu gần trọn một ngày). Bản viết lại giữ hành vi gốc trong `upperBoundLegacy` và
 *   đưa thêm `endExclusive` trả mốc loại trừ cho cả hai trường hợp.
 * - `fieldNames(prefix)`: tên ô form `day`/`month`/`year`, có tiền tố thì `prefix_day`...
 * - `monthOptions`/`dayOptions` (phần tôi thêm): danh sách lựa chọn bị cắt khi đang ở năm/tháng min
 *   hoặc max.
 *
 * Ý tưởng từ ProgressiveDatepickerMixin của Facebook. Đây là bản viết lại, dùng Date theo giờ địa
 * phương như bản gốc.
 */

export interface PartialDate {
  year: number;
  /** 1–12, 0 là chưa chọn. */
  month: number;
  /** 1–31, 0 là chưa chọn. */
  day: number;
}

export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

export function clampPartialDate(d: PartialDate, min: Date, max: Date): PartialDate {
  let { year, month, day } = d;
  if (!year) return { year: 0, month: 0, day: 0 };
  if (year <= min.getFullYear()) {
    year = min.getFullYear();
    if (month && month <= min.getMonth() + 1) {
      month = min.getMonth() + 1;
      if (day && day < min.getDate()) day = min.getDate();
    }
  } else if (year >= max.getFullYear()) {
    year = max.getFullYear();
    if (month && month >= max.getMonth() + 1) {
      month = max.getMonth() + 1;
      if (day && day > max.getDate()) day = max.getDate();
    }
  }
  if (!month) day = 0;
  else if (day && day > daysInMonth(year, month)) day = daysInMonth(year, month);
  return { year, month, day };
}

/**
 * Lưu ý: `new Date(0, ...)` là năm 1900, nên ngày chưa có năm không đổi được thành mốc có nghĩa.
 * Trả `null` thay vì một ngày năm 1900.
 */
export function toDate(d: PartialDate): Date | null {
  if (!d.year) return null;
  return new Date(d.year, d.month ? d.month - 1 : 0, d.day || 1);
}

/** Hành vi gốc (giây): năm → mùng 1/1 năm sau, năm + tháng → 0 giờ ngày cuối tháng. */
export function upperBoundLegacy(d: PartialDate): number | null {
  if (!d.year) return null;
  let { year, month, day } = d;
  if (!day) {
    if (month) month += 1;
    else {
      year += 1;
      day = 1;
    }
  }
  return new Date(year, month ? month - 1 : 0, day).getTime() / 1000;
}

/** Mốc loại trừ ngay sau khoảng mà ngày điền dở có thể là (giây). */
export function endExclusive(d: PartialDate): number | null {
  if (!d.year) return null;
  if (!d.month) return new Date(d.year + 1, 0, 1).getTime() / 1000;
  if (!d.day) return new Date(d.year, d.month, 1).getTime() / 1000;
  return new Date(d.year, d.month - 1, d.day + 1).getTime() / 1000;
}

/** Đã chọn đủ ba ô chưa (bản gốc trả mốc của `new Date(0, 0, 0)` khi thiếu ô). */
export const isComplete = (d: PartialDate) => d.year !== 0 && d.month !== 0 && d.day !== 0;

export function fieldNames(prefix = '', overrides: Partial<Record<'day' | 'month' | 'year', string>> = {}) {
  const name = (k: 'day' | 'month' | 'year') => overrides[k] ?? (prefix === '' ? k : prefix + '_' + k);
  return { day: name('day'), month: name('month'), year: name('year') };
}

export function yearOptions(min: Date, max: Date, descending = false) {
  const out: number[] = [];
  for (let y = min.getFullYear(); y <= max.getFullYear(); y++) out.push(y);
  return descending ? out.reverse() : out;
}

export function monthOptions(year: number, min: Date, max: Date) {
  if (!year) return [];
  const from = year === min.getFullYear() ? min.getMonth() + 1 : 1;
  const to = year === max.getFullYear() ? max.getMonth() + 1 : 12;
  const out: number[] = [];
  for (let m = from; m <= to; m++) out.push(m);
  return out;
}

export function dayOptions(year: number, month: number, min: Date, max: Date) {
  if (!year || !month) return [];
  const atMin = year === min.getFullYear() && month === min.getMonth() + 1;
  const atMax = year === max.getFullYear() && month === max.getMonth() + 1;
  const from = atMin ? min.getDate() : 1;
  const to = atMax ? max.getDate() : daysInMonth(year, month);
  const out: number[] = [];
  for (let d = from; d <= to; d++) out.push(d);
  return out;
}
```
:::

## Đi qua code

- `clampPartialDate` giữ nguyên cấu trúc `if ... else if` của bản gốc, kể cả lỗi cùng năm, để bài so được hành vi. Muốn sửa thì bỏ `else` và kiểm max sau khi đã kẹp min.
- `toDate` trả `null` khi chưa có năm, thay vì một ngày năm 1899.
- `upperBoundLegacy` là `getMaxPossibleDateInSeconds` nguyên bản. `endExclusive` là phiên bản nhất quán: luôn trả mốc loại trừ ngay sau khoảng (năm sau, tháng sau, hoặc ngày sau).
- `isComplete` thay cho phép so với `new Date(0, 0, 0)`.
- `fieldNames` giống ba hàm `_get*Name`: tên ghi đè nếu có, không thì `day` hoặc `<tiền tố>_day`.
- `yearOptions`, `monthOptions`, `dayOptions` là phần tôi thêm: danh sách lựa chọn đã cắt theo giới hạn, để bộ chọn không cho chọn giá trị ngoài khoảng ngay từ đầu. Đoạn code gốc tôi đọc có các hàm `_isMinYear`, `_isMinYearAndMonth` gợi ý component cũng làm việc này.

## Tại sao không làm cách khác?

- **Một ô `<input type="date">`.** Không biểu diễn được "chỉ năm" hay "năm và tháng". `type="month"` có tháng nhưng không có "chỉ năm", và hỗ trợ trình duyệt từng không đều.
- **Lưu chuỗi ISO rút gọn (`2020`, `2020-06`).** Hợp lý để lưu trữ (ISO 8601 cho phép độ chính xác giảm dần), nhưng giao diện vẫn cần ba ô và phép kẹp như trên.
- **Kẹp bằng mốc thời gian.** Tự điền thông tin người dùng không chọn, như đã nói ở trên.
- **Báo lỗi thay vì kẹp.** Với bộ chọn mà giá trị ngoài khoảng thường do đổi giới hạn (ví dụ ngày bắt đầu đổi làm ngày kết thúc hợp lệ thành không hợp lệ), kẹp im lặng ít gây phiền hơn. Đổi lại người dùng có thể không nhận ra giá trị đã bị đổi.

## Edge case và cạm bẫy

- **Min và max cùng năm.** Lỗi đã nói: chọn năm đó thì luôn vào nhánh min, nhánh max bị bỏ qua. 25/11/2024 lọt qua giới hạn 20/8/2024. Chỉ xảy ra khi khoảng nằm gọn trong một năm, nên dễ không ai thấy.
- **Kẹp tháng không kéo ngày.** Ở năm min, tháng nhỏ hơn tháng min bị kéo lên tháng min, nhưng ngày chỉ bị kéo khi nhỏ hơn ngày min. Ngày 31 kéo lên tháng có 30 ngày thì nhờ bước cuối mới về 30.
- **Giờ địa phương.** `minTime`, `maxTime` là giây UTC, nhưng `getFullYear`, `getMonth`, `getDate` đọc theo giờ máy. Một giới hạn lúc 23:30 UTC ngày 31/12 là ngày 1/1 năm sau ở Việt Nam.
- **`parseInt` của ô trống.** Ô chọn "--" có giá trị `"0"` thì ổn; nếu là chuỗi rỗng, `parseInt('')` là `NaN`, và `NaN` là falsy nên được coi như chưa chọn ở hầu hết các phép kiểm, nhưng vẫn nằm trong state.
- **`setDateTo` đi tắt.** Khi prop này có giá trị, state lấy thẳng nó, không qua phép kẹp.

## Dùng trong dự án

```tsx
function WorkStartPicker({ min, max, onChange }: { min: Date; max: Date; onChange: (v: PartialDate) => void }) {
  const [v, setV] = useState<PartialDate>({ year: 0, month: 0, day: 0 });
  const names = fieldNames('work_start');
  const set = (patch: Partial<PartialDate>) => {
    const next = clampPartialDate({ ...v, ...patch }, min, max);
    setV(next);
    onChange(next);
  };
  useEffect(() => setV((cur) => clampPartialDate(cur, min, max)), [min, max]);
  return (
    <>
      <select name={names.year} value={v.year} onChange={(e) => set({ year: +e.target.value })}>
        <option value={0}>Năm</option>
        {yearOptions(min, max, true).map((y) => <option key={y}>{y}</option>)}
      </select>
      <select name={names.month} value={v.month} disabled={!v.year} onChange={(e) => set({ month: +e.target.value })}>
        <option value={0}>Tháng</option>
        {monthOptions(v.year, min, max).map((m) => <option key={m}>{m}</option>)}
      </select>
    </>
  );
}

// "Ngày kết thúc phải sau ngày bắt đầu" với hai ngày điền dở: so mốc loại trừ của ngày bắt đầu.
const surelyAfter = (start: PartialDate, end: PartialDate) => toDate(end)!.getTime() / 1000 >= endExclusive(start)!;
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { clampPartialDate, endExclusive, fieldNames, toDate, upperBoundLegacy } from './partialDate';

const min = new Date(2018, 2, 15), max = new Date(2024, 8, 20);

describe('partialDate', () => {
  it('kẹp theo tầng', () => {
    expect(clampPartialDate({ year: 2010, month: 0, day: 0 }, min, max)).toEqual({ year: 2018, month: 0, day: 0 });
    expect(clampPartialDate({ year: 2018, month: 1, day: 5 }, min, max)).toEqual({ year: 2018, month: 3, day: 15 });
    expect(clampPartialDate({ year: 2030, month: 11, day: 25 }, min, max)).toEqual({ year: 2024, month: 9, day: 20 });
    expect(clampPartialDate({ year: 2023, month: 2, day: 31 }, min, max)).toEqual({ year: 2023, month: 2, day: 28 });
    expect(clampPartialDate({ year: 2023, month: 0, day: 9 }, min, max)).toEqual({ year: 2023, month: 0, day: 0 });
  });
  it('lỗi gốc: min và max cùng năm thì bỏ qua max', () => {
    const r = clampPartialDate({ year: 2024, month: 11, day: 25 }, new Date(2024, 2, 10), new Date(2024, 7, 20));
    expect(r).toEqual({ year: 2024, month: 11, day: 25 });
  });
  it('mốc trên kiểu gốc và mốc loại trừ', () => {
    const sec = (y: number, m: number, d: number) => new Date(y, m, d).getTime() / 1000;
    expect(upperBoundLegacy({ year: 2023, month: 0, day: 0 })).toBe(sec(2024, 0, 1));
    expect(upperBoundLegacy({ year: 2023, month: 2, day: 0 })).toBe(sec(2023, 1, 28));
    expect(endExclusive({ year: 2023, month: 2, day: 0 })).toBe(sec(2023, 2, 1));
    expect(endExclusive({ year: 2023, month: 2, day: 5 })).toBe(sec(2023, 1, 6));
  });
  it('không có năm thì không có ngày', () => {
    expect(toDate({ year: 0, month: 5, day: 1 })).toBeNull();
    expect(toDate({ year: 2020, month: 0, day: 0 })?.getMonth()).toBe(0);
  });
  it('tên ô form', () => {
    expect(fieldNames()).toEqual({ day: 'day', month: 'month', year: 'year' });
    expect(fieldNames('dob', { year: 'birth_year' })).toEqual({ day: 'dob_day', month: 'dob_month', year: 'birth_year' });
  });
});
```
:::

## So với thư viện và chuẩn web

- **ISO 8601 độ chính xác giảm dần** (`2020`, `2020-06`, `2020-06-15`) và kiểu `date` của schema.org cho phép lưu ngày điền dở; Wikidata còn lưu kèm trường "độ chính xác".
- **`Temporal.PlainYearMonth`** (đề xuất Temporal) biểu diễn đúng "năm và tháng", không giả vờ có ngày; chưa có kiểu "chỉ năm".
- **date-fns `clamp`** kẹp mốc thời gian, tức là cách "so mốc" bài này tránh với ngày điền dở.
- **`<input type="month">`** cho năm và tháng, không có phiên bản "chỉ năm".
- Trong series: [#186 bao nhiêu tháng giữa hai ngày](/blogs/facebook-calendar-period-diff), [#192 khoảng ngày nửa mở](/blogs/facebook-date-range-presets-compare), [#175 định dạng ngày theo khoảng](/blogs/facebook-period-date-format).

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
- **#246 Bộ chọn ngày điền dần và phép kẹp theo tầng** (bài này)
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




