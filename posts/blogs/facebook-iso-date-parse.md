---
title: 'Học từ Facebook #295: Tự đọc chuỗi ISO 8601: phần lẻ của giây qua số thực mất một mili giây, "2026-1-5" thành tháng 3 năm sau, dấu cách làm mất giờ, và thiếu múi thì lặng lẽ thành UTC'
description: 'Facebook có module ISODateString tự tách chuỗi ngày giờ ISO 8601 thành năm, tháng, ngày, giờ và độ lệch, dùng cho các kiểu ngày giờ cục bộ. Cách tách bằng xoá ký tự rồi cắt chuỗi rất ngắn, nhưng đọc sai năm loại chuỗi mà không báo gì. Bài này đọc cách làm đó và viết lại bằng biểu thức chính quy chặt, kiểm từng thành phần, đọc phần lẻ như chuỗi và không đoán múi giờ.'
date: '2026-12-24T18:50'
series: facebook
seriesOrder: 295
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-iso-date-parse.png
tags: ['facebook', 'date', 'iso-8601', 'parsing', 'timezone']
---

`new Date('2026-12-14T10:00')` cho giờ địa phương, `new Date('2026-12-14')` cho nửa đêm UTC, và `new Date('2026-12-14 10:00')` thì tuỳ trình duyệt. Đó là lý do nhiều codebase lớn tự viết hàm đọc ISO 8601 thay vì tin `Date`. Tự viết thì kiểm soát được, nhưng cũng phải tự lo mọi chỗ mà `Date` vốn đã lo.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), module `ISODateString` tách chuỗi thành thành phần ngày, thành phần giờ và độ lệch múi giờ; một hàm `parseISODate` đi kèm ghép chúng thành mốc thời gian. Theo những gì tôi thấy, các kiểu ngày giờ cục bộ (`LocalDateTime`, `TimeOfDay`) dùng nó trong `fromISOString`. Cách tách là xoá dấu gạch rồi cắt theo vị trí: ngắn, nhanh, và không có bước nào nói "chuỗi này sai".

> [!TIP]
> **Tóm tắt**
> - Phần ngày bỏ hết `-` và `+` rồi cắt 4, 2, 2 ký tự; phần giờ bỏ hai dấu `:` rồi cắt 2, 2, phần còn lại qua `parseFloat`.
> - Lệch 1: `.13` giây thành `1000 × (1.13 − 1) = 129.999…`, `Math.floor` ra 129 mili giây.
> - Lệch 2: "2026-1-5" thành "202615": tháng 15, ngày mặc định 1, `Date.UTC` cuộn sang 01/03/2027. "2026-02-30" thành 02/03.
> - Lệch 3: chỉ tìm chữ "T", nên "2026-12-14 10:30:00+07:00" (dạng dấu cách mà RFC 3339 cho phép) mất cả giờ lẫn múi, thành nửa đêm UTC.
> - Lệch 4: không có múi giờ thì độ lệch là 0, tức UTC, không ai được hỏi.
> - Bản viết lại: tách bằng biểu thức chính quy chặt, đọc phần lẻ như chuỗi, kiểm số ngày của tháng, nhận "T" hoặc dấu cách, và chuỗi thiếu múi thì trả `null` trừ khi người gọi nói rõ giả định.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/iso-date-parse" title="Demo Đọc chuỗi ISO 8601" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/iso-date-parse" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/isoDateParse.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/isoDateParse.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Gõ một chuỗi vào ô hoặc bấm một trong bảy mẫu. Dòng "Gốc:" là kết quả của cách tách cũ, "Mới:" là bản viết lại (dạng `toISOString`, giờ UTC), "Thành phần:" là năm, tháng, ngày, giờ, mili giây và độ lệch mà bản mới đọc được. Mẫu "2026-12-14T10:00:01.13Z" cho ".129Z" ở bản gốc và ".130Z" ở bản mới; "2026-1-5" cho "2027-03-01" ở bản gốc và "không hợp lệ" ở bản mới. Nút "Thiếu múi thì không đoán" đổi thành "Thiếu múi thì coi là +07:00": với "2026-12-14T10:00", bản mới chuyển từ "thiếu múi giờ (không đoán)" sang 03:00 UTC, còn bản gốc luôn là 10:00 UTC. Ô "Mẫu đọc khác nhau" là 5/7 ở cả hai chế độ.

## Facebook làm thế nào?

Phần ngày và phần giờ, rút gọn và đặt lại tên:

```js
// ISODateString (rút gọn, tên đặt lại)
function dateParts(s) {
  const digits = s.replace(/-|\+/g, '');
  const wide = digits.length === 10 ? 2 : 0;          // năm sáu chữ số
  const sign = s.indexOf('-') === 0 ? -1 : 1;
  return {
    year: sign * Number(digits.substring(0, 4 + wide)),
    month: Number(digits.substring(4 + wide, 6 + wide)) || 1,
    day: Number(digits.substring(6 + wide, 8 + wide)) || 1,
  };
}
function timeParts(s) {
  const t = s.replace(':', '').replace(':', '');
  const sec = parseFloat(t.substring(4)) || 0;
  const second = Math.floor(sec);
  return { hour: +t.substring(0, 2) || 0, minute: +t.substring(2, 4) || 0, second,
           millisecond: Math.floor(1000 * (sec - second)) };
}
```

Múi giờ và chỗ tách ba phần:

```js
function offsetSeconds(s) {
  if (!s || s === 'Z') return 0;                       // không có múi cũng là 0
  const t = s.replace(':', '');
  const sign = t[0] === '+' ? 1 : -1;
  return sign * (3600 * (+t.substring(1, 3) || 0) + 60 * (+t.substring(3, 5) || 0));
}
function parseParts(s) {
  const ti = s.indexOf('T');
  const zi = ti !== -1 ? Math.max(s.indexOf('+', ti), s.indexOf('-', ti)) : -1;
  const date = ti !== -1 ? s.substring(0, ti) : s;
  const time = zi !== -1 ? s.substring(ti + 1, zi) : ti !== -1 ? s.substring(ti + 1) : '';
  return { ...dateParts(date), ...timeParts(time), offset: offsetSeconds(zi !== -1 ? s.substring(zi) : '') };
}
```

Sau đó các thành phần được ghép bằng `Date.UTC(...)` rồi trừ độ lệch.

## Bên trong: cắt theo vị trí thì vị trí phải đúng

Cách "xoá ký tự phân cách rồi cắt" giả định mọi thành phần có đúng số chữ số. ISO 8601 đòi điều đó, nhưng dữ liệu thật thì không: "2026-1-5" do người gõ hay do một hàm `${y}-${m}-${d}` thiếu đệm số 0. Sau khi xoá dấu gạch, "202615" không còn ranh giới: tháng là "15", ngày là chuỗi rỗng nên thành 1. `Date.UTC(2026, 14, 1)` không báo lỗi tháng 15 mà cuộn sang tháng 3 năm sau. Cùng cơ chế, "2026-02-30" thành 2 tháng 3.

Phần lẻ của giây đi qua số thực hai lần: `parseFloat("01.13")` là 1.13, không biểu diễn chính xác được trong nhị phân, và `1.13 − 1` là 0.12999999999999989. Nhân 1000 rồi `Math.floor` cho 129. Lỗi một mili giây hiếm khi ai thấy, cho tới khi hai mốc thời gian lẽ ra bằng nhau không bằng, hoặc một bản ghi "10:00:01.130" được đọc lại thành "10:00:01.129" và ghi đè.

Chuỗi có dấu cách thay cho "T" là dạng RFC 3339 cho phép và là dạng mặc định của nhiều cơ sở dữ liệu. `indexOf('T')` trả −1, cả chuỗi bị coi là phần ngày; phần ngày xoá dấu gạch và cộng, rồi cắt 8 chữ số đầu. Giờ và múi bị bỏ đi không một dấu vết.

Không có múi giờ thì `offsetSeconds('')` trả 0. Đọc "2026-12-14T10:00" là 10:00 UTC. Có thể code gọi biết chắc dữ liệu luôn là UTC; nhưng hàm không cho cơ hội nói ra điều đó, và chuỗi từ form nhập của người dùng ở TP.HCM sẽ lệch 7 tiếng.

## Viết lại

::: spoiler `src/lib/isoDateParse.ts`: đọc ISO 8601 chặt, không qua số thực, không đoán múi giờ
```ts /**
 * Đọc chuỗi ngày giờ ISO 8601 thành các thành phần, kiểm từng phần, không dùng số thực.
 *
 * Viết lại từ ISODateString + parseISODate trong bundle Facebook.
 * `legacy*` chép lại cách cũ: phần lẻ của giây tính bằng số thực, ngày tháng không kiểm,
 * thiếu múi giờ thì coi là UTC, dấu cách thay cho "T" làm mất phần giờ.
 */

export interface IsoParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  /** Độ lệch so với UTC tính bằng phút; null khi chuỗi không ghi múi giờ. */
  offsetMinutes: number | null;
}

// ---------- Bản cũ (rút gọn, tên đặt lại) ----------

export function legacyDateParts(s: string) {
  const digits = s.replace(/-|\+/g, '');
  const wide = digits.length === 10 ? 2 : 0; // năm 6 chữ số
  const sign = s.indexOf('-') === 0 ? -1 : 1;
  return {
    year: sign * Number(digits.substring(0, 4 + wide)),
    month: Number(digits.substring(4 + wide, 6 + wide)) || 1,
    day: Number(digits.substring(6 + wide, 8 + wide)) || 1,
  };
}

export function legacyTimeParts(s: string) {
  const t = s.replace(':', '').replace(':', '');
  const hour = +t.substring(0, 2) || 0;
  const minute = +t.substring(2, 4) || 0;
  const sec = parseFloat(t.substring(4)) || 0;
  const second = Math.floor(sec);
  return { hour, minute, second, millisecond: Math.floor(1000 * (sec - second)) };
}

/** Trả về giây lệch so với UTC, như bản cũ. */
export function legacyOffsetSeconds(s: string): number {
  if (!s || s === 'Z') return 0;
  const t = s.replace(':', '');
  const sign = t[0] === '+' ? 1 : -1;
  return sign * (3600 * (+t.substring(1, 3) || 0) + 60 * (+t.substring(3, 5) || 0));
}

export function legacyParseParts(s: string) {
  const ti = s.indexOf('T');
  const zi = ti !== -1 ? Math.max(s.indexOf('+', ti), s.indexOf('-', ti)) : -1;
  const date = ti !== -1 ? s.substring(0, ti) : s;
  const time = zi !== -1 ? s.substring(ti + 1, zi) : ti !== -1 ? s.substring(ti + 1) : '';
  const zone = zi !== -1 ? s.substring(zi) : '';
  return { ...legacyDateParts(date), ...legacyTimeParts(time), offset: legacyOffsetSeconds(zone) };
}

export function legacyParseIsoDate(s: string): Date {
  const p = legacyParseParts(s);
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, p.millisecond) - 1000 * p.offset);
}

// ---------- Bản mới ----------

const DATE_RE = /^([+-]\d{6}|\d{4})(?:-(\d{2})(?:-(\d{2}))?|(\d{2})(\d{2}))?$/;
const TIME_RE = /^(\d{2})(?::?(\d{2})(?::?(\d{2})(?:[.,](\d+))?)?)?$/;
const ZONE_RE = /^(?:Z|([+-])(\d{2})(?::?(\d{2}))?)$/;

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export interface ParseOptions {
  /** Cho phép dấu cách thay cho "T" (dạng RFC 3339 cho phép). Mặc định có. */
  allowSpace?: boolean;
}

/** Đọc chặt; sai ở đâu cũng trả null thay vì đoán. */
export function parseIso(text: string, opts: ParseOptions = {}): IsoParts | null {
  const s = text.trim();
  const sep = opts.allowSpace === false ? /T/ : /[T ]/;
  const m0 = sep.exec(s);
  const datePart = m0 ? s.slice(0, m0.index) : s;
  let rest = m0 ? s.slice(m0.index + 1) : '';

  const d = DATE_RE.exec(datePart);
  if (!d) return null;
  const year = Number(d[1]);
  const month = Number(d[2] ?? d[4] ?? 1);
  const day = Number(d[3] ?? d[5] ?? 1);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;

  let hour = 0;
  let minute = 0;
  let second = 0;
  let millisecond = 0;
  let offsetMinutes: number | null = null;
  if (m0) {
    const zi = rest.search(/[Z+-]/);
    const zone = zi === -1 ? '' : rest.slice(zi);
    rest = zi === -1 ? rest : rest.slice(0, zi);
    const t = TIME_RE.exec(rest);
    if (!t) return null;
    hour = Number(t[1]);
    minute = Number(t[2] ?? 0);
    second = Number(t[3] ?? 0);
    // Phần lẻ đọc như chuỗi: "13" → 130, "5" → 500, "123456" → 123. Không qua số thực.
    millisecond = t[4] ? Number((t[4] + '00').slice(0, 3)) : 0;
    const endOfDay = hour === 24 && minute === 0 && second === 0 && millisecond === 0;
    if ((hour > 23 && !endOfDay) || minute > 59 || second > 59) return null;
    if (zone) {
      const z = ZONE_RE.exec(zone);
      if (!z) return null;
      if (zone === 'Z') offsetMinutes = 0;
      else {
        const hh = Number(z[2]);
        const mm = Number(z[3] ?? 0);
        if (hh > 23 || mm > 59) return null;
        offsetMinutes = (z[1] === '-' ? -1 : 1) * (hh * 60 + mm);
      }
    }
  }
  return { year, month, day, hour, minute, second, millisecond, offsetMinutes };
}

export interface ToDateOptions {
  /** Khi chuỗi không ghi múi giờ: dùng độ lệch này (phút). Không đặt thì trả null để người gọi tự quyết. */
  assumeOffsetMinutes?: number;
}

/** Thành phần → Date. Chuỗi không có múi giờ mà không nói rõ giả định thì trả null. */
export function isoToDate(p: IsoParts, opts: ToDateOptions = {}): Date | null {
  const off = p.offsetMinutes ?? opts.assumeOffsetMinutes;
  if (off === undefined) return null;
  const utc = new Date(0);
  utc.setUTCFullYear(p.year, p.month - 1, p.day);
  utc.setUTCHours(p.hour, p.minute, p.second, p.millisecond);
  return new Date(utc.getTime() - off * 60_000);
}

export function parseIsoDate(text: string, opts: ParseOptions & ToDateOptions = {}): Date | null {
  const p = parseIso(text, opts);
  return p ? isoToDate(p, opts) : null;
}
```
:::

## Đi qua code

**Ba biểu thức chính quy.** `DATE_RE` nhận năm 4 chữ số hoặc năm mở rộng `±YYYYYY`, rồi tháng và ngày ở dạng mở rộng (`-MM-DD`) hoặc dạng gọn (`MMDD`). `TIME_RE` nhận `HH`, `HH:MM`, `HH:MM:SS` và phần lẻ sau dấu chấm hoặc dấu phẩy, có hay không có dấu hai chấm. `ZONE_RE` nhận `Z`, `±HH`, `±HHMM`, `±HH:MM`. Mỗi biểu thức neo `^…$`, nên chữ thừa là lỗi.

**Tách ngày và giờ** ở chữ "T" hoặc dấu cách đầu tiên (`allowSpace: false` để chỉ nhận "T"). Trong phần giờ, ký tự `Z`, `+` hoặc `-` đầu tiên mở đầu múi giờ.

**Phần lẻ đọc như chuỗi.** "13" đệm thành "1300", cắt ba ký tự "130". "5" thành "500". "123456" thành "123" (cắt, không làm tròn; theo tôi biết `Date.parse` của V8 cũng cắt phần thừa).

**Kiểm thành phần.** Tháng 1–12, ngày không quá `daysInMonth` (luật năm nhuận Gregory), giờ 0–23, phút và giây 0–59. `24:00:00` được nhận như "cuối ngày" theo ISO 8601 và thành 00:00 ngày hôm sau. Giây nhuận (`:60`) không được nhận vì `Date` không biểu diễn được.

**`parseIso` trả thành phần, `isoToDate` mới quyết định mốc thời gian.** Chuỗi không có múi trả `offsetMinutes: null`. `isoToDate` trả `null` nếu người gọi không truyền `assumeOffsetMinutes`. Như vậy câu hỏi "giờ này ở múi nào" phải được trả lời ở nơi gọi, nơi biết dữ liệu đến từ đâu. Chuỗi chỉ có ngày ("2026-12-14") cũng không có múi; đọc nó như một ngày thì dùng thẳng `parseIso`.

**`setUTCFullYear`** thay cho `Date.UTC` để năm 0–99 không bị hiểu thành 1900–1999.

## Tại sao không làm cách khác?

- **`new Date(text)` / `Date.parse`.** Đặc tả ECMAScript chỉ bảo đảm định dạng "Date Time String Format" (một tập con của ISO 8601). Dạng có dấu cách, dạng gọn "20261214T103000", dấu phẩy thập phân đều phụ thuộc trình duyệt. Và quy tắc "chỉ ngày là UTC, có giờ mà thiếu múi là giờ địa phương" là cái bẫy nổi tiếng.
- **Một biểu thức chính quy lớn cho cả chuỗi.** Làm được, nhưng khó đọc và khó báo lỗi ở phần nào. Ba biểu thức nhỏ dễ kiểm hơn.
- **Đọc phần lẻ bằng `Math.round` thay cho `Math.floor`.** Sửa được 0.129999 thành 130, nhưng "999999" micro giây thành 1000 mili giây và phải nhớ sang giây. Đọc chuỗi không có vấn đề đó.
- **Mặc định coi thiếu múi là giờ địa phương.** Nhất quán với `Date`, nhưng phụ thuộc máy đang chạy: test ở CI (UTC) và ở máy dev (UTC+7) cho hai kết quả.

## Edge case và cạm bẫy

- **Năm mở rộng.** "+002026" là năm 2026, "-000001" là năm 2 TCN theo ISO (năm 0 là 1 TCN). Năm 4 chữ số luôn dương.
- **Tuần và ngày thứ tự** ("2026-W51-1", "2026-348") là dạng ISO 8601 hợp lệ mà cả hai bản đều không nhận; bản mới trả `null` thay vì đọc sai.
- **Độ lệch lạ.** "+14:00" (Kiribati) hợp lệ; "+24:00" bị từ chối. Bản mới không giới hạn ±14 vì theo tôi biết dữ liệu lịch sử có độ lệch lẻ như +05:53.
- **Khoảng trắng.** Bản mới `trim()` hai đầu nhưng không nhận khoảng trắng giữa các thành phần.
- **Giờ địa phương không tồn tại.** "2026-03-08T02:30" ở New York rơi vào khe đổi giờ; `assumeOffsetMinutes` là một độ lệch cố định nên không gặp chuyện này. Muốn gán múi IANA, đọc thành phần rồi đổi bằng cách trong bài [giờ treo tường quanh lúc đổi giờ](/blogs/facebook-dst-wall-clock-gap-overlap).

## Dùng trong dự án

```ts
import { parseIso, parseIsoDate } from './isoDateParse';

// Dữ liệu API luôn có múi: thiếu là lỗi.
const at = parseIsoDate(row.created_at);
if (!at) throw new Error(`created_at sai định dạng: ${row.created_at}`);

// Ô nhập của người dùng ở TP.HCM: nói rõ giả định.
const local = parseIsoDate(input.value, { assumeOffsetMinutes: 7 * 60 });

// Chỉ cần ngày: không đổi sang mốc thời gian.
const day = parseIso('2026-12-14'); // { year: 2026, month: 12, day: 14, ..., offsetMinutes: null }
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { legacyParseIsoDate, parseIso, parseIsoDate } from './isoDateParse';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

describe('isoDateParse', () => {
  it('phần lẻ của giây không mất một mili giây', () => {
    expect(iso(parseIsoDate('2026-12-14T10:00:01.13Z'))).toBe('2026-12-14T10:00:01.130Z');
    expect(iso(legacyParseIsoDate('2026-12-14T10:00:01.13Z'))).toBe('2026-12-14T10:00:01.129Z');
  });

  it('ngày sai thì báo, không cuộn', () => {
    expect(parseIso('2026-1-5')).toBe(null);
    expect(parseIso('2026-02-30')).toBe(null);
    expect(iso(legacyParseIsoDate('2026-1-5'))).toBe('2027-03-01T00:00:00.000Z');
    expect(parseIso('2024-02-29')).toMatchObject({ month: 2, day: 29 });
  });

  it('dấu cách thay cho T vẫn giữ giờ và múi', () => {
    expect(iso(parseIsoDate('2026-12-14 10:30:00+07:00'))).toBe('2026-12-14T03:30:00.000Z');
    expect(iso(legacyParseIsoDate('2026-12-14 10:30:00+07:00'))).toBe('2026-12-14T00:00:00.000Z');
  });

  it('thiếu múi thì không đoán', () => {
    expect(parseIsoDate('2026-12-14T10:00')).toBe(null);
    expect(iso(parseIsoDate('2026-12-14T10:00', { assumeOffsetMinutes: 420 }))).toBe('2026-12-14T03:00:00.000Z');
    expect(parseIso('2026-12-14T10:00')?.offsetMinutes).toBe(null);
  });

  it('dạng gọn và cuối ngày', () => {
    expect(iso(parseIsoDate('20261214T103000+0700'))).toBe('2026-12-14T03:30:00.000Z');
    expect(iso(parseIsoDate('2026-12-14T24:00:00Z'))).toBe('2026-12-15T00:00:00.000Z');
    expect(parseIso('2026-12-14T24:00:01Z')).toBe(null);
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Temporal.Instant.from`** đòi có múi giờ và báo lỗi khi thiếu; **`Temporal.PlainDateTime.from`** nhận chuỗi không múi và không gán múi nào. Đó đúng là cách tách mà bản viết lại bắt chước bằng `parseIso` và `isoToDate`.
- **date-fns `parseISO`** nhận dạng mở rộng và dạng gọn, coi thiếu múi là giờ địa phương; ngày sai trả `Invalid Date`.
- **Luxon `DateTime.fromISO`** có tuỳ chọn `zone` để nói rõ giả định, và `setZone: true` để giữ độ lệch trong chuỗi.
- **RFC 3339** là hồ sơ hẹp của ISO 8601 cho internet: bắt buộc có múi (hoặc `-00:00` cho "không rõ"), cho phép dấu cách thay "T".
- Trong series: [mốc thời gian phụ đề](/blogs/facebook-caption-timestamps), [đổi số giây ra chữ bằng tháng trung bình](/blogs/facebook-duration-average-month), [khoảng cách giữa hai ngày theo lịch](/blogs/facebook-calendar-period-diff).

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
- **#295 Tự đọc chuỗi ISO 8601** (bài này)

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




