---
title: 'Học từ Facebook #192: Khoảng ngày nửa mở, preset lưu bằng tên và "so với tháng trước" không ra khoảng rỗng'
description: 'Bộ chọn khoảng ngày trong công cụ báo cáo của Facebook có các nút "7 ngày vừa qua", "Quý này" và ô "So với kỳ trước". GeoDateRangePresets tính mọi preset từ ngày hôm nay theo múi giờ, trả khoảng nửa mở [đầu, cuối), và "7 ngày vừa qua" không gồm hôm nay. GeoDateRangeComparePresets lùi khoảng theo tháng, quý, năm. Bài này đọc các module đó, chỉ ra vì sao [30/3, 31/3) lùi một tháng thành khoảng rỗng, và viết lại kèm logic bấm lịch.'
date: '2026-12-14T08:40'
series: facebook
seriesOrder: 192
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-date-range-presets-compare.png
tags: ['facebook', 'date', 'calendar', 'analytics', 'typescript']
---

Báo cáo nào cũng có một bộ chọn ngày với vài nút sẵn: hôm nay, hôm qua, 7 ngày vừa qua, tháng này. Và một ô "so với": kỳ trước, tháng trước, năm trước. Trông như mấy phép cộng trừ ngày. Câu hỏi khó nằm ở chỗ khác. "7 ngày vừa qua" có gồm hôm nay không? Lưu báo cáo hôm nay, mở lại tuần sau thì "7 ngày vừa qua" là tuần nào? Tháng 3 có 31 ngày, tháng 2 có 28: "tháng trước" của ngày 30/3 là ngày nào?

Các module `GeoDateRangePresets`, `GeoDateRangeComparePresets` (file `128.js`) và `GeoDateRangePickerUtils` (`203.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) là bộ chọn khoảng ngày của thư viện giao diện Geo, dùng trong các công cụ báo cáo. Bài [#46](/blogs/facebook-range-calendar-a11y) nói về cách vẽ dải ngày trên lịch, [#186](/blogs/facebook-calendar-period-diff) về phép cộng tháng có kẹp cuối tháng. Bài này nói về preset và khoảng so sánh.

> [!TIP]
> **Tóm tắt**
> - Mọi khoảng là nửa mở `[start, end)`: "hôm nay" là `[hôm nay, ngày mai)`. Độ dài là `end − start`, không cần `+1`.
> - Preset được lưu bằng **tên** (`last_7_days`), không bằng ngày. Mỗi lần mở, khoảng được tính lại từ `LocalDate.today(timezoneID)`.
> - "7 ngày vừa qua" là `[hôm nay − 7, hôm nay)`: không gồm hôm nay, vì ngày chưa hết thì số liệu chưa đủ. "Tháng này" và "Quý này" thì gồm hôm nay.
> - "Kỳ trước" là khoảng cùng độ dài nằm ngay trước. "Tháng trước", "Quý trước", "Năm trước" lùi cả `start` và `end`.
> - Lùi cả hai đầu với phép cộng tháng có kẹp cho ra khoảng rỗng ở cuối tháng: `[30/3, 31/3)` thành `[28/2, 28/2)`. Bản viết lại lùi ngày cuối rồi cộng 1.
> - Bấm lịch: chưa có khoảng thì chọn một ngày; bấm trước đầu thì kéo đầu; bấm sau thì đặt cuối; bấm đúng đầu hoặc cuối thì thu về một ngày; khoảng một ngày bấm lại thì bỏ chọn.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/date-range-presets" title="Demo date-range-presets" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/date-range-presets" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/dateRangePresets.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/dateRangePresets.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm một preset, rồi đổi ô "Hôm nay là" để thấy khoảng ngày tự tính lại: preset được giữ bằng tên. Chọn "So với" để thấy khoảng so sánh viền vàng. Nút "Ca 30/3" đặt khoảng một ngày 30/3/2026 và so với tháng trước; bật "lùi thẳng hai đầu" để thấy cách của bản gốc cho khoảng rỗng. Bấm các ngày trên lịch để thử logic chọn tay.

## Facebook làm thế nào?

### Preset là một hàm của "hôm nay"

```js
// (rút gọn)
TODAY:        { value: 'today',        calculateInterval: (d) => new LocalDateInterval(d, d.addDays(1)) },
YESTERDAY:    { value: 'yesterday',    calculateInterval: (d) => new LocalDateInterval(d.subtractDays(1), d) },
LAST_7_DAYS:  { value: 'last_7_days',  calculateInterval: (d) => new LocalDateInterval(d.subtractDays(7), d) },
LAST_28_DAYS: { value: 'last_28_days', calculateInterval: (d) => new LocalDateInterval(d.subtractDays(28), d) },
THIS_MONTH:   { value: 'this_month',   calculateInterval: (d) => new LocalDateInterval(d.startOfMonth(), d.addDays(1)) },
THIS_QUARTER: { value: 'this_quarter', calculateInterval: (d) =>
                  new LocalDateInterval(d.startOfMonth().addMonths(-(d.month - 1) % 3), d.addDays(1)) },
```

Mỗi preset có một `value` (chuỗi để lưu) và một `calculateInterval` nhận ngày hôm nay. `getIntervalFromPreset` gọi `calculateInterval(LocalDate.today(timezoneID))`. Danh sách mặc định gồm hôm nay, hôm qua, 7, 14, 28 ngày, tháng này, quý này; module còn có 30 ngày, nửa năm và năm nay.

`-(d.month - 1) % 3` dựa vào việc `%` của JavaScript giữ dấu của số bị chia. Tháng 5: `-(4) % 3 = -1`, lùi một tháng về tháng 4, đầu quý 2. Tháng 4: `-3 % 3 = -0`, không lùi. Đúng trong JavaScript, nhưng mang sang ngôn ngữ có `%` luôn không âm (Python cho `-4 % 3 = 2`) thì tháng 5 sẽ lùi về tháng 3.

### Khoảng so sánh

```js
// (rút gọn)
PREVIOUS_PERIOD:  (i) => { var n = i.measure(PeriodUnit.day); return new LocalDateInterval(i.start.subtractDays(n), i.start); },
PREVIOUS_MONTH:   (i) => new LocalDateInterval(i.start.subtractMonths(1), i.end.subtractMonths(1)),
PREVIOUS_QUARTER: (i) => new LocalDateInterval(i.start.subtractMonths(3), i.end.subtractMonths(3)),
PREVIOUS_YEAR:    (i) => new LocalDateInterval(i.start.subtractYears(1), i.end.subtractYears(1)),
```

Khi người dùng bật so sánh và chọn một preset so sánh, một effect tính lại khoảng so sánh mỗi khi khoảng chính, preset hay múi giờ đổi.

### Bấm lịch

```js
// (rút gọn)
function nextInterval(interval, clicked) {
  var start = interval?.start, last = interval?.end.subtractDays(1);
  if (interval == null) start = clicked;
  else if (clicked.equals(start) || clicked.equals(last)) {
    if (start.equals(last)) return null;   // khoảng một ngày: bấm lại để bỏ chọn
    start = last = clicked;                // thu về đúng ngày vừa bấm
  } else clicked.isBefore(start) ? (start = clicked) : (last = clicked);
  return new LocalDateInterval(start ?? clicked, last?.addDays(1) ?? clicked.addDays(1));
}
```

Mọi thao tác trên lịch đặt preset thành `CUSTOM`. Khi đang so sánh với khoảng tự chọn, lịch đổi cách hiểu cú bấm: mỗi cú bấm đặt lần lượt một trong bốn đầu mút (đầu, cuối khoảng chính, đầu, cuối khoảng so sánh), quay vòng bằng `divisorSignedModulo` (phép chia lấy dư luôn dương). Hàm dựng khoảng ở chế độ đó lấy `min` và `max` của ngày vừa bấm và đầu còn lại, nên bấm ngược thứ tự vẫn ra khoảng đúng.

## Bên trong: nửa mở và tháng có độ dài khác nhau

**Vì sao nửa mở.** Với `[start, end)`: độ dài là `end − start`; hai khoảng liền nhau chia chung một mốc (`[1/3, 1/4)` và `[1/4, 1/5)`), không chồng, không hở; "kỳ trước" chỉ là `[start − n, start)`. Với khoảng đóng `[start, last]` thì cả ba điều trên cần `±1`, và hay sai ở một trong ba.

**Vì sao lùi thẳng hai đầu hỏng.** Phép lùi một tháng có kẹp: 31/3 → 28/2 (không có 31/2), 30/3 → 28/2, 29/3 → 28/2 (năm không nhuận). Ba ngày khác nhau cùng về một ngày. Khoảng `[30/3, 31/3)` (chỉ ngày 30/3) có hai đầu cùng về 28/2: `[28/2, 28/2)`, rỗng. Báo cáo so sánh với khoảng rỗng ra toàn số 0, hoặc lỗi chia cho 0.

Lùi theo ngày cuối thì khác: ngày cuối của `[30/3, 31/3)` là 30/3, lùi thành 28/2, cộng 1 thành 1/3. Kết quả `[28/2, 1/3)`, một ngày. Với khoảng cả tháng `[1/3, 1/4)`: ngày cuối 31/3 → 28/2, cộng 1 → 1/3, cho `[1/2, 1/3)`, đúng cả tháng 2. Hai cách cho cùng kết quả khi không chạm cuối tháng. Ở cuối tháng, cách lùi ngày cuối vẫn có thể làm khoảng ngắn lại (`[29/3, 31/3)` hai ngày thành `[28/2, 1/3)` một ngày) nhưng không bao giờ rỗng, và bản viết lại có thêm một lớp bảo vệ: nếu vẫn rỗng thì trả về một ngày.

**"Hôm nay" theo múi giờ nào.** 6 giờ sáng ngày 14/12 ở Hà Nội là 18 giờ ngày 13/12 ở New York. Một nhà quảng cáo ở Hà Nội xem tài khoản đặt múi giờ New York: "hôm nay" là 13/12, vì số liệu được chia theo ngày của tài khoản. Vì vậy hàm nhận `timezoneID`, không dùng giờ máy.

## Viết lại

::: spoiler `src/lib/dateRangePresets.ts`: khoảng nửa mở, preset theo tên, khoảng so sánh không rỗng, bấm lịch

```ts
/**
 * Viết lại ý tưởng của bộ chọn khoảng ngày `GeoDateRangePicker*` (facebook.com, công cụ báo cáo):
 * - khoảng ngày là nửa mở [start, end): "hôm nay" là [hôm nay, ngày mai), độ dài = end − start;
 * - preset lưu bằng TÊN và được tính lại từ "hôm nay" theo múi giờ mỗi lần mở,
 *   nên báo cáo lưu "7 ngày vừa qua" hôm sau vẫn đúng là 7 ngày vừa qua;
 * - "7 ngày vừa qua" là [hôm nay − 7, hôm nay): không gồm hôm nay (ngày chưa hết, số liệu chưa đủ);
 * - khoảng so sánh: "kỳ trước" là khoảng cùng độ dài ngay trước; "tháng/quý/năm trước" lùi cả hai đầu;
 * - bấm lịch: chưa có khoảng thì chọn một ngày; bấm ngày trước start thì kéo start,
 *   bấm sau thì đặt end; bấm đúng đầu hoặc cuối thì thu về một ngày; khoảng một ngày bấm lại thì bỏ chọn.
 * Khác bản gốc: lùi "tháng trước" theo ngày cuối (end − 1) rồi cộng 1, để [30/3, 31/3) không thành
 * khoảng rỗng [28/2, 28/2) như khi lùi thẳng cả start và end.
 */

import { add, compare, date, measure, toISO, type LocalDate } from './calendarPeriod';

export interface Interval {
  start: LocalDate;
  /** Không tính ngày end. */
  end: LocalDate;
}

export function interval(start: LocalDate, end: LocalDate): Interval {
  return { start, end };
}

export function lengthInDays(i: Interval): number {
  return measure(i.start, i.end, 'day');
}

export function isEmpty(i: Interval): boolean {
  return compare(i.start, i.end) >= 0;
}

export function lastDay(i: Interval): LocalDate {
  return add(i.end, { day: -1 });
}

export function formatInterval(i: Interval): string {
  if (isEmpty(i)) return `${toISO(i.start)} (rỗng)`;
  const n = lengthInDays(i);
  return n === 1 ? `${toISO(i.start)} (1 ngày)` : `${toISO(i.start)} → ${toISO(lastDay(i))} (${n} ngày)`;
}

/** "Hôm nay" theo một múi giờ IANA, không theo giờ máy. */
export function todayIn(timeZone: string, now: Date = new Date()): LocalDate {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ((acc[p.type] = p.value), acc), {});
  return date(+parts.year, +parts.month, +parts.day);
}

const startOfMonth = (d: LocalDate) => date(d.year, d.month, 1);
const startOfQuarter = (d: LocalDate) => date(d.year, d.month - ((d.month - 1) % 3), 1);
const tomorrow = (d: LocalDate) => add(d, { day: 1 });

export const PRESETS = {
  today: { label: 'Hôm nay', calc: (t: LocalDate) => interval(t, tomorrow(t)) },
  yesterday: { label: 'Hôm qua', calc: (t: LocalDate) => interval(add(t, { day: -1 }), t) },
  last_7_days: { label: '7 ngày vừa qua', calc: (t: LocalDate) => interval(add(t, { day: -7 }), t) },
  last_28_days: { label: '28 ngày vừa qua', calc: (t: LocalDate) => interval(add(t, { day: -28 }), t) },
  this_month: { label: 'Tháng này', calc: (t: LocalDate) => interval(startOfMonth(t), tomorrow(t)) },
  this_quarter: { label: 'Quý này', calc: (t: LocalDate) => interval(startOfQuarter(t), tomorrow(t)) },
  this_year: { label: 'Năm nay', calc: (t: LocalDate) => interval(date(t.year, 1, 1), tomorrow(t)) },
} as const;

export type PresetName = keyof typeof PRESETS;

/** Tính lại preset từ tên: gọi mỗi lần mở báo cáo, không lưu ngày cụ thể. */
export function resolvePreset(name: PresetName, today: LocalDate): Interval {
  return PRESETS[name].calc(today);
}

export type CompareName = 'previous_period' | 'previous_month' | 'previous_quarter' | 'previous_year';

export const COMPARE_LABELS: Record<CompareName, string> = {
  previous_period: 'Kỳ trước',
  previous_month: 'Tháng trước',
  previous_quarter: 'Quý trước',
  previous_year: 'Năm trước',
};

/** Lùi `months` tháng theo ngày cuối, có kẹp cuối tháng; không bao giờ ra khoảng rỗng. */
export function shiftMonths(i: Interval, months: number): Interval {
  const start = add(i.start, { month: months });
  const end = add(add(lastDay(i), { month: months }), { day: 1 });
  return compare(start, end) < 0 ? interval(start, end) : interval(start, tomorrow(start));
}

/** Cách của bản gốc: lùi thẳng cả hai đầu. Có thể ra khoảng rỗng. */
export function shiftMonthsNaive(i: Interval, months: number): Interval {
  return interval(add(i.start, { month: months }), add(i.end, { month: months }));
}

export function compareInterval(name: CompareName, i: Interval): Interval {
  switch (name) {
    case 'previous_period': {
      const n = lengthInDays(i);
      return interval(add(i.start, { day: -n }), i.start);
    }
    case 'previous_month':
      return shiftMonths(i, -1);
    case 'previous_quarter':
      return shiftMonths(i, -3);
    case 'previous_year':
      return shiftMonths(i, -12);
  }
}

/** Bấm một ngày trên lịch. Trả null nghĩa là bỏ chọn. */
export function clickDay(current: Interval | null, day: LocalDate): Interval | null {
  if (!current) return interval(day, tomorrow(day));
  const s = current.start;
  const e = lastDay(current);
  const isStart = compare(day, s) === 0;
  const isEnd = compare(day, e) === 0;
  if (isStart || isEnd) {
    if (compare(s, e) === 0) return null; // khoảng một ngày, bấm lại: bỏ chọn
    return interval(day, tomorrow(day)); // thu về đúng ngày vừa bấm
  }
  if (compare(day, s) < 0) return interval(day, current.end);
  return interval(s, tomorrow(day));
}

/** Gõ hai ô ngày theo thứ tự nào cũng được: lấy min và max. */
export function fromTwoDays(a: LocalDate, b: LocalDate): Interval {
  const [lo, hi] = compare(a, b) <= 0 ? [a, b] : [b, a];
  return interval(lo, tomorrow(hi));
}

export interface Validity {
  ok: boolean;
  message?: string;
}

export function validate(i: Interval | null, maxDays = 366): Validity {
  if (!i) return { ok: false, message: 'Chưa chọn khoảng ngày' };
  if (isEmpty(i)) return { ok: false, message: 'Khoảng ngày rỗng' };
  if (lengthInDays(i) > maxDays) return { ok: false, message: `Tối đa ${maxDays} ngày` };
  return { ok: true };
}
```

:::

## Đi qua code

- Dùng lại `LocalDate`, `add`, `compare`, `measure` từ `calendarPeriod.ts` của [#186](/blogs/facebook-calendar-period-diff). `add({ month })` đã kẹp cuối tháng.
- `todayIn(timeZone)` lấy năm, tháng, ngày qua `Intl.DateTimeFormat` với `timeZone`, không qua `new Date().getDate()` (giờ máy).
- `PRESETS` là bảng tên → `{ label, calc }`. `resolvePreset` là hàm duy nhất biến tên thành ngày; giao diện và chỗ lưu báo cáo chỉ giữ tên.
- `startOfQuarter` viết thẳng `month − (month − 1) % 3` với số dương, thay cho cách dựa vào dấu của `%`.
- `shiftMonths` lùi `start` và `lastDay`, cộng 1 vào cuối. `shiftMonthsNaive` giữ cách của bản gốc để demo so sánh.
- `compareInterval('previous_period')` dùng `lengthInDays`, tức `measure(start, end, 'day')`, đếm theo lịch nên không lệch khi qua ngày đổi giờ.
- `clickDay` là bản dịch của hàm bấm lịch: so với `start` và `lastDay`, bỏ chọn khi khoảng một ngày bị bấm lại, thu về một ngày khi bấm vào một đầu, kéo đầu khi bấm trước, đặt cuối khi bấm sau (kể cả bấm vào giữa khoảng, khoảng bị thu lại tới đó).
- `fromTwoDays` là bản của hàm dựng khoảng ở chế độ chọn từng đầu mút: lấy `min` và `max` của hai ngày. `validate` kiểm tra khoảng có, không rỗng và không quá số ngày cho phép (366 là ví dụ; giới hạn thật tuỳ báo cáo).

## Tại sao không làm cách khác?

**Lưu ngày cụ thể khi người dùng bấm preset.** Báo cáo "7 ngày vừa qua" lưu hôm nay sẽ mãi là tuần này. Người dùng muốn một khung nhìn trượt theo thời gian. Lưu tên thì cả hai đều được: preset là tên, `CUSTOM` mới lưu ngày.

**"7 ngày vừa qua" gồm hôm nay.** Hôm nay chưa hết, số liệu chưa đủ, biểu đồ có cột cuối thấp bất thường. Bản gốc chọn không gồm hôm nay cho mọi preset "N ngày vừa qua". "Tháng này" thì gồm hôm nay vì không có lựa chọn nào khác hợp lý (ngày 1 của tháng sẽ cho khoảng rỗng).

**Khoảng đóng.** Dễ đọc hơn trên giao diện ("1/3 → 31/3"), nên giao diện hiện ngày cuối là `end − 1`. Bên trong vẫn nên nửa mở.

**Dùng `Date` và mili giây.** Một ngày không phải lúc nào cũng 86 400 000 ms (đổi giờ mùa hè), và `Date` mang theo giờ. Ngày lịch không có giờ nên dùng một kiểu riêng.

## Edge case và cạm bẫy

- **Cuối tháng khi so sánh.** Như trên. Kiểm thử với 29, 30, 31/3, 31/5 (tháng 4 có 30 ngày), 29/2 năm nhuận lùi một năm.
- **"Kỳ trước" của khoảng dài.** Khoảng 90 ngày có kỳ trước 90 ngày, có thể vắt qua hai quý. Đó là đúng định nghĩa, nhưng người dùng đôi khi muốn "quý trước". Đặt tên rõ ràng trong giao diện.
- **Múi giờ của tài khoản đổi.** Preset tính lại theo múi giờ mới, khoảng `CUSTOM` thì giữ nguyên ngày. Đúng với ngày lịch: 1/3 vẫn là 1/3.
- **Bấm vào giữa khoảng.** Bản gốc đặt cuối khoảng về ngày bấm (khoảng bị thu lại), không bắt đầu khoảng mới. Có người mong đợi khác; giao diện có thể cần một cách "bắt đầu lại" rõ ràng (Esc, hay nút xoá).
- **Ngày hôm nay đổi khi trang đang mở.** Mở báo cáo lúc 23:59, qua nửa đêm thì "hôm nay" đã khác. Preset chỉ tính lại khi render lại; với trang mở lâu, tính lại khi tab được focus lại.
- **Năm nhuận khi lùi một năm.** 29/2/2028 lùi một năm thành 28/2/2027 (kẹp), cùng loại vấn đề với lùi tháng.

## Dùng trong dự án

```ts
import { compareInterval, formatInterval, resolvePreset, todayIn, type CompareName, type PresetName } from './dateRangePresets';
import { toISO } from './calendarPeriod';

interface SavedReport {
  preset: PresetName | 'custom';
  custom?: { start: string; end: string };
  compare?: CompareName;
  timeZone: string;
}

function rangesFor(r: SavedReport) {
  const today = todayIn(r.timeZone);
  const main = r.preset === 'custom' ? parseCustom(r.custom!) : resolvePreset(r.preset, today);
  const cmp = r.compare ? compareInterval(r.compare, main) : null;
  return {
    query: { since: toISO(main.start), until: toISO(main.end) }, // until không tính, khớp với API nửa mở
    label: formatInterval(main),
    compare: cmp && { since: toISO(cmp.start), until: toISO(cmp.end) },
  };
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { date, toISO } from './calendarPeriod';
import { clickDay, compareInterval, fromTwoDays, interval, isEmpty, resolvePreset, shiftMonthsNaive, todayIn, type Interval } from './dateRangePresets';

const iso = (i: Interval | null) => (i ? `${toISO(i.start)}..${toISO(i.end)}` : null);

describe('dateRangePresets', () => {
  const today = date(2026, 12, 13);

  it('preset tính từ hôm nay, nửa mở', () => {
    expect(iso(resolvePreset('last_7_days', today))).toBe('2026-12-06..2026-12-13');
    expect(iso(resolvePreset('this_quarter', today))).toBe('2026-10-01..2026-12-14');
    expect(iso(resolvePreset('this_quarter', date(2026, 5, 2)))).toBe('2026-04-01..2026-05-03');
  });

  it('kỳ trước cùng độ dài, ngay trước', () => {
    expect(iso(compareInterval('previous_period', resolvePreset('last_7_days', today)))).toBe('2026-11-29..2026-12-06');
  });

  it('tháng trước không ra khoảng rỗng ở cuối tháng', () => {
    const mar30 = interval(date(2026, 3, 30), date(2026, 3, 31));
    expect(isEmpty(shiftMonthsNaive(mar30, -1))).toBe(true);
    expect(iso(compareInterval('previous_month', mar30))).toBe('2026-02-28..2026-03-01');
    expect(iso(compareInterval('previous_month', interval(date(2026, 3, 1), date(2026, 4, 1))))).toBe('2026-02-01..2026-03-01');
  });

  it('bấm lịch', () => {
    let r = clickDay(null, date(2026, 1, 10));
    expect(iso(r)).toBe('2026-01-10..2026-01-11');
    expect(clickDay(r, date(2026, 1, 10))).toBeNull();
    r = clickDay(r, date(2026, 1, 15));
    expect(iso(r)).toBe('2026-01-10..2026-01-16');
    r = clickDay(r, date(2026, 1, 5));
    expect(iso(r)).toBe('2026-01-05..2026-01-16');
    expect(iso(clickDay(r, date(2026, 1, 15)))).toBe('2026-01-15..2026-01-16');
    expect(iso(fromTwoDays(date(2026, 2, 3), date(2026, 2, 1)))).toBe('2026-02-01..2026-02-04');
  });

  it('hôm nay theo múi giờ', () => {
    const at = new Date('2026-12-13T18:00:00Z');
    expect(toISO(todayIn('Asia/Ho_Chi_Minh', at))).toBe('2026-12-14');
    expect(toISO(todayIn('America/New_York', at))).toBe('2026-12-13');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Temporal (`Temporal.PlainDate`).** Kiểu ngày không giờ, `add({ months: -1 })` kẹp cuối tháng mặc định (`overflow: 'constrain'`), và `Temporal.Now.plainDateISO(timeZone)` cho "hôm nay" theo múi giờ. Các trình duyệt đang đưa vào dần; dùng polyfill nếu chưa có.
- **date-fns `subMonths`, `startOfQuarter`.** Làm việc trên `Date` nên mang theo giờ, và `subMonths` cũng kẹp cuối tháng, gặp cùng vấn đề khoảng rỗng nếu lùi cả hai đầu.
- **react-day-picker, MUI DateRangePicker.** Có chế độ chọn khoảng; logic bấm ngày khác nhau giữa các thư viện (đa số bấm lần ba là bắt đầu khoảng mới).
- **Graph API của Meta (`time_range: { since, until }`, `date_preset`).** API báo cáo nhận cả preset theo tên lẫn khoảng ngày, cùng ý lưu preset bằng tên. Tôi không kiểm tra lại `until` của API đó là gồm hay không gồm ngày cuối; xem tài liệu trước khi nối.
- Trong series: [#186 khoảng cách năm tháng ngày](/blogs/facebook-calendar-period-diff), [#46 lịch chọn khoảng ngày](/blogs/facebook-range-calendar-a11y), [#175 định dạng khoảng ngày](/blogs/facebook-period-date-format).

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
- **#192 Khoảng ngày có preset và so sánh** (bài này)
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




