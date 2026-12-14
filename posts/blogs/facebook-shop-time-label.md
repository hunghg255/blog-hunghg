---
title: 'Học từ Facebook #291: Nhãn giờ hẹn theo múi giờ của tiệm: "Ngày mai" theo tiệm nhưng giờ theo máy, "CST" là Chicago hay Thượng Hải, và mốc 15 phút nhảy quá'
description: 'Trang đặt lịch dịch vụ của Facebook ghép nhãn "Hôm nay, 12:30 (CST)" từ ba nguồn: ngày tương đối theo múi của tiệm, giờ theo trình duyệt, ghi chú múi theo tên viết tắt ở thời điểm hiện tại. Bài này đọc ServicesDateTimeUtils, chỉ ra năm chỗ lệch, và viết lại để ngày, giờ và độ lệch cùng tính ở múi của tiệm, tại đúng thời điểm của lịch hẹn.'
date: '2026-12-24T18:10'
series: facebook
seriesOrder: 291
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-shop-time-label.png
tags: ['facebook', 'timezone', 'date', 'intl', 'booking']
---

Một tiệm làm tóc ở Chicago nhận lịch qua trang Facebook. Khách đặt lịch từ TP.HCM nhìn thấy dòng "Ngày mai, 9:00 (CST)". Câu hỏi đơn giản: 9 giờ của ai? Nếu là 9 giờ ở Chicago thì nhãn đúng. Nếu là 9 giờ ở TP.HCM thì khách đến trễ cả ngày.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), module `ServicesDateTimeUtils` phục vụ phần đặt lịch dịch vụ (Services, appointment) của Trang. Nó có hàm lấy chữ "Hôm nay / Ngày mai", hàm ghép nhãn giờ hẹn, hàm kiểm tra múi của tiệm có khác múi người xem không, hàm tìm mốc 15 phút kế tiếp và hàm dời lịch đã qua sang ngày sau. Mỗi hàm đúng một nửa, và khi ghép lại thì nhãn trộn hai múi giờ.

> [!TIP]
> **Tóm tắt**
> - Nhãn gốc lấy **ngày tương đối** ("Hôm nay", "Ngày mai") ở múi của tiệm, nhưng **giờ** và ngày dự phòng ("18/12") theo múi của trình duyệt.
> - Ghi chú múi so **tên viết tắt** của hai múi **ở thời điểm hiện tại**, không phải ở thời điểm lịch hẹn. "CST" vừa là giờ chuẩn miền Trung nước Mỹ vừa là giờ Trung Quốc; Jakarta ("WIB") và TP.HCM ("+07") cùng độ lệch nhưng khác tên.
> - Mốc 15 phút kế tiếp cộng `15 + (15 − phút % 15)`, nên 10:00 thành 10:30 và 10:14 cũng thành 10:30.
> - Dời lịch đã qua cộng `n × 86400` giây, nên qua ngày đổi giờ mùa hè thì lệch một tiếng.
> - Bản viết lại: cả ngày lẫn giờ tính ở múi của tiệm, ghi chú khi **độ lệch** khác nhau tại đúng thời điểm lịch hẹn, và ghi bằng "UTC−6" thay cho tên viết tắt.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/shop-time-label" title="Demo Giờ hẹn theo múi giờ của tiệm" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/shop-time-label" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/shopTimeLabel.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/shopTimeLabel.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo cố định "bây giờ" là 22:30 ngày 14/12/2026 ở TP.HCM. Chọn nơi bạn ở ("Bạn ở TP.HCM", "Bạn ở Chicago") và nơi đặt tiệm (Chicago, Thượng Hải, Jakarta, TP.HCM). Ba lịch hẹn "Tối nay", "Sáng mai", "Ba ngày nữa" là 23:30, 9:00 và 14:30 theo giờ của tiệm, và mỗi dòng ghi giờ tại tiệm lẫn giờ chỗ bạn trước khi in nhãn. Với tiệm ở Chicago và bạn ở TP.HCM, bản mới in "Ngày mai, 09:00 (UTC-6)"; bấm "Bật lỗi gốc" thì thành "Ngày mai, 22:00 (CST)": ngày của tiệm, giờ của bạn. Tiệm ở Jakarta thì bản gốc ghi thêm "(WIB)" dù cùng độ lệch với TP.HCM. Đổi sang "Bạn ở Chicago" và tiệm ở Thượng Hải: bản gốc không ghi chú múi nào (hai bên đều là "CST"). Phía dưới là danh sách mốc 15 phút kế tiếp và một lịch hẹn ở New York bị dời qua ngày đổi giờ.

## Facebook làm thế nào?

Chữ ngày tương đối được tính trong múi của tiệm. Rút gọn, tên đặt lại:

```js
// ServicesDateTimeUtils (rút gọn, tên đặt lại)
function relativeDayText(ts, shopZone, capitalized) {
  const t = new DateTime(ts, shopZone);
  const today = DateTime.now(shopZone).startOfDay();
  if (sameDay(t, today)) return capitalized ? 'Hôm nay' : 'hôm nay';
  if (sameDay(t, today.subtractDays(1))) return /* Hôm qua */;
  return sameDay(t, today.addDays(1)) ? /* Ngày mai */ : null;
}
```

Nhãn giờ hẹn lấy chữ đó, rồi lấy giờ bằng `formatDate`, hàm định dạng theo múi của trình duyệt:

```js
function relativeDayTimeText(ts, shopZone) {
  const day = relativeDayText(ts, shopZone || browserZone(), true) || formatDate(ts, DATE_FORMATS);
  const time = formatDate(ts, 'g:i A'); // múi của trình duyệt
  return { relativeDayText: day, startTimeText: time };
}
```

Ghi chú múi so tên viết tắt ở thời điểm hiện tại:

```js
function isZoneDifferentThanLocal(zone) {
  return abbr(DateTime.now(zone)) !== abbr(DateTime.now(browserZone()));
}
function zoneAbbrOrOffset(zone) {
  let a = abbr(DateTime.now(zone));
  if (a[0] === '+' || a[0] === '-') a = 'UTC ' + a;   // "+07" thành "UTC +07"
  return a;
}
```

Mốc 15 phút kế tiếp và dời lịch đã qua:

```js
function nextClosestQuarterHour(zone) {
  const t = LocalDateTime.now(zone).floor(minute);
  return t.addMinutes(15 + (15 - (t.getMinutes() % 15)));
}
function closestDateWithSameTime(ts, zone) {
  const now = LocalDateTime.now(zone).floor(minute).toInstant(zone);
  if (ts > now) return ts;
  return ts + Math.ceil((now - ts) / SEC_PER_DAY) * SEC_PER_DAY;
}
```

## Bên trong: ba múi giờ trong một dòng chữ

`relativeDayTimeText` có hai nửa chạy ở hai nơi. Nửa đầu hỏi "lịch hẹn rơi vào ngày nào **ở tiệm**". Nửa sau hỏi "lịch hẹn là mấy giờ **ở máy này**". Khi tiệm và khách cùng múi, hai câu hỏi trùng nhau và không ai thấy gì. Tiệm ở Chicago (UTC−6) và khách ở TP.HCM (UTC+7) lệch 13 tiếng: 9:00 sáng mai ở Chicago là 22:00 tối mai ở TP.HCM, và nhãn ghép thành "Ngày mai, 22:00". Ngày dự phòng cũng theo trình duyệt, nên lịch 14:30 ngày 17/12 ở Chicago in ra "18/12, 03:30".

Ghi chú múi lẽ ra cứu được chuyện đó, nếu người đọc biết "(CST)" nghĩa là gì. Nhưng tên viết tắt không phải định danh: "CST" của `America/Chicago` và "CST" của `Asia/Shanghai` trùng chữ. Theo tôi biết, dữ liệu tz cũng không có tên chữ cho nhiều múi châu Á và chỉ ghi số như "+07", nên Jakarta ("WIB") và TP.HCM ("+07") cùng độ lệch nhưng bị coi là khác múi. Thêm nữa, phép so dùng `DateTime.now`, tức độ lệch của **hôm nay**. Một lịch hẹn vào tháng Bảy ở Chicago dùng CDT (UTC−5), nhưng nhãn đặt từ tháng Mười Hai vẫn ghi "CST".

Mốc 15 phút cộng ít nhất 15 phút rồi làm tròn lên: 10:00 cộng 15 và cộng 15 nữa thành 10:30, bỏ qua 10:15. Đó có thể là chủ ý (cho tiệm thời gian chuẩn bị), nhưng thời gian đệm khi ấy dao động từ 16 tới 30 phút tuỳ phút hiện tại. Hàm dời lịch cộng bội số của 86400 giây: lịch 10:00 ở New York ngày 7/3/2026 dời sang ngày 9/3, qua lần đổi giờ mùa hè đêm 8/3, thành 11:00.

## Viết lại

::: spoiler `src/lib/shopTimeLabel.ts`: nhãn giờ hẹn với ngày, giờ và độ lệch cùng ở múi của tiệm
```ts /**
 * Nhãn giờ hẹn khi cửa hàng và người xem ở hai múi giờ khác nhau.
 *
 * Viết lại từ ServicesDateTimeUtils (đặt lịch dịch vụ của Trang Facebook).
 * `legacy: true` giữ cách cũ: chữ "Hôm nay/Ngày mai" tính theo múi của cửa hàng
 * nhưng giờ lại in theo múi của trình duyệt; so múi bằng tên viết tắt;
 * "15 phút kế tiếp" luôn nhảy qua mốc gần nhất; "cùng giờ, ngày gần nhất" cộng đúng
 * 86400 giây mỗi ngày.
 */

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface WallParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string) {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** Ngày giờ treo tường tại `timeZone` của thời điểm `ms`. */
export function wallParts(ms: number, timeZone: string): WallParts {
  const out: Record<string, number> = {};
  for (const p of fmt(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute };
}

/** Độ lệch so với UTC (phút) của `timeZone` tại thời điểm `ms`. */
export function offsetMinutes(ms: number, timeZone: string): number {
  const w = wallParts(ms, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  return Math.round((asUtc - Math.floor(ms / MINUTE) * MINUTE) / MINUTE);
}

/** Giờ treo tường tại `timeZone` → thời điểm. Giờ không tồn tại (lúc đổi giờ) bị đẩy lên. */
export function wallToInstant(w: WallParts, timeZone: string): number {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  let t = guess - offsetMinutes(guess, timeZone) * MINUTE;
  t = guess - offsetMinutes(t, timeZone) * MINUTE;
  return t;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (w: WallParts) => w.year * 10000 + w.month * 100 + w.day;

function shiftDay(w: WallParts, days: number): WallParts {
  const d = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  return { ...w, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export type RelativeDay = 'Hôm qua' | 'Hôm nay' | 'Ngày mai';

/** "Hôm qua / Hôm nay / Ngày mai" theo lịch của `timeZone`, ngoài ba ngày đó thì null. */
export function relativeDay(ms: number, now: number, timeZone: string): RelativeDay | null {
  const target = dayKey(wallParts(ms, timeZone));
  const today = wallParts(now, timeZone);
  if (target === dayKey(today)) return 'Hôm nay';
  if (target === dayKey(shiftDay(today, -1))) return 'Hôm qua';
  if (target === dayKey(shiftDay(today, 1))) return 'Ngày mai';
  return null;
}

/**
 * Tên viết tắt theo tzdata cho vài múi dùng trong demo: [giờ chuẩn, giờ mùa hè].
 * Bản gốc tra một bảng đầy đủ; ở đây chỉ cần đủ để thấy chỗ sai của việc so tên.
 */
export const TZ_ABBR: Record<string, [string, string]> = {
  'Asia/Ho_Chi_Minh': ['+07', '+07'],
  'Asia/Bangkok': ['+07', '+07'],
  'Asia/Jakarta': ['WIB', 'WIB'],
  'Asia/Shanghai': ['CST', 'CST'],
  'America/Chicago': ['CST', 'CDT'],
  'America/New_York': ['EST', 'EDT'],
  'Europe/London': ['GMT', 'BST'],
  UTC: ['UTC', 'UTC'],
};

export function abbreviation(ms: number, timeZone: string): string {
  const pair = TZ_ABBR[timeZone];
  const off = offsetMinutes(ms, timeZone);
  if (!pair) {
    const sign = off < 0 ? '-' : '+';
    const a = Math.abs(off);
    return `${sign}${pad(Math.floor(a / 60))}${a % 60 ? pad(a % 60) : ''}`;
  }
  const year = new Date(ms).getUTCFullYear();
  const std = Math.min(offsetMinutes(Date.UTC(year, 0, 1), timeZone), offsetMinutes(Date.UTC(year, 6, 1), timeZone));
  return off === std ? pair[0] : pair[1];
}

/** Nhãn độ lệch không nhập nhằng, ví dụ "UTC+7", "UTC-5", "UTC+5:30". */
export function offsetLabel(ms: number, timeZone: string): string {
  const off = offsetMinutes(ms, timeZone);
  const a = Math.abs(off);
  return `UTC${off < 0 ? '-' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + pad(a % 60) : ''}`;
}

/** Bản cũ: tên viết tắt, tên dạng số thì thêm chữ "UTC " phía trước. */
export function legacyZoneLabel(ms: number, timeZone: string): string {
  const a = abbreviation(ms, timeZone);
  return a[0] === '+' || a[0] === '-' ? 'UTC ' + a : a;
}

/** Có cần ghi chú múi giờ không? Bản mới so độ lệch tại đúng thời điểm của lịch hẹn. */
export function zoneDiffers(shopZone: string, viewerZone: string, at: number, opts: { legacy?: boolean; now?: number } = {}): boolean {
  if (opts.legacy) {
    const now = opts.now ?? at;
    return abbreviation(now, shopZone) !== abbreviation(now, viewerZone);
  }
  return offsetMinutes(at, shopZone) !== offsetMinutes(at, viewerZone);
}

export interface LabelOptions {
  shopZone: string;
  viewerZone: string;
  now: number;
  legacy?: boolean;
}

export interface AppointmentLabel {
  day: string;
  time: string;
  /** Múi của cửa hàng khi khác múi người xem, ngược lại rỗng. */
  zone: string;
  text: string;
}

export function appointmentLabel(ms: number, o: LabelOptions): AppointmentLabel {
  // Bản cũ: ngày tương đối theo múi cửa hàng, nhưng ngày dự phòng và giờ theo trình duyệt.
  const clockZone = o.legacy ? o.viewerZone : o.shopZone;
  const rel = relativeDay(ms, o.now, o.shopZone);
  const w = wallParts(ms, clockZone);
  const day = rel ?? `${pad(w.day)}/${pad(w.month)}`;
  const time = `${pad(w.hour)}:${pad(w.minute)}`;
  const differs = zoneDiffers(o.shopZone, o.viewerZone, ms, { legacy: o.legacy, now: o.now });
  // "CST" là giờ Chicago hay giờ Trung Quốc? Bản mới ghi độ lệch cho chắc.
  const zone = !differs ? '' : o.legacy ? legacyZoneLabel(o.now, o.shopZone) : offsetLabel(ms, o.shopZone);
  return { day, time, zone, text: `${day}, ${time}${zone ? ` (${zone})` : ''}` };
}

/**
 * Mốc đặt lịch đầu tiên chia hết cho `step` phút, cách bây giờ ít nhất `leadMinutes`.
 * Mọi múi giờ đang dùng đều lệch UTC bội số của 15 phút, nên làm trên thời điểm là đủ.
 * Bản cũ: luôn cộng 15 + (15 − phút % 15), nên 10:00 thành 10:30 và 10:14 cũng thành 10:30.
 */
export function nextSlot(now: number, opts: { step?: number; leadMinutes?: number; legacy?: boolean } = {}): number {
  const m = Math.floor(now / MINUTE);
  if (opts.legacy) return (m + 15 + (15 - (m % 15))) * MINUTE;
  const step = opts.step ?? 15;
  const lead = opts.leadMinutes ?? 0;
  const from = Math.ceil((now + lead * MINUTE) / MINUTE);
  return Math.ceil(from / step) * step * MINUTE;
}

/**
 * Lịch hẹn đã qua thì dời tới ngày gần nhất còn ở tương lai, giữ nguyên giờ treo tường tại `timeZone`.
 * Bản cũ cộng n × 86400 giây, nên qua ngày đổi giờ thì giờ hẹn lệch một tiếng.
 */
export function nextSameTime(target: number, now: number, timeZone: string, opts: { legacy?: boolean } = {}): number {
  const nowMin = Math.floor(now / MINUTE) * MINUTE;
  if (target > nowMin) return target;
  if (opts.legacy) return target + Math.ceil((nowMin - target) / DAY) * DAY;
  const w = wallParts(target, timeZone);
  let days = Math.max(1, Math.floor((nowMin - target) / DAY));
  let t = wallToInstant(shiftDay(w, days), timeZone);
  while (t <= nowMin) {
    days++;
    t = wallToInstant(shiftDay(w, days), timeZone);
  }
  return t;
}

export function formatInZone(ms: number, timeZone: string): string {
  const w = wallParts(ms, timeZone);
  return `${pad(w.day)}/${pad(w.month)} ${pad(w.hour)}:${pad(w.minute)}`;
}
```
:::

## Đi qua code

**`wallParts` và `offsetMinutes`.** Dùng `Intl.DateTimeFormat` với `timeZone` để lấy năm, tháng, ngày, giờ, phút tại một múi; độ lệch là hiệu giữa giờ treo tường đọc như UTC và thời điểm thật. Không cần thư viện múi giờ.

**`wallToInstant` hai lượt.** Đoán độ lệch tại thời điểm "giờ treo tường coi như UTC", trừ đi, rồi đọc lại độ lệch ở kết quả và sửa một lần nữa. Hai lượt đủ cho mọi giờ không rơi vào khe đổi giờ; bài [giờ treo tường quanh lúc đổi giờ](/blogs/facebook-dst-wall-clock-gap-overlap) đi kỹ phần khe và chồng.

**`appointmentLabel`.** Một tham số quyết định múi của đồng hồ: bản gốc dùng `viewerZone`, bản mới dùng `shopZone`. Ngày tương đối luôn tính ở múi của tiệm. Ghi chú múi lấy từ `zoneDiffers` tại thời điểm `ms` của lịch hẹn, và in bằng `offsetLabel` ("UTC-6", "UTC+5:30").

**`TZ_ABBR`** là bảng nhỏ chép từ dữ liệu tz cho vài múi trong demo, chỉ để `legacy` tái hiện tên viết tắt. Bản mới không dùng tên viết tắt nữa.

**`nextSlot`** làm tròn lên `now + leadMinutes` theo bội số của `step`, tính trên thời điểm. Theo tôi biết, mọi múi đang dùng đều lệch UTC một bội số của 15 phút, nên mốc 15 phút ở UTC cũng là mốc 15 phút ở mọi múi. Bước 60 phút thì không còn đúng cho múi lệch nửa giờ như Ấn Độ; lúc đó phải làm tròn trên giờ treo tường.

**`nextSameTime`** giữ nguyên giờ treo tường: lấy `wallParts` của lịch cũ, cộng ngày trên lịch, đổi lại bằng `wallToInstant`, lặp tới khi vượt qua hiện tại.

## Tại sao không làm cách khác?

- **Đổi hết sang múi của khách.** Hợp lý cho cuộc gọi video, sai cho lịch tại tiệm: khách phải có mặt ở Chicago lúc 9:00 giờ Chicago. Nếu muốn, in thêm một dòng phụ "tức 22:00 ở chỗ bạn", nhưng nhãn chính phải theo nơi diễn ra.
- **Ghi tên múi đầy đủ ("Giờ miền Trung")** bằng `Intl.DateTimeFormat({ timeZoneName: 'long' })`. Rõ hơn tên viết tắt, nhưng dài và tuỳ ngôn ngữ; "UTC−6" ngắn và không mơ hồ. `timeZoneName: 'shortOffset'` cho chuỗi kiểu "GMT-6" nếu muốn để trình duyệt định dạng.
- **So tên IANA (`America/Chicago` với `Asia/Ho_Chi_Minh`).** Khác tên không có nghĩa là khác giờ: `Asia/Bangkok` và `Asia/Ho_Chi_Minh` luôn trùng nhau. So độ lệch tại thời điểm lịch hẹn mới trả lời đúng câu "khách có bị nhầm không".

## Edge case và cạm bẫy

- **Nửa đêm.** "Hôm nay" là theo múi của tiệm. Khách ở TP.HCM lúc 22:30 xem lịch 23:30 tối nay ở Chicago (tức 12:30 trưa mai ở TP.HCM) sẽ đọc "Hôm nay"; chữ đó đúng với tiệm, và ghi chú "(UTC-6)" là lời nhắc.
- **Ngày đổi giờ.** Ghi chú múi có thể có ở lịch tháng Ba và không có ở lịch tháng Hai cho cùng một cặp múi (ví dụ Chicago với Mexico City: theo tôi biết, Mexico đã bỏ giờ mùa hè nên hai nơi chỉ trùng nhau vào mùa đông). Đó là hành vi mong muốn khi so tại thời điểm lịch hẹn.
- **Múi không có trong bảng của trình duyệt.** `Intl` ném `RangeError` với tên múi lạ; bản gốc có `getTimezoneByNameOrUTC` để rơi về UTC. Bản viết lại để lỗi nổi lên vì múi của tiệm sai là lỗi dữ liệu.
- **Thứ tự 12 giờ và 24 giờ.** Bản gốc dùng `g:i A` (định dạng kiểu PHP); bản viết lại in "HH:mm" cho gọn. Ứng dụng thật nên dùng `Intl.DateTimeFormat` với `hour: 'numeric'` để theo thói quen của người đọc.

## Dùng trong dự án

```ts
import { appointmentLabel, nextSlot } from './shopTimeLabel';

const label = appointmentLabel(booking.startMs, {
  shopZone: page.timeZone,                                   // từ dữ liệu của tiệm
  viewerZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  now: Date.now(),
});
// "Ngày mai, 09:00 (UTC-6)"

const earliest = nextSlot(Date.now(), { step: 15, leadMinutes: 30 }); // ít nhất 30 phút chuẩn bị
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { appointmentLabel, nextSameTime, nextSlot, wallToInstant, zoneDiffers, formatInZone } from './shopTimeLabel';

const NOW = Date.UTC(2026, 11, 14, 15, 30); // 22:30 ở TP.HCM
const HCM = 'Asia/Ho_Chi_Minh';
const CHI = 'America/Chicago';
const at = (zone: string, day: number, hour: number, minute = 0) =>
  wallToInstant({ year: 2026, month: 12, day, hour, minute }, zone);

describe('shopTimeLabel', () => {
  it('ngày và giờ cùng ở múi của tiệm', () => {
    const ms = at(CHI, 15, 9);
    expect(appointmentLabel(ms, { shopZone: CHI, viewerZone: HCM, now: NOW }).text).toBe('Ngày mai, 09:00 (UTC-6)');
    expect(appointmentLabel(ms, { shopZone: CHI, viewerZone: HCM, now: NOW, legacy: true }).text).toBe('Ngày mai, 22:00 (CST)');
  });

  it('ngày dự phòng cũng theo múi của tiệm', () => {
    const ms = at(CHI, 17, 14, 30);
    expect(appointmentLabel(ms, { shopZone: CHI, viewerZone: HCM, now: NOW }).text).toBe('17/12, 14:30 (UTC-6)');
    expect(appointmentLabel(ms, { shopZone: CHI, viewerZone: HCM, now: NOW, legacy: true }).text).toBe('18/12, 03:30 (CST)');
  });

  it('so độ lệch thay cho tên viết tắt', () => {
    expect(zoneDiffers('Asia/Jakarta', HCM, NOW)).toBe(false);
    expect(zoneDiffers('Asia/Jakarta', HCM, NOW, { legacy: true })).toBe(true);
    expect(zoneDiffers('Asia/Shanghai', CHI, NOW)).toBe(true);
    expect(zoneDiffers('Asia/Shanghai', CHI, NOW, { legacy: true })).toBe(false);
  });

  it('mốc 15 phút kế tiếp không nhảy quá', () => {
    const t = (m: number) => Date.UTC(2026, 11, 14, 3, m, 20);
    expect(nextSlot(t(0))).toBe(Date.UTC(2026, 11, 14, 3, 15));
    expect(nextSlot(t(14))).toBe(Date.UTC(2026, 11, 14, 3, 15));
    expect(nextSlot(t(0), { legacy: true })).toBe(Date.UTC(2026, 11, 14, 3, 30));
    expect(nextSlot(t(0), { leadMinutes: 30 })).toBe(Date.UTC(2026, 11, 14, 3, 45));
  });

  it('dời lịch qua ngày đổi giờ vẫn giữ giờ treo tường', () => {
    const NY = 'America/New_York';
    const target = wallToInstant({ year: 2026, month: 3, day: 7, hour: 10, minute: 0 }, NY);
    const now = Date.UTC(2026, 2, 9, 12);
    expect(formatInZone(nextSameTime(target, now, NY), NY)).toBe('09/03 10:00');
    expect(formatInZone(nextSameTime(target, now, NY, { legacy: true }), NY)).toBe('09/03 11:00');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Intl.DateTimeFormat`** với `timeZone` đủ để lấy giờ treo tường và độ lệch; `timeZoneName: 'shortOffset'` cho "GMT-6". Không cần dữ liệu múi giờ đóng gói như module `TimezoneRulesFrom2009` của bản gốc.
- **Temporal** (`Temporal.ZonedDateTime`) làm sẵn phần cộng ngày theo lịch (`add({ days: 1 })` giữ giờ treo tường) và làm tròn (`round({ smallestUnit: 'minute', roundingIncrement: 15, roundingMode: 'ceil' })`). Tôi chưa kiểm hết các trình duyệt đã bật Temporal mặc định hay chưa.
- **date-fns-tz** và **Luxon** (`DateTime.setZone`) giải quyết cùng chuyện; Luxon có `offsetNameShort` nhưng cũng cảnh báo tên viết tắt không duy nhất.
- Trong series: [giờ treo tường quanh lúc đổi giờ](/blogs/facebook-dst-wall-clock-gap-overlap), [giờ trong ngày quay vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound), [đọc múi IANA của máy khách](/blogs/facebook-client-iana-timezone).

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
- **#291 Giờ hẹn theo múi giờ của tiệm** (bài này)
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




