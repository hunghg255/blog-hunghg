---
title: 'Học từ Facebook #187: Chấm xanh tự tắt đúng lúc, "lần hoạt động cuối" chỉ tiến lên và tín hiệu đang gõ sửa trạng thái cũ'
description: 'Chấm xanh cạnh tên bạn bè trên facebook.com không cần quét danh sách theo chu kỳ. PresenceStatus tính online bằng "bây giờ trừ lần hoạt động cuối nhỏ hơn active_cutoff", và với các trang được theo dõi qua kênh đẩy, nó đặt một hẹn giờ đúng tới lúc vượt ngưỡng. LastActiveTimes chỉ nhận giá trị lớn hơn, nên bản tin cũ đến muộn không kéo lùi. AvailableList coi "đang gõ" là bằng chứng online và đếm số lần dữ liệu presence bị cũ. Bài này đọc ba module đó và viết lại.'
date: '2026-12-14T07:50'
series: facebook
seriesOrder: 187
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-presence-expiry-timers.png
tags: ['facebook', 'realtime', 'chat', 'timers', 'javascript']
---

Chấm xanh cạnh tên một người bạn trả lời câu hỏi "người này có đang ở đây không". Câu hỏi có hạn dùng: người đó gập máy lúc 9 giờ, đến 9 giờ 5 chấm xanh phải tắt, dù máy chủ không gửi thêm gì. Cách dễ nghĩ nhất là cứ vài giây quét cả danh sách bạn bè, tính lại từng người. Với vài trăm người thì được, nhưng phí: phần lớn các lần quét không đổi gì.

Facebook giải bài này trong ba module nhỏ ở bundle chat của facebook.com: `PresenceStatus`, `LastActiveTimes` (file `19.js` và `201.js`) và `AvailableList` (`201.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)). Bài [#42](/blogs/facebook-threadlist-ranged-presence) nói về cách lưu presence qua điều hướng trang, còn [#122](/blogs/facebook-typing-indicator) nói về dòng "Đang nhập...". Bài này đi vào chuyện chấm xanh bật, tắt lúc nào.

> [!TIP]
> **Tóm tắt**
> - `LastActiveTimes` là một map `id → giây hoạt động cuối`. Hàm cập nhật chỉ ghi khi giá trị mới **lớn hơn**: bản tin đến muộn không kéo lùi thời điểm.
> - Online khi `bây giờ − lần cuối < active_cutoff` (ngưỡng lấy từ cấu hình máy chủ). Trạng thái được tính lại mỗi khi có bản tin mới, không theo chu kỳ.
> - Với các trang được theo dõi qua kênh đẩy, mỗi bản tin đặt lại **một** hẹn giờ cho đúng trang đó, dài `active_cutoff − tuổi của bản tin`. Hết giờ thì tính lại, chấm xanh tự tắt.
> - Người xem tắt trạng thái online, hoặc chặn người kia khỏi danh sách hiển thị, thì `get` luôn trả về offline dù dữ liệu nói gì.
> - Thấy một người đang gõ thì đặt người đó online ngay. Thấy tin nhắn mới mà dữ liệu presence cũ hơn 5 phút thì đếm vào nhóm "dữ liệu cũ" để theo dõi.
> - Nhiều thay đổi liền nhau chỉ phát sự kiện `change` một lần: hàm phát được bọc trong debounce 0 ms, và các hàm cập nhật hàng loạt đặt cờ im lặng cho từng người rồi phát một lần ở cuối.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/presence-expiry" title="Demo presence-expiry" loading="lazy" style="height: 700px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/presence-expiry" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/presence.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/presence.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Ngưỡng online trong demo là 20 giây cho kịp nhìn thấy. Năm người có lần hoạt động cuối khác nhau; ba người đầu đang online và mỗi người có một đồng hồ đếm ngược riêng. Khi đồng hồ về 0, chấm xanh tắt mà không có vòng quét nào. Bấm "đang gõ" để bật lại chấm xanh của một người, bấm "bản tin cũ" để thấy lần hoạt động cuối không bị kéo lùi, và bấm "ẩn trạng thái" để thấy quyền riêng tư thắng dữ liệu. Ô "Lần báo change" cho thấy nhiều thay đổi cùng lúc chỉ tính một lần.

## Facebook làm thế nào?

### Lần hoạt động cuối chỉ tiến lên

`LastActiveTimes` gần như chỉ có một map và một hàm ghi:

```js
// (rút gọn)
var times = {};
function set(id, t) {
  if (!(id in times) || times[id] < t) times[id] = t;
}
function update(map) {
  for (var id in map) set(id, map[id]);
}
function get(id) {
  return id in times ? times[id] : 0;
}
```

Presence đến từ nhiều đường: danh sách ban đầu khi tải trang (`AvailableListInitialData.lastActiveTimes`), các gói từ kênh MQTT (`setMultiFromMQTT`), từ chatproxy (`setMultiChatproxy`), từ kênh đẩy theo từng trang. Các đường này không đảm bảo thứ tự. Quy tắc "chỉ nhận giá trị lớn hơn" làm cho thứ tự không còn quan trọng: gộp bao nhiêu nguồn, theo thứ tự nào, kết quả vẫn là giá trị lớn nhất từng thấy. Đây là kiểu dữ liệu mà giới hệ phân tán gọi là max-register, dạng đơn giản nhất của CRDT.

### Online là một phép so sánh với ngưỡng

```js
// (rút gọn)
checkPresence(id) {
  var age = Math.ceil(Date.now() / 1000) - LastActiveTimes.get(id);
  var changed = this.set(
    id,
    age < PresenceConfig.get("active_cutoff") ? ACTIVE : OFFLINE,
    /* silent */ true,
  );
  if (changed) informChange();
}
```

Ngưỡng `active_cutoff` đến từ cấu hình máy chủ (`PresenceConfig`), không nằm trong code. Trạng thái `ACTIVE`/`OFFLINE` được lưu riêng trong một map khác; `checkPresence` chỉ ghi đè khi kết quả khác, và chỉ phát sự kiện khi có thay đổi.

### Một hẹn giờ cho đúng lúc vượt ngưỡng

Với các id không phải người dùng (trang), `get` đăng ký một kênh đẩy `presence_push/fb/<id>` khi được hỏi lần đầu. Mỗi bản tin trên kênh đó chứa `lat` (giây hoạt động cuối), và hàm xử lý làm như sau:

```js
// (rút gọn)
function onPush(msg) {
  var id = parseInt(msg.topic.match(/\d+$/), 10);
  var lat = parseInt(JSON.parse(msg.payload).lat, 10);
  var age = Date.now() - lat * 1000;
  var remaining = PresenceConfig.get("active_cutoff") * 1000 - age;
  LastActiveTimes.update({ [id]: lat });
  this.checkPresence(id);
  if (this.get(id) === ACTIVE) {
    clearTimeout(subs[id].timeout);
    subs[id].timeout = setTimeout(() => this.checkPresence(id), remaining);
  }
}
```

`remaining` là đúng khoảng thời gian còn lại trước khi trang đó vượt ngưỡng. Nếu có bản tin mới trước lúc đó, hẹn giờ cũ bị xoá và đặt lại. Nếu không, hẹn giờ nổ, `checkPresence` thấy `age ≥ active_cutoff` và đổi sang `OFFLINE`. Không có vòng quét: mỗi trang chỉ tốn một hẹn giờ trong lúc đang online, và không tốn gì khi đã offline.

Trong đoạn code tôi đọc được, mẫu hẹn giờ này chỉ xuất hiện ở kênh đẩy theo trang. Người dùng thường được cập nhật qua `checkPresence` mỗi khi có bản tin mới từ các kênh khác; tôi đoán việc làm mới định kỳ cho người dùng nằm ở phía máy chủ hoặc ở module khác không có trong bản dump. Bản viết lại áp dụng hẹn giờ cho mọi id vì nó cho hành vi đúng mà không cần biết bên ngoài làm gì.

### Đặt online thì đóng dấu thời gian

`set(id, status, ...)` có thêm một chi tiết: khi một người dùng được đặt `ACTIVE` (hoặc trạng thái đổi), nó gọi `LastActiveTimes.update({ [id]: ServerTime.get() / 1000 })`. Nghĩa là "có bằng chứng người này online" cũng là "lần hoạt động cuối là bây giờ". Hai map không bao giờ mâu thuẫn: không có chuyện `ACTIVE` mà lần cuối là ba tiếng trước.

Thời điểm ở đây là `ServerTime`, đồng hồ đã chỉnh theo máy chủ, vì `lat` cũng là giờ máy chủ. Đồng hồ máy người dùng lệch vài phút là chuyện thường; [#117](/blogs/facebook-relative-timestamp) nói về `ServerTime` và cách tính "bây giờ" theo giờ máy chủ.

### Quyền riêng tư thắng dữ liệu

```js
// (rút gọn)
get(id) {
  if (id == CurrentUser.getID()) return ChatVisibility.isOnline() ? ACTIVE : OFFLINE;
  var s = id in statuses ? statuses[id] : OFFLINE;
  if (!PresencePrivacy.allows(id)) s = OFFLINE;
  return s;
}
```

`PresencePrivacy.allows(id)` trả `false` khi chính người xem đang tắt trạng thái online, hoặc khi chính sách của họ là "chỉ hiện với danh sách cho phép" mà người kia không có trong đó, hoặc "hiện với tất cả trừ danh sách chặn" mà người kia nằm trong danh sách chặn. Kiểm tra nằm ở **lúc đọc**, không phải lúc ghi. Đổi cài đặt thì mọi chấm xanh đổi theo ngay, không phải xoá hay tải lại dữ liệu presence. `getOnlineIDs` cũng đi qua `get` nên danh sách online luôn khớp với chấm xanh.

Chính người dùng hiện tại là trường hợp riêng: trạng thái của mình lấy từ công tắc `ChatVisibility`, không từ dữ liệu máy chủ.

### Đang gõ là bằng chứng online

`AvailableList` nghe hai loại sự kiện chat:

- **Đang gõ** (`TypingStates.TYPING`): đặt người gõ thành `ACTIVE` ngay, nguồn ghi là `"channel-typing"`. Trước đó, nếu presence đang nói người này offline, nó tính dữ liệu cũ bao lâu và tăng một bộ đếm: không có dữ liệu, cũ hơn 5 phút, dưới 10 phút, dưới 1 giờ.
- **Tin nhắn mới** gửi trong vòng 2 phút: nếu người gửi đang hiện offline, nó cũng tính và đếm vào các nhóm tương tự (`stale_presence`, `stale_presence600`, `stale_presence3600`). Ở đoạn này, bản gốc chỉ đếm, không đổi trạng thái.

```js
// (rút gọn)
if (typing.st === TYPING) {
  if (PresenceStatus.get(from) !== ACTIVE) {
    var age = ServerTime.get() - LastActiveTimes.get(from) * 1000;
    if (!age) bump("no_detailed_presence_typing");
    else if (age > 5 * 60e3) bump("stale_presence_typing" + (age < 10 * 60e3 ? "600" : age < 60 * 60e3 ? "3600" : ""));
  }
  AvailableList.set(from, ACTIVE, "channel-typing");
}
```

Đây là hai việc khác nhau gói chung: sửa trạng thái cho người dùng thấy đúng ngay, và đo xem hệ thống presence sai thường xuyên đến đâu. Bộ đếm gửi về hệ thống số liệu nội bộ (`BanzaiODS`) với tỉ lệ lấy mẫu `1e-4` cho thực thể `presence`.

### Gom thông báo thay đổi

```js
// (rút gọn)
var informChange = debounceAcrossTransitions(() => this.inform("change"), 0);

setMultiFromMQTT(list) {
  var lat = {};
  list.forEach((p) => {
    if (p.l) lat[p.u] = p.l;
    this.set(p.u, p.p, false, "mqtt", p.c, /* silent */ true);
  });
  LastActiveTimes.update(lat);
  informChange();
}
```

Hai lớp gom: các hàm hàng loạt gọi `set` với cờ im lặng rồi gọi `informChange` một lần; và `informChange` tự nó là debounce 0 ms, nên nhiều lần gọi trong cùng một lượt chỉ thành một sự kiện. `debounceAcrossTransitions` là `debounce` với tham số thứ tư bật; tên gợi ý hẹn giờ không bị huỷ khi chuyển trang trong ứng dụng một trang (suy luận từ tên, phần thân của `debounce` không nằm trong đoạn tôi đọc).

### Nhãn "hoạt động X phút trước"

`LastActiveTimes.getShortDisplay(id)` cho chuỗi ngắn hiện cạnh tên người đang offline:

- tối đa 1 phút: "1 phút" (cả 0 phút cũng thành 1 phút);
- dưới 60 phút: "N phút";
- dưới 24 giờ: "N giờ";
- dưới 3 ngày: "N ngày";
- từ 3 ngày trở lên: `null`, không hiện gì.

Cắt ở 3 ngày là một lựa chọn sản phẩm: "hoạt động 47 ngày trước" vừa vô ích vừa lộ nhiều thông tin hơn cần thiết.

## Bên trong: tại sao một hẹn giờ cho mỗi người là đủ

Với ngưỡng `C` và lần hoạt động cuối `t`, người đó online trên khoảng `[t, t + C)`. Trạng thái chỉ có thể đổi tại hai loại thời điểm:

1. khi `t` tăng (có bản tin mới, đang gõ): có thể từ offline sang online, hoặc kéo dài khoảng online;
2. khi đồng hồ chạm `t + C`: từ online sang offline.

Loại 1 luôn đi kèm một lời gọi `check`. Loại 2 không có sự kiện nào từ bên ngoài, nên cần đúng một hẹn giờ đặt tại `t + C`. Mỗi lần `t` tăng thì `t + C` dịch theo, nên xoá hẹn giờ cũ và đặt lại. Người offline không cần hẹn giờ: họ chỉ online lại khi `t` tăng, tức loại 1.

So với quét theo chu kỳ `P` giây: quét có độ trễ tối đa `P` và tốn `O(n)` mỗi chu kỳ cho `n` người. Hẹn giờ có độ trễ gần 0 và tốn `O(1)` mỗi bản tin, với số hẹn giờ đang chạy bằng số người đang online. Trình duyệt giữ hẹn giờ trong một hàng đợi ưu tiên, nên vài trăm hẹn giờ không đáng kể.

Trình duyệt có thể làm chậm hẹn giờ ở tab nền (tối thiểu 1 giây, có khi lâu hơn). Với chấm xanh thì chấp nhận được: tab ẩn thì không ai nhìn, và khi người dùng quay lại, hẹn giờ trễ sẽ nổ và tính lại đúng vì phép tính dựa trên đồng hồ, không dựa trên số lần nổ.

## Viết lại

::: spoiler `src/lib/presence.ts`: lần cuối chỉ tiến lên, hẹn giờ hết hạn, quyền riêng tư lúc đọc, gom thông báo

```ts
/**
 * Viết lại ý tưởng của `PresenceStatus`, `LastActiveTimes` và `AvailableList` (facebook.com, chấm xanh ở thanh chat):
 * - mỗi người có "lần hoạt động cuối" (giây), chỉ cho tiến lên: bản tin cũ đến muộn không kéo lùi;
 * - online = bây giờ − lần cuối < ngưỡng (active_cutoff);
 * - người đang online được đặt MỘT hẹn giờ đúng tới lúc vượt ngưỡng, hết giờ thì kiểm tra lại,
 *   nên chấm xanh tự tắt mà không cần quét cả danh sách theo chu kỳ;
 * - tín hiệu phụ sửa trạng thái cũ: thấy người đó đang gõ hay vừa gửi tin thì coi là online ngay;
 * - người đó tắt hiển thị (quyền riêng tư) thì luôn trả về offline, dù dữ liệu nói gì;
 * - nhiều thay đổi liền nhau chỉ báo "change" một lần (gom trong cùng một lượt).
 * Khác bản gốc: đồng hồ và hẹn giờ truyền vào (để test), không có kênh MQTT hay số liệu ODS.
 */

export type Status = 'active' | 'offline';

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  /** Lên lịch "cuối lượt": mặc định queueMicrotask. */
  defer?(fn: () => void): void;
}

export interface PresenceOptions {
  /** Ngưỡng online, giây. */
  activeCutoff: number;
  clock?: Clock;
  /** Người dùng này có cho người khác thấy mình online không. */
  allows?(id: string): boolean;
}

export interface PresenceStore {
  get(id: string): Status;
  lastActive(id: string): number;
  /** Bản tin từ máy chủ: { id: giây hoạt động cuối }. */
  updateLastActive(map: Record<string, number>): void;
  /** Tín hiệu phụ: đang gõ, vừa gửi tin. Đặt lần cuối = bây giờ. */
  markActive(id: string, source: string): void;
  onlineIds(): string[];
  /** Có hẹn giờ cho ai (để demo và test). */
  pendingTimers(): string[];
  subscribe(fn: (changed: string[]) => void): () => void;
  dispose(): void;
}

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createPresence(opts: PresenceOptions): PresenceStore {
  const clock = opts.clock ?? realClock;
  const defer = clock.defer ?? ((f: () => void) => queueMicrotask(f));
  const last = new Map<string, number>();
  const status = new Map<string, Status>();
  const timers = new Map<string, unknown>();
  const subs = new Set<(changed: string[]) => void>();
  let changed = new Set<string>();
  let flushScheduled = false;

  const nowSec = () => clock.now() / 1000;

  function notify(id: string) {
    changed.add(id);
    if (flushScheduled) return;
    flushScheduled = true;
    defer(() => {
      flushScheduled = false;
      const list = [...changed];
      changed = new Set();
      subs.forEach((f) => f(list));
    });
  }

  function check(id: string) {
    const t = last.get(id) ?? 0;
    const age = nowSec() - t;
    const next: Status = age < opts.activeCutoff ? 'active' : 'offline';
    if (status.get(id) !== next) {
      status.set(id, next);
      notify(id);
    }
    const old = timers.get(id);
    if (old !== undefined) clock.clearTimeout(old);
    timers.delete(id);
    if (next === 'active') {
      // hẹn đúng lúc người này vượt ngưỡng, +1ms để chắc đã qua mốc
      const ms = (opts.activeCutoff - age) * 1000 + 1;
      timers.set(
        id,
        clock.setTimeout(() => {
          timers.delete(id);
          check(id);
        }, ms),
      );
    }
  }

  return {
    get(id) {
      if (opts.allows && !opts.allows(id)) return 'offline';
      return status.get(id) ?? 'offline';
    },
    lastActive: (id) => last.get(id) ?? 0,
    updateLastActive(map) {
      for (const [id, t] of Object.entries(map)) {
        if (!(t > 0)) continue;
        const prev = last.get(id) ?? 0;
        if (t > prev) last.set(id, t); // chỉ tiến lên
        check(id);
      }
    },
    markActive(id) {
      last.set(id, Math.max(last.get(id) ?? 0, nowSec()));
      check(id);
    },
    onlineIds() {
      return [...status].filter(([id, s]) => s === 'active' && (!opts.allows || opts.allows(id))).map(([id]) => id);
    },
    pendingTimers: () => [...timers.keys()],
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    dispose() {
      timers.forEach((t) => clock.clearTimeout(t));
      timers.clear();
      subs.clear();
    },
  };
}

/** Nhãn ngắn kiểu "5 phút", "3 giờ", "2 ngày"; quá 3 ngày thì không hiện. */
export function shortLastActive(lastSec: number, nowSec: number): string | null {
  if (!lastSec || lastSec < 0) return null;
  const minutes = Math.floor((nowSec - lastSec) / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes <= 1) return '1 phút';
  if (minutes < 60) return `${minutes} phút`;
  if (hours < 24) return `${hours} giờ`;
  if (days < 3) return `${days} ngày`;
  return null;
}
```

:::

## Đi qua code

- `Clock` gom `now`, `setTimeout`, `clearTimeout` và `defer` để test có thể dùng đồng hồ giả. Bản gốc gọi thẳng `Date.now` và `window.setTimeout`.
- `updateLastActive` bỏ qua giá trị không dương (`!(t > 0)` cũng loại `NaN`), rồi chỉ ghi khi lớn hơn, đúng như `LastActiveTimes`. Nó vẫn gọi `check` cho id đó vì đồng hồ có thể đã chạy qua ngưỡng kể từ lần kiểm tra trước.
- `check` tính trạng thái, chỉ `notify` khi khác, rồi xoá hẹn giờ cũ. Nếu đang online thì đặt hẹn giờ mới tại `(cutoff − age) × 1000 + 1` mili giây. Thêm 1 ms để khi nổ chắc chắn `age ≥ cutoff`; không có nó, sai số làm tròn có thể làm hẹn giờ nổ sớm một chút, thấy vẫn online và đặt thêm một hẹn giờ 0 ms.
- So sánh dùng `<`, giống bản gốc: đúng bằng ngưỡng là offline. Bản gốc làm tròn lên bằng `Math.ceil(Date.now() / 1000)`; bản viết lại dùng giây thực để hẹn giờ khớp mili giây.
- `markActive` là cách tín hiệu phụ đi vào: đặt lần cuối = bây giờ (vẫn giữ quy tắc chỉ tiến lên) rồi `check`. Bản viết lại dùng nó cho cả "đang gõ" và "vừa gửi tin"; bản gốc chỉ đổi trạng thái khi đang gõ, còn tin nhắn mới chỉ được đếm.
- `get` và `onlineIds` hỏi `allows` lúc đọc, như `PresencePrivacy.allows` trong bản gốc.
- `notify` gom id vào một `Set` và lên lịch một lần xả bằng `defer` (mặc định `queueMicrotask`). Kết quả giống debounce 0 ms của bản gốc ở chỗ nhiều thay đổi cùng lượt thành một lần báo; khác ở chỗ người nghe nhận được danh sách id đã đổi.
- `dispose` xoá mọi hẹn giờ. Trong React, quên bước này thì hẹn giờ vẫn nổ sau khi component đã gỡ.
- `shortLastActive` giữ nguyên các mốc của `getShortDisplay`, kể cả việc 0 phút cũng hiện "1 phút".

## Tại sao không làm cách khác?

**Quét cả danh sách mỗi vài giây.** Đơn giản và đủ dùng cho danh sách nhỏ. Độ trễ bằng chu kỳ quét, và mỗi lần quét đều tính lại cho người đã offline từ hôm qua. Hẹn giờ theo người cho độ trễ gần 0 và chỉ tốn công cho người đang online.

**Máy chủ gửi bản tin "người này đã offline".** Cần máy chủ theo dõi hạn của từng cặp người xem, người được xem, và bản tin có thể mất. Phía client tự tính hạn từ `lat` thì không phụ thuộc vào việc bản tin offline có đến hay không. Máy chủ chỉ cần gửi "lần cuối là lúc nào".

**Lưu trạng thái `online: boolean` thay vì thời điểm.** Mất khả năng tự hết hạn, và không có gì để hiện "hoạt động 5 phút trước". Lưu thời điểm rồi suy ra trạng thái giữ được cả hai.

**Ghi đè thời điểm mới nhận, không so sánh.** Bản tin từ kênh chậm đến sau bản tin từ kênh nhanh sẽ kéo lùi lần cuối, chấm xanh tắt sai. Quy tắc lấy max làm cho thứ tự đến không còn quan trọng.

**Lọc quyền riêng tư khi nhận dữ liệu.** Đổi cài đặt thì phải tải lại hoặc lọc lại toàn bộ. Lọc lúc đọc rẻ và luôn đúng với cài đặt hiện tại.

## Edge case và cạm bẫy

- **Lệch đồng hồ.** `lat` là giờ máy chủ. So với `Date.now()` của máy người dùng lệch 5 phút thì cả danh sách hiện sai. Dùng đồng hồ đã chỉnh theo máy chủ, như `ServerTime` trong bản gốc ([#117](/blogs/facebook-relative-timestamp)). Bản gốc dùng `ServerTime` ở vài chỗ và `Date.now()` ở `checkPresence`; nếu bạn viết lại, nên dùng một đồng hồ cho mọi chỗ.
- **Thời điểm ở tương lai.** Máy chủ lệch hoặc dữ liệu lỗi cho `lat` lớn hơn bây giờ. `age` âm, người đó online lâu hơn ngưỡng. Có thể kẹp `t` về `min(t, now)` khi nhận.
- **Tab nền.** Hẹn giờ bị làm chậm hoặc gộp. Trạng thái vẫn đúng khi hẹn giờ nổ vì phép tính dựa trên đồng hồ. Nếu cần đúng ngay khi quay lại tab, gọi `check` cho người đang online trong `visibilitychange`.
- **Máy ngủ.** Sau khi máy thức dậy, mọi hẹn giờ quá hạn nổ cùng lúc, và nhờ gom thông báo nên giao diện chỉ vẽ lại một lần.
- **Danh sách rất dài.** Một hẹn giờ cho mỗi người online vẫn ổn với vài nghìn. Với hàng chục nghìn, gộp các hạn vào cùng một hẹn giờ cho hạn gần nhất (một hàng đợi ưu tiên của riêng bạn) thay vì một hẹn giờ mỗi người.
- **"0 phút trước".** Bản gốc hiện "1 phút" cho mọi giá trị tới 1 phút. Nếu giao diện có chữ "Đang hoạt động" cho người online, khoảng giữa ngưỡng và 1 phút không xảy ra; nếu ngưỡng nhỏ hơn 1 phút thì cần nghĩ xem hiện gì.
- **Ẩn trạng thái mà vẫn lộ.** Lọc ở `get` nhưng quên ở `lastActive` thì nhãn "hoạt động 5 phút trước" vẫn lộ thông tin. Bản viết lại lọc trạng thái; giao diện nên kiểm tra `allows` trước khi hiện nhãn, như demo.

## Dùng trong dự án

```ts
import { createPresence, shortLastActive } from './presence';

const presence = createPresence({
  activeCutoff: 5 * 60,
  allows: (id) => !privacy.hiddenFrom.has(id),
});

// Danh sách ban đầu, rồi bản tin từ WebSocket
presence.updateLastActive(await api.lastActiveTimes(friendIds));
socket.on('presence', (map: Record<string, number>) => presence.updateLastActive(map));

// Tín hiệu phụ
socket.on('typing', ({ from }) => presence.markActive(from, 'typing'));

// Giao diện chỉ vẽ lại khi có thay đổi, một lần mỗi lượt
presence.subscribe((ids) => ids.forEach(renderFriendRow));

function label(id: string, nowSec = Date.now() / 1000) {
  if (presence.get(id) === 'active') return 'Đang hoạt động';
  const short = shortLastActive(presence.lastActive(id), nowSec);
  return short ? `Hoạt động ${short} trước` : '';
}
```

Ngưỡng 5 phút là ví dụ; giá trị thật của Facebook đến từ cấu hình máy chủ và không có trong code.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { createPresence, shortLastActive, type Clock } from './presence';

function fakeClock(startMs = 1_000_000_000) {
  let now = startMs;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const micro: (() => void)[] = [];
  const clock: Clock = {
    now: () => now,
    setTimeout: (fn, ms) => {
      timers.set(++seq, { at: now + ms, fn });
      return seq;
    },
    clearTimeout: (id) => void timers.delete(id as number),
    defer: (fn) => void micro.push(fn),
  };
  return {
    clock,
    flush() {
      while (micro.length) micro.shift()!();
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].fn();
      }
      now = end;
    },
  };
}

describe('createPresence', () => {
  it('tự tắt đúng lúc vượt ngưỡng', () => {
    const c = fakeClock();
    const p = createPresence({ activeCutoff: 60, clock: c.clock });
    p.updateLastActive({ a: c.clock.now() / 1000 - 50 });
    expect(p.get('a')).toBe('active');
    expect(p.pendingTimers()).toEqual(['a']);
    c.advance(9_000);
    expect(p.get('a')).toBe('active');
    c.advance(1_100);
    expect(p.get('a')).toBe('offline');
    expect(p.pendingTimers()).toEqual([]);
  });

  it('bản tin cũ không kéo lùi', () => {
    const c = fakeClock();
    const p = createPresence({ activeCutoff: 60, clock: c.clock });
    const now = c.clock.now() / 1000;
    p.updateLastActive({ a: now - 10 });
    p.updateLastActive({ a: now - 500 });
    expect(p.lastActive('a')).toBe(now - 10);
    expect(p.get('a')).toBe('active');
  });

  it('tín hiệu phụ bật lại và gia hạn', () => {
    const c = fakeClock();
    const p = createPresence({ activeCutoff: 60, clock: c.clock });
    p.updateLastActive({ a: c.clock.now() / 1000 - 3600 });
    expect(p.get('a')).toBe('offline');
    p.markActive('a', 'typing');
    expect(p.get('a')).toBe('active');
    c.advance(59_000);
    p.markActive('a', 'typing');
    c.advance(30_000);
    expect(p.get('a')).toBe('active');
    expect(p.pendingTimers()).toEqual(['a']);
  });

  it('quyền riêng tư thắng dữ liệu', () => {
    const c = fakeClock();
    const hidden = new Set(['a']);
    const p = createPresence({ activeCutoff: 60, clock: c.clock, allows: (id) => !hidden.has(id) });
    p.updateLastActive({ a: c.clock.now() / 1000, b: c.clock.now() / 1000 });
    expect(p.get('a')).toBe('offline');
    expect(p.onlineIds()).toEqual(['b']);
    hidden.delete('a');
    expect(p.get('a')).toBe('active');
  });

  it('gom thông báo trong một lượt', () => {
    const c = fakeClock();
    const p = createPresence({ activeCutoff: 60, clock: c.clock });
    const calls: string[][] = [];
    p.subscribe((ids) => calls.push(ids));
    const now = c.clock.now() / 1000;
    p.updateLastActive({ a: now, b: now, c: now });
    p.markActive('d', 'typing');
    c.flush();
    expect(calls).toEqual([['a', 'b', 'c', 'd']]);
  });
});

describe('shortLastActive', () => {
  it('theo các mốc của bản gốc', () => {
    const now = 10_000_000;
    expect(shortLastActive(now - 30, now)).toBe('1 phút');
    expect(shortLastActive(now - 5 * 60, now)).toBe('5 phút');
    expect(shortLastActive(now - 3 * 3600, now)).toBe('3 giờ');
    expect(shortLastActive(now - 2 * 86400, now)).toBe('2 ngày');
    expect(shortLastActive(now - 3 * 86400, now)).toBeNull();
    expect(shortLastActive(0, now)).toBeNull();
  });
});
```

:::

## So với thư viện và chuẩn web

- **Phoenix Presence, Ably, Pusher presence channels.** Theo dõi ai đang kết nối vào một kênh; trạng thái gắn với kết nối, mất kết nối là offline sau một khoảng chờ. Chấm xanh của Facebook gắn với hoạt động (`lat`), không gắn với kết nối, nên người treo tab cả ngày vẫn có thể hiện offline.
- **Firebase Realtime Database `onDisconnect`.** Máy chủ tự ghi "offline" khi mất kết nối. Phía client vẫn nên lưu thời điểm để hiện "hoạt động X phút trước".
- **Idle Detection API.** Cho trang biết người dùng có đang dùng máy hay đã khoá màn hình, cần xin quyền và chỉ có ở trình duyệt Chromium. Hữu ích để quyết định khi nào **gửi** tín hiệu hoạt động, còn bài này nói về phía **nhận**.
- **CRDT max-register.** `LastActiveTimes` chính là dạng này: gộp bằng `max`, giao hoán, kết hợp, luỹ đẳng.
- Trong series: [#42 presence có version](/blogs/facebook-threadlist-ranged-presence), [#122 "Đang nhập..."](/blogs/facebook-typing-indicator), [#117 nhãn thời gian theo giờ máy chủ](/blogs/facebook-relative-timestamp), [#78 gom sự kiện chuột bằng setImmediate](/blogs/facebook-setimmediate-mouse-batching).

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
- **#187 Chấm xanh online tự tắt đúng lúc** (bài này)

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




