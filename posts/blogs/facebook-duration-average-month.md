---
title: 'Học từ Facebook #285: 365 ngày thành "11 tháng 30 ngày", 365,2 ngày thành "4 giờ 48 phút": đổi số giây ra chữ bằng tháng trung bình'
description: 'ServicesDurationFormatter của Facebook đổi thời lượng dịch vụ (cắt tóc, massage, khoá học) từ số giây ra chữ: năm, tháng, ngày, giờ, phút, giây. Mỗi phần tính bằng phép chia lấy dư trên số thực với năm 365,242 ngày và tháng 30,43 ngày. Bài này đọc cách tính đó, ba chỗ lệch (năm không bằng mười hai tháng nên cả năm có thể biến mất, mẫu sáu ô để lại dấu cách thừa, 0 giây ra chuỗi trắng), và viết lại bằng phép tách số nguyên không có tháng, có làm tròn tới đơn vị nhỏ nhất.'
date: '2026-12-24T17:10'
series: facebook
seriesOrder: 285
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-duration-average-month.png
tags: ['facebook', 'duration', 'date-time', 'i18n', 'javascript']
---

Trang doanh nghiệp trên Facebook cho đặt lịch dịch vụ: cắt tóc 45 phút, massage 1 giờ 30 phút, khoá học vài tuần. Thời lượng lưu bằng số giây, giao diện cần hiện thành chữ. Bài toán nghe như bài tập nhập môn: chia cho 60, chia cho 24, lấy dư.

`ServicesDurationFormatter` trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) làm đúng như vậy, nhưng muốn có cả "tháng" và "năm". Hai đơn vị đó không có độ dài cố định, nên nó dùng giá trị trung bình. Kết quả đúng với các thời lượng nhỏ, và sai một cách khó đoán ở các mốc tròn mà người ta hay nhập nhất.

> [!TIP]
> **Tóm tắt**
> - Hàm tính sáu số: năm = giây / (86400 × 365,242); tháng = (giây / (86400 × 30,43)) mod 12; ngày = (giây / 86400) mod 30,43; giờ, phút, giây như thường. Mỗi số lấy `Math.floor`.
> - Mỗi số khác 0 thành một ô "N năm", "N tháng"…; số 0 thành chuỗi rỗng. Sáu ô và ô "trở lên" ghép vào mẫu `"{years} {months} {days} {hours} {minutes} {seconds} {and_up}"`.
> - Chỗ lệch 1: mười hai tháng trung bình là 365,16 ngày, một năm là 365,242 ngày. Ở khoảng giữa hai số đó, "năm" chưa lên 1 nhưng "tháng" đã quay về 0: 365,2 ngày hiện "4 giờ 48 phút".
> - Chỗ lệch 2: 365 ngày hiện "11 tháng 30 ngày"; 31 ngày hiện "1 tháng".
> - Chỗ lệch 3: mẫu có sẵn dấu cách nên ô rỗng để lại cách thừa; 0 giây ra chuỗi chỉ có dấu cách.
> - Bản viết lại tách bằng số nguyên từ tuần xuống giây, bỏ tháng và năm, làm tròn tới đơn vị nhỏ nhất trước khi tách, và nối các phần bằng một dấu cách.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/duration-average-month" title="Demo định dạng thời lượng" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/duration-average-month" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/durationFormat.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/durationFormat.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo liệt kê bảy gói dịch vụ, mỗi gói hai dòng: "gốc" là bản gốc, dấu cách hiện thành dấu chấm giữa để thấy cách thừa; "mới" là bản viết lại. Gói 365 ngày ra "11 tháng 30 ngày" ở bản gốc, gói 365,2 ngày ra "4 giờ 48 phút", gói "Chưa nhập (0 giây)" ra một chuỗi toàn dấu chấm, và ô "Dòng gốc thừa dấu cách hoặc rỗng" báo 7. Bấm "Lớn nhất: tuần" để bản mới hiện "52 tuần 1 ngày"; bấm "Nhỏ nhất: giây" để gói 59 phút 40 giây không còn bị làm tròn thành "1 giờ". "Thời lượng thay đổi (trở lên)" thêm chữ "trở lên"; "Tắt thời lượng" thay bằng "Khoảng thời gian không cố định".

## Facebook làm thế nào?

Rút gọn, đặt lại tên, bỏ phần dịch (bản gốc gói mỗi ô trong `fbt` để chia số ít số nhiều):

```js
// ServicesDurationFormatter (rút gọn, tên đặt lại)
const DAY = 86400, AVG_DAYS_PER_MONTH = 30.43, AVG_DAYS_PER_YEAR = 365.242;

function formatDuration(sec, andUp = false, short = false) {
  const years   = Math.floor(sec / (DAY * AVG_DAYS_PER_YEAR));
  const months  = Math.floor((sec / (DAY * AVG_DAYS_PER_MONTH)) % 12);
  const days    = Math.floor((sec / DAY) % AVG_DAYS_PER_MONTH);
  const hours   = Math.floor((sec / 3600) % 24);
  const minutes = Math.floor((sec / 60) % 60);
  const seconds = Math.floor(sec % 60);

  const y = years ? plural(years, 'năm') : '';
  // ... tương tự cho tháng, ngày; giờ, phút, giây có nhánh short nhưng hai nhánh cho cùng chữ
  return t('{years} {months} {days} {hours} {minutes} {seconds} {and_up}', { y, m, d, h, i, s, andUp: andUp ? 'trở lên' : '' });
}

function formatServiceDuration({ duration, durationEnabled = true, durationVaries = false, shortFormat = false }) {
  return durationEnabled ? formatDuration(duration, durationVaries, !!shortFormat)
                         : 'Khoảng thời gian không cố định';
}
```

Các hằng số lấy từ module `DateConsts`, nơi `AVG_DAYS_PER_MONTH` là `30.43` và `AVG_DAYS_PER_YEAR` là `365.242`, `SEC_PER_YEAR` bằng `SEC_PER_DAY * AVG_DAYS_PER_YEAR`.

Tham số `short` có hai nhánh cho giờ, phút, giây. Trong bản dịch tiếng Việt, hai nhánh trả cùng một chuỗi. Tôi đoán ở tiếng Anh chúng khác nhau ("hr" và "hours"), vì cấu trúc nhánh chỉ có lý do tồn tại khi văn bản khác nhau.

## Bên trong: vì sao chia lấy dư trên số thực lại lệch

Mỗi phần được tính độc lập từ tổng số giây, không trừ dần. Cách đó đúng khi đơn vị lớn là bội số nguyên của đơn vị nhỏ: một giờ đúng 60 phút, một ngày đúng 24 giờ. Với tháng và năm, có hai vấn đề.

**Năm không bằng mười hai tháng.** 12 × 30,43 = 365,16 ngày, còn năm là 365,242 ngày. Lấy 365,2 ngày:

| Phần | Phép tính | Kết quả |
| --- | --- | --- |
| năm | 365,2 / 365,242 = 0,9999 | 0 |
| tháng | (365,2 / 30,43) mod 12 = 12,0013 mod 12 = 0,0013 | 0 |
| ngày | 365,2 mod 30,43 = 0,04 | 0 |
| giờ | (365,2 × 24) mod 24 = 4,8 | 4 |
| phút | | 48 |

Mất trọn một năm, còn lại "4 giờ 48 phút". Khoảng hỏng rộng khoảng hai giờ (365,16 đến 365,242 ngày), nhỏ, nhưng nằm ngay quanh "một năm".

**Tháng trung bình không phải tháng thật.** 365 ngày chia 30,43 ra 11,995 tháng: "11 tháng", phần dư 30,27 ngày: "30 ngày". Gói một năm hiện "11 tháng 30 ngày". Gói 31 ngày hiện "1 tháng" (31 mod 30,43 = 0,57, làm tròn xuống thành 0 ngày), dù tháng Hai không có 31 ngày.

Vấn đề gốc là "x tháng" chỉ có nghĩa khi biết bắt đầu từ ngày nào. Thời lượng dịch vụ không có ngày bắt đầu, nên tháng trung bình là một xấp xỉ, và xấp xỉ đó lộ ra ở đúng những con số tròn.

**Mẫu có sẵn dấu cách.** Sáu ô và ô "trở lên" được thay vào một mẫu đã có sáu dấu cách. Massage 1 giờ 30 phút ra `"   1 giờ 30 phút  "`: ba cách ở đầu cho năm, tháng, ngày rỗng, hai ở cuối cho giây và "trở lên" rỗng. Trong HTML, trình duyệt gộp khoảng trắng nên mắt thường không thấy; nhưng chuỗi đó đi vào thuộc tính `aria-label`, so sánh trong test, hay ghép vào câu khác thì lộ. 0 giây ra chuỗi sáu dấu cách, trông như không có gì.

## Viết lại

::: spoiler `src/lib/durationFormat.ts`: tách số giây bằng số nguyên, làm tròn theo đơn vị nhỏ nhất
```ts /**
 * Đổi một số giây thành chữ kiểu "1 giờ 30 phút".
 *
 * - Tách bằng số nguyên: lấy đơn vị lớn nhất trước, phần dư đi xuống đơn vị nhỏ hơn. Không có tháng và năm,
 *   vì độ dài của chúng phụ thuộc ngày bắt đầu; cần "x tháng" thì tính theo lịch từ một ngày cụ thể.
 * - `largest` và `smallest` chọn khoảng đơn vị. Làm tròn tới `smallest` trước khi tách, nên 59 phút 40 giây với
 *   `smallest: 'minute'` ra "1 giờ", không ra "59 phút".
 * - `maxParts` giữ vài phần đầu; 0 giây ra "0 phút" (theo `smallest`), không ra chuỗi rỗng.
 * - Các phần nối bằng một dấu cách, không có cách thừa ở đầu, cuối hay giữa.
 *
 * `legacyFormatDuration` tái hiện bản gốc: năm 365,242 ngày, tháng trung bình 30,43 ngày, mỗi phần tính bằng phép
 * chia lấy dư trên số thực, rồi ghép sáu ô vào một mẫu có sẵn dấu cách.
 *
 * Ý tưởng từ ServicesDurationFormatter của Facebook. Đây là bản viết lại.
 */

export type DurationUnit = 'week' | 'day' | 'hour' | 'minute' | 'second';

const UNITS: { unit: DurationUnit; sec: number; long: string; short: string }[] = [
  { unit: 'week', sec: 604800, long: 'tuần', short: 'tuần' },
  { unit: 'day', sec: 86400, long: 'ngày', short: 'ngày' },
  { unit: 'hour', sec: 3600, long: 'giờ', short: 'g' },
  { unit: 'minute', sec: 60, long: 'phút', short: 'ph' },
  { unit: 'second', sec: 1, long: 'giây', short: 'gi' },
];

export interface DurationPart {
  unit: DurationUnit;
  value: number;
}

export interface DurationOptions {
  largest?: DurationUnit;
  smallest?: DurationUnit;
  maxParts?: number;
  short?: boolean;
  /** thêm "trở lên" khi thời lượng thay đổi theo dịch vụ */
  andUp?: boolean;
}

function unitIndex(u: DurationUnit): number {
  return UNITS.findIndex((x) => x.unit === u);
}

export function splitDuration(seconds: number, opts: DurationOptions = {}): DurationPart[] {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError(`Thời lượng không hợp lệ: ${seconds}`);
  const from = unitIndex(opts.largest ?? 'day');
  const to = unitIndex(opts.smallest ?? 'minute');
  if (from > to) throw new RangeError('largest phải lớn hơn hoặc bằng smallest');
  const step = UNITS[to].sec;
  let rest = Math.round(seconds / step) * step;
  const parts: DurationPart[] = [];
  for (let i = from; i <= to; i++) {
    const value = Math.floor(rest / UNITS[i].sec);
    rest -= value * UNITS[i].sec;
    if (value > 0) parts.push({ unit: UNITS[i].unit, value });
  }
  if (parts.length === 0) return [{ unit: UNITS[to].unit, value: 0 }];
  const max = opts.maxParts ?? Infinity;
  return parts.slice(0, Math.max(1, max));
}

export function formatDuration(seconds: number, opts: DurationOptions = {}): string {
  const text = splitDuration(seconds, opts)
    .map((p) => `${p.value} ${UNITS[unitIndex(p.unit)][opts.short ? 'short' : 'long']}`)
    .join(' ');
  return opts.andUp ? `${text} trở lên` : text;
}

export interface ServiceDuration {
  duration: number;
  enabled?: boolean;
  varies?: boolean;
  short?: boolean;
}

export function formatServiceDuration(s: ServiceDuration, opts: DurationOptions = {}): string {
  if (s.enabled === false) return 'Khoảng thời gian không cố định';
  return formatDuration(s.duration, { ...opts, andUp: s.varies, short: s.short });
}

// ---- bản gốc ----

export const LEGACY = {
  SEC_PER_DAY: 86400,
  AVG_DAYS_PER_MONTH: 30.43,
  AVG_DAYS_PER_YEAR: 365.242,
};

export function legacySplit(a: number) {
  const { SEC_PER_DAY, AVG_DAYS_PER_MONTH, AVG_DAYS_PER_YEAR } = LEGACY;
  return {
    years: Math.floor(a / (SEC_PER_DAY * AVG_DAYS_PER_YEAR)),
    months: Math.floor((a / (SEC_PER_DAY * AVG_DAYS_PER_MONTH)) % 12),
    days: Math.floor((a / SEC_PER_DAY) % AVG_DAYS_PER_MONTH),
    hours: Math.floor((a / 3600) % 24),
    minutes: Math.floor((a / 60) % 60),
    seconds: Math.floor(a % 60),
  };
}

export function legacyFormatDuration(a: number, andUp = false): string {
  const s = legacySplit(a);
  const cell = (n: number, label: string) => (n ? `${n} ${label}` : '');
  return [
    cell(s.years, 'năm'),
    cell(s.months, 'tháng'),
    cell(s.days, 'ngày'),
    cell(s.hours, 'giờ'),
    cell(s.minutes, 'phút'),
    cell(s.seconds, 'giây'),
    andUp ? 'trở lên' : '',
  ].join(' ');
}
```
:::

## Đi qua code

**Bỏ tháng và năm.** Đơn vị lớn nhất có thể chọn là tuần, vì tuần luôn đúng 7 ngày. Gói 365 ngày hiện "365 ngày" (mặc định lớn nhất là ngày) hoặc "52 tuần 1 ngày". Cần "1 năm" thì đó là thông tin của sản phẩm (gói theo năm), nên lưu kèm đơn vị, không suy từ số giây.

**Trừ dần thay vì chia lấy dư từng phần.** `splitDuration` lấy phần nguyên ở đơn vị lớn, trừ đi, rồi chuyển phần còn lại xuống. Vì mọi đơn vị là bội số nguyên của nhau, không có phần nào bị đếm hai lần hay biến mất.

**Làm tròn trước khi tách.** Với `smallest: 'minute'`, 59 phút 40 giây được làm tròn thành 60 phút trước, nên ra "1 giờ". Nếu tách trước rồi bỏ giây, kết quả là "59 phút", lệch gần một phút so với thực tế, và 59 phút 59 giây cũng ra "59 phút".

**Không bao giờ rỗng.** Không có phần nào khác 0 thì trả một phần 0 của đơn vị nhỏ nhất: "0 phút". Giao diện có thể quyết định hiện "Chưa nhập" thay vào đó, nhưng hàm định dạng không trả chuỗi trắng.

**`maxParts`.** Hiện "2 giờ 15 phút" thay vì "2 giờ 15 phút 30 giây" khi chỉ cần ước lượng. Lưu ý `maxParts` cắt chứ không làm tròn; muốn làm tròn thì chỉnh `smallest`.

**Đầu vào xấu thì ném lỗi.** Số âm, `NaN`, vô cực là lỗi của nơi gọi; hiện "NaN giờ" lên trang không giúp ai.

**`legacyFormatDuration`** giữ đúng phép tính gốc, kể cả cách ghép mẫu, để demo và test so sánh.

## Tại sao không làm cách khác?

**Sao không dùng `Intl.DurationFormat`?** Đó là cách đúng cho phần chữ (số ít số nhiều, dấu phân cách, kiểu ngắn dài theo ngôn ngữ). Nhưng nó chỉ định dạng, không tách: bạn vẫn phải đưa vào `{ hours: 1, minutes: 30 }`, và việc tách mới là chỗ sai. Bản viết lại trả mảng phần qua `splitDuration`, có thể đưa thẳng vào `Intl.DurationFormat` ở những trình duyệt có nó.

**Sao không giữ tháng với một ngày bắt đầu?** Với khoảng giữa hai ngày cụ thể (từ 31/1 tới 1/3), tính theo lịch là đúng, và series đã có bài riêng về chuyện đó. Thời lượng dịch vụ là một độ dài không gắn ngày, nên không có lịch để tính.

**Sao không dùng 30 ngày cho tháng và 365 cho năm, như nhiều thư viện?** Khi đó 12 tháng là 360 ngày, khác năm 5 ngày, và vẫn có khoảng mà "năm" và "tháng" không khớp nhau. Bất kỳ cặp số nào mà năm không đúng bằng mười hai tháng đều có khoảng hỏng; dùng chung một hằng số cho cả hai thì hết lệch nhưng "1 năm" lại không phải 365 ngày. Tránh hẳn tháng là cách duy nhất không phải giải thích.

## Edge case và cạm bẫy

- **Giây lẻ.** Số giây từ phép trừ hai mốc thời gian có thể là số thực; làm tròn ở `smallest` xử lý luôn.
- **Đổi giờ mùa hè.** Một "ngày" 86400 giây không phải lúc nào cũng là một ngày lịch. Với thời lượng dịch vụ thì không sao; với "còn 3 ngày nữa tới lịch hẹn" thì nên tính theo lịch.
- **Số ít số nhiều.** Tiếng Việt không đổi chữ theo số, nên bản viết lại để nhãn cố định. Đa ngôn ngữ thì dùng `Intl.PluralRules` hoặc `Intl.DurationFormat`.
- **Kiểu ngắn.** `short: true` dùng "g", "ph", "gi"; nên kiểm với người dùng trước khi dùng các chữ tắt tự đặt.
- **Thời lượng rất lớn.** `Number.MAX_SAFE_INTEGER` giây vẫn tách đúng; đơn vị lớn nhất là tuần nên con số tuần sẽ dài.

## Dùng trong dự án

```ts
formatDuration(5400);                                   // "1 giờ 30 phút"
formatDuration(3580);                                   // "1 giờ" (làm tròn tới phút)
formatDuration(3580, { smallest: 'second' });           // "59 phút 40 giây"
formatDuration(90061, { maxParts: 2 });                 // "1 ngày 1 giờ"
formatServiceDuration({ duration: 2700, varies: true }); // "45 phút trở lên"
```

Nếu dữ liệu cũ đã lưu theo "tháng" (gói tập 3 tháng), lưu đơn vị cùng con số và hiện đúng chữ đó, đừng đổi ra giây rồi đổi ngược.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { formatDuration, formatServiceDuration, legacyFormatDuration, splitDuration } from './durationFormat';

describe('durationFormat', () => {
  it('bản gốc: 365 ngày ra 11 tháng 30 ngày, 365,2 ngày mất cả năm', () => {
    expect(legacyFormatDuration(365 * 86400).trim()).toBe('11 tháng 30 ngày');
    expect(legacyFormatDuration(Math.round(365.2 * 86400)).trim()).toBe('4 giờ 48 phút');
    expect(legacyFormatDuration(31 * 86400).trim()).toBe('1 tháng');
  });

  it('bản gốc để lại dấu cách thừa và trả chuỗi trắng cho 0', () => {
    expect(legacyFormatDuration(5400)).toBe('   1 giờ 30 phút  ');
    expect(legacyFormatDuration(0).trim()).toBe('');
  });

  it('bản mới tách bằng số nguyên, không có tháng', () => {
    expect(formatDuration(365 * 86400)).toBe('365 ngày');
    expect(formatDuration(365 * 86400, { largest: 'week' })).toBe('52 tuần 1 ngày');
    expect(formatDuration(5400)).toBe('1 giờ 30 phút');
  });

  it('làm tròn tới đơn vị nhỏ nhất trước khi tách', () => {
    expect(formatDuration(59 * 60 + 40)).toBe('1 giờ');
    expect(formatDuration(59 * 60 + 40, { smallest: 'second' })).toBe('59 phút 40 giây');
    expect(formatDuration(0)).toBe('0 phút');
  });

  it('maxParts cắt bớt phần, đầu vào xấu thì ném lỗi', () => {
    expect(splitDuration(90061, { smallest: 'second', maxParts: 2 })).toEqual([
      { unit: 'day', value: 1 },
      { unit: 'hour', value: 1 },
    ]);
    expect(() => formatDuration(-1)).toThrow(RangeError);
    expect(() => formatDuration(Number.NaN)).toThrow(RangeError);
  });

  it('thời lượng dịch vụ: trở lên và không cố định', () => {
    expect(formatServiceDuration({ duration: 2700, varies: true })).toBe('45 phút trở lên');
    expect(formatServiceDuration({ duration: 2700, enabled: false })).toBe('Khoảng thời gian không cố định');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Intl.DurationFormat`** (ES2025) định dạng một bản ghi `{ hours, minutes, … }` theo ngôn ngữ, kiểu `long`, `short`, `narrow`, `digital`; phần tách số giây vẫn là việc của bạn.
- **`Temporal.Duration`** có `round({ largestUnit, smallestUnit, relativeTo })`: muốn có tháng và năm thì bắt buộc truyền `relativeTo`, đúng vì lý do ở trên.
- **date-fns `formatDuration` và `intervalToDuration`** tách khoảng giữa hai ngày theo lịch; **Luxon `Duration.shiftTo`** đổi đơn vị và dùng tháng 30 ngày khi không có mốc.
- **ISO 8601 duration** (`P1Y2M3DT4H`) lưu tháng và năm như đơn vị riêng, không quy ra giây.
- Trong series: [khoảng cách giữa hai ngày theo lịch](/blogs/facebook-calendar-period-diff), [mốc thời gian tương đối](/blogs/facebook-relative-timestamp), [giờ treo tường khi đổi giờ mùa hè](/blogs/facebook-dst-wall-clock-gap-overlap).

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
- **#285 Thời lượng không dùng tháng trung bình** (bài này)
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




