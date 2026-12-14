---
title: 'Học từ Facebook #288: Định dạng mốc phụ đề bằng new Date(ms): phút thứ 62 hiện "02:05", "1:02.5" đọc thành 62.005 ms, và lỗi trả về 0'
description: 'TimeFormatUtil của Facebook định dạng mốc thời gian cho trình sửa phụ đề (mm:ss.mmm, SRT HH:MM:SS,mmm) bằng cách tạo Date từ số mili giây rồi lấy phút, giây theo UTC, và đọc mốc người dùng gõ bằng regex với parseInt. Bài này đọc cách làm đó, ba chỗ lệch (mm:ss nuốt phần giờ, phần lẻ ".5" bị hiểu là 5 ms, đầu vào sai và "00:00.000" cùng ra 0), và viết lại bằng số nguyên mili giây có kiểm phạm vi và trả null khi không đọc được.'
date: '2026-12-24T17:40'
series: facebook
seriesOrder: 288
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-caption-timestamps.png
tags: ['facebook', 'captions', 'srt', 'webvtt', 'javascript']
---

Video đăng lên Facebook có thể kèm phụ đề, và trình sửa phụ đề cho chỉnh từng câu: câu này hiện từ 00:01.234 tới 00:03.500. Mốc thời gian đi theo hai chiều. Hiển thị: một số mili giây thành chuỗi. Nhập: người dùng gõ chuỗi, ứng dụng đọc ra mili giây. Xuất file thì cần đúng định dạng SRT `00:01:02,500`.

`TimeFormatUtil` trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) làm cả ba việc trong khoảng bốn mươi dòng. Phía định dạng mượn hàm định dạng ngày giờ có sẵn: tạo một `Date` từ số mili giây, rồi in phút, giây, mili giây theo UTC. Phía đọc dùng một regex và `parseInt`. Cả hai chạy đúng với video ngắn và đầu vào gọn gàng, và lệch ở những trường hợp mà trình sửa phụ đề gặp thường xuyên.

> [!TIP]
> **Tóm tắt**
> - Định dạng: `formatDate(new Date(ms), 'i:s.X', { utc: true })` cho ô nhập, `'H:i:s,X'` cho SRT, `'i:s'` cho mm:ss. `i` là phút, `s` là giây, `X` là mili giây ba chữ số, `H` là giờ.
> - Đọc: chuỗi khớp `^\d*:\d*\.\d*$` thì tách ở `.` và `:`, cộng `parseInt` các phần; không khớp hoặc ra `NaN` thì trả `0`.
> - Chỗ lệch 1: `mm:ss.mmm` không có giờ, nên mốc 1:02:05 hiện "02:05.000". SRT có giờ nhưng quay vòng sau 24 giờ, và số âm thành "23:59:59,500".
> - Chỗ lệch 2: phần lẻ đọc bằng `parseInt` nên ".5" là 5 ms, không phải 500 ms; giây trên 59 vẫn được nhận.
> - Chỗ lệch 3: chuỗi không đọc được, chuỗi có giờ và "00:00.000" đều ra `0`.
> - Bản viết lại tính bằng số nguyên, tự thêm giờ khi cần, đọc `[hh:]mm:ss[.,]f` với 1 tới 3 chữ số lẻ, kiểm phút giây dưới 60, và trả `null` khi sai.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/caption-timestamps" title="Demo mốc thời gian phụ đề" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/caption-timestamps" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/captionTime.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/captionTime.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có bốn mốc: câu đầu ở 1234,6 ms, phút thứ 59, mốc 1 giờ 2 phút 5 giây và một buổi phát trực tiếp dài 25 giờ. Ở kiểu "mm:ss.mmm", ô "Mốc hiển thị sai (gốc)" báo 3: câu đầu bị cắt thành ".234" thay vì làm tròn lên ".235", mốc 1 giờ hiện "02:05.000", mốc 25 giờ hiện "00:05.000". Chọn "SRT" hoặc "WebVTT" thì còn 2: mốc 25 giờ thành "00:00:05" ở bản gốc. Ô nhập bên dưới mặc định "1:02.5": "Gốc đọc được" là 62005, "Mới đọc được" là 62500. Bấm "1:75.0" để thấy bản gốc nhận 75 giây; bấm ":." hoặc "abc" để thấy bản gốc trả 0 còn bản mới báo "không hợp lệ"; "1:02:03.000" có giờ thì bản gốc cũng trả 0.

## Facebook làm thế nào?

Module là một đối tượng duy nhất với bốn phương thức. Rút gọn, đặt lại tên:

```js
// TimeFormatUtil (rút gọn, tên đặt lại)
const opts = { skipPatternLocalization: true, utc: true };

const formatTime   = (ms) => formatDate(new Date(ms), 'i:s.X', opts);    // 01:02.500
const formatSrt    = (ms) => formatDate(new Date(ms), 'H:i:s,X', opts);  // 00:01:02,500
const formatMmSs   = (ms) => formatDate(new Date(ms), 'i:s', opts);      // 01:02

function parseTime(text) {
  if (/^\d*:\d*\.\d*$/.test(text)) {
    const [left, frac] = text.split('.');
    const [m, s] = left.split(':');
    const ms = parseInt(frac, 10) + (parseInt(m, 10) * 60 + parseInt(s, 10)) * 1000;
    return ms ? ms : 0;
  }
  return 0;
}
```

`formatDate` là hàm định dạng ngày giờ chung của Facebook, nhận mẫu kiểu PHP. Trong bảng ký hiệu của nó, `X` là `padNumber(milliseconds, 3)`, `i` và `s` là phút và giây hai chữ số, `H` là giờ hai chữ số. `utc: true` để múi giờ của máy không làm lệch giờ. `skipPatternLocalization` để mẫu không bị đổi theo ngôn ngữ.

## Bên trong: Date không phải đồng hồ bấm giờ

Ý tưởng nghe gọn: mốc 62.500 ms tính từ đầu video, coi như 62.500 ms tính từ 1/1/1970 lúc 0 giờ UTC, thì giờ phút giây của thời điểm đó chính là giờ phút giây của mốc. Đúng, với ba điều kiện ngầm.

**Mốc dưới 60 phút, nếu mẫu không có giờ.** Mẫu `i:s.X` chỉ in phút trong giờ (0 tới 59). Mốc 3.725.000 ms là 01:02:05 UTC; phần giờ bị bỏ, hiện "02:05.000". Trên trình sửa phụ đề cho video dài, mọi câu sau phút thứ 60 hiện sai giờ, và câu ở 1:02:05 trông như nằm trước câu ở 0:59:00.

**Mốc dưới 24 giờ.** Mẫu SRT có giờ, nhưng `H` là giờ trong ngày. Mốc 25 giờ 5 giây là 01:00:05 ngày 2/1/1970, in ra "01:00:05,000". Video thường không dài vậy; bản ghi một buổi phát trực tiếp nhiều giờ thì có thể.

**Mốc không âm.** `new Date(-500)` là 23:59:59,500 ngày 31/12/1969. Mốc âm là lỗi của nơi gọi (dịch phụ đề sớm hơn quá mức), nhưng hàm định dạng không báo gì, nó in một mốc gần cuối ngày.

Ngoài ra, `Date` cắt phần lẻ của mili giây thay vì làm tròn, nên 1234,6 ms thành ".234".

**Phía đọc.** Regex `^\d*:\d*\.\d*$` cho phép mọi phần rỗng: `":."` khớp. Sau đó `parseInt('')` ra `NaN`, tổng ra `NaN`, và `NaN ? NaN : 0` trả `0`. Ba chuyện cộng lại:

| Người dùng gõ | Bản gốc | Đúng ra |
| --- | --- | --- |
| `01:02.500` | 62500 | 62500 |
| `1:02.5` | 62005 | 62500 |
| `1:75.0` | 135000 | không hợp lệ |
| `1:02:03.000` | 0 | 3723000 |
| `:.` | 0 | không hợp lệ |
| `00:00.000` | 0 | 0 |

`.5` là năm phần mười giây, tức 500 ms. `parseInt('5')` là 5. Người dùng gõ tắt "1:02.5" và câu phụ đề lệch gần nửa giây. Giây 75 được nhận và cộng dồn, nên "1:75.0" thành 2:15. Chuỗi có giờ không khớp regex, nên bị đọc thành 0, dù chính `formatSrt` in ra chuỗi có giờ. Cuối cùng, kết quả `0` không cho nơi gọi biết người dùng gõ đầu video hay gõ sai.

## Viết lại

::: spoiler `src/lib/captionTime.ts`: định dạng và đọc mốc phụ đề bằng số nguyên mili giây
```ts /**
 * Định dạng và đọc mốc thời gian của phụ đề: `mm:ss.mmm` cho ô nhập, `HH:MM:SS,mmm` cho SRT, `HH:MM:SS.mmm` cho
 * WebVTT.
 *
 * - Tính bằng số nguyên mili giây, không đi qua `Date`, nên không có múi giờ và không quay vòng sau 60 phút hay 24 giờ.
 * - `mm:ss` và `mm:ss.mmm` tự thêm phần giờ khi mốc từ một giờ trở lên (`hours: 'auto'`), thay vì nuốt mất giờ.
 * - Số âm, `NaN` hay vô cực ném `RangeError`: mốc phụ đề không có giá trị âm.
 * - `parseClock` nhận `[hh:]mm:ss[.,]f` với 1 tới 3 chữ số phần lẻ, hiểu `.5` là 500 ms, kiểm phút và giây dưới 60,
 *   trả `null` khi sai, để phân biệt "0" với "không đọc được".
 *
 * `legacyFormat` và `legacyParse` tái hiện bản gốc: định dạng bằng `new Date(ms)` theo UTC rồi lấy phút, giây,
 * mili giây; đọc bằng regex `^\d*:\d*\.\d*$` và `parseInt` từng phần, lỗi thì trả `0`.
 *
 * Ý tưởng từ TimeFormatUtil của Facebook. Đây là bản viết lại.
 */

export type ClockStyle = 'mm:ss.mmm' | 'mm:ss' | 'srt' | 'vtt';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function formatClock(ms: number, style: ClockStyle = 'mm:ss.mmm', hours: 'auto' | 'always' = 'auto'): string {
  if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`Mốc thời gian không hợp lệ: ${ms}`);
  const total = Math.round(ms);
  const milli = total % 1000;
  const sec = Math.floor(total / 1000) % 60;
  const min = Math.floor(total / 60000) % 60;
  const hr = Math.floor(total / 3600000);
  if (style === 'srt' || style === 'vtt') {
    return `${pad(hr)}:${pad(min)}:${pad(sec)}${style === 'srt' ? ',' : '.'}${pad(milli, 3)}`;
  }
  const head = hr > 0 || hours === 'always' ? `${hr}:${pad(min)}` : pad(min);
  return style === 'mm:ss' ? `${head}:${pad(sec)}` : `${head}:${pad(sec)}.${pad(milli, 3)}`;
}

const CLOCK = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/;

export function parseClock(text: string): number | null {
  const m = CLOCK.exec(text.trim());
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (min > 59 || sec > 59) return null;
  const frac = m[4] ? Number(m[4].padEnd(3, '0')) : 0;
  return ((h * 60 + min) * 60 + sec) * 1000 + frac;
}

// ---- bản gốc ----

export function legacyFormat(ms: number, style: ClockStyle = 'mm:ss.mmm'): string {
  const d = new Date(ms);
  const i = pad(d.getUTCMinutes());
  const s = pad(d.getUTCSeconds());
  const x = pad(d.getUTCMilliseconds(), 3);
  if (style === 'srt') return `${pad(d.getUTCHours())}:${i}:${s},${x}`;
  if (style === 'vtt') return `${pad(d.getUTCHours())}:${i}:${s}.${x}`;
  return style === 'mm:ss' ? `${i}:${s}` : `${i}:${s}.${x}`;
}

export function legacyParse(a: string): number {
  if (/^\d*:\d*\.\d*$/.test(a)) {
    const [left, frac] = a.split('.');
    const c = left.split(':');
    const v = parseInt(frac, 10) + (parseInt(c[0], 10) * 60 + parseInt(c[1], 10)) * 1000;
    return v ? v : 0;
  }
  return 0;
}
```
:::

## Đi qua code

**Một phép tách số nguyên.** `formatClock` làm tròn mili giây một lần, rồi lấy phần dư cho mili giây, giây, phút; giờ là phần nguyên còn lại, không giới hạn. Không có `Date`, không có múi giờ, không có ngày.

**Giờ tự hiện khi cần.** Kiểu `mm:ss.mmm` và `mm:ss` thêm "1:" phía trước khi mốc từ một giờ trở lên (`hours: 'auto'`); `'always'` luôn có giờ, hợp khi các mốc trong cùng một danh sách cần thẳng cột. SRT và WebVTT luôn có giờ hai chữ số trở lên, đúng như hai định dạng yêu cầu.

**Số âm là lỗi.** `RangeError` ở đây báo lỗi tại nơi tính mốc, thay vì để một mốc gần 24 giờ đi vào file.

**`parseClock` đọc rộng nhưng chặt.** Nhận cả dấu `.` (WebVTT, ô nhập) và `,` (SRT), giờ tuỳ chọn, phần lẻ tuỳ chọn 1 tới 3 chữ số. Phần lẻ được đệm bên phải thành 3 chữ số trước khi đổi số: "5" thành "500", "05" thành "050". Phút và giây phải dưới 60, có giờ hay không, để "1:75" không âm thầm thành 2:15.

**`null` thay cho 0.** Nơi gọi phân biệt được "đầu video" với "gõ sai", và hiện lỗi ngay ở ô nhập.

**`legacyFormat`, `legacyParse`** giữ nguyên cách làm gốc, dùng `getUTC*` của `Date` thay cho `formatDate`.

## Tại sao không làm cách khác?

**Sao không dùng `toISOString().slice(11, 23)`?** Đó là cùng mẹo `Date` với cùng giới hạn 24 giờ và cùng vấn đề số âm, chỉ ngắn hơn.

**Sao không dùng `Intl.DateTimeFormat` với `timeZone: 'UTC'`?** Vẫn là định dạng một thời điểm, không phải một độ dài. `Intl.DurationFormat` với kiểu `digital` in được "1:02:05", nhưng không in dấu phẩy của SRT và không có phần đọc ngược lại.

**Sao không cho phép giây trên 59 khi người dùng gõ tắt?** Có thể chọn cách hiểu "75" là 75 giây. Ở trình sửa phụ đề, mốc thường được chép từ chỗ khác; "1:75" nhiều khả năng là gõ nhầm "1:57" hơn là chủ ý. Báo lỗi rẻ hơn đoán.

## Edge case và cạm bẫy

- **Làm tròn ở mép giây.** 59.999,6 ms làm tròn thành 60.000 và hiện "01:00.000"; cách tách số nguyên chuyển phần dư lên phút đúng cách, không ra "00:60.000".
- **Khung hình.** Một số định dạng (SMPTE `HH:MM:SS:FF`) dùng số khung hình thay mili giây; cần biết tốc độ khung hình để đổi, và đó là việc riêng.
- **Mốc rất dài.** Không giới hạn giờ, nên mốc 100 giờ in "100:00:00,000"; SRT không cấm điều đó, nhưng vài trình phát chỉ đọc hai chữ số giờ.
- **Khoảng trắng.** `parseClock` cắt khoảng trắng hai đầu; khoảng trắng ở giữa ("1 : 02") vẫn là sai.
- **Ký tự số khác.** Regex dùng `\d`, chỉ nhận chữ số ASCII; người dùng gõ chữ số full-width của bàn phím Nhật sẽ bị báo sai, nên chuẩn hoá NFKC trước nếu cần.
- **CRLF trong file SRT.** Khi đọc cả file, tách dòng bằng `/\r?\n/`; bài về lỗi kiểm tra theo locale trong series có một trường hợp như vậy.

## Dùng trong dự án

```ts
formatClock(62500);                  // "01:02.500"
formatClock(3725000);                // "1:02:05.000"
formatClock(3725000, 'srt');         // "01:02:05,000"
formatClock(3725000, 'vtt');         // "01:02:05.000"
formatClock(62500, 'mm:ss', 'always'); // "0:01:02"

const ms = parseClock(input.value);
if (ms === null) showError('Mốc thời gian không hợp lệ, ví dụ 01:02.500');
else cue.start = ms;
```

Khi xuất file, dùng `formatClock(cue.start, 'srt')` và `formatClock(cue.end, 'srt')` cho dòng `00:00:01,234 --> 00:00:03,500`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { formatClock, legacyFormat, legacyParse, parseClock } from './captionTime';

describe('captionTime', () => {
  it('bản gốc nuốt giờ ở mm:ss.mmm và quay vòng sau 24 giờ', () => {
    expect(legacyFormat(3725000)).toBe('02:05.000');
    expect(legacyFormat(25 * 3600000 + 5000, 'srt')).toBe('01:00:05,000');
    expect(legacyFormat(-500, 'srt')).toBe('23:59:59,500');
  });

  it('bản mới tự thêm giờ, không giới hạn 24 giờ', () => {
    expect(formatClock(3725000)).toBe('1:02:05.000');
    expect(formatClock(25 * 3600000 + 5000, 'srt')).toBe('25:00:05,000');
    expect(formatClock(62500, 'vtt')).toBe('00:01:02.500');
  });

  it('làm tròn mili giây và chuyển phần dư lên đúng cách', () => {
    expect(formatClock(1234.6)).toBe('00:01.235');
    expect(formatClock(59999.6)).toBe('01:00.000');
    expect(() => formatClock(-1)).toThrow(RangeError);
  });

  it('bản gốc đọc .5 là 5 ms và trả 0 cho mọi lỗi', () => {
    expect(legacyParse('1:02.5')).toBe(62005);
    expect(legacyParse('1:75.0')).toBe(135000);
    expect(legacyParse(':.')).toBe(0);
    expect(legacyParse('1:02:03.000')).toBe(0);
  });

  it('bản mới đọc phần lẻ theo giá trị, nhận giờ và dấu phẩy', () => {
    expect(parseClock('1:02.5')).toBe(62500);
    expect(parseClock('01:02:03,040')).toBe(3723040);
    expect(parseClock('00:00.000')).toBe(0);
  });

  it('bản mới trả null khi sai, để phân biệt với 0', () => {
    expect(parseClock(':.')).toBeNull();
    expect(parseClock('1:75.0')).toBeNull();
    expect(parseClock('abc')).toBeNull();
    expect(parseClock(formatClock(3725000, 'srt'))).toBe(3725000);
  });
});
```
:::

## So với thư viện và chuẩn web

- **WebVTT** (dùng cho `<track>`) yêu cầu `[hh:]mm:ss.ttt` với dấu chấm và đúng ba chữ số lẻ; **SRT** dùng `hh:mm:ss,ttt` với dấu phẩy. Trình duyệt đọc `VTTCue.startTime` bằng giây (số thực), không phải chuỗi.
- **`Intl.DurationFormat`** với `style: 'digital'` in độ dài dạng đồng hồ theo ngôn ngữ, không có chiều đọc.
- **subsrt** và các thư viện xử lý phụ đề tương tự có hàm đọc và in mốc riêng cho SRT và VTT; nên kiểm cách chúng xử lý phần lẻ một chữ số trước khi dùng.
- **Temporal.Duration** biểu diễn độ dài đúng nghĩa, có `total({ unit: 'millisecond' })` để đổi ra số.
- Trong series: [sáu lỗi kiểm tra dữ liệu theo locale, có phụ đề CRLF](/blogs/facebook-locale-validation-bugs), [phát lặp video có giới hạn](/blogs/facebook-video-loop-limit), [thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month).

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
- **#288 Mốc thời gian phụ đề** (bài này)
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




