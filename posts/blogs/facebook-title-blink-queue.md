---
title: 'Học từ Facebook #198: Nhấp nháy tiêu đề tab, hàng đợi xoay vòng, tiêu đề hai lớp và tắt ở mọi tab khi đã đọc'
description: '"Lan đã gửi tin nhắn" nhấp nháy trên tiêu đề tab là một trong những tín hiệu cũ nhất của Facebook Chat. DocumentTitle giữ tiêu đề gốc và tiêu đề tạm (huy hiệu "(3)") tách nhau, xoay vòng một hàng đợi thông điệp mỗi 1,5 giây và chỉnh con trỏ khi gỡ một thông điệp giữa chừng. ChatTitleBarBlinker gắn mỗi lần nhấp nháy với thời điểm của tin, ghi mốc "đã thấy tới đâu" vào cookie presence để tab khác tự tắt. Bài này đọc hai module và viết lại.'
date: '2026-12-14T09:40'
series: facebook
seriesOrder: 198
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-title-blink-queue.png
tags: ['facebook', 'browser-tabs', 'notifications', 'cross-tab', 'javascript']
---

Bạn đang ở tab khác, có tin nhắn tới, tiêu đề tab Facebook đổi qua lại giữa "Lan đã gửi tin nhắn" và "Facebook". Đơn giản: một `setInterval` đổi `document.title`. Phần khó nằm ở những câu hỏi đi kèm. Trang đang hiện "(3) Facebook" thì nhấp nháy xong quay về cái gì? Hai người cùng nhắn thì hiện ai? Người dùng mở ba tab, đọc tin ở một tab, thì hai tab kia có thôi nhấp nháy không?

`DocumentTitle` và `ChatTitleBarBlinker` (file `MercuryAttachmentType.js` và `53.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) trả lời ba câu đó. Bài [Telegram: tiêu đề và favicon báo tin chưa đọc](/blogs/telegram-title-favicon-unread) đã làm phần huy hiệu trên một tab; bài này thêm hàng đợi và phần đồng bộ giữa các tab.

> [!TIP]
> **Tóm tắt**
> - Tiêu đề có hai lớp: **gốc** (`set(title)`) và **tạm** (`set(title, true)`, dùng cho huy hiệu "(3) …"). Hết nhấp nháy thì quay về lớp tạm nếu có, không thì lớp gốc.
> - `blink(text)` đẩy một thông điệp vào hàng đợi và trả một handle có `stop()`. Cứ 1,5 giây, nhịp lẻ hiện thông điệp kế tiếp, nhịp chẵn trả lại tiêu đề thường. Hàng đợi rỗng thì dừng hẹn giờ.
> - `stop()` gỡ thông điệp và chỉnh con trỏ vòng quay: con trỏ đứng sau chỗ gỡ thì lùi một, đứng đúng chỗ gỡ mà rơi ra cuối thì về 0.
> - `ChatTitleBarBlinker` chỉ nhấp nháy khi chưa nhấp nháy và tin mới hơn mốc **đã xác nhận**. Người dùng hoạt động trong tab hoặc đánh dấu đã đọc thì mốc tiến lên và được ghi vào cookie presence; các tab khác đọc cookie (mặc định mỗi 2 giây), thấy mốc mới hơn thì tắt.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/title-blink" title="Demo title-blink" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/title-blink" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/titleBlink.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/titleBlink.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hai thẻ giả làm hai tab, dùng chung một chỗ lưu thay cho cookie. Bấm "Tin từ Lan": cả hai tab tăng huy hiệu và nhấp nháy (nhịp 0,7 giây cho dễ thấy). Bấm "Tin từ Minh" ngay sau: hai tab đang nhấp nháy rồi nên không xếp thêm, chỉ tăng huy hiệu. Bấm "Đọc ở Tab A": Tab A tắt ngay; Tab B tắt ở lần đọc chỗ lưu kế tiếp (0,6 giây). "Hàng đợi ba tiêu đề" xếp ba thông điệp vào Tab A rồi gỡ thông điệp giữa sau 3 giây, để thấy con trỏ được chỉnh.

## Facebook làm thế nào?

### DocumentTitle: tám biến module

```js
// DocumentTitle (rút gọn, đổi tên biến)
var PERIOD = 1500, timer = null, showingBlink = false, cursor = 0,
    queue = [], temp = null, base = document.title, badgeCount = 0;

function tick() {
  if (queue.length > 0) {
    if (!showingBlink) { document.title = queue[cursor].title; showingBlink = true; cursor = ++cursor % queue.length; }
    else restore();
  } else { clearInterval(timer); timer = null; restore(); }
}
function restore() { DocumentTitle.set(temp || base, true); showingBlink = false; }
```

### Đặt, nhấp nháy, gỡ

```js
// DocumentTitle (rút gọn)
set(title, temporary) {
  document.title = title.toString();
  if (!temporary) { base = title; temp = null; Arbiter.inform("update_title", title); }
  else temp = title;
},
blink(text) {
  var item = { title: text.toString() };
  queue.push(item);
  if (timer === null) timer = setInterval(tick, PERIOD);
  return new DocumentTitle(item);       // handle
},
stop() {                                // trên handle
  var i = queue.indexOf(this.item);
  if (i >= 0) {
    queue.splice(i, 1);
    if (cursor > i) cursor--;
    else if (cursor == i && cursor == queue.length) cursor = 0;
  }
},
badge(count) {
  var t = count ? "(" + count + ") " + DocumentTitle.get() : DocumentTitle.get();
  DocumentTitle.set(t, true);
  Arbiter.inform("update_title_badge", count, "state");
  badgeCount = count;
},
preserveBadgeAndSet(title) { DocumentTitle.set(title, false); Arbiter.inform("update_title", title); DocumentTitle.badge(badgeCount); }
```

`get()` trả lớp gốc, nên huy hiệu luôn được dựng từ tiêu đề gốc, không bao giờ thành "(4) (3) Facebook". Đổi tiêu đề gốc bằng `set` xoá lớp tạm; `preserveBadgeAndSet` đặt lại huy hiệu ngay sau đó. Thông báo `update_title_badge` dùng kiểu `"state"` của Arbiter, nên module nào đến sau vẫn hỏi được số hiện tại (xem bài [#193 về Arbiter](/blogs/facebook-callback-dependency-arbiter)).

### ChatTitleBarBlinker: mốc đã xác nhận

```js
// ChatTitleBarBlinker (rút gọn, đổi tên biến)
var handle = null, ackedUntil = 0, blinkingElsewhere = false, current = 0;

function stopLocal() { if (handle) { handle.stop(); handle = null; return true; } return false; }
function acknowledge(ts) {
  ts = ts || current;
  if (ackedUntil <= ts) {
    ackedUntil = ts;
    if (stopLocal() || blinkingElsewhere) PresenceState.doSync();
  }
}

export default {
  blink(text, ts) {
    if (!handle && ackedUntil < ts) {
      current = ts;
      if (gkx("1263879")) return;                     // công tắc tắt tính năng
      MercuryNotificationRenderer.renderDocumentTitle(text, title => {
        handle || (handle = DocumentTitle.blink(title));
      });
    }
  },
  stopBlinking() { acknowledge(); },
  blinkingElsewhere() { blinkingElsewhere = true; },
};
```

Ba nguồn làm mốc tiến lên: `ChatActivity` phát `"activity"` (người dùng hoạt động trong tab này, xác nhận tới tin đang nhấp nháy), `MercuryThreadInformer` phát `"thread-read-changed"` (lấy thời điểm lớn nhất trong các cuộc trò chuyện vừa đánh dấu đã đọc, không cũ hơn tin đang nhấp nháy), và `stopBlinking()` gọi tay.

### Đồng bộ qua PresenceState

```js
// ChatTitleBarBlinker (rút gọn)
function newer(state) { var t = PresenceState.verifyNumber(state.sb2); return !t || t <= ackedUntil ? null : t; }

PresenceState.registerStateStorer(state => {   // khi ghi cookie
  if (!newer(state)) { state.sb2 = ackedUntil; blinkingElsewhere = false; }
  return state;
});
PresenceState.registerStateLoader(state => {   // khi đọc cookie
  var t = state && newer(state);
  if (t) { ackedUntil = t; stopLocal(); blinkingElsewhere = false; }
});
```

`PresenceState` giữ một subcookie `state` chung cho mọi tab, đọc lại theo chu kỳ `cookiePollInterval` (mặc định 2000 ms), và mỗi bản ghi có trường `ut` (thời điểm ghi) để chỉ nhận bản mới hơn. Mốc nhấp nháy nằm trong trường `sb2`.

Ai gọi `blink`? `MercuryBrowserAlerts`: khi tin tới mà tab không hoạt động, nó gọi `ChatTitleBarBlinker.blink(threadId, message.timestamp)`, bỏ qua cuộc trò chuyện bị tắt tiếng (trừ khi có nhắc tên mình) và người bị chặn. Sau đó luôn gọi `blinkingElsewhere()`: có thể một tab khác đang nhấp nháy cho tin này, nên khi người dùng hoạt động ở tab này thì phải đồng bộ mốc dù tab này không nhấp nháy.

## Bên trong: con trỏ vòng quay và mốc thời gian

**Con trỏ.** `cursor` là vị trí của thông điệp **sẽ hiện** ở nhịp kế tiếp. Gỡ phần tử `i` làm mọi phần tử sau nó lùi một bậc:

- `cursor > i`: thông điệp định hiện đã lùi về `cursor − 1`. Không chỉnh thì bỏ sót nó. Ví dụ hàng đợi `[A, B, C, D]`, con trỏ ở C (2), gỡ A: không chỉnh thì nhịp sau hiện D.
- `cursor == i`: phần tử sau chỗ gỡ trượt vào đúng vị trí `i`, nên giữ nguyên là đúng. Trừ khi `i` là phần tử cuối, lúc đó con trỏ trỏ ra ngoài mảng; về 0. Không chỉnh thì `queue[cursor].title` ném `TypeError` ở nhịp sau.
- `cursor < i`: không ảnh hưởng.

**Mốc thời gian.** Mỗi lần nhấp nháy gắn với `timestamp` của tin, không phải với "có tin chưa đọc". Nhờ vậy:

- Tab B nhận lại sự kiện cho một tin cũ (ví dụ sau khi kết nối lại) không nhấp nháy, vì `ackedUntil` đã vượt qua.
- Hai tab ghi cookie lần lượt không làm mốc lùi: người ghi chỉ ghi `sb2` khi bản trong cookie không mới hơn bản mình có; người đọc chỉ nhận khi mới hơn. Đây là một bộ đếm chỉ tăng, kiểu "last writer wins nhưng chỉ khi lớn hơn".

Một chi tiết của bản gốc: khi đọc được mốc mới hơn, tab tắt nhấp nháy **vô điều kiện**, kể cả khi tin đang nhấp nháy mới hơn mốc đó. Với một tin nhắn tới sau lúc người dùng đọc ở tab khác, tab này có thể tắt sớm. Tôi đoán đội Facebook chấp nhận vì tin mới đó thường cũng làm tab khác nhấp nháy, và người dùng đang hoạt động ở đâu đó.

## Viết lại

::: spoiler `src/lib/titleBlink.ts`: tiêu đề hai lớp, hàng đợi nhấp nháy, mốc xác nhận dùng chung giữa các tab

```ts /**
 * Viết lại ý tưởng của `DocumentTitle` + `ChatTitleBarBlinker` (facebook.com): tiêu đề tab nhấp nháy
 * "Lan đã gửi tin nhắn" khi có tin mới, và thôi nhấp nháy ở MỌI tab khi người dùng đã thấy.
 * - Tiêu đề có hai lớp: tiêu đề gốc (trang đặt) và tiêu đề tạm (badge "(3) ..."). Đặt tạm không làm
 *   mất tiêu đề gốc;
 * - nhấp nháy là một hàng đợi thông điệp: cứ 1,5 giây xen kẽ một thông điệp rồi tới tiêu đề thường;
 *   gỡ một thông điệp giữa chừng phải chỉnh lại con trỏ vòng quay;
 * - mỗi lần nhấp nháy gắn với thời điểm của tin. Tab nào đã "xác nhận" tới thời điểm T thì không nhấp
 *   nháy cho tin cũ hơn T. Mốc T được lưu vào trạng thái dùng chung giữa các tab (bản gốc: cookie
 *   presence, mỗi tab đọc lại sau 2 giây, kèm số phiên bản `ut` để chỉ nhận bản mới hơn).
 */

export interface TitleTarget {
  title: string;
}

export interface IntervalScheduler {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

export const realIntervals: IntervalScheduler = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

export interface BlinkHandle {
  readonly text: string;
  stop(): void;
}

export class TitleController {
  private base: string;
  private temp: string | null = null;
  private queue: { text: string }[] = [];
  private cursor = 0;
  private showingBlink = false;
  private timer: unknown = null;
  private badgeCount = 0;
  readonly periodMs: number;
  private readonly target: TitleTarget;
  private readonly scheduler: IntervalScheduler;

  constructor(target: TitleTarget, scheduler: IntervalScheduler = realIntervals, periodMs = 1500) {
    this.target = target;
    this.scheduler = scheduler;
    this.periodMs = periodMs;
    this.base = target.title;
  }

  get(): string {
    return this.base;
  }

  /** temporary = true: chỉ đổi lớp tạm, tiêu đề gốc giữ nguyên để quay về. */
  set(title: string, temporary = false) {
    this.target.title = title;
    if (temporary) this.temp = title;
    else {
      this.base = title;
      this.temp = null;
    }
  }

  badge(count: number) {
    this.badgeCount = count;
    this.set(count ? `(${count}) ${this.base}` : this.base, true);
  }

  /** Đổi tiêu đề gốc mà vẫn giữ số badge. */
  setKeepingBadge(title: string) {
    this.set(title);
    this.badge(this.badgeCount);
  }

  blink(text: string): BlinkHandle {
    const item = { text };
    this.queue.push(item);
    if (this.timer === null) this.timer = this.scheduler.setInterval(() => this.tick(), this.periodMs);
    return { text, stop: () => this.remove(item) };
  }

  get blinking(): string[] {
    return this.queue.map((q) => q.text);
  }

  private restore() {
    this.target.title = this.temp ?? this.base;
    this.showingBlink = false;
  }

  /** Một nhịp: hiện thông điệp kế tiếp, hoặc trả lại tiêu đề thường. Hết thông điệp thì dừng hẹn giờ. */
  tick() {
    if (this.queue.length === 0) {
      if (this.timer !== null) this.scheduler.clearInterval(this.timer);
      this.timer = null;
      this.restore();
      return;
    }
    if (this.showingBlink) {
      this.restore();
      return;
    }
    this.target.title = this.queue[this.cursor].text;
    this.showingBlink = true;
    this.cursor = (this.cursor + 1) % this.queue.length;
  }

  private remove(item: { text: string }) {
    const i = this.queue.indexOf(item);
    if (i < 0) return;
    this.queue.splice(i, 1);
    // con trỏ trỏ vào phần tử SAU cái vừa gỡ thì lùi lại một; trỏ vào cuối mảng thì quay về đầu
    if (this.cursor > i) this.cursor--;
    else if (this.cursor === i && this.cursor === this.queue.length) this.cursor = 0;
  }

  get cursorIndex() {
    return this.cursor;
  }
}

/** Trạng thái dùng chung giữa các tab, có số phiên bản `ut` (thời điểm ghi). */
export interface SharedRecord {
  ut: number;
  /** Mốc tin mới nhất đã được xác nhận là đã thấy (bản gốc gọi là `sb2`) */
  ack: number;
}

export interface SharedStore {
  read(): SharedRecord | null;
  write(r: SharedRecord): void;
}

export function memoryStore(): SharedStore & { record: SharedRecord | null } {
  const s = {
    record: null as SharedRecord | null,
    read: () => s.record,
    write: (r: SharedRecord) => {
      s.record = { ...r };
    },
  };
  return s;
}

/** Một tab. Gọi `poll()` định kỳ (bản gốc: 2 giây) để nhận mốc từ tab khác. */
export class TabBlinker {
  private ack = 0;
  private current = 0;
  private handle: BlinkHandle | null = null;
  private seenVersion = 0;
  private now: () => number;
  readonly titles: TitleController;
  private readonly store: SharedStore;

  constructor(titles: TitleController, store: SharedStore, now: () => number = Date.now) {
    this.titles = titles;
    this.store = store;
    this.now = now;
    this.poll();
  }

  get acknowledgedUntil() {
    return this.ack;
  }

  get isBlinking() {
    return this.handle !== null;
  }

  /** Có tin lúc `ts`. Không nhấp nháy nếu đang nhấp nháy, hoặc tin không mới hơn mốc đã xác nhận. */
  notify(text: string, ts: number): boolean {
    if (this.handle || this.ack >= ts) return false;
    this.current = ts;
    this.handle = this.titles.blink(text);
    return true;
  }

  private stopLocal(): boolean {
    if (!this.handle) return false;
    this.handle.stop();
    this.handle = null;
    return true;
  }

  /** Người dùng đã thấy (hoạt động trong tab, hoặc đọc cuộc trò chuyện tới `ts`). */
  acknowledge(ts = this.current) {
    if (ts < this.ack) return;
    this.ack = ts;
    this.stopLocal();
    this.publish();
  }

  private publish() {
    const prev = this.store.read();
    if (prev && prev.ack >= this.ack) return;
    const rec = { ut: Math.max(this.now(), (prev?.ut ?? 0) + 1), ack: this.ack };
    this.seenVersion = rec.ut;
    this.store.write(rec);
  }

  /** Đọc trạng thái chung; chỉ nhận bản có phiên bản mới hơn bản đã thấy. */
  poll(): boolean {
    const rec = this.store.read();
    if (!rec || rec.ut <= this.seenVersion) return false;
    this.seenVersion = rec.ut;
    if (rec.ack > this.ack) {
      this.ack = rec.ack;
      if (this.current <= this.ack) this.stopLocal();
      return true;
    }
    return false;
  }
}
```

:::

## Đi qua code

- **`TitleController`** thay cho biến module: mỗi đối tượng có tiêu đề gốc, tiêu đề tạm, hàng đợi, con trỏ, hẹn giờ. Nó nhận `target` (mặc định là `document`) và `scheduler`, nên test chạy được không cần DOM, và demo có hai "tab" trong một trang.
- **`set`, `badge`, `setKeepingBadge`** giữ đúng hai lớp của bản gốc. Không phát sự kiện Arbiter; nơi gọi tự báo nếu cần.
- **`tick`** và **`remove`** chép lại logic của `tick` và `stop`, kể cả cách chỉnh con trỏ. `tick` là public để test gọi tay từng nhịp.
- **`TabBlinker`** là `ChatTitleBarBlinker` có thể tạo nhiều bản. `notify(text, ts)` là `blink`; `acknowledge(ts)` là `stopBlinking` và phần nghe hoạt động; `poll()` là phần đọc cookie.
- **`SharedStore`** thay cho cookie presence: `read()` / `write({ ut, ack })`. `memoryStore()` cho demo và test; dùng thật thì đặt trên `localStorage` hoặc `BroadcastChannel`.
- **Khác bản gốc khi đọc mốc mới.** `poll()` chỉ tắt nhấp nháy nếu tin đang nhấp nháy không mới hơn mốc (`current <= ack`). Tin tới sau lúc người dùng đọc ở tab khác vẫn tiếp tục nhấp nháy.
- **Không có `blinkingElsewhere`.** `acknowledge` luôn ghi mốc ra chỗ lưu chung (nếu mới hơn bản đang có). Đơn giản hơn, đổi lại ghi nhiều hơn một chút.

## Tại sao không làm cách khác?

**Favicon có chấm đỏ thay vì đổi tiêu đề.** Không giật mắt, và nhìn thấy kể cả khi tab bị thu nhỏ. Nhưng favicon nhỏ, nhiều người không để ý; tiêu đề đổi chữ thì đọc được ai nhắn. Nhiều ứng dụng làm cả hai (bài Telegram ở trên).

**Notification API.** Hiện thông báo ngoài trình duyệt, có ích hơn khi người dùng ở ứng dụng khác. Cần xin quyền, và nhiều người từ chối. Tiêu đề nhấp nháy là phương án không cần quyền gì.

**`BroadcastChannel` thay cho cookie.** Ngày nay là lựa chọn tốt hơn: tin đến ngay, không phải đọc lại theo chu kỳ, không gửi lên máy chủ theo mỗi yêu cầu. Facebook dùng cookie presence vì nó đã có sẵn, đã được đọc định kỳ cho chấm xanh online, và chạy được trên trình duyệt cũ. Bài [#187 về chấm xanh tự tắt](/blogs/facebook-presence-expiry-timers) và [#42 presence có phiên bản](/blogs/facebook-threadlist-ranged-presence) nói thêm về kênh này.

**Đếm "số tin chưa đọc" thay cho mốc thời gian.** Đếm cần biết chính xác tin nào đã đọc ở đâu. Mốc thời gian chỉ cần một số chỉ tăng; mọi tin cũ hơn mốc đều coi như đã thấy.

## Edge case và cạm bẫy

- **Trình duyệt hạn chế hẹn giờ ở tab nền.** Chrome giới hạn `setInterval` ở tab ẩn xuống tối thiểu khoảng một lần mỗi giây, có khi thưa hơn sau vài phút. Nhịp 1,5 giây vẫn chạy được, nhưng có thể chậm hơn hoặc không đều.
- **Đồng hồ khác nhau.** `timestamp` của tin đến từ máy chủ; nếu so với `Date.now()` của máy người dùng thì lệch. Bản gốc so mốc với timestamp của tin, cùng một nguồn.
- **Tiêu đề thay đổi khi đang nhấp nháy.** Router đổi trang và gọi `set(title)` giữa hai nhịp: tiêu đề gốc đổi ngay, nhịp sau vẫn đúng. Gán thẳng `document.title` thì nhịp sau sẽ ghi đè.
- **Thông điệp đang hiện khi bị gỡ.** `stop()` không trả tiêu đề về ngay; nó ở lại tới nhịp sau (tối đa 1,5 giây). Nếu cần tắt ngay, gọi `restore` khi hàng đợi rỗng.
- **Trình đọc màn hình.** Đổi `document.title` liên tục có thể bị đọc to. Giữ nhịp chậm và dừng khi tab được focus.
- **Công tắc tính năng.** Bản gốc kiểm tra một gatekeeper trước khi nhấp nháy, để tắt tính năng từ máy chủ nếu gây phiền. Một cờ cấu hình tương tự là đáng có.

## Dùng trong dự án

```ts
import { TabBlinker, TitleController, type SharedStore } from './titleBlink';

const KEY = 'chat:title-ack';
const localStore: SharedStore = {
  read: () => JSON.parse(localStorage.getItem(KEY) ?? 'null'),
  write: (r) => localStorage.setItem(KEY, JSON.stringify(r)),
};

const titles = new TitleController(document);
const blinker = new TabBlinker(titles, localStore);

socket.on('message', (m) => {
  titles.badge(unreadCount());
  if (document.hidden) blinker.notify(`${m.senderName} đã gửi tin nhắn`, m.serverTime);
});
window.addEventListener('focus', () => blinker.acknowledge());
window.addEventListener('storage', (e) => e.key === KEY && blinker.poll()); // tab khác ghi thì đọc ngay
router.afterEach((to) => titles.setKeepingBadge(to.meta.title));
```

Sự kiện `storage` thay cho việc đọc lại theo chu kỳ: nó chỉ bắn ở các tab **khác** tab vừa ghi, đúng thứ cần.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { TabBlinker, TitleController, memoryStore } from './titleBlink';

function manual() {
  let cb: (() => void) | null = null;
  return {
    sched: { setInterval: (fn: () => void) => ((cb = fn), 1), clearInterval: () => void (cb = null) },
    step: () => cb?.(),
    get running() { return cb !== null; },
  };
}

describe('TitleController', () => {
  it('huy hiệu dựng từ tiêu đề gốc, nhấp nháy quay về lớp tạm', () => {
    const m = manual();
    const doc = { title: 'Facebook' };
    const t = new TitleController(doc, m.sched);
    t.badge(3);
    t.badge(4);
    expect(doc.title).toBe('(4) Facebook');
    const h = t.blink('Lan nhắn');
    m.step();
    expect(doc.title).toBe('Lan nhắn');
    m.step();
    expect(doc.title).toBe('(4) Facebook');
    h.stop();
    m.step();
    expect(m.running).toBe(false);
  });

  it('gỡ giữa chừng không bỏ sót thông điệp', () => {
    const m = manual();
    const doc = { title: 'x' };
    const t = new TitleController(doc, m.sched);
    const [a, , c] = ['A', 'B', 'C', 'D'].map((s) => t.blink(s));
    m.step(); m.step(); m.step(); // hiện A, trả lại, hiện B; con trỏ ở C
    expect(t.cursorIndex).toBe(2);
    a.stop();
    expect(t.cursorIndex).toBe(1);
    m.step(); m.step();
    expect(doc.title).toBe('C');
    c.stop();
    m.step(); m.step();
    expect(doc.title).toBe('D');
  });
});

describe('TabBlinker', () => {
  it('đọc ở một tab thì tab kia tắt khi poll, tin cũ không nhấp nháy lại', () => {
    const store = memoryStore();
    let now = 1000;
    const mk = () => new TabBlinker(new TitleController({ title: 'x' }, manual().sched), store, () => now);
    const A = mk();
    const B = mk();
    expect(A.notify('Lan', 500)).toBe(true);
    expect(B.notify('Lan', 500)).toBe(true);
    expect(B.notify('Minh', 550)).toBe(false); // đang nhấp nháy rồi
    now = 2000;
    A.acknowledge();
    expect(B.poll()).toBe(true);
    expect(B.isBlinking).toBe(false);
    expect(B.notify('Lan cũ', 400)).toBe(false);
    expect(B.notify('Lan mới', 600)).toBe(true);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`document.title`, Page Visibility API.** `document.hidden` và sự kiện `visibilitychange` cho biết lúc nào nên nhấp nháy và lúc nào nên dừng.
- **Badging API (`navigator.setAppBadge`).** Huy hiệu trên biểu tượng ứng dụng cho PWA đã cài. Không thay được tiêu đề trong tab thường.
- **`BroadcastChannel`, sự kiện `storage`.** Hai cách nhắn giữa các tab cùng origin, thay cho đọc cookie định kỳ.
- **Thư viện `favico.js`, `tinycon`.** Vẽ huy hiệu lên favicon bằng canvas.
- Trong series: [#164 âm báo chỉ kêu một lần dù mở năm tab](/blogs/facebook-sound-tab-dedupe), [#136 sự kiện giữa các tab](/blogs/facebook-cross-tab-events), [#42 presence có phiên bản](/blogs/facebook-threadlist-ranged-presence), [#193 Arbiter và ba kiểu giữ sự kiện](/blogs/facebook-callback-dependency-arbiter).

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
- **#198 Hàng đợi nhấp nháy tiêu đề tab** (bài này)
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




