---
title: 'Học từ Facebook #186: "Bao nhiêu tháng" giữa hai ngày, cộng tháng kẹp cuối tháng và tách năm tháng ngày theo kiểu tham lam'
description: 'Thư viện ngày giờ nội bộ của Facebook có LocalDate (năm, tháng, ngày, không giờ, không múi giờ) và LocalDateInterval. Cộng một tháng vào 31/1 ra 28/2 nhờ một mẹo: để Date tự tràn sang tháng sau, thấy tháng lệch thì đặt ngày 0. Đếm số tháng giữa hai ngày bằng cách ước lượng rồi lùi tối đa hai bước. Đếm ngày bằng hiệu hai mốc nửa đêm UTC. Tách thành "x năm y tháng z ngày" bằng cách đo đơn vị lớn nhất rồi đệ quy trên phần còn lại. Bài này đọc hai module đó và viết lại.'
date: '2026-12-14T07:40'
series: facebook
seriesOrder: 186
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-calendar-period-diff.png
tags: ['facebook', 'date', 'time', 'algorithms', 'javascript']
---

"Bạn đã là thành viên được 3 năm 2 tháng." "Gói dùng thử còn 1 tháng 5 ngày." "Bé được 14 tháng tuổi." Mỗi câu như vậy cần trả lời một câu hỏi tưởng đơn giản: giữa hai ngày có bao nhiêu năm, bao nhiêu tháng, bao nhiêu ngày. Trừ hai `Date` ra mili giây rồi chia cho 30 ngày là sai từ đầu. Trừ số tháng cho nhau cũng sai: từ 31/1 tới 28/2 là một tháng hay chưa?

Facebook có một thư viện ngày giờ riêng với `LocalDate` (`32.js`) và `LocalDateInterval` (`233.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)). Phần thú vị nằm ở ba hàm nhỏ: cộng tháng có kẹp về cuối tháng, đếm số tháng nguyên giữa hai ngày, và tách một khoảng thành năm, tháng, ngày. Bài [#46](/blogs/facebook-range-calendar-a11y) đã nói về `LocalDate` như một kiểu dữ liệu cho lịch chọn ngày; bài này đi vào phép tính.

> [!TIP]
> **Tóm tắt**
> - `LocalDate` là `{year, month (1–12), day}`, mọi phép tính đi qua một `Date` ở UTC nên không bao giờ dính giờ mùa hè.
> - Cộng tháng: đặt tháng mới với ngày cũ, để `Date` tự tràn (31/2 thành 3/3). Nếu tháng kết quả khác tháng mong muốn (so theo mod 12) thì đặt `day = 0`, tức ngày cuối của tháng trước đó: 28/2.
> - Đếm tháng giữa `start` và `end`: ước lượng `n = (năm₂ − năm₁) × 12 + (tháng₂ − tháng₁)`, rồi lùi `n` tối đa 2 bước tới khi `start + n tháng ≤ end`.
> - Đếm năm: `n = năm₂ − năm₁`, trừ 1 nếu `start + n năm > end`. Đếm ngày: `round((end − start) / 86400)` trên mốc UTC. Tuần = `floor(ngày / 7)`.
> - Tách: đo đơn vị đầu tiên, cộng vào `start`, đệ quy với các đơn vị còn lại. Mặc định `[năm, tháng, ngày]`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/calendar-period" title="Demo calendar-period" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/calendar-period" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/calendarPeriod.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/calendarPeriod.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn hai ngày hoặc bấm một trong các ví dụ có sẵn. Ô "Số tháng (trừ thẳng)" hiện màu cảnh báo khi phép trừ tháng đơn giản cho kết quả khác số tháng đúng, như 31/1 tới 27/2. Bảng bên dưới so sánh cộng tháng có kẹp với cách để `Date` tự tràn: 31/1 + 1 tháng, `Date` cho 3/3 (hoặc 2/3 năm nhuận), còn bản kẹp cho 28/2. Bật "tách cả tuần" để thấy cùng một khoảng được tách thành tuần và ngày.

## Facebook làm thế nào?

### Mọi phép tính đi qua UTC

`LocalDate` có một hàm riêng để "đặt các trường" bằng `Date` ở UTC:

```js
// (rút gọn)
with(fields) {
  var d = this.toUTCDate();
  d.setUTCFullYear(
    fields.year  != null ? fields.year      : d.getUTCFullYear(),
    fields.month != null ? fields.month - 1 : d.getUTCMonth(),
    fields.day   != null ? fields.day       : d.getUTCDate());
  return LocalDate.fromUTCDate(d);
}
```

`setUTCFullYear(y, m, d)` nhận giá trị ngoài khoảng và tự chuẩn hoá: tháng 13 thành tháng 1 năm sau, ngày 0 thành ngày cuối tháng trước, ngày 31 của tháng 2 thành mùng 2 hoặc 3 tháng 3. Vì là UTC, không có ngày nào dài 23 hay 25 tiếng.

### Cộng tháng có kẹp

```js
// (rút gọn)
add(period) {
  var r = this;
  if (period.month || period.year) {
    var target = r.month + (period.month || 0) + (period.year || 0) * 12;
    r = r.with({ month: target });
    if (divide(r.month, 12)[1] !== divide(target, 12)[1])   // [thương, dư], chia lấy phần nguyên dưới
      r = r.with({ day: 0 });
  }
  period.week && (r = r.with({ day: r.getDayOfMonth() + 7 * period.week }));
  period.day  && (r = r.with({ day: r.day + period.day }));
  return r;
}
```

Đi từng bước với 31/1/2025 + 1 tháng: `target = 2`, đặt tháng 2 ngày 31, `Date` tràn thành 3/3. Tháng kết quả là 3, `3 mod 12 ≠ 2 mod 12`, nên đặt `day = 0` của tháng 3, tức 28/2. Không cần bảng số ngày mỗi tháng, không cần hàm kiểm năm nhuận: `Date` biết cả hai.

So sánh bằng mod 12 thay vì so trực tiếp vì `target` có thể là 14 (tháng 2 năm sau) trong khi `r.month` là 2.

Thứ tự cũng có chủ ý: năm và tháng trước, tuần và ngày sau. 31/1 + (1 tháng, 1 ngày) là 28/2 + 1 = 1/3, khác với (31/1 + 1 ngày) + 1 tháng = 1/2 + 1 tháng = 1/3. Trùng hợp ở ví dụ này, nhưng 30/1 + (1 tháng, 1 ngày) ra 1/3 còn (30/1 + 1 ngày) + 1 tháng ra 28/2. Phép cộng chu kỳ không giao hoán, và Temporal, `java.time` cùng hầu hết thư viện chọn thứ tự từ lớn tới nhỏ.

### Đo số tháng

```js
// (rút gọn)
measure(unit) {
  var a = this.start, b = this.end;
  switch (unit) {
    case "year":
      var n = b.getYear() - a.getYear();
      return a.addYears(n).compare(b) <= 0 ? n : n - 1;
    case "month":
      var n = 12 * (b.getYear() - a.getYear()) + (b.getMonth() - a.getMonth());
      for (var f = n; Math.max(0, n - 2) < f; f -= 1)
        if (a.addMonths(f).compare(b) <= 0) break;
      return f;
    case "week":
      return Math.floor(this.measure("day") / 7);
    case "day":
      return Math.round((b.toInstant(UTC) - a.toInstant(UTC)) / SEC_PER_DAY);
  }
}
```

Ước lượng `n` là số tháng nếu chỉ nhìn năm và tháng. Nó có thể lớn hơn đáp án đúng vì ngày: 31/1 tới 27/2 có `n = 1` nhưng 31/1 + 1 tháng = 28/2 > 27/2, nên lùi còn 0. Vòng `for` thử `n`, `n − 1`, và dừng ở `max(0, n − 2)`. Một bước lùi là đủ trong mọi trường hợp tôi thử (xem phần dưới); bước thứ hai là phòng xa.

Ngày được làm tròn chứ không cắt: hai mốc nửa đêm UTC luôn cách nhau bội số của 86400 giây, `round` chỉ để chống sai số dấu phẩy động.

`LocalDateInterval` khẳng định `start ≤ end` ngay trong hàm khởi tạo (`invariant`), nên mọi phép đo đều không âm.

### Tách thành năm, tháng, ngày

```js
// (rút gọn)
toPeriodIn(units) {
  if (units.length === 0) return {};
  var u = units[0], p = {};
  p[u] = this.measure(u);
  Object.assign(p, new LocalDateInterval(this.start.add(p), this.end).toPeriodIn(units.slice(1)));
  return p;
}
// canonicalDateUnits = ["year", "month", "day"]
```

Kiểu tham lam: lấy càng nhiều năm càng tốt, cộng vào, rồi lấy càng nhiều tháng càng tốt trên phần còn lại, rồi ngày. 31/1/2025 tới 1/3/2025: 0 năm; 1 tháng (31/1 + 1 tháng = 28/2 ≤ 1/3, còn + 2 tháng = 31/3 > 1/3); từ 28/2 tới 1/3 là 1 ngày. Kết quả "1 tháng 1 ngày". Năm 2024 (nhuận) thì 31/1 + 1 tháng = 29/2, và 29/2 tới 1/3 cũng là 1 ngày.

## Bên trong: tại sao một bước lùi là đủ

Gọi `n₀` là ước lượng theo năm và tháng. Có hai trường hợp:

- `end.day ≥ start.day`: cộng `n₀` tháng vào `start` rơi đúng vào tháng của `end`, ngày bằng `min(start.day, số ngày của tháng đó) ≤ start.day ≤ end.day`. Vậy `start + n₀ ≤ end`, đáp án là `n₀`.
- `end.day < start.day`: cộng `n₀` tháng rơi vào tháng của `end` với ngày `min(start.day, cuối tháng)`. Nếu `start.day` không bị kẹp thì nó lớn hơn `end.day`, vượt `end`. Nếu bị kẹp về cuối tháng thì ngày cuối tháng ≥ `end.day`, bằng nhau thì vừa đúng (31/1 tới 28/2 là 1 tháng), lớn hơn thì vượt. Khi vượt, `n₀ − 1` tháng rơi vào tháng trước tháng của `end`, chắc chắn nhỏ hơn `end`.

Vậy đáp án luôn là `n₀` hoặc `n₀ − 1`. Bản viết lại giữ vòng lặp hai bước như bản gốc cho an toàn; test ở cuối bài thử hàng nghìn cặp ngày để kiểm.

Một hệ quả của kẹp cuối tháng: phép đo không đối xứng với phép cộng. 31/1 + 1 tháng = 28/2, nhưng 28/2 − 1 tháng = 28/1, không phải 31/1. Và cả 28/1, 29/1, 30/1, 31/1 cộng 1 tháng đều ra 28/2 (năm không nhuận). Đây là bản chất của lịch, không phải lỗi của thuật toán; thư viện nào cũng phải chọn, và kẹp là lựa chọn phổ biến nhất (Java `java.time`, Temporal với `overflow: 'constrain'`, date-fns `addMonths`).

## Viết lại

::: spoiler `src/lib/calendarPeriod.ts`: LocalDate, cộng có kẹp, đo theo đơn vị, tách tham lam, định dạng

```ts
/**
 * Viết lại ý tưởng của `LocalDate.add` và `LocalDateInterval` (facebook.com, thư viện ngày giờ nội bộ):
 * - ngày là {year, month 1–12, day}, không giờ, không múi giờ;
 * - cộng tháng: nếu ngày bị tràn sang tháng sau (31/1 + 1 tháng = "31/2") thì lùi về ngày cuối tháng đích;
 * - đếm số tháng giữa hai ngày: ước lượng bằng hiệu năm*12 + hiệu tháng rồi lùi tối đa 2 bước
 *   tới khi start + n tháng không vượt end;
 * - đếm ngày: hiệu hai mốc nửa đêm UTC, làm tròn, nên giờ mùa hè không làm lệch;
 * - tách thành "x năm y tháng z ngày" theo kiểu tham lam: đo năm, cộng vào start, đo tháng trên phần còn lại...
 * Khác bản gốc: cho phép start > end (trả về số âm), có thêm tuần trong cách tách.
 */

export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

export type Unit = 'year' | 'month' | 'week' | 'day';
export type Period = Partial<Record<Unit, number>>;

export function date(year: number, month: number, day: number): LocalDate {
  return { year, month, day };
}

export function parseISODate(s: string): LocalDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`không phải YYYY-MM-DD: ${s}`);
  const d = date(+m[1]!, +m[2]!, +m[3]!);
  const back = fromUTC(toUTC(d));
  if (back.month !== d.month || back.day !== d.day) throw new Error(`ngày không tồn tại: ${s}`);
  return d;
}

export function toISO(d: LocalDate): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.year, 4)}-${p(d.month)}-${p(d.day)}`;
}

function toUTC(d: LocalDate): number {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day);
  return t.getTime();
}

function fromUTC(ms: number): LocalDate {
  const t = new Date(ms);
  return date(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function compare(a: LocalDate, b: LocalDate): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

export function daysInMonth(year: number, month: number): number {
  // ngày 0 của tháng sau = ngày cuối tháng này
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Cộng một chu kỳ. Năm/tháng trước, có kẹp cuối tháng; tuần và ngày sau. */
export function add(d: LocalDate, p: Period): LocalDate {
  let r = d;
  const months = (p.month ?? 0) + (p.year ?? 0) * 12;
  if (months) {
    const total = r.month - 1 + months;
    const year = r.year + Math.floor(total / 12);
    const month = (((total % 12) + 12) % 12) + 1;
    r = date(year, month, Math.min(r.day, daysInMonth(year, month)));
  }
  const days = (p.week ?? 0) * 7 + (p.day ?? 0);
  if (days) r = fromUTC(toUTC(r) + days * 86_400_000);
  return r;
}

/** Cách của bản gốc: để Date tự tràn, rồi thấy tháng lệch thì đặt ngày 0. Kết quả giống `add`. */
export function addMonthsByOverflow(d: LocalDate, months: number): LocalDate {
  const t = new Date(0);
  const target = d.month - 1 + months;
  t.setUTCFullYear(d.year, target, d.day);
  if (t.getUTCMonth() !== (((target % 12) + 12) % 12)) t.setUTCDate(0);
  return fromUTC(t.getTime());
}

/** Số đơn vị nguyên giữa start và end (end không tính). Âm nếu end < start. */
export function measure(start: LocalDate, end: LocalDate, unit: Unit): number {
  if (compare(start, end) > 0) return -measure(end, start, unit);
  switch (unit) {
    case 'day':
      return Math.round((toUTC(end) - toUTC(start)) / 86_400_000);
    case 'week':
      return Math.floor(measure(start, end, 'day') / 7);
    case 'year': {
      const n = end.year - start.year;
      return compare(add(start, { year: n }), end) <= 0 ? n : n - 1;
    }
    case 'month': {
      const guess = (end.year - start.year) * 12 + (end.month - start.month);
      // vì kẹp cuối tháng, start + guess tháng có thể vượt end: lùi tối đa 2 bước
      for (let n = guess; n > Math.max(0, guess - 2); n--) {
        if (compare(add(start, { month: n }), end) <= 0) return n;
      }
      return Math.max(0, guess - 2);
    }
  }
}

/** Tách tham lam theo thứ tự đơn vị cho trước. */
export function between(start: LocalDate, end: LocalDate, units: Unit[] = ['year', 'month', 'day']): Period {
  if (compare(start, end) > 0) {
    const p = between(end, start, units);
    return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === 0 ? 0 : -v]));
  }
  const res: Period = {};
  let cursor = start;
  for (const u of units) {
    const n = measure(cursor, end, u);
    res[u] = n;
    cursor = add(cursor, { [u]: n });
  }
  return res;
}

export function formatPeriod(p: Period): string {
  const names: Record<Unit, string> = { year: 'năm', month: 'tháng', week: 'tuần', day: 'ngày' };
  const parts = (Object.keys(names) as Unit[]).filter((u) => p[u]).map((u) => `${p[u]} ${names[u]}`);
  return parts.length ? parts.join(' ') : '0 ngày';
}
```

:::

## Đi qua code

- `toUTC` và `fromUTC` dùng `setUTCFullYear` thay vì `Date.UTC`, vì `Date.UTC(99, 0, 1)` hiểu năm 99 là 1999. Bản gốc cũng dùng `setUTCFullYear`.
- `parseISODate` kiểm tra ngày có tồn tại bằng cách đi một vòng qua `Date` rồi so lại: `2025-02-29` sẽ tràn thành 1/3 và bị từ chối.
- `daysInMonth` dùng mẹo "ngày 0 của tháng sau", cùng mẹo với `day = 0` của bản gốc.
- `add` tính tháng đích bằng số học rồi kẹp bằng `daysInMonth`, dễ đọc hơn. `addMonthsByOverflow` giữ đúng cách của bản gốc (để `Date` tràn rồi đặt ngày 0) và test kiểm hai cách cho cùng kết quả với tháng từ −30 tới 30.
- `((total % 12) + 12) % 12` là phép chia lấy dư không âm cho tháng âm (cộng −3 tháng vào tháng 2). Bản gốc dùng `SharedDateUtils.divide` (chia lấy phần nguyên dưới) cho cùng mục đích.
- `measure` cho phép `start > end` và trả số âm bằng cách đảo hai đầu. Bản gốc không cho (invariant); số âm hữu ích cho câu "còn bao lâu nữa" khi hạn đã qua.
- `between` là `toPeriodIn`, viết bằng vòng lặp. Đảo dấu dùng `v === 0 ? 0 : -v` để không ra `-0` (vì `Object.is(-0, 0)` là `false` và một số bộ so sánh trong test sẽ báo lệch).
- `formatPeriod` bỏ các đơn vị bằng 0. Đây là chỗ nên thay bằng `Intl.DurationFormat` hoặc thư viện dịch của bạn; [#137](/blogs/facebook-list-duration-format) nói về cách ghép danh sách đơn vị theo ngôn ngữ.

## Tại sao không làm cách khác?

**Chia mili giây cho 30 ngày hay 365 ngày.** Sai ngay từ tháng 2, và tích luỹ sai qua nhiều năm. Hợp lệ cho "khoảng 3 tháng trước" ([#117](/blogs/facebook-relative-timestamp)), không hợp lệ cho tuổi hay hạn hợp đồng.

**Trừ trực tiếp từng trường (năm − năm, tháng − tháng, ngày − ngày), mượn khi âm.** Cách học ở tiểu học. Phải chọn "mượn" bao nhiêu ngày khi ngày âm: số ngày của tháng trước `end`, hay của tháng `start`? Hai lựa chọn cho kết quả khác nhau quanh cuối tháng. Cách tham lam định nghĩa kết quả qua phép cộng, nên luôn có tính chất `start + between(start, end) = end`.

**Dùng `Date` có giờ.** `new Date(2025, 2, 9)` ở New York là nửa đêm giờ địa phương; ngày 9/3/2025 chỉ có 23 tiếng ở đó. Trừ hai `Date` rồi chia cho 86 400 000 ra 0,958 ngày. `LocalDate` không có giờ nên không có vấn đề này.

**Thư viện có sẵn.** Hoàn toàn nên dùng nếu dự án đã có (date-fns, Luxon, Temporal polyfill). Bài này để hiểu chúng làm gì bên dưới, và để có một bản không phụ thuộc khi chỉ cần vài phép tính.

## Edge case và cạm bẫy

- **29/2 cộng 1 năm.** Ra 28/2 năm sau (kẹp). Người sinh 29/2 "tròn 1 tuổi" vào 28/2 theo thuật toán này; một số quốc gia quy định là 1/3. Nếu có yêu cầu pháp lý, đừng dựa vào mặc định.
- **Không đối xứng.** `between(31/1, 28/2)` là 1 tháng, `between(28/2, 31/3)` là 1 tháng 3 ngày. Đừng cộng các khoảng tách rời với nhau rồi so với khoảng tổng.
- **Đơn vị tuần.** Tách `[năm, tháng, tuần, ngày]` và `[năm, tháng, ngày]` cho cùng tổng nhưng khác cách viết; chọn một và giữ nguyên trong cả giao diện.
- **"Còn 0 ngày".** Cùng ngày cho `{year: 0, month: 0, day: 0}`. `formatPeriod` hiện "0 ngày"; giao diện có thể muốn "hôm nay".
- **Múi giờ của "hôm nay".** `LocalDate` không có múi giờ, nhưng "hôm nay" thì có. 23 giờ ngày 13 ở Hà Nội đã là ngày 14 ở Tokyo. Lấy ngày hiện tại theo múi giờ của người dùng (`Intl.DateTimeFormat` với `timeZone`) trước khi đưa vào phép tính. [#71](/blogs/facebook-client-iana-timezone) nói về cách lấy múi giờ.
- **Năm trước 1970 hoặc rất xa.** `Date` hỗ trợ khoảng ±273 790 năm quanh 1970 nên không phải lo, nhưng bản gốc giới hạn năm trong `Instant.wholeYearRangeInYears` khi `set`.

## Dùng trong dự án

```ts
import { between, formatPeriod, measure, parseISODate, type LocalDate } from './calendarPeriod';

function todayIn(timeZone: string): LocalDate {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parseISODate(parts); // en-CA cho dạng YYYY-MM-DD
}

const today = todayIn('Asia/Ho_Chi_Minh');

// "Thành viên được 3 năm 2 tháng"
const joined = parseISODate('2023-10-02');
const { year, month } = between(joined, today, ['year', 'month', 'day']);
label.textContent = `Thành viên được ${formatPeriod({ year, month })}`;

// Tuổi theo tháng cho trẻ dưới 2 tuổi
const born = parseISODate('2025-10-31');
const months = measure(born, today, 'month');

// Hạn dùng thử: số âm là đã quá hạn
const trialEnd = parseISODate('2026-12-31');
const days = measure(today, trialEnd, 'day');
badge.textContent = days >= 0 ? `Còn ${days} ngày` : `Hết hạn ${-days} ngày trước`;
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { add, addMonthsByOverflow, between, compare, date, measure, parseISODate } from './calendarPeriod';

describe('add', () => {
  it('kẹp về cuối tháng', () => {
    expect(add(date(2025, 1, 31), { month: 1 })).toEqual(date(2025, 2, 28));
    expect(add(date(2024, 1, 31), { month: 1 })).toEqual(date(2024, 2, 29));
    expect(add(date(2024, 2, 29), { year: 1 })).toEqual(date(2025, 2, 28));
    expect(add(date(2025, 3, 15), { month: -3 })).toEqual(date(2024, 12, 15));
  });

  it('giống cách để Date tràn rồi đặt ngày 0', () => {
    for (let m = -30; m <= 30; m++) {
      for (const d of [date(2024, 1, 31), date(2025, 5, 30), date(2023, 8, 15)]) {
        expect(addMonthsByOverflow(d, m)).toEqual(add(d, { month: m }));
      }
    }
  });
});

describe('measure và between', () => {
  it('đếm tháng có xét ngày', () => {
    expect(measure(date(2025, 1, 31), date(2025, 2, 28), 'month')).toBe(1);
    expect(measure(date(2025, 1, 31), date(2025, 2, 27), 'month')).toBe(0);
  });

  it('không lệch qua ngày đổi giờ', () => {
    expect(measure(date(2025, 3, 8), date(2025, 3, 10), 'day')).toBe(2);
  });

  it('start + between(start, end) = end, với nhiều cặp ngày', () => {
    let d = date(2023, 1, 1);
    for (let i = 0; i < 800; i++) {
      d = add(d, { day: 1 });
      const end = add(d, { day: (i * 37) % 900 });
      const p = between(d, end);
      expect(compare(add(d, p), end)).toBe(0);
      expect(p.day!).toBeLessThan(31);
    }
  });

  it('số âm khi đảo hai đầu', () => {
    expect(between(date(2025, 3, 1), date(2025, 1, 31))).toEqual({ year: 0, month: -1, day: -1 });
  });

  it('từ chối ngày không tồn tại', () => {
    expect(() => parseISODate('2025-02-29')).toThrow();
  });
});
```

:::

## So với thư viện và chuẩn web

- **Temporal** (TC39, đã có trong một số trình duyệt): `Temporal.PlainDate` chính là `LocalDate`; `plainDate.until(other, { largestUnit: 'year' })` cho kết quả tách năm, tháng, ngày; `add` có tuỳ chọn `overflow: 'constrain'` (kẹp, mặc định) hoặc `'reject'`.
- **date-fns**: `addMonths` kẹp cuối tháng; `differenceInMonths` và `intervalToDuration` tính như trên.
- **Luxon**: `DateTime.diff(other, ['years', 'months', 'days'])`, cũng theo kiểu lấy đơn vị lớn trước.
- **`java.time.Period.between`**: cùng thuật toán, cùng cách kẹp; tài liệu của nó giải thích rõ tính không đối xứng.
- **`Intl.DurationFormat`**: định dạng một khoảng như "1 tháng, 1 ngày" theo ngôn ngữ; nhận đúng object `{ months, days }` mà `between` trả về (đổi tên khoá).
- Trong series: [#46 Lịch chọn khoảng ngày truy cập được](/blogs/facebook-range-calendar-a11y), [#71 Lấy múi giờ IANA của client](/blogs/facebook-client-iana-timezone), [#137 Ghép danh sách và định dạng thời lượng](/blogs/facebook-list-duration-format), [#117 Nhãn thời gian tương đối](/blogs/facebook-relative-timestamp), [#47 Giờ mở cửa theo tuần](/blogs/facebook-weekly-hours-intervals).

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
- **#186 Khoảng năm, tháng, ngày giữa hai ngày** (bài này)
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




