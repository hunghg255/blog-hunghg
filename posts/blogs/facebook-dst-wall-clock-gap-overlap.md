---
title: 'Học từ Facebook #224: Giờ đồng hồ không tồn tại và giờ có hai lần, đổi giờ địa phương ra thời điểm ở ngày đổi giờ mùa hè'
description: '2:30 sáng 29/3/2026 không có ở Berlin, còn 2:30 sáng 25/10/2026 có hai lần. Hàm Instant.getParallel của Facebook đổi giờ treo tường ra giây UTC bằng một lần tìm nhị phân trên danh sách lần đổi giờ, rồi phân ba trường hợp: bình thường, chỗ hở, chỗ chồng. Bài này đọc cách nó chọn, so với bốn kiểu của Temporal, chỉ ra chỗ cộng giờ trên mặt đồng hồ có thể rơi vào chỗ hở, và viết lại thành module dùng được với Intl.'
date: '2026-12-15T13:00'
series: facebook
seriesOrder: 224
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-dst-wall-clock-gap-overlap.png
tags: ['facebook', 'timezone', 'dst', 'date', 'javascript']
---

Người dùng hẹn lịch "2:30 sáng Chủ nhật" ở Berlin. Nếu Chủ nhật đó là 29/3/2026, giờ ấy không có trên đồng hồ: lúc 2:00 đồng hồ nhảy thẳng lên 3:00. Nếu là 25/10/2026, nó có hai lần: lúc 3:00 đồng hồ lùi về 2:00 và chạy lại một tiếng. Mọi thư viện lịch đều phải trả lời "vậy thì lưu thời điểm nào", và câu trả lời ấy quyết định lời nhắc có reo hay reo hai lần.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), câu trả lời nằm trong module `Instant`, ở hai hàm `getParallelUsingTransitions` và `getControllingTransitionsOfParallel`. `LocalDateTime.toInstant` và `DateTime.getParallel` gọi tới chúng. Bài [#71 về engine múi giờ](/blogs/facebook-client-iana-timezone) đã đọc phần sinh danh sách lần đổi giờ; bài này đọc chiều ngược lại.

> [!TIP]
> **Tóm tắt**
> - Múi giờ được biểu diễn bằng danh sách lần đổi `{ start, offset }` xếp tăng dần, có một mốc canh ở cuối. Thời điểm ra giờ đồng hồ luôn có một đáp án: tìm nhị phân lần đổi cuối có `start ≤ t`.
> - Giờ đồng hồ W ra thời điểm: lần đổi i "khớp" nếu `W − offset_i` nằm trong `[start_i, start_{i+1})`. Không lần nào khớp là chỗ hở, hai lần liền nhau cùng khớp là chỗ chồng.
> - Facebook chọn: chỗ hở trả đúng thời điểm đổi giờ (2:30 thành 3:00), chỗ chồng lấy offset của lần đổi trước, tức thời điểm sớm hơn.
> - Temporal mặc định (`compatible`) cũng lấy lần sớm hơn ở chỗ chồng, nhưng ở chỗ hở thì đẩy tới đúng độ dài chỗ hở (2:30 thành 3:30). Hai cách khác nhau ở mọi giờ trong chỗ hở trừ đúng mép đầu.
> - Cộng "1 giờ" trên giờ đồng hồ (như `LocalDateTime.add`) có thể ra một giờ nằm trong chỗ hở. Chỉ khi đổi ra thời điểm mới phải chọn.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/wall-clock-gap" title="Demo wall clock gap" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/wall-clock-gap" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/localToInstant.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/localToInstant.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo lấy danh sách lần đổi giờ thật của năm nay từ `Intl.DateTimeFormat` của trình duyệt. Chọn múi giờ (Berlin, New York, Sydney), bấm một lần đổi, rồi kéo thanh trượt quanh lúc đổi. Bảng cho thấy giờ đồng hồ đang chọn là bình thường, chỗ hở hay chỗ chồng, thời điểm mà bốn kiểu chọn trả về, và giờ đồng hồ đọc lại từ thời điểm ấy. Trong chỗ hở, cột "đọc lại" không bao giờ trùng giờ bạn chọn. Chọn Hồ Chí Minh để thấy một múi không có lần đổi nào.

## Facebook làm thế nào?

```js
// Instant (rút gọn): thời điểm → lần đổi đang có hiệu lực
function getControllingTransition(instant, transitions) {
  const i = BinarySearch.greatestLowerBound(k => transitions[k].start, instant, 0, transitions.length, (a, b) => a - b);
  invariant(i >= 0 && instant < transitions[transitions.length - 1].start);
  return transitions[i];
}
```

```js
// Instant (rút gọn): giờ đồng hồ (giây "như thể UTC") → lần đổi khớp
function getControllingTransitionsOfParallel(wall, t) {
  const d = BinarySearch.leastUpperBound(k => {
    const utc = wall - t[k].offset;
    if (utc < t[k].start) return 1;                       // lần đổi này còn ở phía sau
    else if (t[k].start <= utc && utc < t[k + 1].start) return 0;  // khớp
    else return -1;                                       // đã qua
  }, 0, 0, t.length - 1, (a, b) => a - b);
  const cur = t[d], next = t[d + 1];
  if (wall - cur.offset < cur.start) return { gapTransition: cur };
  if (next.start <= wall - next.offset) return { overlapTransitions: [cur, next] };
  return { transition: cur };
}

function getParallelUsingTransitions(wall, t) {
  const r = getControllingTransitionsOfParallel(wall, t);
  if (r.gapTransition !== undefined) return r.gapTransition.start;
  if (r.overlapTransitions !== undefined) return wall - r.overlapTransitions[0].offset;
  return wall - r.transition.offset;
}
```

```js
// LocalDateTime (rút gọn)
toInstant(timezone) {
  const wall = Date.UTC(this.year, this.month - 1, this.day, this.hour, this.minute, this.second) / 1000;
  return Instant.getParallel(wall, timezone);
}
```

Mẹo "giây như thể UTC" là chỗ gọn nhất: giờ đồng hồ 2026-03-29 02:30 được mã hoá bằng `Date.UTC(2026, 2, 29, 2, 30) / 1000`, một con số không thuộc múi nào. Trừ đi offset của một lần đổi là ra ứng viên giây UTC thật. Danh sách lần đổi đến từ `Timezone.getTransitions`, và module này có bốn nguồn theo thứ tự: luật tzdata tải về, rút từ định dạng ngày của trình duyệt, rút từ môi trường (chỉ cho múi của máy), và offset cố định (kèm cảnh báo "dễ sai, sắp bỏ").

## Bên trong: ba trường hợp trên một trục

Vẽ trục thời gian thật nằm ngang. Mỗi lần đổi i chiếm một đoạn `[start_i, start_{i+1})` và trong đoạn đó giờ đồng hồ là `utc + offset_i`. Đổi chiều: với một giờ đồng hồ W, ứng viên của lần đổi i là `W − offset_i`, và nó hợp lệ nếu rơi vào đúng đoạn của i.

Lấy Berlin 2026. Trước 01:00Z ngày 29/3 offset là +1 giờ, sau đó là +2 giờ.

| Giờ đồng hồ | Ứng viên theo +1 | Ứng viên theo +2 | Kết luận |
|---|---|---|---|
| 01:30 | 00:30Z, trước lần đổi, hợp lệ | 23:30Z hôm trước, không thuộc đoạn +2 | bình thường |
| 02:30 | 01:30Z, đã qua lần đổi, không hợp lệ | 00:30Z, chưa tới lần đổi, không hợp lệ | chỗ hở |
| 03:30 | 02:30Z, không hợp lệ | 01:30Z, hợp lệ | bình thường |

Ngày 25/10 thì ngược lại: 01:00Z offset trở về +1. Giờ đồng hồ 02:30 cho ứng viên 00:30Z theo +2 (trước lần đổi, hợp lệ) và 01:30Z theo +1 (sau lần đổi, cũng hợp lệ). Hai ứng viên, đó là chỗ chồng.

Hàm tìm nhị phân của Facebook không duyệt hết mà đi tới lần đổi đầu tiên "chưa qua". Nếu ứng viên của nó vẫn nằm trước `start` của chính nó thì không có lần nào khớp: chỗ hở, và `gapTransition` là lần đổi vừa bị nhảy qua. Nếu ứng viên của lần kế tiếp cũng đã tới `start` của lần kế tiếp: chỗ chồng.

Hai lựa chọn của bản gốc:

- **Chỗ hở trả `gapTransition.start`.** Mọi giờ trong khoảng 02:00 đến 02:59:59 đều thành đúng 01:00Z, tức 03:00 CEST. Kết quả là "kẹp về mép sau của chỗ hở".
- **Chỗ chồng lấy `overlapTransitions[0].offset`.** Đó là offset cũ (+2), nên ra ứng viên sớm hơn: lần 02:30 thứ nhất.

## Viết lại

::: spoiler `src/lib/localToInstant.ts`: danh sách lần đổi, phân loại giờ đồng hồ, bốn kiểu chọn và lấy dữ liệu từ Intl

```ts /**
 * Đổi "giờ trên đồng hồ" (giờ địa phương, không kèm múi) ra một thời điểm, và ngược lại,
 * dựa trên danh sách lần đổi giờ của múi giờ.
 *
 * - Một lần đổi giờ là { start, offset }: từ giây UTC `start`, giờ địa phương = UTC + offset.
 *   Danh sách xếp tăng dần và kết thúc bằng một mốc canh (start = Infinity).
 * - Thời điểm → giờ đồng hồ luôn có đúng một đáp án: tìm lần đổi cuối cùng có start ≤ t.
 * - Giờ đồng hồ → thời điểm có ba trường hợp:
 *     bình thường: đúng một lần đổi khớp;
 *     chỗ hở (đồng hồ nhảy tới, ví dụ 2:00 → 3:00): không lần đổi nào khớp;
 *     chỗ chồng (đồng hồ lùi lại, ví dụ 3:00 → 2:00): hai lần đổi liền nhau cùng khớp.
 * - Bản gốc chọn: chỗ hở → đúng thời điểm đổi giờ (2:30 thành 3:00), chỗ chồng → lần sớm hơn.
 *   Temporal ('compatible') cũng lấy lần sớm hơn ở chỗ chồng, nhưng ở chỗ hở thì đẩy tới
 *   đúng độ dài chỗ hở (2:30 thành 3:30). Hàm `wallToInstant` cho chọn cả bốn kiểu.
 * - Giờ đồng hồ biểu diễn bằng "giây như thể UTC": Date.UTC(năm, tháng, ngày, giờ, phút, giây) / 1000.
 *   Cộng giờ trên giá trị này là cộng trên mặt đồng hồ, nên có thể rơi vào chỗ hở.
 *
 * Ý tưởng từ Instant (getParallelUsingTransitions, getControllingTransitionsOfParallel) và
 * LocalDateTime của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface Transition {
  /** giây UTC bắt đầu áp dụng */
  start: number;
  /** giây cộng vào UTC để ra giờ địa phương */
  offset: number;
}

export type WallMatch =
  | { kind: 'normal'; transition: Transition }
  | { kind: 'gap'; before: Transition; after: Transition }
  | { kind: 'overlap'; earlier: Transition; later: Transition };

export type Disambiguation = 'compatible' | 'earlier' | 'later' | 'reject';

/** Lần đổi giờ đang có hiệu lực tại thời điểm `utc` (tìm nhị phân cận dưới lớn nhất). */
export function transitionAt(utc: number, list: Transition[]): Transition {
  let lo = 0;
  let hi = list.length - 1;
  if (!(list[0].start <= utc)) throw new RangeError('thời điểm trước lần đổi đầu tiên');
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid].start <= utc) lo = mid;
    else hi = mid - 1;
  }
  if (lo === list.length - 1) throw new RangeError('thời điểm sau mốc canh cuối');
  return list[lo];
}

export function instantToWall(utc: number, list: Transition[]): number {
  return utc + transitionAt(utc, list).offset;
}

/** Lần đổi i "khớp" với giờ đồng hồ W nếu W − offset_i rơi trong [start_i, start_{i+1}). */
function fits(wall: number, list: Transition[], i: number): boolean {
  const t = wall - list[i].offset;
  return list[i].start <= t && t < list[i + 1].start;
}

/** Phân loại một giờ đồng hồ: bình thường, chỗ hở hay chỗ chồng. */
export function matchWall(wall: number, list: Transition[]): WallMatch {
  for (let i = 0; i < list.length - 1; i++) {
    if (!fits(wall, list, i)) continue;
    if (i + 1 < list.length - 1 && fits(wall, list, i + 1)) {
      return { kind: 'overlap', earlier: list[i], later: list[i + 1] };
    }
    return { kind: 'normal', transition: list[i] };
  }
  // không lần nào khớp: tìm lần đổi bị "nhảy qua" (W − offset của nó vẫn trước start của nó)
  for (let i = 1; i < list.length - 1; i++) {
    if (wall - list[i].offset < list[i].start && wall - list[i - 1].offset >= list[i].start) {
      return { kind: 'gap', before: list[i - 1], after: list[i] };
    }
  }
  throw new RangeError('giờ đồng hồ nằm ngoài danh sách lần đổi');
}

/** Như bản gốc: chỗ hở trả đúng thời điểm đổi giờ, chỗ chồng lấy offset của lần đổi trước (thời điểm sớm hơn). */
export function wallToInstantLikeOriginal(wall: number, list: Transition[]): number {
  const m = matchWall(wall, list);
  if (m.kind === 'gap') return m.after.start;
  if (m.kind === 'overlap') return wall - m.earlier.offset;
  return wall - m.transition.offset;
}

/** Bốn kiểu chọn như Temporal. 'reject' ném lỗi ở cả chỗ hở lẫn chỗ chồng. */
export function wallToInstant(wall: number, list: Transition[], mode: Disambiguation = 'compatible'): number {
  const m = matchWall(wall, list);
  if (m.kind === 'normal') return wall - m.transition.offset;
  if (mode === 'reject') throw new RangeError(m.kind === 'gap' ? 'giờ này không tồn tại' : 'giờ này có hai lần');
  if (m.kind === 'overlap') return wall - (mode === 'later' ? m.later.offset : m.earlier.offset);
  // chỗ hở: dùng offset cũ thì ra thời điểm sau lần đổi (đẩy tới), offset mới thì ra trước lần đổi (lùi lại)
  if (mode === 'earlier') return wall - m.after.offset;
  return wall - m.before.offset; // 'compatible' và 'later'
}

// ---------- giờ đồng hồ dạng "giây như thể UTC" ----------

export function wallOf(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  return Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
}

export function formatWall(wall: number): string {
  return new Date(wall * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

export function formatUtc(utc: number): string {
  return new Date(utc * 1000).toISOString().slice(0, 19).replace('T', ' ') + 'Z';
}

export function formatOffset(sec: number): string {
  const sign = sec < 0 ? '−' : '+';
  const a = Math.abs(sec);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Cộng trên mặt đồng hồ (như LocalDateTime.add): tháng/năm kẹp về cuối tháng, giờ/phút cộng thẳng. */
export function addWall(wall: number, p: { year?: number; month?: number; day?: number; hour?: number; minute?: number }): number {
  const d = new Date(wall * 1000);
  if (p.month || p.year) {
    const target = d.getUTCMonth() + (p.month ?? 0) + (p.year ?? 0) * 12;
    d.setUTCMonth(target);
    // tháng tràn (31/1 + 1 tháng thành 3/3) thì lùi về ngày cuối của tháng đích
    if (d.getUTCMonth() !== ((target % 12) + 12) % 12) d.setUTCDate(0);
  }
  if (p.day) d.setUTCDate(d.getUTCDate() + p.day);
  if (p.hour) d.setUTCHours(d.getUTCHours() + p.hour);
  if (p.minute) d.setUTCMinutes(d.getUTCMinutes() + p.minute);
  return d.getTime() / 1000;
}

// ---------- lấy danh sách lần đổi giờ thật từ Intl ----------

function offsetFromIntl(fmt: Intl.DateTimeFormat, utc: number): number {
  const parts = fmt.formatToParts(new Date(utc * 1000));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const h = get('hour') % 24; // một số môi trường in 24 cho nửa đêm
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second')) / 1000;
  return wall - utc;
}

/** Quét [from, to) theo bước `step` giây, thấy offset khác thì tìm nhị phân tới đúng giây đổi. */
export function transitionsFromIntl(timeZone: string, from: number, to: number, step = 6 * 3600): Transition[] {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const out: Transition[] = [{ start: -Infinity, offset: offsetFromIntl(fmt, from) }];
  let prev = out[0].offset;
  for (let t = from; t < to; t += step) {
    const next = Math.min(t + step, to);
    const o = offsetFromIntl(fmt, next);
    if (o === prev) continue;
    let lo = t;
    let hi = next; // offset(lo) = prev, offset(hi) = o
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (offsetFromIntl(fmt, mid) === prev) lo = mid;
      else hi = mid;
    }
    out.push({ start: hi, offset: o });
    prev = o;
  }
  out.push({ start: Infinity, offset: NaN });
  return out;
}
```

:::

## Đi qua code

**`transitionAt`** là cận dưới lớn nhất viết tay: tìm chỉ số lớn nhất có `start ≤ utc`. Phần tử đầu có `start = -Infinity` nên mọi thời điểm đều có lần đổi; phần tử cuối là mốc canh `start = Infinity`, rơi vào nó nghĩa là danh sách không phủ tới.

**`matchWall`** tách hai câu hỏi mà bản gốc gộp trong một lần tìm nhị phân. Vòng đầu tìm lần khớp và xem lần kế có khớp nữa không. Vòng hai, khi không ai khớp, tìm lần đổi i mà ứng viên theo offset của nó còn trước `start_i` trong khi ứng viên theo offset cũ đã qua `start_i`: đó là lần bị nhảy qua. Tôi duyệt tuyến tính cho dễ đọc; danh sách lần đổi của một múi trong vài năm chỉ vài chục phần tử. Muốn nhanh thì thay bằng tìm nhị phân như bản gốc, vì hàm "ứng viên trước hay sau đoạn của mình" đơn điệu theo i.

**`wallToInstantLikeOriginal`** giữ đúng hai lựa chọn của Facebook. **`wallToInstant`** cho bốn kiểu của Temporal:

- `compatible` (mặc định của Temporal và của `Date` khi bạn gõ `new Date(2026, 2, 29, 2, 30)` ở máy đặt múi Berlin): chỗ chồng lấy lần sớm, chỗ hở dùng offset *cũ*, ra 01:30Z = 03:30 CEST. Nghĩa là giờ bị đẩy tới đúng một tiếng.
- `earlier`: chỗ hở dùng offset *mới*, ra 00:30Z = 01:30 CET, lùi một tiếng.
- `later`: chỗ chồng lấy lần muộn, chỗ hở như `compatible`.
- `reject`: ném lỗi ở cả hai.

**`addWall`** cộng trên giá trị "như thể UTC", nên cộng giờ là cộng trên mặt đồng hồ, cộng tháng thì kẹp về cuối tháng (31/1 cộng 1 tháng là 28/2, giống bài [#186](/blogs/facebook-calendar-period-diff)). Hệ quả: 01:30 ngày 29/3 cộng 1 giờ là 02:30, một giờ không tồn tại. Đây không phải lỗi của `addWall`; chỉ lúc gọi `wallToInstant` mới cần chọn.

**`transitionsFromIntl`** dựng danh sách lần đổi từ trình duyệt: quét theo bước 6 giờ, đọc offset bằng `formatToParts` với `hourCycle: 'h23'`, thấy offset đổi thì tìm nhị phân tới đúng giây. Đây cũng là ý của nguồn "rút từ định dạng" trong `Timezone` (tôi đoán theo tên `FormatExtractionTimezoneTransitionProvider`; bài này không đọc module đó).

## Tại sao không làm cách khác?

- **Sao không dùng `new Date(y, m, d, h, mi)` luôn?** Nó chỉ biết múi của máy. Lịch của Facebook hiển thị giờ theo múi của sự kiện hay của Trang, không theo máy người xem.
- **Sao không lưu luôn giờ đồng hồ và múi?** Nên lưu cả hai cho sự kiện lặp lại. Nhưng để sắp xếp, so sánh, gửi thông báo thì vẫn cần một thời điểm, và thời điểm ấy phải được chọn lúc đổi.
- **Sao bản gốc kẹp về mép sau thay vì đẩy tới?** Tôi không thấy chú thích nào nói lý do. Một cách hiểu: "2:30" trong chỗ hở không có nghĩa, và 3:00 là giờ hợp lệ gần nhất phía sau. Cách của Temporal giữ khoảng cách: "1:30 + 1 giờ" thành 3:30, đúng một tiếng thật sau 1:30. Hai cách cho cùng kết quả chỉ ở 02:00 đúng.
- **Sao không duyệt tuyến tính trong bản gốc?** Danh sách lấy từ tzdata có thể dài cả trăm năm cho một múi, và hàm này được gọi cho mỗi ô lịch.

## Edge case và cạm bẫy

- **Đọc lại không ra giờ cũ.** `instantToWall(wallToInstant(W))` bằng W ở giờ bình thường và chỗ chồng, nhưng ở chỗ hở thì không. Đừng kiểm tra "ngày giờ hợp lệ" bằng cách so lại hai chiều mà quên trường hợp này.
- **Chỗ chồng làm thứ tự đảo.** 02:45 lần thứ nhất (00:45Z) xảy ra trước 02:15 lần thứ hai (01:15Z). Sắp xếp theo giờ đồng hồ trong ngày 25/10 sẽ sai thứ tự thật.
- **Offset không phải số giờ tròn.** Kathmandu là +5:45, Chatham +12:45, và có nơi từng đổi 30 phút. Đừng giả định chỗ hở dài đúng một tiếng; độ dài là `after.offset − before.offset`.
- **Múi không có lần đổi.** Hồ Chí Minh chỉ có phần tử đầu và mốc canh. Mọi giờ đều bình thường.
- **Lần đổi không phải DST.** Một nước đổi hẳn múi (Samoa bỏ qua ngày 30/12/2011) tạo chỗ hở dài một ngày. Danh sách lần đổi xử lý được, miễn dữ liệu có nó.
- **`Intl` khác nhau giữa trình duyệt.** Một số môi trường in 24 cho nửa đêm dù đã đặt `h23`; module gọi `% 24` để chắc.
- **Giới hạn của danh sách.** Bản gốc kiểm tra thời điểm phải nhỏ hơn `start` của mốc canh, không thì ném lỗi (mã 13150). Danh sách sinh từ luật phải đủ dài cho mọi ngày mà lịch cho chọn.

## Dùng trong dự án

Đổi giờ hẹn mà người dùng gõ ra thời điểm, và báo cho họ khi giờ ấy không có hoặc có hai lần:

```ts
import { matchWall, transitionsFromIntl, wallOf, wallToInstant, formatWall, instantToWall } from './localToInstant';

const year = (y: number) => [Date.UTC(y, 0, 1) / 1000, Date.UTC(y + 1, 0, 1) / 1000] as const;
const list = transitionsFromIntl('Europe/Berlin', ...year(2026));

function schedule(y: number, mo: number, d: number, h: number, mi: number) {
  const wall = wallOf(y, mo, d, h, mi);
  const m = matchWall(wall, list);
  const at = wallToInstant(wall, list, 'compatible');
  if (m.kind === 'gap') return { at, note: `Giờ này không có, đã dời sang ${formatWall(instantToWall(at, list)).slice(11, 16)}` };
  if (m.kind === 'overlap') return { at, note: 'Giờ này có hai lần, đã chọn lần thứ nhất' };
  return { at, note: null };
}
```

Với sự kiện lặp hằng tuần, lưu `{ giờ đồng hồ, múi }` và đổi ra thời điểm cho từng lần. Đừng lưu thời điểm của lần đầu rồi cộng 7 × 86400 giây: qua ngày đổi giờ, sự kiện sẽ lệch một tiếng.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { addWall, formatUtc, matchWall, transitionsFromIntl, wallOf, wallToInstant, wallToInstantLikeOriginal, type Transition } from './localToInstant';

// Berlin 2026, viết tay để test không phụ thuộc dữ liệu Intl của máy
const H = 3600;
const berlin: Transition[] = [
  { start: -Infinity, offset: H },
  { start: Date.UTC(2026, 2, 29, 1) / 1000, offset: 2 * H },
  { start: Date.UTC(2026, 9, 25, 1) / 1000, offset: H },
  { start: Infinity, offset: NaN },
];

describe('localToInstant', () => {
  it('phân loại ba trường hợp', () => {
    expect(matchWall(wallOf(2026, 3, 29, 1, 30), berlin).kind).toBe('normal');
    expect(matchWall(wallOf(2026, 3, 29, 2, 30), berlin).kind).toBe('gap');
    expect(matchWall(wallOf(2026, 10, 25, 2, 30), berlin).kind).toBe('overlap');
  });

  it('chỗ hở: bản gốc kẹp về lúc đổi, Temporal đẩy tới', () => {
    const w = wallOf(2026, 3, 29, 2, 30);
    expect(formatUtc(wallToInstantLikeOriginal(w, berlin))).toBe('2026-03-29 01:00:00Z');
    expect(formatUtc(wallToInstant(w, berlin, 'compatible'))).toBe('2026-03-29 01:30:00Z');
    expect(formatUtc(wallToInstant(w, berlin, 'earlier'))).toBe('2026-03-29 00:30:00Z');
    expect(() => wallToInstant(w, berlin, 'reject')).toThrow();
  });

  it('chỗ chồng: earlier và later cách nhau một tiếng', () => {
    const w = wallOf(2026, 10, 25, 2, 30);
    expect(formatUtc(wallToInstantLikeOriginal(w, berlin))).toBe('2026-10-25 00:30:00Z');
    expect(wallToInstant(w, berlin, 'later') - wallToInstant(w, berlin, 'earlier')).toBe(H);
  });

  it('cộng trên mặt đồng hồ có thể rơi vào chỗ hở', () => {
    const w = addWall(wallOf(2026, 3, 29, 1, 30), { hour: 1 });
    expect(matchWall(w, berlin).kind).toBe('gap');
    expect(addWall(wallOf(2026, 1, 31), { month: 1 })).toBe(wallOf(2026, 2, 28));
  });

  it('Intl cho đúng hai lần đổi của Berlin', () => {
    const list = transitionsFromIntl('Europe/Berlin', Date.UTC(2026, 0, 1) / 1000, Date.UTC(2027, 0, 1) / 1000);
    expect(list.slice(1, -1)).toEqual(berlin.slice(1, -1));
  });
});
```

:::

## So với thư viện và chuẩn web

- **Temporal (`Temporal.ZonedDateTime.from(..., { disambiguation })`).** Chuẩn mới của JavaScript, có đủ bốn kiểu `compatible`, `earlier`, `later`, `reject`; module này đặt tên theo nó.
- **`Date` của JavaScript.** Chỉ biết múi của máy; với giờ trong chỗ hở thì hành xử như `compatible`.
- **Luxon, date-fns-tz, Day.js timezone.** Luxon đẩy tới như `compatible`. Một số thư viện khác có hành vi khác nhau giữa phiên bản; đáng viết test cho đúng ngày đổi giờ của múi bạn dùng.
- **java.time `ZonedDateTime.ofLocal`.** Chỗ hở đẩy tới đúng độ dài chỗ hở, chỗ chồng lấy offset trước đó, giống `compatible`.
- Trong series: [#71 engine múi giờ IANA trên client](/blogs/facebook-client-iana-timezone), [#186 bao nhiêu tháng giữa hai ngày](/blogs/facebook-calendar-period-diff), [#215 giờ trong ngày không có ngày](/blogs/facebook-time-of-day-wraparound).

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

- **#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST** (bài này)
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




