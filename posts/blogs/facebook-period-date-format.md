---
title: 'Học từ Facebook #175: Định dạng ngày theo khoảng thời gian, "14:05" cho hôm nay, "3 tháng 2" cho năm nay'
description: 'Cùng một mốc thời gian nên hiển thị khác nhau tuỳ nó cách bây giờ bao xa: hôm nay chỉ cần giờ, tuần này cần thứ, năm nay cần ngày tháng, năm trước mới cần năm. formatDate của Facebook nhận một bảng định dạng theo khoảng (today, yesterday, thisWeek, thisYear, older…), chọn khoảng đầu tiên khớp, định dạng bằng ký hiệu kiểu PHP, và cảnh báo khi ai đó truyền mili giây vào chỗ cần giây. Bài này đọc nó. Rồi viết lại.'
date: '2026-12-14T05:50'
series: facebook
seriesOrder: 175
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-period-date-format.png
tags: ['facebook', 'i18n', 'date', 'formatting', 'time']
---

Danh sách tin nhắn, thông báo, bình luận đều có một cột thời gian, và cột đó phải ngắn. "13 tháng 12, 2026 lúc 14:05" cho một tin nhắn vừa nhận năm phút trước là thừa: người đọc chỉ cần "14:05". Tin của thứ hai tuần này nên ghi "Thứ hai". Tin tháng trước ghi "3 tháng 11". Tin năm ngoái mới cần năm. Cách hiển thị phụ thuộc vào khoảng cách tới bây giờ.

Bài [#117](/blogs/facebook-relative-timestamp) đã nói về dạng tương đối ("5 phút trước"). Bài này là dạng tuyệt đối nhưng chọn độ chi tiết theo khoảng thời gian, trong hàm `formatDate` của Facebook.

> [!TIP]
> **Tóm tắt**
> - `formatDate(date, format, options)` nhận định dạng là chuỗi, hoặc một **bảng theo khoảng**: `today`, `yesterday`, `thisWeek`, `thisMonth`, `thisYear`, `withinDay`, `withinWeek`, `withinMonth`, `withinYear`, `older`, `future`, `allOtherTimes`.
> - Các khoảng được tính quanh "bây giờ" và xét theo **thứ tự cố định**; khoảng đầu tiên vừa có trong bảng vừa chứa ngày thắng. Không khoảng nào khớp thì dùng mặc định `"M j, Y g:i A"` và ghi cảnh báo.
> - Ký hiệu định dạng theo kiểu hàm `date()` của PHP (`j` ngày, `M` tháng viết tắt, `g:i A` giờ 12, `\` để thoát). Định dạng nằm trong danh sách hỗ trợ thì được đổi sang mẫu CLDR theo ngôn ngữ người dùng.
> - Số và chuỗi số được hiểu là **giây**. Ngày từ `1e15` mili giây trở lên (khoảng năm 33658) bị ghi log "nhầm mili giây với giây?".
> - Trong bản đọc được, khoảng `thisWeek` bắt đầu từ ngày đầu tuần nhưng **giữ giờ phút của bây giờ**, không phải nửa đêm. Bản viết lại sửa điều này.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/period-format" title="Demo period-format" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/period-format" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/periodFormat.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/periodFormat.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bảng dưới demo có tám mốc tính từ lúc bạn mở trang. Sửa định dạng trong các ô để thấy cột kết quả đổi ngay. Xoá ô `today`: mốc "5 phút trước" rơi xuống khoảng kế tiếp có định dạng (thường là `thisWeek` hoặc `thisYear`). Đổi tuần bắt đầu từ thứ hai sang chủ nhật để thấy mốc "5 ngày trước" ra khỏi hoặc vào lại `thisWeek` tuỳ hôm nay là thứ mấy. Dòng cuối: truyền `Date.now()` (mili giây) vào chỗ cần giây cho ra một ngày ở năm hàng chục nghìn, và cảnh báo bật.

## Facebook làm thế nào?

### Chuẩn hoá đầu vào

```js
// (rút gọn)
if (format == null || format === '' || date == null || !(date || date === 0)) return '';
if (typeof date === 'string') {
  if (isNaN(Number(date))) FBLogger('i18n-formatDate').mustfix('... string, but not a timestamp ...');
  date = parseInt(date, 10);
}
if (typeof date === 'number') date = new Date(date * 1e3);
if (!(date instanceof Date)) throw unrecoverableViolation('... unix timestamp or JavaScript date object.');
if (isNaN(date.getTime())) throw unrecoverableViolation('Invalid date passed to formatDate');
if (date.getTime() >= 1e15) FBLogger('i18n-formatDate').info('... Did you mix up milliseconds/seconds?');
```

Chuỗi không phải số chỉ bị ghi log, rồi vẫn chạy `parseInt` (ra `NaN`, rồi bị bắt ở bước "Invalid date"). Ngưỡng `1e15` mili giây tương ứng giây Unix `1e12`: một timestamp tính bằng mili giây thời nay (khoảng `1.7e12`) bị nhân thêm 1000 sẽ vượt ngưỡng, còn timestamp giây hợp lệ thì không bao giờ tới.

### Bảng khoảng

Hàm `k()` tính danh sách khoảng mỗi lần gọi. Rút gọn, với `now` là bây giờ (`c` trong code):

| tên | bắt đầu | kết thúc |
| --- | --- | --- |
| `today` | nửa đêm hôm nay | nửa đêm ngày mai |
| `withinDay` | now − 24 giờ | now + 24 giờ |
| `yesterday` | nửa đêm hôm qua | nửa đêm hôm nay − 1 ms |
| `thisWeek` | ngày đầu tuần (xem dưới) | +7 ngày |
| `withinWeek` | now − 7 ngày | now + 7 ngày |
| `thisMonth` | ngày 1 tháng này | ngày 1 tháng sau |
| `withinMonth` | now − (số ngày của tháng này) | now + (số ngày của tháng này) |
| `thisYear` | 1/1 năm nay | 1/1 năm sau |
| `withinYear` | now − 365 hoặc 366 ngày | now + 365 hoặc 366 ngày |
| `older` | −∞ | now |
| `future` | now | +∞ |
| `allOtherTimes` | −∞ | +∞ |

Năm nhuận được dò bằng `new Date(y, 1, 29).getMonth() === 1` (ngày 29/2 có tồn tại không). Số ngày của tháng là `new Date(y, m + 1, 0).getDate()` (ngày 0 của tháng sau là ngày cuối tháng này).

Hàm `j()` duyệt danh sách theo thứ tự trên, trả về định dạng của khoảng đầu tiên mà bảng của người gọi có khoá đó **và** ngày nằm trong `[start, end)`. Vì `today` đứng trước `withinDay`, bảng `{today, withinDay}` cho "hôm nay" một định dạng và "tối qua lúc 23h, cách đây 3 tiếng" một định dạng khác.

### Ngày đầu tuần

```js
// (rút gọn, đổi tên)
const todayMidnight = new Date(d.setHours(0, 0, 0, 0)); // d bị sửa thành nửa đêm
const startDay = d.getDate() - ((d.getDay() - weekStart + 6) % 7);
const weekFrom = new Date(nowMs).setDate(startDay);      // nowMs là thời điểm trước khi sửa
const weekTo = new Date(nowMs).setDate(startDay + 7);
```

Giá trị `weekStart` trong cấu hình của bundle là `6`. Với công thức `(getDay() − weekStart + 6) % 7`, `weekStart = 6` nghĩa là tuần bắt đầu chủ nhật, `0` là thứ hai (tôi suy ra từ công thức).

Dòng thứ ba tạo `Date` từ `nowMs`, tức **giờ phút giây của bây giờ**, rồi chỉ đổi ngày. Nếu bây giờ là thứ tư 15:00 và tuần bắt đầu thứ hai, `thisWeek` chạy từ thứ hai 15:00, nên một tin lúc thứ hai 09:00 không thuộc `thisWeek` và rơi xuống khoảng sau. Theo đoạn code đọc được thì đây là lỗi nhỏ; có thể nó không lộ ra vì bảng thường có `withinWeek` ngay sau.

### Định dạng

`h()` quyết định đường nào:

- nếu định dạng có trong `CLDRDateFormatConfig.supportedPHPFormatsKeys`, đổi sang khoá CLDR, lấy mẫu theo ngôn ngữ người dùng (`getCLDRLocalizedFormat`), rồi `intlRenderCLDRDate`. Lỗi thì ghi log và rơi xuống đường cũ;
- nếu có trong `DateFormatConfig.formats` (bảng định dạng đã bản địa hoá kiểu cũ), lấy bản đó;
- không thì định dạng dài hơn một ký tự mà không được hỗ trợ sẽ bị từ chối ngoài trang nội bộ.

Đường cũ duyệt từng ký tự qua `intlRenderJSDateSymbol`: `d` (ngày 2 chữ số), `j` (ngày), `S` (hậu tố thứ tự tiếng Anh), `D`/`l` (thứ ngắn/dài), `F`/`M` (tháng dài/ngắn), `m`/`n`, `Y`/`y`, `a`/`A` (sáng chiều theo `DateStrings`), `g`/`G`/`h`/`H`, `i`, `s`, `X` (mili giây). `\` thoát ký tự kế tiếp. Ký tự khác giữ nguyên.

Mỗi lần dùng định dạng, một hàm ghi log lấy mẫu theo tỷ lệ cấu hình ghi lại định dạng PHP và khoá CLDR tương ứng, có vẻ để theo dõi việc chuyển từ định dạng PHP sang CLDR.

## Bên trong: vì sao thứ tự khoảng cố định thay vì "khoảng nhỏ nhất"

Các khoảng chồng lên nhau: hôm nay nằm trong tuần này, tuần này nằm trong tháng này. Có hai cách chọn: lấy khoảng nhỏ nhất chứa ngày, hoặc duyệt theo một thứ tự định sẵn. Facebook chọn thứ tự định sẵn, và người gọi điều khiển bằng việc **có hay không có** khoá trong bảng. Muốn bỏ "hôm qua" và gộp vào "tuần này"? Đừng đưa khoá `yesterday`.

Thứ tự cũng xen kẽ loại "lịch" (`today`, `thisWeek`: theo ranh giới ngày, tuần) với loại "cửa sổ trượt" (`withinDay`, `withinWeek`: ±N ngày quanh bây giờ). Cửa sổ trượt có ích cho các trường hợp như "3 giờ sáng nay so với 23 giờ tối qua": theo lịch thì khác ngày, theo cửa sổ thì cùng "trong vòng 24 giờ".

## Viết lại

::: spoiler `src/lib/periodFormat.ts`: bảng khoảng, chọn định dạng, ký hiệu kiểu PHP, kiểm giây và mili giây

```ts
/**
 * Chọn định dạng ngày theo khoảng thời gian, rồi định dạng bằng chuỗi ký hiệu kiểu PHP:
 * - người gọi đưa một bảng `{ today: 'g:i A', thisYear: 'M j', older: 'M j, Y' }`;
 * - các khoảng được xét theo thứ tự cố định (hôm nay, trong vòng 24 giờ, hôm qua, tuần này, …,
 *   cũ hơn, tương lai, mọi lúc), khoảng đầu tiên vừa có định dạng vừa chứa ngày sẽ thắng;
 * - không khớp khoảng nào thì dùng định dạng mặc định;
 * - đầu vào là số giây (Unix timestamp) hoặc Date; số quá lớn gần như chắc là nhầm mili giây.
 * Ý tưởng từ formatDate và intlRenderJSDateSymbol của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export const PERIOD_NAMES = [
  'today',
  'withinDay',
  'yesterday',
  'thisWeek',
  'withinWeek',
  'thisMonth',
  'withinMonth',
  'thisYear',
  'withinYear',
  'older',
  'future',
  'allOtherTimes',
] as const;

export type PeriodName = (typeof PERIOD_NAMES)[number];
export type PeriodFormats = Partial<Record<PeriodName, string>>;

export interface Period {
  name: PeriodName;
  start: number;
  end: number;
}

export const DEFAULT_FORMAT = 'M j, Y g:i A';
const DAY = 86_400_000;

/**
 * Tính các khoảng quanh `now` theo giờ địa phương.
 * `weekStartsOn`: 0 = Chủ nhật, 1 = Thứ hai, … (cùng quy ước với `Date.getDay()`).
 */
export function periodsAround(now: Date, weekStartsOn = 1): Period[] {
  const t = now.getTime();
  const y = now.getFullYear();
  const mo = now.getMonth();
  const midnight = new Date(y, mo, now.getDate()).getTime();
  const tomorrow = new Date(y, mo, now.getDate() + 1).getTime();
  const daysInMonth = new Date(y, mo + 1, 0).getDate();
  const daysInYear = new Date(y, 1, 29).getMonth() === 1 ? 366 : 365;
  const back = (now.getDay() - weekStartsOn + 7) % 7;
  const weekStart = new Date(y, mo, now.getDate() - back).getTime();
  const weekEnd = new Date(y, mo, now.getDate() - back + 7).getTime();
  return [
    { name: 'today', start: midnight, end: tomorrow },
    { name: 'withinDay', start: t - DAY, end: t + DAY },
    { name: 'yesterday', start: new Date(y, mo, now.getDate() - 1).getTime(), end: midnight },
    { name: 'thisWeek', start: weekStart, end: weekEnd },
    { name: 'withinWeek', start: t - 7 * DAY, end: t + 7 * DAY },
    { name: 'thisMonth', start: new Date(y, mo, 1).getTime(), end: new Date(y, mo + 1, 1).getTime() },
    { name: 'withinMonth', start: t - daysInMonth * DAY, end: t + daysInMonth * DAY },
    { name: 'thisYear', start: new Date(y, 0, 1).getTime(), end: new Date(y + 1, 0, 1).getTime() },
    { name: 'withinYear', start: t - daysInYear * DAY, end: t + daysInYear * DAY },
    { name: 'older', start: -Infinity, end: t },
    { name: 'future', start: t, end: Infinity },
    { name: 'allOtherTimes', start: -Infinity, end: Infinity },
  ];
}

/** Khoảng đầu tiên (theo thứ tự cố định) vừa có định dạng trong bảng vừa chứa `date`. */
export function pickFormat(date: Date, formats: PeriodFormats | string, now: Date, weekStartsOn = 1): { format: string; period: PeriodName | null } {
  if (typeof formats === 'string') return { format: formats, period: null };
  const x = date.getTime();
  for (const p of periodsAround(now, weekStartsOn)) {
    const f = formats[p.name];
    if (f != null && p.start <= x && x < p.end) return { format: f, period: p.name };
  }
  return { format: DEFAULT_FORMAT, period: null };
}

export interface DateWords {
  months: string[];
  monthsShort: string[];
  weekdays: string[];
  weekdaysShort: string[];
  am: string;
  pm: string;
  ordinal?: (day: number) => string;
}

export const EN_WORDS: DateWords = {
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  am: 'am',
  pm: 'pm',
  ordinal: (d) => (d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'),
};

export const VI_WORDS: DateWords = {
  months: Array.from({ length: 12 }, (_, i) => `tháng ${i + 1}`),
  monthsShort: Array.from({ length: 12 }, (_, i) => `thg ${i + 1}`),
  weekdays: ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'],
  weekdaysShort: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
  am: 'SA',
  pm: 'CH',
};

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Định dạng theo ký hiệu kiểu PHP `date()`. Dấu `\` thoát ký tự ngay sau nó. Ký tự lạ giữ nguyên. */
export function formatPHP(d: Date, pattern: string, words: DateWords = EN_WORDS): string {
  let out = '';
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    switch (c) {
      case '\\':
        i++;
        out += pattern[i] ?? '';
        break;
      case 'd': out += pad(d.getDate()); break;
      case 'j': out += d.getDate(); break;
      case 'S': out += words.ordinal?.(d.getDate()) ?? ''; break;
      case 'D': out += words.weekdaysShort[d.getDay()]; break;
      case 'l': out += words.weekdays[d.getDay()]; break;
      case 'F': out += words.months[d.getMonth()]; break;
      case 'M': out += words.monthsShort[d.getMonth()]; break;
      case 'm': out += pad(d.getMonth() + 1); break;
      case 'n': out += d.getMonth() + 1; break;
      case 'Y': out += d.getFullYear(); break;
      case 'y': out += String(d.getFullYear()).slice(-2); break;
      case 'a': out += h < 12 ? words.am : words.pm; break;
      case 'A': out += (h < 12 ? words.am : words.pm).toUpperCase(); break;
      case 'g': out += h12; break;
      case 'G': out += h; break;
      case 'h': out += pad(h12); break;
      case 'H': out += pad(h); break;
      case 'i': out += pad(d.getMinutes()); break;
      case 's': out += pad(d.getSeconds()); break;
      default: out += c;
    }
  }
  return out;
}

export interface ToDateResult {
  date: Date;
  /** Cảnh báo khi số vào trông như mili giây bị truyền nhầm làm giây. */
  warning?: 'looks-like-milliseconds';
}

/** Số và chuỗi số được hiểu là giây. Date giữ nguyên. Ngày không hợp lệ thì ném lỗi. */
export function toDate(input: number | string | Date): ToDateResult {
  let d: Date;
  if (input instanceof Date) d = input;
  else {
    const n = typeof input === 'string' ? Number(input) : input;
    if (!Number.isFinite(n)) throw new TypeError(`Không phải timestamp: ${JSON.stringify(input)}`);
    d = new Date(n * 1000);
  }
  if (Number.isNaN(d.getTime())) throw new RangeError('Ngày không hợp lệ');
  return d.getTime() >= 1e15 ? { date: d, warning: 'looks-like-milliseconds' } : { date: d };
}

export function formatDate(input: number | string | Date, formats: PeriodFormats | string, now = new Date(), words = EN_WORDS, weekStartsOn = 1): string {
  const { date } = toDate(input);
  return formatPHP(date, pickFormat(date, formats, now, weekStartsOn).format, words);
}
```

:::

## Đi qua code

- **`periodsAround(now, weekStartsOn)`** trả về cùng mười hai khoảng, cùng thứ tự. `weekStartsOn` theo quy ước của `Date.getDay()` (0 là chủ nhật), dễ nhớ hơn quy ước `weekStart` của bản gốc. `thisWeek` bắt đầu lúc **nửa đêm** ngày đầu tuần.
- **Mọi mốc ranh giới được tạo bằng `new Date(y, m, d)`**, không cộng trừ `86_400_000`. Ngày có chuyển giờ mùa hè dài 23 hoặc 25 giờ; cộng 24 giờ vào nửa đêm có thể rơi vào 23:00 hôm trước hoặc 01:00 hôm sau. Các cửa sổ trượt (`withinDay`…) thì cố ý dùng mili giây.
- **`yesterday`** kết thúc ở nửa đêm hôm nay với khoảng nửa mở `[start, end)`, thay cho `− 1 ms` của bản gốc. Kết quả như nhau.
- **`pickFormat`** trả về cả tên khoảng để demo và test thấy được khoảng nào thắng.
- **`formatPHP`** hỗ trợ cùng các ký hiệu (trừ `X`), nhận bảng từ ngữ (`EN_WORDS`, `VI_WORDS`). `ordinal` là tuỳ chọn vì tiếng Việt không có hậu tố thứ tự.
- **`toDate`** không ghi log mà trả `warning` để người gọi tự quyết. Chuỗi không phải số thì ném lỗi ngay, không đi vòng qua `parseInt`.
- Không có phần CLDR: dự án nhỏ nên dùng `Intl.DateTimeFormat` (xem phần "Dùng trong dự án").

## Tại sao không làm cách khác?

- **Một định dạng cho mọi trường hợp.** Hoặc quá dài cho tin mới, hoặc thiếu năm cho tin cũ.
- **Luôn dùng dạng tương đối ("3 ngày trước").** Khó định vị với mốc xa ("47 ngày trước" là ngày nào?), và phải cập nhật liên tục. Nhiều ứng dụng dùng tương đối cho dưới một ngày rồi chuyển sang tuyệt đối theo khoảng như ở đây.
- **Chọn khoảng nhỏ nhất.** Người gọi mất quyền gộp khoảng.
- **Định dạng kiểu PHP thay vì mẫu CLDR.** Đây là di sản: server của Facebook viết bằng PHP/Hack, nên client dùng cùng chuỗi định dạng với server. Bản thân Facebook đang (theo hàm ghi log ở trên) chuyển dần sang CLDR, vì chuỗi `"M j, Y"` là thứ tự tiếng Anh: tiếng Việt nói "3 tháng 2, 2026", tiếng Nhật đặt năm lên đầu. Ký hiệu cố định không thể đúng cho mọi ngôn ngữ.

## Edge case và cạm bẫy

- **"Bây giờ" thay đổi.** Danh sách tin nhắn mở từ tối hôm trước, qua nửa đêm, thì "14:05" của hôm qua vẫn hiển thị như hôm nay. Cần render lại khi qua ranh giới ngày (hẹn giờ tới nửa đêm kế tiếp).
- **Múi giờ.** Mọi khoảng tính theo giờ địa phương của trình duyệt. Server render HTML theo múi giờ khác sẽ lệch với client; xem [#71](/blogs/facebook-client-iana-timezone).
- **Giây hay mili giây.** API trả timestamp giây, `Date.now()` trả mili giây. Truyền nhầm theo chiều ngược lại (giây vào chỗ cần mili giây) cho ra năm 1970, ngưỡng `1e15` không bắt được. Có thể thêm một ngưỡng dưới nếu dữ liệu của bạn không bao giờ cũ hơn một năm nào đó.
- **`future`.** Lịch hẹn, sự kiện sắp tới. Đừng để chúng rơi vào `thisWeek` mà ghi "Thứ hai" khi người đọc không biết là thứ hai tới hay thứ hai vừa rồi. Đặt `future` trước, hoặc dùng định dạng có ngày.
- **Ký tự chữ trong định dạng.** Muốn chữ "lúc" trong chuỗi thì mọi chữ cái trùng ký hiệu phải thoát (`\l\ú\c`), không thì `l` thành tên thứ. Đây là lý do tốt để chuyển sang `Intl`.
- **Ngày đầu tuần theo vùng.** Mỹ bắt đầu chủ nhật, phần lớn châu Âu và Việt Nam bắt đầu thứ hai. `Intl.Locale.prototype.getWeekInfo()` (hoặc thuộc tính `weekInfo`) cho biết giá trị theo vùng ở trình duyệt hỗ trợ.

## Dùng trong dự án

Dùng phần chọn khoảng, để `Intl` lo phần định dạng theo ngôn ngữ:

```ts
import { pickFormat, toDate } from './periodFormat';

const opts: Record<string, Intl.DateTimeFormatOptions> = {
  today: { hour: '2-digit', minute: '2-digit' },
  thisWeek: { weekday: 'long' },
  thisYear: { day: 'numeric', month: 'long' },
  older: { day: 'numeric', month: 'long', year: 'numeric' },
};

export function shortTime(unixSec: number, locale = 'vi-VN', now = new Date()) {
  const { date, warning } = toDate(unixSec);
  if (warning) console.warn('Có vẻ đã truyền mili giây vào chỗ cần giây', unixSec);
  const { period } = pickFormat(date, { today: 'x', thisWeek: 'x', thisYear: 'x', older: 'x' }, now);
  return new Intl.DateTimeFormat(locale, opts[period ?? 'older']).format(date);
}
```

Ở đây bảng định dạng PHP chỉ dùng để đánh dấu khoảng nào được bật; giá trị `'x'` không quan trọng.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { formatPHP, periodsAround, pickFormat, toDate } from './periodFormat';

const now = new Date(2026, 11, 16, 15, 0); // thứ tư 16/12/2026 15:00
const fm = { today: 'g:i A', thisWeek: 'l', thisYear: 'M j', older: 'M j, Y' };

test('khoảng đầu tiên khớp thắng', () => {
  expect(pickFormat(new Date(2026, 11, 16, 9, 5), fm, now).period).toBe('today');
  expect(pickFormat(new Date(2026, 11, 14, 9, 0), fm, now).period).toBe('thisWeek'); // thứ hai 09:00
  expect(pickFormat(new Date(2026, 5, 1), fm, now).period).toBe('thisYear');
  expect(pickFormat(new Date(2025, 5, 1), fm, now).period).toBe('older');
});

test('tuần bắt đầu lúc nửa đêm', () => {
  const week = periodsAround(now, 1).find((p) => p.name === 'thisWeek')!;
  expect(new Date(week.start).getDate()).toBe(14);
  expect(new Date(week.start).getHours()).toBe(0);
});

test('ký hiệu kiểu PHP và thoát ký tự', () => {
  expect(formatPHP(new Date(2026, 0, 2, 0, 0, 9), 'D, jS F y h:i:s a')).toBe('Fri, 2nd January 26 12:00:09 am');
  expect(formatPHP(new Date(2026, 11, 15, 0, 7), '\\Y\\e\\s g:i A')).toBe('Yes 12:07 AM');
});

test('nhầm mili giây', () => {
  expect(toDate(1_765_000_000_000).warning).toBe('looks-like-milliseconds');
  expect(toDate(1_765_000_000).warning).toBe(undefined);
});
```

:::

## So với thư viện và chuẩn web

- **`Intl.DateTimeFormat`** định dạng theo ngôn ngữ với tuỳ chọn thành phần (`weekday`, `month`…), thay cho chuỗi ký hiệu cố định. **`Intl.RelativeTimeFormat`** cho dạng "3 ngày trước".
- **date-fns** có `formatRelative(date, base)` chọn định dạng theo khoảng ("hôm qua lúc…", "thứ hai tuần trước lúc…", hoặc ngày đầy đủ), cùng ý tưởng; các mốc khoảng nằm trong dữ liệu locale. **Day.js** có plugin `calendar` tương tự.
- **Temporal** (đề xuất đang được các trình duyệt triển khai) có `Temporal.PlainDate` và phép tính theo lịch, tránh hẳn lỗi chuyển giờ mùa hè khi tính ranh giới ngày, tuần.
- Hàm **`date()`** của PHP là nguồn của bộ ký hiệu `j`, `M`, `g:i A`.
- Trong series: [#117](/blogs/facebook-relative-timestamp) (thời gian tương đối và đồng hồ server), [#71](/blogs/facebook-client-iana-timezone) (múi giờ IANA phía client), [#137](/blogs/facebook-list-duration-format) (định dạng danh sách và khoảng thời gian), [#104](/blogs/facebook-locale-validation-bugs) (lỗi kiểm tra theo ngôn ngữ).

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
- **#175 Định dạng ngày theo khoảng thời gian** (bài này)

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




