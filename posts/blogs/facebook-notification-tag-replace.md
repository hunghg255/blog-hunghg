---
title: 'Học từ Facebook #317: Thông báo desktop thay nhau theo tag: sự kiện close của thông báo cũ tới sau và xoá mất mục của thông báo mới, nên mở cuộc trò chuyện không gỡ được thông báo đang hiện'
description: 'MessengerDesktopNotifications là lớp mỏng của Facebook quanh Notification API: tạo thông báo với tag là id cuộc trò chuyện, giữ một Map tag tới thông báo để gỡ khi người dùng mở cuộc trò chuyện, tự đóng sau 5 giây. Bài này đọc module, chỉ ra chỗ onclose xoá theo tag mà không kiểm đó có phải thông báo của mình, cùng hẹn giờ không bao giờ huỷ và onClick bắt buộc, rồi viết lại bằng một Notifier kiểm danh tính, huỷ hẹn giờ, hỗ trợ requireInteraction và chịu được trình duyệt ném lỗi khi tạo thông báo.'
date: '2026-12-24T22:30'
series: facebook
seriesOrder: 317
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-notification-tag-replace.png
tags: ['facebook', 'notifications', 'web-api', 'messenger', 'bug']
---

Lan gửi ba tin liền nhau. Bạn không muốn ba thông báo desktop chồng lên nhau ở góc màn hình, chỉ muốn một thông báo luôn hiện tin mới nhất. Notification API có sẵn cách làm: đặt cùng một `tag`, thông báo mới thay thông báo cũ. Khi bạn mở cuộc trò chuyện với Lan trên trang, thông báo đó nên biến mất.

[facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) có module `MessengerDesktopNotifications` làm đúng việc này, khoảng 80 dòng. Bài [#237](/blogs/facebook-message-notification-gate) đã đọc phần quyết định có nên báo hay không; bài này đọc phần hiện và gỡ, nơi một dòng `onclose` làm hỏng chính việc gỡ.

> [!TIP]
> **Tóm tắt**
> - `showNotification` tạo `new Notification(title, { body, icon, tag, silent })`, ghi vào Map `tag → thông báo`, gắn `onclick` và `onclose`, hẹn giờ đóng sau `closeTime || 5000` ms.
> - `removeNotification(tag)` tra Map và gọi `close()`. Lúc rời trang, mọi thông báo trong Map bị đóng.
> - `onclose` xoá `tag` khỏi Map mà không kiểm mục đó còn là thông báo của mình. Khi thông báo thứ hai thay thông báo thứ nhất, sự kiện close của thông báo thứ nhất (bắn ở một task sau) xoá mất mục của thông báo thứ hai. Từ đó gỡ theo tag không còn tác dụng.
> - Hẹn giờ tự đóng không bao giờ bị huỷ, một biến `_closeTimer` chung bị ghi đè mỗi lần, và `onClick` bị gọi không kiểm tồn tại.
> - Bản viết lại giữ `{ note, timer }` cho mỗi tag, `onclose` chỉ xoá nếu mục vẫn là của mình, huỷ hẹn giờ cũ khi thay, bỏ hẹn giờ khi `requireInteraction`, và bắt lỗi khi trình duyệt không cho tạo thông báo.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/notification-tag-replace" title="Demo Thông báo desktop thay nhau theo tag" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/notification-tag-replace" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/notificationTags.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/notificationTags.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng một trung tâm thông báo giả: thông báo cùng tag thay nhau, và sự kiện close của thông báo bị thay được giao ở lượt sau. Thời gian là đồng hồ giả. Bấm "Tin mới từ Lan" hai lần: cả hai bản đều chỉ hiện "Lan: tối nay đi ăn không?", nhưng ô 'Tag trong bảng (gốc / mới)' là 0 / 1, vì bản gốc đã xoá mất mục `thread-A`. Bấm "Mở cuộc trò chuyện với Lan": bản mới gỡ thông báo, bản gốc không tìm thấy gì để gỡ và thông báo còn đó. Bấm "Trôi 1 giây" vài lần: thông báo của bản gốc chỉ biến mất khi hẹn giờ 5 giây của chính nó tới hạn. "Tin mới từ nhóm Gia đình" dùng tag `thread-B` để thấy hai tag độc lập. "Rời trang" đóng mọi thông báo còn trong bảng; với bản gốc, thông báo đã mất khỏi bảng không bị đóng.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// MessengerDesktopNotifications (rút gọn, tên đặt lại)
const DEFAULT_CLOSE = 5000;
const byTag = new Map();

function show(o) {
  if (!isGranted()) return null;
  const n = window.Notification
    ? new window.Notification(o.title, { body: o.body, icon: o.icon, tag: o.tag, silent: o.silent })
    : {};
  byTag.set(o.tag, n);
  o.onShow && o.onShow();
  n.onclick = () => {
    if (isDesktopChatApp()) showWindow();
    o.onClick();                       // không kiểm có onClick
  };
  n.onclose = () => byTag.delete(o.tag); // không kiểm byTag.get(o.tag) === n
  this.closeTimer = setTimeout(() => n.close(), o.closeTime || DEFAULT_CLOSE);
  return n;
}

function remove(tag) {
  const n = byTag.get(tag);
  n && n.close();
}

Run.onUnload(() => byTag.forEach((n) => n.close && n.close()));
```

Module còn có `isSupported`, `checkPermission`, `requestPermission`, và `hasDefaultSound` trả `true` riêng cho Firefox trên macOS.

## Bên trong: Map theo tag và thứ tự sự kiện

**Thay theo tag.** Hai thông báo cùng tag từ cùng một origin: thông báo sau thay thông báo trước trong trung tâm thông báo của hệ điều hành. Map `byTag` phản ánh điều đó bằng `set(o.tag, n)`: mục cũ bị ghi đè bằng thông báo mới. Tới đây đúng.

**Close của thông báo bị thay.** Theo tôi đọc đặc tả Notifications, khi một thông báo mới thay thông báo cũ cùng tag, trình duyệt chạy các bước "handle close events" cho thông báo cũ, tức là bắn `close` cho nó, ở một task riêng. Trên thực tế hành vi khác nhau giữa trình duyệt và hệ điều hành; có nơi không bắn gì. Nếu có bắn, thứ tự là:

1. `show` lần hai: `byTag.set('thread-A', n2)`.
2. Một task sau: `n1.onclose()` chạy `byTag.delete('thread-A')`, xoá mục đang trỏ tới `n2`.
3. Người dùng mở cuộc trò chuyện: `remove('thread-A')` không tìm thấy gì. `n2` còn trên màn hình cho tới khi hẹn giờ của nó tới hạn.

Hẹn giờ tự đóng của `n1` cũng có thể dẫn tới cùng chỗ: nó gọi `n1.close()` sau 5 giây, và nếu trình duyệt bắn `close` cho thông báo đã bị thay khi bị đóng lần nữa, `onclose` của `n1` lại xoá mục của `n2`. Tôi không chắc trình duyệt nào làm vậy; demo chỉ mô phỏng trường hợp bắn `close` lúc thay.

**Hẹn giờ.** `setTimeout` không bao giờ bị huỷ: thông báo bị thay hay bị người dùng đóng thì hẹn giờ vẫn chạy và gọi `close()` lên một thông báo đã đóng (vô hại nhưng thừa). `this.closeTimer` bị ghi đè mỗi lần, nên dù muốn huỷ cũng chỉ huỷ được hẹn giờ cuối; tôi đoán biến này chỉ để test đọc. `closeTime || 5000` nghĩa là `closeTime: 0` cũng thành 5 giây.

**`{}` khi không có `Notification`.** Nhánh này chỉ chạy khi `isGranted()` đúng mà `window.Notification` không có, gần như không xảy ra. Nếu xảy ra, `{}.close` không tồn tại và hẹn giờ ném `TypeError` sau 5 giây.

**Ném khi tạo.** Chrome trên Android không cho `new Notification()` ở trang thường (phải dùng `ServiceWorkerRegistration.showNotification`) và ném `TypeError`, theo tôi biết. Bản gốc không bắt lỗi, nên `show` ném ra ngoài nơi gọi.

## Viết lại

::: spoiler `src/lib/notificationTags.ts`: trung tâm thông báo giả, bản mô phỏng, và Notifier kiểm danh tính
```ts /**
 * Quản lý thông báo desktop đang hiện theo `tag`: bản viết lại ý tưởng của
 * MessengerDesktopNotifications (Facebook). Viết lại từ đầu.
 * Có một "trung tâm thông báo" giả để test: thông báo mới cùng tag thay thông báo cũ, và có thể bắn
 * sự kiện close cho thông báo cũ như đặc tả mô tả (tuỳ trình duyệt).
 */

export interface NoteLike {
  readonly title: string;
  readonly tag: string;
  onclick: (() => void) | null;
  onclose: (() => void) | null;
  close(): void;
}

export interface NoteOptions {
  title: string;
  body?: string;
  tag: string;
  silent?: boolean;
  /** Bao lâu thì tự đóng. Bản gốc: 5000 ms. */
  closeTime?: number;
  /** Giữ đến khi người dùng tự đóng, không hẹn giờ. */
  requireInteraction?: boolean;
  onClick?: () => void;
  onShow?: () => void;
}

export interface Timers {
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
}

/**
 * Trung tâm thông báo giả: giữ danh sách đang hiện, thay theo tag. Sự kiện close tới sau, như trình
 * duyệt bắn sự kiện ở một task riêng; gọi `flush()` để giao các sự kiện đang chờ.
 */
export class FakeNotificationCenter {
  readonly visible: FakeNote[] = [];
  /** Có bắn close cho thông báo bị thay không. */
  closeOnReplace: boolean;
  private queue: FakeNote[] = [];

  constructor(closeOnReplace = true) {
    this.closeOnReplace = closeOnReplace;
  }

  show(title: string, tag: string): FakeNote {
    const n = new FakeNote(this, title, tag);
    const i = this.visible.findIndex((v) => v.tag === tag);
    if (i >= 0) {
      const old = this.visible[i];
      this.visible.splice(i, 1, n);
      old.gone = true;
      if (this.closeOnReplace) this.queue.push(old);
    } else {
      this.visible.push(n);
    }
    return n;
  }

  /** Người dùng bấm vào thông báo đang hiện. */
  click(tag: string): void {
    this.visible.find((v) => v.tag === tag)?.onclick?.();
  }

  /** @internal */
  queueClose(n: FakeNote): void {
    this.queue.push(n);
  }

  /** Giao các sự kiện close đang chờ. */
  flush(): void {
    const q = this.queue;
    this.queue = [];
    for (const n of q) n.onclose?.();
  }
}

export class FakeNote implements NoteLike {
  onclick: (() => void) | null = null;
  onclose: (() => void) | null = null;
  gone = false;
  readonly title: string;
  readonly tag: string;
  private readonly center: FakeNotificationCenter;

  constructor(center: FakeNotificationCenter, title: string, tag: string) {
    this.center = center;
    this.title = title;
    this.tag = tag;
  }

  close(): void {
    if (this.gone) return;
    this.gone = true;
    const i = this.center.visible.indexOf(this);
    if (i >= 0) this.center.visible.splice(i, 1);
    this.center.queueClose(this);
  }
}

export type Create = (o: NoteOptions) => NoteLike;

/* ---------------- Mô phỏng bản gốc ---------------- */

/**
 * Bảng tag → thông báo; `onclose` xoá theo tag mà không kiểm đúng thông báo; một biến hẹn giờ chung
 * bị ghi đè; hẹn giờ tự đóng không bị huỷ khi thông báo đã đóng.
 */
export class LegacyNotifier {
  readonly byTag = new Map<string, NoteLike>();
  closeTimer: unknown = null;
  private readonly create: Create;
  private readonly timers: Timers;

  constructor(create: Create, timers: Timers) {
    this.create = create;
    this.timers = timers;
  }

  show(o: NoteOptions): NoteLike {
    const n = this.create(o);
    this.byTag.set(o.tag, n);
    o.onShow?.();
    n.onclick = () => o.onClick!();
    n.onclose = () => {
      this.byTag.delete(o.tag);
    };
    this.closeTimer = this.timers.setTimer(() => n.close(), o.closeTime || 5000);
    return n;
  }

  remove(tag: string): void {
    this.byTag.get(tag)?.close();
  }

  closeAll(): void {
    this.byTag.forEach((n) => n.close());
  }
}

/* ---------------- Bản viết lại ---------------- */

interface Entry {
  note: NoteLike;
  timer: unknown;
}

export class Notifier {
  private readonly byTag = new Map<string, Entry>();
  private readonly create: Create;
  private readonly timers: Timers;

  constructor(create: Create, timers: Timers) {
    this.create = create;
    this.timers = timers;
  }

  show(o: NoteOptions): NoteLike | null {
    let note: NoteLike;
    try {
      note = this.create(o);
    } catch {
      // Ví dụ Chrome trên Android không cho `new Notification()` ở trang thường.
      return null;
    }
    const old = this.byTag.get(o.tag);
    if (old) this.timers.clearTimer(old.timer);
    const entry: Entry = { note, timer: null };
    this.byTag.set(o.tag, entry);
    note.onclick = () => o.onClick?.();
    note.onclose = () => {
      if (this.byTag.get(o.tag) === entry) {
        this.timers.clearTimer(entry.timer);
        this.byTag.delete(o.tag);
      }
    };
    if (!o.requireInteraction) entry.timer = this.timers.setTimer(() => note.close(), o.closeTime ?? 5000);
    o.onShow?.();
    return note;
  }

  remove(tag: string): boolean {
    const e = this.byTag.get(tag);
    if (!e) return false;
    e.note.close();
    return true;
  }

  closeAll(): void {
    for (const e of [...this.byTag.values()]) e.note.close();
  }

  tags(): string[] {
    return [...this.byTag.keys()];
  }
}

/** Đồng hồ giả: `advance(ms)` chạy các hẹn giờ tới hạn theo thứ tự. */
export function fakeTimers(): Timers & { advance(ms: number): void; now(): number; pending(): number } {
  let t = 0;
  let seq = 0;
  const jobs = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    pending: () => jobs.size,
    setTimer(fn, ms) {
      const id = ++seq;
      jobs.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer(id) {
      jobs.delete(id as number);
    },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | null = null;
        for (const e of jobs) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
        if (!next) break;
        jobs.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
  };
}

/** Tạo thông báo thật trong trình duyệt (dùng ngoài demo). */
export const browserCreate: Create = (o) =>
  new Notification(o.title, { body: o.body, tag: o.tag, silent: o.silent, requireInteraction: o.requireInteraction }) as unknown as NoteLike;
```
:::

## Đi qua code

**`FakeNotificationCenter` và `FakeNote`** là môi trường test: `show` thay theo tag, đánh dấu thông báo cũ là đã đi và xếp sự kiện close của nó vào hàng; `close()` gỡ khỏi danh sách đang hiện và cũng xếp hàng; `flush()` giao các sự kiện đang chờ, giống trình duyệt bắn ở task sau. `closeOnReplace` tắt được để mô phỏng trình duyệt không bắn close lúc thay.

**`Timers` và `fakeTimers()`** tách hẹn giờ ra để test điều khiển thời gian: `advance(ms)` chạy các hẹn giờ tới hạn theo thứ tự, `pending()` đếm hẹn giờ còn sống.

**`LegacyNotifier`** chép module gốc, trừ phần quyền và ứng dụng desktop.

**`Notifier.show(o)`**:

- Bọc `create` trong `try`; trình duyệt từ chối thì trả `null`.
- Nếu tag đã có mục, huỷ hẹn giờ của mục cũ.
- Tạo `entry = { note, timer }` và ghi vào Map.
- `onclose` chỉ xoá khi `byTag.get(tag) === entry`, tức là sự kiện close của thông báo cũ không đụng tới mục mới. Nó cũng huỷ hẹn giờ của chính mình.
- `onclick` gọi `onClick` nếu có.
- Hẹn giờ đóng chỉ đặt khi không có `requireInteraction`, dùng `closeTime ?? 5000` để `0` vẫn là `0`.

**`remove(tag)`** trả `true`/`false` để nơi gọi biết có gỡ được không. **`closeAll()`** chép danh sách trước khi đóng vì `onclose` sửa Map trong lúc lặp. **`tags()`** để debug và demo.

**`browserCreate`** là hàm tạo thật cho trình duyệt, dùng ngoài demo.

## Tại sao không làm cách khác?

**Không giữ Map, gỡ bằng `registration.getNotifications({ tag })`.** Với thông báo tạo qua service worker, trình duyệt cho tra thông báo đang hiện theo tag, nên không cần tự giữ bảng và không có chuyện lệch. Đây là cách nên dùng nếu đã có service worker, và là cách duy nhất trên Android. Thông báo tạo bằng `new Notification()` thì không tra được theo cách đó.

**Tag riêng cho mỗi tin, rồi tự đóng tin cũ.** Mất lợi ích thay tại chỗ của hệ điều hành: thông báo cũ biến mất rồi thông báo mới hiện, nhấp nháy, và hai cái có thể cùng hiện trong khoảnh khắc. Dùng chung tag kèm `renotify: true` (chỉ có với thông báo của service worker) để vẫn rung hay kêu khi thay.

**Xoá theo tag trong `onclose` nhưng kiểm thời gian.** Mong manh: thứ tự task không có thời hạn. Kiểm danh tính là điều kiện đúng duy nhất.

**Không tự đóng.** Một số hệ điều hành tự gom thông báo vào trung tâm thông báo sau vài giây; tự đóng sau 5 giây trên trang có nghĩa là thông báo cũng biến khỏi trung tâm đó, người dùng quay lại máy tính sẽ không thấy. `requireInteraction` cho phép chọn giữ lại với những tin quan trọng.

## Edge case và cạm bẫy

- **Nhiều tab.** Mỗi tab có Map riêng. Thông báo tạo từ tab A không gỡ được từ tab B bằng Map; cần `BroadcastChannel` để báo cho tab tạo ra nó, hoặc dùng service worker.
- **Bấm vào thông báo.** Thường cần `window.focus()` và mở đúng cuộc trò chuyện; trình duyệt chỉ cho focus trong xử lý `click` của thông báo. Đóng thông báo sau khi bấm là việc của nơi dùng (`note.close()` trong `onClick`).
- **Quyền bị thu hồi giữa chừng.** Thông báo đã hiện không bị đóng; tạo thông báo mới ném lỗi hoặc không hiện. `show` trả `null` trong trường hợp ném.
- **`silent` và âm thanh.** `silent: true` tắt âm thanh mặc định của hệ điều hành; nếu trang tự phát âm thanh, nhớ đặt `silent` để không kêu hai lần. Đó có lẽ là lý do của `hasDefaultSound`.
- **Rời trang.** `closeAll` trong `pagehide` chạy được, nhưng trình duyệt có thể không cho chạy mã trong mọi trường hợp đóng tab; thông báo tạo bằng `new Notification()` thường tự biến mất khi trang đóng, theo tôi biết.

## Dùng trong dự án

```ts
import { Notifier, browserCreate, type Timers } from './lib/notificationTags';

const timers: Timers = { setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id as number) };
const notifier = new Notifier(browserCreate, timers);

export function notifyMessage(threadId: string, sender: string, text: string) {
  if (Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
  notifier.show({
    title: sender,
    body: text,
    tag: `thread-${threadId}`,
    onClick: () => {
      window.focus();
      openThread(threadId);
      notifier.remove(`thread-${threadId}`);
    },
  });
}

export function onThreadOpened(threadId: string) {
  notifier.remove(`thread-${threadId}`);
}

window.addEventListener('pagehide', () => notifier.closeAll());
```

`openThread` là hàm của dự án.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { FakeNotificationCenter, LegacyNotifier, Notifier, fakeTimers } from './notificationTags';

function setup() {
  const timers = fakeTimers();
  const a = new FakeNotificationCenter(true);
  const b = new FakeNotificationCenter(true);
  const legacy = new LegacyNotifier((o) => a.show(o.title, o.tag), timers);
  const fresh = new Notifier((o) => b.show(o.title, o.tag), timers);
  return { timers, a, b, legacy, fresh };
}

describe('notificationTags', () => {
  it('thay theo tag: bản gốc mất mục trong bảng, bản mới giữ', () => {
    const s = setup();
    for (const t of ['Lan: 1', 'Lan: 2']) {
      s.legacy.show({ title: t, tag: 'A', onClick: () => {} });
      s.fresh.show({ title: t, tag: 'A', onClick: () => {} });
    }
    s.a.flush();
    s.b.flush();
    expect([...s.legacy.byTag.keys()]).toEqual([]);
    expect(s.fresh.tags()).toEqual(['A']);
  });

  it('gỡ theo tag sau khi thay: chỉ bản mới gỡ được', () => {
    const s = setup();
    for (const t of ['Lan: 1', 'Lan: 2']) {
      s.legacy.show({ title: t, tag: 'A', onClick: () => {} });
      s.fresh.show({ title: t, tag: 'A', onClick: () => {} });
    }
    s.a.flush();
    s.b.flush();
    s.legacy.remove('A');
    expect(s.fresh.remove('A')).toBe(true);
    s.a.flush();
    s.b.flush();
    expect(s.a.visible.map((n) => n.title)).toEqual(['Lan: 2']);
    expect(s.b.visible).toEqual([]);
  });

  it('bản mới huỷ hẹn giờ khi thay và khi đóng', () => {
    const s = setup();
    s.fresh.show({ title: '1', tag: 'A' });
    s.timers.advance(3000);
    s.fresh.show({ title: '2', tag: 'A' });
    s.b.flush();
    expect(s.timers.pending()).toBe(1);
    s.fresh.remove('A');
    s.b.flush();
    expect(s.timers.pending()).toBe(0);
  });

  it('requireInteraction không hẹn giờ, closeTime 0 vẫn là 0', () => {
    const s = setup();
    s.fresh.show({ title: 'giữ', tag: 'A', requireInteraction: true });
    expect(s.timers.pending()).toBe(0);
    s.fresh.show({ title: 'ngay', tag: 'B', closeTime: 0 });
    s.timers.advance(0);
    expect(s.b.visible.map((n) => n.title)).toEqual(['giữ']);
  });

  it('trình duyệt ném khi tạo: show trả null', () => {
    const n = new Notifier(() => {
      throw new TypeError('Illegal constructor');
    }, fakeTimers());
    expect(n.show({ title: 'x', tag: 'A' })).toBeNull();
  });
});
```
:::

## So với thư viện và chuẩn web

- **Notification API** có `tag` để thay tại chỗ và `requireInteraction` để giữ; `renotify` và `actions` chỉ có với thông báo tạo qua service worker.
- **`ServiceWorkerRegistration.getNotifications({ tag })`** tra thông báo đang hiện theo tag, nên không cần tự giữ Map và không có lỗi lệch như trên.
- **Push API** kết hợp với service worker để hiện thông báo khi tab đã đóng; xem cách Facebook đăng ký ở bài Web Push.
- **Badging API** (`navigator.setAppBadge`) là cách nhẹ hơn để báo có tin mới ở ứng dụng đã cài, không làm phiền như thông báo.
- Trong series: [Tin nhắn mới có đáng làm phiền không?](/blogs/facebook-message-notification-gate), [Web Push không chỉ là subscribe một lần](/blogs/facebook-web-push-registration), [Nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue).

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
- **#317 Thông báo desktop thay nhau theo tag** (bài này)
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




