---
title: 'Học từ Facebook #236: Nhãn "5 phút trước" tự hẹn lần đổi chữ tiếp theo, và vì sao nhịp 20 giây không bao giờ chạy'
description: 'LiveTimer là bản cũ của nhãn thời gian tự cập nhật trên Facebook: quét các thẻ abbr.livetimestamp, mỗi nhãn tự tính bao nhiêu giây nữa chữ của nó đổi, một bộ hẹn giờ chung lấy số nhỏ nhất. Bài này đọc cách tính "lần đổi kế tiếp", cái sàn 60 giây làm nhịp 20 giây vô dụng, chuyện nhãn đứng yên từ giờ thứ 11, và một dòng dọn dẹp không bao giờ chạy.'
date: '2026-12-17T13:00'
series: facebook
seriesOrder: 236
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-live-timer-next-change.png
tags: ['facebook', 'javascript', 'timer', 'dom', 'performance']
---

[Bài #117](/blogs/facebook-relative-timestamp) đọc bản mới của nhãn "5 phút trước": cả trang dùng chung một `setInterval` 60 giây, cứ mỗi phút vẽ lại mọi nhãn. Trong bundle còn một bản cũ hơn, `LiveTimer`, làm khác ở một điểm đáng học: nó không tick đều. Mỗi nhãn tự trả lời câu hỏi "bao nhiêu giây nữa chữ của tôi đổi?", và bộ hẹn giờ chỉ thức dậy đúng lúc nhãn sớm nhất cần đổi.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `LiveTimer` nằm ở bundle `183.js`. Nó làm việc thẳng trên DOM: tìm mọi thẻ `abbr.livetimestamp` có thuộc tính `data-utime` (thời điểm gốc, giây Unix) rồi thay chữ bên trong. Đọc kỹ thì thấy ý tưởng hay, nhưng vài con số trong code triệt tiêu nhau, và có một dòng dọn dẹp không bao giờ chạy.

> [!TIP]
> **Tóm tắt**
> - `renderRelativeTime(now, then, short, minimal, full)` trả `{ text, next }`. `next` là số giây tới lần chữ đổi, hoặc -1 nếu không cần hẹn nữa.
> - Dưới 1 phút: bản thường báo lại khi tròn phút, bản ngắn ("Vừa xong") và bản gọn ("1 phút") báo lại theo nhịp 20 giây. Dưới 1 giờ: khi tròn phút. Dưới 11 giờ: khi tròn giờ. Từ giờ thứ 11: -1.
> - Vòng lặp lấy `next` nhỏ nhất của mọi nhãn rồi hẹn `Math.max(60000, next * 1000)`. Cái sàn 60 giây làm nhịp 20 giây không bao giờ có tác dụng.
> - Khi mọi nhãn đều trả -1 (ví dụ trang chỉ còn bài từ 11 giờ trước trở lên), vòng lặp dừng hẳn và nhãn đứng yên ở "11 giờ".
> - Quá 1 ngày: chữ rỗng, giữ nguyên chữ server đã in. `aria-label` thì luôn được tính đầy đủ.
> - Dòng đăng ký dọn dẹp khi rời trang viết `u != null && (u = Run.onLeave(...))` với `u` khởi tạo `null`, nên không bao giờ chạy.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/live-timer" title="Demo nhãn thời gian tự hẹn lần đổi chữ" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/live-timer" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/liveTimer.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/liveTimer.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng đồng hồ ảo, chỉ chạy khi bạn bấm tua. Năm nhãn có tuổi khác nhau: 5 giây, 5 giây bản ngắn, 50 phút, 10 giờ 50 phút và 30 giờ. Bấm "Tua 20 giây" vài lần: log không có vòng lặp nào, vì vòng sau hẹn 60 giây. Bật "Cho phép nhịp 20 giây" rồi làm lại để thấy nhãn "Vừa xong" được kiểm tra dày hơn. Bấm "Tua 1 giờ" hai lần: nhãn "Bài viết" sang "11 giờ trước" rồi đứng yên. Tua tiếp tới khi mọi nhãn qua 11 giờ, log ghi "dừng hẳn".

## Facebook làm thế nào?

Mỗi vòng lặp đọc giờ server (giây), đi qua từng thẻ, tính chữ và `next`, rồi giữ `next` nhỏ nhất:

```js
// LiveTimer.loop (rút gọn, đổi tên biến)
loop() {
  const now = Math.floor(ServerTime.get() / 1000);
  let soonest = -1;
  this.timestamps.forEach((el) => {
    const r = this.renderRelativeTime(now, el.getAttribute('data-utime'),
      el.getAttribute('data-shorten'), el.getAttribute('data-minimize'));
    if (r.text) {
      const box = el.querySelector('.timestampContent');
      if (box && box.textContent !== String(r.text)) box.textContent = r.text;
      const full = this.renderRelativeTime(now, utime, false, false, true);
      if (full.text) el.setAttribute('aria-label', full.text);
    }
    if (r.next != -1 && (r.next < soonest || soonest == -1)) soonest = r.next;
  });
  if (soonest != -1) this.createTimeout(Math.max(60000, soonest * 1000));
}
```

Hàm tính chữ chia bậc như mọi hàm "x phút trước" khác, chỉ thêm `next` ở vài bậc:

```js
// LiveTimer.renderRelativeTime (rút gọn)
const out = { text: '', next: -1 };
if (now - then > 86400 && !full) return out;     // quá 1 ngày: không đụng tới
const age = now - then, m = Math.floor(age / 60), h = Math.floor(m / 60);
if (m < 1) {
  if (minimal) { out.text = '1 phút';        out.next = 20 - (age % 20); }
  else if (short) { out.text = 'Vừa xong';   out.next = 20 - (age % 20); }
  else { out.text = 'vài giây trước';        out.next = 60 - (age % 60); }
  return out;
}
if (h < 1) { out.text = `${m} phút trước`; out.next = 60 - (age % 60); return out; }
if (h < 11) out.next = 3600 - (age % 3600);
if (h < 24) { out.text = `${h} giờ trước`; return out; }
// ngày, tuần, năm: không có next
```

Hẹn giờ đi qua `setTimeoutAcrossTransitions` (không bị huỷ khi chuyển trang mềm, xem [#165](/blogs/facebook-soft-nav-page-timers)) và bọc trong `TimeSlice.guard` (xem [#179](/blogs/facebook-timeslice-async-context)). Thêm nhãn mới qua `addTimeStamps(node)` thì chạy vòng lặp ngay (`startLoop(0)`); `restart(serverSec)` cập nhật giờ server và quét lại cả trang, nhưng hẹn vòng đầu sau 60 giây.

## Bên trong: "lần đổi kế tiếp" thay cho tick đều

`next = 60 - (age % 60)` là số giây tới khi tuổi của nhãn chạm bội số kế tiếp của 60, tức lúc "3 phút" thành "4 phút". Tương tự `3600 - (age % 3600)` là lúc "3 giờ" thành "4 giờ". Lấy min trên mọi nhãn cho ra thời điểm sớm nhất có ít nhất một chữ đổi. Với một trang chỉ có bài từ vài giờ trước, vòng lặp có thể ngủ gần một tiếng thay vì thức dậy 60 lần.

Ba chi tiết làm ý tưởng này yếu đi:

1. **Sàn 60 giây.** `Math.max(60000, next * 1000)` có nghĩa không bao giờ hẹn dưới một phút. Nhịp `20 - (age % 20)` của "Vừa xong" vì thế không có tác dụng: nhãn "Vừa xong" hiện ít nhất 60 giây rồi mới thành "1 phút". Có lẽ sàn được thêm sau để giảm việc trên trang có nhiều nhãn (tôi đoán, code không ghi lý do).
2. **Hẹn theo min nhưng làm tròn lên.** Khi nhãn sớm nhất cần đổi sau 3 giây, vòng sau vẫn chờ 60 giây. Nhãn "3 phút" có thể hiện tới gần "4 phút 57 giây" mới đổi.
3. **Từ giờ thứ 11 không hẹn nữa.** Bậc giờ chỉ đặt `next` khi `h < 11`. Một nhãn 11 giờ vẫn ra chữ "11 giờ trước", nhưng không đóng góp vào min. Nếu mọi nhãn trên trang đều vậy, `soonest` còn -1 và không có hẹn giờ nào được tạo: nhãn đứng yên cho tới khi có ai gọi `addTimeStamps` hay `restart`. Theo tôi hiểu đây là chủ ý: sai "11 giờ" thành "12 giờ" ít ai để ý, đổi lại trang để lâu không tốn CPU.

Phần còn lại là chuyện ghi DOM: chỉ ghi `textContent` khi chữ đổi, và `aria-label` luôn là bản đầy đủ (cờ `full` bỏ qua ngưỡng 1 ngày), nên trình đọc màn hình nghe "2 ngày trước" ngay cả khi chữ trên màn hình là chữ server in sẵn.

## Viết lại

::: spoiler `src/lib/liveTimer.ts`: tính chữ và lần đổi kế tiếp, một bộ hẹn giờ theo min
```ts /**
 * Nhãn thời gian tương đối ("5 phút trước") tự cập nhật, mỗi nhãn tự báo khi nào nó sẽ đổi chữ.
 *
 * - `renderRelativeTime(now, then, opts)` trả `{ text, next }`: `text` là chữ cần hiện, `next`
 *   là số giây tới lần chữ đổi tiếp theo, hoặc -1 nếu nhãn này không cần cập nhật nữa.
 *   + dưới 1 phút: "vài giây trước" (đổi khi tròn phút), bản ngắn "Vừa xong" và bản gọn "1 phút"
 *     thì báo lại theo nhịp 20 giây;
 *   + dưới 1 giờ: "N phút trước", đổi khi tròn phút;
 *   + dưới 11 giờ: "N giờ trước", đổi khi tròn giờ;
 *   + từ 11 tới 24 giờ: vẫn ra chữ nhưng `next` là -1, nhãn đứng yên;
 *   + quá 1 ngày: chữ rỗng, giữ nguyên chữ server đã in, trừ khi `full` bật (dùng cho aria-label).
 * - `LiveTimer` giữ danh sách nhãn, chạy một hẹn giờ duy nhất. Mỗi vòng lấy `next` nhỏ nhất của
 *   mọi nhãn, rồi hẹn vòng sau sau `max(minDelayMs, next * 1000)`. Mặc định `minDelayMs` là 60 giây
 *   như bản gốc, nên nhịp 20 giây ở trên thực ra không bao giờ được dùng. Chỉ ghi chữ khi chữ đổi.
 *   Khi mọi nhãn đều trả -1, vòng lặp dừng hẳn cho tới khi có nhãn mới.
 *
 * Hai chỗ chỉnh so với bản gốc, bật/tắt được:
 * - `pruneDetached` (mặc định true): bỏ nhãn đã rời trang. Bản gốc không bao giờ dọn mảng nhãn.
 * - `minDelayMs`: hạ xuống 20000 để nhịp 20 giây có tác dụng.
 *
 * Ý tưởng từ LiveTimer của Facebook. Đây là bản viết lại, chữ tiếng Việt lấy theo bản dịch gốc.
 */

export interface RenderOptions {
  /** data-shorten: "Vừa xong", "5 phút". */
  short?: boolean;
  /** data-minimize: "1 phút", "5 phút", "3 tuần" (không có "trước"). */
  minimal?: boolean;
  /** Bỏ ngưỡng 1 ngày, luôn ra chữ đầy đủ. */
  full?: boolean;
}

export interface Rendered {
  text: string;
  /** Số giây tới lần chữ đổi, -1 nếu không cần hẹn nữa. */
  next: number;
}

const MIN = 60;
const HOUR = 3600;
const DAY = 86400;

export function renderRelativeTime(nowSec: number, thenSec: number, opts: RenderOptions = {}): Rendered {
  const { short = false, minimal = false, full = false } = opts;
  const out: Rendered = { text: '', next: -1 };
  const age = nowSec - thenSec;
  if (age > DAY && !full) return out;

  const minutes = Math.floor(age / MIN);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);
  const years = Math.floor(days / 365);

  if (minutes < 1) {
    if (minimal) return { text: '1 phút', next: 20 - (age % 20) };
    if (short) return { text: 'Vừa xong', next: 20 - (age % 20) };
    return { text: 'vài giây trước', next: MIN - (age % MIN) };
  }
  if (hours < 1) {
    out.next = MIN - (age % MIN);
    if (minimal || short) out.text = `${minutes} phút`;
    else out.text = minutes === 1 ? 'khoảng một phút trước' : `${minutes} phút trước`;
    return out;
  }
  // Từ giờ thứ 11 trở đi không hẹn nữa: nhãn đứng yên ở "11 giờ", "12 giờ"...
  if (hours < 11) out.next = HOUR - (age % HOUR);
  if (hours < 24) {
    if (minimal || short) out.text = `${hours} giờ`;
    else out.text = hours === 1 ? 'khoảng một giờ trước' : `${hours} giờ trước`;
    return out;
  }
  if (days < 7) {
    out.text = minimal ? `${days} ngày` : days === 1 ? 'một ngày trước' : `${days} ngày trước`;
    return out;
  }
  if (days < 365) {
    out.text = minimal ? `${weeks} tuần` : `${weeks} tuần trước`;
    return out;
  }
  out.text = minimal ? `${years} năm` : `${years} năm trước`;
  return out;
}

export interface TimerLabel {
  /** Thời điểm gốc, giây Unix (data-utime). */
  utime: number;
  short?: boolean;
  minimal?: boolean;
  /** Chữ đang hiện. */
  getText(): string;
  setText(text: string): void;
  setLabel?(text: string): void;
  /** false nếu nhãn đã rời trang. */
  isAlive?(): boolean;
}

export interface LiveTimerOptions {
  /** Giờ server, mili giây. Mặc định Date.now. */
  now?: () => number;
  minDelayMs?: number;
  pruneDetached?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  onLoop?: (info: { checked: number; written: number; nextDelayMs: number | null }) => void;
}

export class LiveTimer {
  private labels: TimerLabel[] = [];
  private timer: unknown = null;
  private now: () => number;
  private minDelayMs: number;
  private pruneDetached: boolean;
  private setTimer: (fn: () => void, ms: number) => unknown;
  private clearTimer: (id: unknown) => void;
  private onLoop?: LiveTimerOptions['onLoop'];
  /** Số lần đã ghi chữ vào nhãn, để demo đếm. */
  writes = 0;

  constructor(options: LiveTimerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.minDelayMs = options.minDelayMs ?? 60_000;
    this.pruneDetached = options.pruneDetached ?? true;
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
    this.onLoop = options.onLoop;
  }

  get size() {
    return this.labels.length;
  }

  get running() {
    return this.timer !== null;
  }

  /** Thêm nhãn và chạy một vòng ngay (như addTimeStamps). */
  add(...labels: TimerLabel[]) {
    this.labels.push(...labels);
    this.start(0);
  }

  remove(label: TimerLabel) {
    const i = this.labels.indexOf(label);
    if (i > -1) this.labels.splice(i, 1);
  }

  stop() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  start(delayMs: number) {
    this.stop();
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.tick();
    }, delayMs);
  }

  /** Một vòng: cập nhật mọi nhãn, hẹn vòng sau theo `next` nhỏ nhất. */
  tick() {
    if (this.pruneDetached) this.labels = this.labels.filter((l) => l.isAlive?.() !== false);
    const nowSec = Math.floor(this.now() / 1000);
    let next = -1;
    let written = 0;
    for (const label of this.labels) {
      const r = renderRelativeTime(nowSec, label.utime, label);
      if (r.text && label.getText() !== r.text) {
        label.setText(r.text);
        written++;
      }
      const aria = renderRelativeTime(nowSec, label.utime, { full: true });
      if (aria.text) label.setLabel?.(aria.text);
      if (r.next !== -1 && (next === -1 || r.next < next)) next = r.next;
    }
    this.writes += written;
    let nextDelayMs: number | null = null;
    if (next !== -1) {
      nextDelayMs = Math.max(this.minDelayMs, next * 1000);
      this.start(nextDelayMs);
    }
    this.onLoop?.({ checked: this.labels.length, written, nextDelayMs });
  }
}
```
:::

## Đi qua code

- `renderRelativeTime` giữ nguyên bậc và nhịp của bản gốc, chữ lấy theo bản dịch tiếng Việt trong bundle. Bản ngắn và bản gọn ở bậc phút, giờ chung một kiểu chữ ("5 phút", "3 giờ").
- `TimerLabel` thay cho thẻ DOM: có `utime`, cờ ngắn/gọn và ba hàm `getText`, `setText`, `setLabel`. Demo dùng object thường; trong dự án thật chúng bọc một phần tử.
- `tick()` là vòng lặp. `minDelayMs` mặc định 60000 như bản gốc; đặt 20000 thì nhịp 20 giây có tác dụng.
- `pruneDetached` (mặc định bật) bỏ nhãn có `isAlive()` trả false trước mỗi vòng. Bản gốc có `removeTimestamp` nhưng không tự dọn, nên một thẻ đã rời DOM vẫn bị tính chữ và ghi vào mãi.
- `setTimer`, `clearTimer`, `now` tiêm vào được, nên demo và test chạy bằng đồng hồ ảo.

## Tại sao không làm cách khác?

- **Mỗi nhãn một `setTimeout`.** Hẹn đúng giây cho từng nhãn, nhưng trang có vài trăm bình luận là vài trăm hẹn giờ, và mỗi lần chuyển trang phải huỷ đúng từng cái. Một hẹn giờ chung theo min có cùng độ chính xác với một phần chi phí.
- **Một interval đều 60 giây ([#117](/blogs/facebook-relative-timestamp)).** Đơn giản nhất và luôn đúng tới từng phút, nhưng thức dậy kể cả khi không nhãn nào đổi. Bản mới chấp nhận điều đó vì nó dùng callback ưu tiên thấp và gom tick.
- **Bỏ sàn 60 giây.** Đúng hơn cho nhãn dưới một phút, đổi lại trang nhiều nhãn mới đăng sẽ thức dậy mỗi 20 giây. Bản viết lại để bạn chọn.
- **Tính trên server rồi đẩy xuống.** Không cần: client đã có giờ server (qua độ lệch) và `data-utime`.

## Edge case và cạm bẫy

- **Nhịp 20 giây chết.** Như trên, `Math.max(60000, …)` nuốt nó. Nếu bạn cần "Vừa xong" đổi đúng lúc, hạ sàn hoặc hẹn riêng cho nhãn mới.
- **Vòng lặp tự dừng.** Khi mọi nhãn trả -1 thì không còn hẹn giờ nào. Nhãn mới thêm bằng đường khác (không qua `add`) sẽ không bao giờ cập nhật.
- **`data-utime` là chuỗi.** Bản gốc truyền thẳng chuỗi vào phép trừ, JavaScript tự ép sang số. Thuộc tính thiếu hoặc rỗng thì `now - null` ra `now`, nhãn thành "N năm trước".
- **Dọn dẹp không chạy.** Mảng nhãn do server đăng ký được hẹn xoá khi rời trang bằng `u != null && (u = Run.onLeave(...))`. `u` khởi tạo `null`, nên điều kiện luôn sai và lời đăng ký không xảy ra; có lẽ ý định là `u == null` (suy luận từ tên biến và luồng code).
- **Nhãn do server đăng ký chờ 30 giây.** Khi nhãn đầu tiên loại này được đăng ký, cờ chặn bật và chỉ tắt sau 30 giây. Trong khoảng đó vòng lặp bỏ qua chúng, có lẽ để không ghi đè chữ server vừa in (tôi đoán). Còn một bộ đếm "smart update" ghi lại có bao nhiêu lần chữ tính ra trùng chữ ban đầu.
- **Đổi giờ máy.** Vì dùng giờ server qua độ lệch, chỉnh đồng hồ máy không làm nhãn sai; nhưng hẹn giờ của trình duyệt vẫn tính theo thời gian thật trôi qua, nên máy ngủ dậy thì vòng sau có thể chạy trễ.

## Dùng trong dự án

```ts
const timer = new LiveTimer({ now: () => Date.now() + serverOffsetMs, minDelayMs: 20_000 });
for (const el of document.querySelectorAll<HTMLElement>('time[data-utime]')) {
  timer.add({
    utime: Number(el.dataset.utime),
    short: el.dataset.short === '1',
    getText: () => el.textContent ?? '',
    setText: (t) => (el.textContent = t),
    setLabel: (t) => el.setAttribute('aria-label', t),
    isAlive: () => el.isConnected,
  });
}
```

Với React, mỗi component nhãn có thể đăng ký một `TimerLabel` trong `useEffect` và gỡ khi unmount, thay vì mỗi component một `setInterval`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { LiveTimer, renderRelativeTime } from './liveTimer';

describe('renderRelativeTime', () => {
  it('báo lần đổi kế tiếp theo bậc', () => {
    expect(renderRelativeTime(1000, 970)).toEqual({ text: 'vài giây trước', next: 30 });
    expect(renderRelativeTime(1000, 995, { short: true })).toEqual({ text: 'Vừa xong', next: 15 });
    expect(renderRelativeTime(1000, 880).next).toBe(60);
    expect(renderRelativeTime(20000, 20000 - 3 * 3600 - 5).next).toBe(3595);
  });
  it('từ giờ thứ 11 không hẹn, quá 1 ngày không ra chữ trừ khi full', () => {
    expect(renderRelativeTime(100000, 100000 - 12 * 3600)).toEqual({ text: '12 giờ trước', next: -1 });
    expect(renderRelativeTime(1e6, 1e6 - 2 * 86400).text).toBe('');
    expect(renderRelativeTime(1e6, 1e6 - 2 * 86400, { full: true }).text).toBe('2 ngày trước');
  });
});

describe('LiveTimer', () => {
  function setup(minDelayMs?: number) {
    let now = 1_000_000_000;
    const timers: { due: number; fn: () => void }[] = [];
    const delays: (number | null)[] = [];
    const t = new LiveTimer({
      now: () => now,
      minDelayMs,
      setTimer: (fn, ms) => timers.push({ due: now + ms, fn }),
      clearTimer: () => timers.splice(0),
      onLoop: (i) => delays.push(i.nextDelayMs),
    });
    const run = () => {
      const x = timers.shift();
      if (x) {
        now = x.due;
        x.fn();
      }
    };
    return { t, run, delays, nowSec: () => Math.floor(now / 1000) };
  }
  const label = (utime: number, short = false) => {
    let text = '';
    return { utime, short, getText: () => text, setText: (s: string) => (text = s) };
  };

  it('sàn 60 giây nuốt nhịp 20 giây', () => {
    const { t, run, delays, nowSec } = setup();
    t.add(label(nowSec() - 5, true));
    run();
    expect(delays[0]).toBe(60_000);
  });
  it('dừng hẳn khi mọi nhãn trả -1', () => {
    const { t, run, delays, nowSec } = setup();
    t.add(label(nowSec() - 12 * 3600));
    run();
    expect(delays[0]).toBeNull();
    expect(t.running).toBe(false);
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Intl.RelativeTimeFormat`** lo phần chữ theo ngôn ngữ ("5 phút trước", "in 3 hours"); phần "khi nào cập nhật" vẫn là việc của bạn.
- **`<relative-time>` của GitHub (`@github/relative-time-element`)** là custom element tự cập nhật; theo tôi biết nó cũng dùng một bộ hẹn giờ chung cho mọi phần tử, và tính lần cập nhật theo bậc thời gian.
- **date-fns `formatDistanceToNow`, dayjs `relativeTime`** chỉ tính chữ, không hẹn giờ.
- **`requestIdleCallback`/`scheduler.postTask`** hợp cho việc cập nhật nhãn ở độ ưu tiên thấp, như bản mới ở #117.
- Trong series: [#117 một interval chung và giờ server](/blogs/facebook-relative-timestamp), [#165 timer theo trang](/blogs/facebook-soft-nav-page-timers), [#187 chấm xanh tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers).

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

- **#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ** (bài này)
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




