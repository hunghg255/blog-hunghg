---
title: 'Học từ Facebook #242: Số đỏ trên biểu tượng thông báo, lịch sử số đếm và mốc bấm đầu tiên'
description: 'Biểu tượng thông báo (jewel) của Facebook ghi lại mọi lần con số đỏ đổi kèm thời điểm, để khi log lượt bấm thì biết người dùng đã thấy số nào lúc bấm, không phải số lúc code xử lý chạy. Bài này đọc JewelBase, JewelBadgeCountRecorder, firstClickTimestamp, normalizedEventTimestamp và JewelCountSideLoader: lịch sử có giới hạn, mốc bấm ghi từ trước khi JS tải xong, số âm và NaN, đồng bộ "đã xem" giữa các tab, và số đếm tới trước khi component kịp dựng.'
date: '2026-12-17T14:00'
series: facebook
seriesOrder: 242
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-jewel-badge-count-history.png
tags: ['facebook', 'notifications', 'logging', 'performance', 'cross-tab']
---

Con số đỏ trên biểu tượng chuông là một trong những chỗ được đo nhiều nhất trên Facebook: bao nhiêu người bấm, bấm khi số là bao nhiêu, bấm bao lâu sau khi trang hiện. Câu hỏi nghe đơn giản, nhưng "số lúc bấm" khó lấy hơn bạn nghĩ. Giữa lúc ngón tay chạm vào nút và lúc hàm xử lý chạy có thể có vài trăm mili giây, nhất là khi trang mới tải và JS của biểu tượng chưa về. Trong khoảng đó server có thể đã đẩy số mới.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), biểu tượng thông báo, tin nhắn và lời mời kết bạn dùng chung lớp `JewelBase`. Quanh nó có bốn module nhỏ: `JewelBadgeCountRecorder` ghi lịch sử số đếm, `firstClickTimestamp` giữ mốc bấm đầu tiên, `normalizedEventTimestamp` đổi mốc sự kiện về cùng một hệ, và `JewelCountSideLoader` giữ số đếm tới trước khi component dựng.

> [!TIP]
> **Tóm tắt**
> - Mỗi lần số đổi (sự kiện `jewel/count-updated`), một bản ghi `{timestamp: performanceNow(), count}` được thêm vào mảng của biểu tượng đó; quá 1000 bản ghi thì bỏ bản cũ nhất.
> - Khi log lượt bấm, `getCountAtTimestamp(name, t)` tìm bản ghi đang hiệu lực tại mốc bấm. Lượt bấm đầu tiên dùng mốc ghi sẵn trên phần tử từ trình nghe bấm chạy sớm, các lượt sau dùng `performanceNow()`.
> - `normalizedEventTimestamp`: mốc lớn hơn `navigationStart` là mốc epoch, trừ đi để về cùng hệ với `performance.now()`.
> - Số âm thành 0, `NaN` vẫn được tính là "có mới". Mở hoặc đóng menu khi đang có mới thì đánh dấu đã xem: báo trong tab (Arbiter) và báo sang các tab khác (`emitRemote`), các tab kia chỉ cập nhật về 0.
> - Số tới trước khi component dựng thì sửa thẳng phần tử huy hiệu trong HTML và cất lại; component dựng xong thì lấy phần cất.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/jewel-badge" title="Demo biểu tượng thông báo và lịch sử số đếm" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/jewel-badge" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/jewelBadge.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/jewelBadge.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có đồng hồ ảo, mỗi thao tác cộng 1000. Bấm "Server đẩy số mới" trước khi "Dựng component": số được sửa thẳng trên huy hiệu và cất lại, ô "Tab A" ghi "(chưa dựng)". Bấm "Dựng component" để component lấy số đã cất. Sau đó thử thứ tự này: "Bấm biểu tượng", rồi "Server đẩy số mới", rồi "Code xử lý chạy". Nhật ký in số lúc bấm (lấy từ lịch sử) khác với số mới nhất. "Mở menu tab A" (bấm lại thành "Đóng menu tab A") cho thấy tab B về 0 cùng lúc, và nội dung menu chỉ tải ở lần mở đầu tiên. "Làm lại" đưa mọi thứ về đầu.

## Facebook làm thế nào?

Lịch sử số đếm là một mảng cho mỗi biểu tượng, có trần 1000:

```js
// JewelBadgeCountRecorder (rút gọn)
const byJewel = Object.create(null);
Arbiter.subscribe('jewel/count-updated', (_, { jewel, count }) => {
  const list = (byJewel[jewel] ??= []);
  list.push({ timestamp: performanceNow(), count });
  if (list.length > 1000) list.shift();
});

function getCountAtTimestamp(jewel, t) {
  const list = byJewel[jewel];
  invariant(list != null && list.length > 0, '...');
  const hit = list.find((e, i) => {
    const next = list[i + 1];
    return (i === 0 && t < e.timestamp) || (t > e.timestamp && (next == null || t < next.timestamp));
  });
  invariant(hit, '...');
  return hit.count;
}
```

Mốc bấm đầu tiên được ghi vào `DataStore` (kho dữ liệu gắn vào phần tử DOM) dưới dạng chuỗi, chỉ ghi nếu chưa có:

```js
// firstClickTimestamp (rút gọn)
const KEY = 'first-click-timestamp';
function setIfFirstClick(el, t) {
  if (!DataStore.get(el, KEY)) DataStore.set(el, KEY, t.toString());
}
const get = (el) => Number(DataStore.get(el, KEY));
```

Người gọi `setIfFirstClick` là Primer, trình nghe bấm của cả trang được tải rất sớm ([#170](/blogs/facebook-primer-event-delegation)). Nhờ vậy lượt bấm xảy ra trước khi `JewelBase` có mặt vẫn có mốc thật.

Khi log lượt bấm, `JewelBase` chọn mốc rồi tra lịch sử:

```js
// JewelBase, ghi lượt bấm (rút gọn)
logClick() {
  this.clickCount++;
  let t = performanceNow();
  if (this.clickCount === 1) t = firstClickTimestamp.get(this.getButton());
  t = t && normalizedEventTimestamp(t);
  if (t) JewelLogger.logJewelClick({
    jewelName: this.name, timestamp: t, clickCount: this.clickCount,
    badgeCurrentCount: JewelBadgeCountRecorder.getCountAtTimestamp(this.name, t),
    badgeInitialCount: this.initialCount,
  });
}
```

Đổi mốc về cùng hệ:

```js
// normalizedEventTimestamp (rút gọn)
function normalize(ts) {
  if (ts != null) {
    const nav = performance?.timing?.navigationStart;
    return nav && ts > nav ? ts - nav : ts;
  }
  return performance.now ? performance.now() : null;
}
```

Cập nhật số, đánh dấu đã xem, và hai sự kiện Toggler:

```js
// JewelBase (rút gọn)
update({ count }) {
  this.countNew = typeof count === 'number' && count < 0 ? 0 : count;
  this.badge.setLegacyContent(this.countNew);
  CSS.conditionClass(this.root, 'hasNew', isNaN(this.countNew) || this.countNew > 0);
}
markSeen() {
  TimeSlice.guard(() => {
    Arbiter.inform('jewel/count-updated', { jewel: this.name, count: 0 }, 'state');
    crossWindow.emitRemote('count-updated', { jewel: this.name, count: 0 });
  }, 'JewelOpen markSeen', { propagationType: ORPHAN })();
}
// Toggler 'show': logClick(); hasNew() && markSeen(); tải nội dung menu ...
// Toggler 'hide': ...; hasNew() && markSeen(); ...
// crossWindow.addListener('count-updated', (d) => d.jewel === this.name && this.update(d));
```

Và phần cất số khi component chưa dựng:

```js
// JewelCountSideLoader (rút gọn)
updateCountAndQueueArgs(name, count, args) {
  const live = instances[name];
  if (live) return live.updateCountAndArgs(args, count);
  const shell = shells[name];               // { badge, root } từ HTML server dựng
  overwrites[name] = { count, args };
  CSS.conditionClass(shell.root, 'hasNew', !!count);
  shell.badge.setLegacyContent(count);
},
getOverwritesForJewel(jewel) {
  if (overwrites[jewel.name]) return overwrites[jewel.name];
  instances[jewel.name] = jewel;
  return null;
},
```

## Bên trong: "số lúc bấm" là số nào

**Số hiện tại không phải số đã thấy.** Nếu log `this.countNew` ở lúc hàm xử lý chạy, bạn đo số sau mọi cập nhật đã tới trong khoảng trễ. Với lượt bấm đầu tiên trên trang vừa tải, khoảng trễ có thể dài: Primer ghi mốc ngay khi bấm, còn `JewelBase` có khi phải tải xong mới chạy. Lịch sử số đếm biến câu hỏi "người dùng đã thấy số nào" thành tra cứu theo thời gian.

**Hai hệ thời gian.** `performanceNow()` tính từ lúc điều hướng. `event.timeStamp` ở trình duyệt cũ là epoch, ở trình duyệt mới là cùng hệ với `performance.now()`. `normalizedEventTimestamp` dùng một phép thử rẻ: mốc lớn hơn `navigationStart` thì chắc chắn là epoch, vì không trang nào mở lâu tới mức `performance.now()` vượt mốc epoch của lúc điều hướng. Hàm này cũng dùng để tính mốc first-paint lúc biểu tượng khởi tạo.

**Đánh dấu đã xem là việc của cả trình duyệt.** Bạn mở menu thông báo ở một tab, các tab khác cũng nên tắt số đỏ. `markSeen` báo trong tab qua Arbiter và báo các tab khác qua `CrossWindowEventEmitter` ([#136](/blogs/facebook-cross-tab-events)). Tab nhận chỉ gọi `update`, không gọi `markSeen`, nên không có vòng lặp báo qua báo lại. `TimeSlice.guard` với `ORPHAN` ([#179](/blogs/facebook-timeslice-async-context)) tách việc này khỏi ngữ cảnh của lượt bấm, theo tôi hiểu để công việc phát sinh không bị tính vào lượt tương tác.

**`NaN` là "có mới".** Một số chỗ đặt nội dung huy hiệu không phải số (tôi đoán là ký hiệu kiểu "9+" hoặc một chấm). `isNaN(count) || count > 0` khiến các giá trị đó vẫn bật lớp `hasNew`.

**HTML có trước JS.** Server dựng sẵn phần tử huy hiệu. Số đếm mới có thể tới qua kênh realtime trước khi JS của biểu tượng chạy xong. `JewelCountSideLoader` sửa thẳng phần tử đó để người dùng thấy số đúng ngay, rồi cất lại để component dựng sau không ghi đè bằng số cũ trong props.

## Viết lại

::: spoiler `src/lib/jewelBadge.ts`: lịch sử số đếm, mốc bấm đầu tiên, phần cất số và mô hình biểu tượng
```ts /**
 * Con số đỏ trên biểu tượng thông báo (jewel): ghi lịch sử số đếm để biết người dùng đã thấy số nào
 * lúc bấm, giữ mốc bấm đầu tiên kể cả khi JS chưa tải xong, và nhận số đếm tới trước khi component
 * kịp dựng.
 *
 * - `CountHistory` ghi mỗi lần số đổi kèm thời điểm (tối đa 1000 bản ghi mỗi biểu tượng), và
 *   `countAt(name, t)` trả số đang hiện ở thời điểm `t`. Log lượt bấm dùng số này thay vì số hiện
 *   tại, vì số có thể đã đổi giữa lúc bấm và lúc code xử lý chạy.
 * - `FirstClickStore` giữ mốc bấm đầu tiên theo phần tử, chỉ ghi một lần. Một trình nghe bấm chạy rất
 *   sớm ghi mốc, component tải sau đọc lại.
 * - `normalizeEventTimestamp` đổi mốc sự kiện kiểu epoch (trình duyệt cũ) về mốc tính từ lúc điều
 *   hướng, cùng hệ với `performance.now()`.
 * - `BadgeSideLoader`: số đếm tới trước khi component dựng thì cập nhật thẳng phần tử huy hiệu và
 *   cất lại; component dựng xong thì lấy phần cất. Dựng rồi thì chuyển thẳng cho component.
 * - `JewelModel`: số âm thành 0, `NaN` vẫn tính là "có mới", mở ra thì đánh dấu đã xem và báo cho các
 *   tab khác về 0, tải phần nội dung một lần duy nhất.
 *
 * Ý tưởng từ JewelBase, JewelBadgeCountRecorder, firstClickTimestamp, JewelCountSideLoader và
 * normalizedEventTimestamp của Facebook. Đây là bản viết lại.
 */

export interface CountEntry {
  t: number;
  count: number;
}

export interface CountHistoryOptions {
  limit?: number;
  now?: () => number;
}

export class CountHistory {
  private entries = new Map<string, CountEntry[]>();
  private limit: number;
  private now: () => number;

  constructor(options: CountHistoryOptions = {}) {
    this.limit = options.limit ?? 1000;
    this.now = options.now ?? (() => performance.now());
  }

  record(name: string, count: number, t = this.now()) {
    const list = this.entries.get(name) ?? [];
    list.push({ t, count });
    if (list.length > this.limit) list.shift();
    this.entries.set(name, list);
  }

  /**
   * Số đang hiện ở thời điểm `t`: bản ghi cuối cùng có mốc <= t. Trước bản ghi đầu tiên thì trả số
   * của bản ghi đầu (thường là số ban đầu, ghi lúc dựng). Bản gốc dùng so sánh chặt nên `t` trùng
   * đúng một mốc thì không tìm thấy gì.
   */
  countAt(name: string, t: number): number | undefined {
    const list = this.entries.get(name);
    if (!list || list.length === 0) return undefined;
    let found = list[0];
    for (const e of list) {
      if (e.t <= t) found = e;
      else break;
    }
    return found.count;
  }

  size(name: string) {
    return this.entries.get(name)?.length ?? 0;
  }
}

export class FirstClickStore<K extends object = object> {
  private map = new WeakMap<K, number>();

  setIfFirst(el: K, t: number) {
    if (!this.map.has(el)) this.map.set(el, t);
  }

  get(el: K): number | undefined {
    return this.map.get(el);
  }
}

export function normalizeEventTimestamp(
  ts: number | null | undefined,
  env: { navigationStart?: number; now?: () => number } = {},
): number | null {
  if (ts != null) {
    const nav = env.navigationStart;
    return nav && ts > nav ? ts - nav : ts;
  }
  return env.now ? env.now() : null;
}

export interface BadgeShell {
  setCount(count: number): void;
  setHasNew(on: boolean): void;
}

export interface BadgeConsumer {
  name: string;
  updateCountAndArgs(args: Record<string, unknown>, count: number): void;
}

export class BadgeSideLoader {
  private shells = new Map<string, BadgeShell>();
  private live = new Map<string, BadgeConsumer>();
  private overwrites = new Map<string, { count: number; args: Record<string, unknown> }>();

  queueShell(name: string, shell: BadgeShell) {
    this.shells.set(name, shell);
  }

  /** Số đếm từ server, có thể tới trước khi component kịp dựng. */
  push(name: string, count: number, args: Record<string, unknown> = {}) {
    const consumer = this.live.get(name);
    if (consumer) return consumer.updateCountAndArgs(args, count);
    const shell = this.shells.get(name);
    if (!shell) throw new Error('Chưa có phần tử huy hiệu cho ' + name);
    this.overwrites.set(name, { count, args });
    shell.setHasNew(!!count);
    shell.setCount(count);
  }

  /** Component gọi khi dựng: lấy phần đã cất, hoặc đăng ký để lần sau nhận thẳng. */
  claim(consumer: BadgeConsumer) {
    const o = this.overwrites.get(consumer.name);
    if (o) return o;
    this.live.set(consumer.name, consumer);
    return null;
  }
}

export interface JewelModelOptions {
  name: string;
  initialCount?: number;
  history?: CountHistory;
  /** Báo các tab khác (BroadcastChannel, storage event...). */
  broadcast?: (msg: { jewel: string; count: number }) => void;
  /** Tải phần nội dung của menu thả xuống. */
  loadFlyout?: () => Promise<void>;
}

export function normalizeCount(n: number) {
  return typeof n === 'number' && n < 0 ? 0 : n;
}

export function hasNewFor(n: number) {
  return Number.isNaN(n) || n > 0;
}

export class JewelModel {
  readonly name: string;
  readonly initialCount: number;
  count: number;
  hasNew: boolean;
  open = false;
  clickCount = 0;
  private history?: CountHistory;
  private broadcast?: (msg: { jewel: string; count: number }) => void;
  private loadFlyout?: () => Promise<void>;
  private loading: Promise<void> | null = null;

  constructor(options: JewelModelOptions) {
    this.name = options.name;
    this.initialCount = options.initialCount ?? 0;
    this.count = this.initialCount;
    this.hasNew = hasNewFor(this.count);
    this.history = options.history;
    this.broadcast = options.broadcast;
    this.loadFlyout = options.loadFlyout;
    this.history?.record(this.name, this.initialCount);
  }

  /** Số mới từ server, từ tab khác hoặc từ chính lần đánh dấu đã xem. */
  update(count: number) {
    this.count = normalizeCount(count);
    this.hasNew = hasNewFor(this.count);
    this.history?.record(this.name, this.count);
  }

  /** Về 0 ở tab này và báo các tab khác; tab khác chỉ gọi update(0), không báo lại. */
  markSeen() {
    this.update(0);
    this.broadcast?.({ jewel: this.name, count: 0 });
  }

  /** Mở menu: ghi lượt bấm với số đã thấy lúc bấm, đánh dấu đã xem, tải nội dung một lần. */
  toggleOpen(clickT: number) {
    this.open = !this.open;
    if (!this.open) {
      // Số mới tới trong lúc menu mở thì người dùng đã thấy nội dung: đóng cũng đánh dấu đã xem.
      if (this.hasNew) this.markSeen();
      return { seenCount: undefined, load: Promise.resolve() };
    }
    this.clickCount++;
    const seenCount = this.history?.countAt(this.name, clickT) ?? this.count;
    if (this.hasNew) this.markSeen();
    return { seenCount, load: this.ensureLoaded() };
  }

  ensureLoaded() {
    if (!this.loadFlyout) return Promise.resolve();
    if (!this.loading) this.loading = this.loadFlyout();
    return this.loading;
  }
}
```
:::

## Đi qua code

- `CountHistory.record` thêm bản ghi và bỏ bản cũ nhất khi vượt `limit`. `countAt` chọn bản ghi cuối có mốc nhỏ hơn hoặc bằng `t`; trước bản ghi đầu thì trả số của bản ghi đầu. Hai chỗ khác bản gốc: so sánh không chặt nên mốc trùng đúng một bản ghi vẫn tìm thấy, và không có `invariant` (trả `undefined` khi chưa có lịch sử).
- `FirstClickStore` dùng `WeakMap` thay cho `DataStore`, giữ số thay vì chuỗi, và chỉ ghi lần đầu.
- `normalizeEventTimestamp` nhận `navigationStart` và `now` qua tham số để test được, logic giống bản gốc.
- `BadgeSideLoader` có ba bảng như bản gốc: phần tử huy hiệu, component đã dựng, và số đã cất. `claim` trả phần cất nếu có; nếu không thì đăng ký component để lần sau `push` đi thẳng.
- `JewelModel.update` không báo tab khác; `markSeen` gọi `update(0)` rồi mới `broadcast`. `toggleOpen` khi mở tra `countAt` với mốc bấm, đánh dấu đã xem nếu có mới, và gọi `ensureLoaded` (giữ một promise duy nhất). Khi đóng cũng đánh dấu đã xem nếu có mới, như sự kiện `hide` của bản gốc.

## Tại sao không làm cách khác?

- **Log số hiện tại.** Đơn giản, nhưng sai đúng vào trường hợp đáng đo nhất: lượt bấm sớm, khi trang còn đang tải và số còn đang đổi.
- **Ghi số vào lượt bấm ngay từ trình nghe sớm.** Trình nghe sớm phải nhỏ và chung cho cả trang; nó không biết phần tử nào là biểu tượng hay số trên đó là gì. Ghi mốc là đủ, việc tra số để cho code của biểu tượng.
- **Lưu lịch sử không giới hạn.** Trang Facebook có thể mở cả ngày với số đổi liên tục. 1000 bản ghi mỗi biểu tượng đủ cho khoảng trễ của một lượt bấm mà không phình bộ nhớ.
- **Gọi `markSeen` khi nhận tin từ tab khác.** Sẽ báo ngược lại và các tab báo nhau mãi. Tách "cập nhật" và "đánh dấu đã xem" là cách đơn giản nhất để chặn vòng lặp.

## Edge case và cạm bẫy

- **Mốc trùng đúng một bản ghi.** Bản gốc dùng `<` và `>` chặt, nên `t` bằng đúng mốc của một bản ghi không khớp nhánh nào và `invariant` ném lỗi. Với `performanceNow()` có độ phân giải micro giây thì hiếm gặp, nhưng trình duyệt làm tròn mốc thời gian (chống fingerprint) khiến chuyện trùng dễ xảy ra hơn.
- **Lượt bấm đầu không có mốc ghi sẵn.** `Number(undefined)` là `NaN`, giá trị falsy, nên bản gốc bỏ qua phần log có số lúc bấm (log `jewel_click` chung vẫn chạy). Bản viết lại để người gọi tự quyết.
- **Lịch sử chỉ có từ lúc module chạy.** Bản gốc chỉ ghi khi có sự kiện `count-updated`; nếu số ban đầu chưa từng được phát, tra cứu sớm sẽ chạm `invariant`. Bản viết lại ghi số ban đầu lúc tạo `JewelModel`.
- **`NaN` và so sánh.** `typeof NaN === 'number'` và `NaN < 0` là `false`, nên `NaN` đi qua bước chuẩn hoá nguyên vẹn. Hiển thị phải xử lý riêng.
- **Hai tab cùng mở menu.** Cả hai cùng `markSeen`, mỗi tab nhận một tin về 0 từ tab kia. Vô hại vì `update(0)` không phát tiếp.

## Dùng trong dự án

```ts
const history = new CountHistory();
const firstClicks = new FirstClickStore<Element>();
document.addEventListener('click', (e) => firstClicks.setIfFirst(e.target as Element, e.timeStamp), { capture: true });

const channel = new BroadcastChannel('badges');
const bell = new JewelModel({
  name: 'notifications',
  initialCount: window.__INITIAL_COUNT__,
  history,
  broadcast: (msg) => channel.postMessage(msg),
  loadFlyout: () => import('./NotificationsFlyout').then(() => {}),
});
channel.onmessage = (e) => e.data.jewel === bell.name && bell.update(e.data.count);
realtime.on('badge', (n) => bell.update(n));

button.addEventListener('click', () => {
  const t = normalizeEventTimestamp(firstClicks.get(button) ?? performance.now(), { navigationStart: performance.timeOrigin });
  const { seenCount } = bell.toggleOpen(t!);
  analytics.log('bell_click', { seenCount, initial: bell.initialCount, clicks: bell.clickCount });
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it, vi } from 'vitest';
import { BadgeSideLoader, CountHistory, JewelModel, normalizeEventTimestamp } from './jewelBadge';

describe('jewelBadge', () => {
  it('tra số theo thời điểm, kể cả mốc trùng', () => {
    let t = 0;
    const h = new CountHistory({ now: () => t });
    h.record('n', 3);
    t = 10; h.record('n', 5);
    t = 20; h.record('n', 7);
    expect(h.countAt('n', -1)).toBe(3);
    expect(h.countAt('n', 10)).toBe(5);
    expect(h.countAt('n', 15)).toBe(5);
    expect(h.countAt('n', 99)).toBe(7);
  });
  it('giữ tối đa limit bản ghi', () => {
    const h = new CountHistory({ limit: 2, now: () => 0 });
    [1, 2, 3].forEach((n) => h.record('n', n));
    expect(h.size('n')).toBe(2);
  });
  it('đánh dấu đã xem chỉ phát một lần, tab nhận không phát lại', () => {
    const sent: number[] = [];
    const a = new JewelModel({ name: 'n', initialCount: 4, broadcast: (m) => sent.push(m.count) });
    const b = new JewelModel({ name: 'n', initialCount: 4 });
    a.toggleOpen(0);
    b.update(sent[0]);
    expect(a.count).toBe(0);
    expect(b.hasNew).toBe(false);
    expect(sent).toEqual([0]);
  });
  it('số âm thành 0, NaN vẫn là có mới, nội dung tải một lần', async () => {
    const loadFlyout = vi.fn(async () => {});
    const m = new JewelModel({ name: 'n', loadFlyout });
    m.update(-2);
    expect(m.count).toBe(0);
    m.update(NaN);
    expect(m.hasNew).toBe(true);
    await m.toggleOpen(0).load;
    m.toggleOpen(1);
    await m.toggleOpen(2).load;
    expect(loadFlyout).toHaveBeenCalledTimes(1);
  });
  it('mốc epoch đổi về mốc tính từ lúc điều hướng', () => {
    expect(normalizeEventTimestamp(1_000_500, { navigationStart: 1_000_000 })).toBe(500);
    expect(normalizeEventTimestamp(500, { navigationStart: 1_000_000 })).toBe(500);
  });
  it('số tới trước khi component dựng thì được cất lại', () => {
    const shown: number[] = [];
    const s = new BadgeSideLoader();
    s.queueShell('n', { setCount: (c) => shown.push(c), setHasNew: () => {} });
    s.push('n', 4);
    expect(shown).toEqual([4]);
    expect(s.claim({ name: 'n', updateCountAndArgs: () => {} })).toEqual({ count: 4, args: {} });
  });
});
```
:::

## So với thư viện và chuẩn web

- **`event.timeStamp`** hiện là `DOMHighResTimeStamp` cùng gốc với `performance.now()` ở các trình duyệt chính; phép thử với `navigationStart` là để đỡ trình duyệt cũ.
- **Event Timing API** (`PerformanceEventTiming`) cho mốc bắt đầu, mốc xử lý và độ trễ của từng tương tác; nó trả lời "chậm bao lâu", còn lịch sử số đếm trả lời "lúc đó màn hình hiện gì".
- **`BroadcastChannel`** là cách hiện đại để báo các tab cùng origin; bản gốc dùng sự kiện `storage` qua `CrossWindowEventEmitter`.
- **Badging API** (`navigator.setAppBadge`) đặt số trên biểu tượng ứng dụng đã cài; vấn đề đồng bộ "đã xem" giữa các tab vẫn để ứng dụng lo.
- Trong series: [#170 Primer và trình nghe bấm của cả trang](/blogs/facebook-primer-event-delegation), [#136 sự kiện sang tab khác](/blogs/facebook-cross-tab-events), [#179 TimeSlice](/blogs/facebook-timeslice-async-context), [#3 preload khi hover](/blogs/facebook-preload-on-hover).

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

- **#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm** (bài này)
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




