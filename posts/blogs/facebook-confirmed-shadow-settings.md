---
title: 'Học từ Facebook #178: Cài đặt hai bản, bản hiển thị và bản máy chủ đã xác nhận, gửi từng request một'
description: 'Bấm tắt "đang hoạt động" thì công tắc phải đổi ngay, nhưng nếu request lỗi, giao diện phải quay về đúng trạng thái máy chủ đang giữ. PresencePrivacy của Facebook giữ hai bản cho mỗi cài đặt (hiển thị và đã xác nhận), xếp request thành hàng gửi lần lượt, lỗi thì quay về bản xác nhận và bỏ cả hàng, còn sự kiện realtime do chính cửa sổ này gây ra thì bỏ qua. Bài này đọc module đó, chỉ ra một chỗ bản xác nhận bị chụp sớm. Rồi viết lại.'
date: '2026-12-14T06:20'
series: facebook
seriesOrder: 178
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-confirmed-shadow-settings.png
tags: ['facebook', 'state', 'optimistic-ui', 'realtime', 'settings']
---

Trong khung chat của Facebook có một công tắc "Trạng thái hoạt động" và một danh sách bạn bè được hoặc không được thấy bạn online. Bấm công tắc, nó phải đổi ngay: chờ máy chủ trả lời rồi mới đổi thì công tắc có cảm giác hỏng. Nhưng nếu máy chủ từ chối, giao diện phải quay về **đúng** trạng thái máy chủ đang giữ, không phải một trạng thái đoán.

Đây là bài toán UI lạc quan thu nhỏ, với ba điều kiện thêm: các thay đổi phải tới máy chủ theo đúng thứ tự người dùng bấm, nhiều tab có thể cùng mở, và máy chủ đẩy thay đổi qua kênh realtime về **mọi** tab, kể cả tab vừa gửi. Module `PresencePrivacy` xử lý cả ba bằng hai bản sao và một hàng đợi. Bài này đọc nó, rồi viết lại thành một store dùng chung được.

> [!TIP]
> **Tóm tắt**
> - Mỗi cài đặt (trạng thái online, chính sách ai được thấy, danh sách từng người) có hai biến: **bản hiển thị** đổi ngay khi bấm, **bản đã xác nhận** chỉ đổi khi máy chủ trả lời thành công hoặc khi có sự kiện từ kênh realtime.
> - Request được xếp hàng và gửi **từng cái một**: cái sau chỉ đi khi cái trước xong (thành công hay lỗi).
> - Lỗi: mọi bản hiển thị quay về bản xác nhận, phát sự kiện thay đổi, và **cả hàng đợi bị xoá**, vì các thay đổi sau được xây trên thay đổi vừa lỗi.
> - Mỗi request mang `window_id` của tab. Sự kiện realtime mang cùng `window_id` thì bị bỏ qua: tab này đã áp thay đổi đó rồi.
> - Bản gốc chụp "bản xác nhận" từ bản hiển thị ngay trước khi gửi. Hai thay đổi nhanh liên tiếp mà cái đầu lỗi thì có thể quay về một giá trị chưa từng được máy chủ xác nhận. Bản viết lại chỉ cập nhật bản xác nhận từ phản hồi thành công.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/confirmed-settings" title="Demo confirmed-settings" loading="lazy" style="height: 780px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/confirmed-settings" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/confirmedSettings.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/confirmedSettings.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có hai thẻ đặt cạnh nhau: "Đang hiển thị" và "Máy chủ đã xác nhận". Kéo độ trễ máy chủ lên khoảng một giây rồi bấm liên tục vài nút cho phép, ẩn: thẻ bên trái đổi ngay, thẻ bên phải đổi dần từng bước theo thứ tự, và số request đang chờ đếm lùi. Bật "Lần gửi kế tiếp lỗi" rồi bấm ba nút liền: request đầu lỗi, thẻ trái nhảy về đúng thẻ phải, hai thay đổi sau không bao giờ được gửi. Nút "Thay đổi từ tab khác" áp một thay đổi vào cả hai bản. Nút "Tiếng vọng của chính tab này" gửi một sự kiện mang `windowId` của demo, và log cho thấy nó bị bỏ qua.

## Facebook làm thế nào?

### Ba cặp biến

Trạng thái của module nằm trong closure, mỗi thứ một cặp:

```js
// (rút gọn)
var friends = { ...initial.privacyData },   confirmedFriends = { ...initial.privacyData };
var visibility = initial.visibility,         confirmedVisibility = visibility;
var onlinePolicy = initial.onlinePolicy,     confirmedPolicy = onlinePolicy;
var queue = [], inFlight = false;
```

`visibility` là online hay offline. `onlinePolicy` chọn giữa hai chế độ: "online với danh sách cho phép" (chỉ người được liệt kê thấy bạn) và "online với danh sách chặn" (mọi người trừ người bị chặn). `friends` là bảng id → `1` (cho phép), `-1` (chặn), `0` (không có trong danh sách nào). Hàm kiểm tra quyền chỉ vài dòng:

```js
// (rút gọn)
allows(id) {
  if (this.isUserOffline()) return false;
  return policy === ONLINE_TO_WHITELIST ? friends[id] == WHITELISTED : friends[id] != BLACKLISTED;
}
```

### Đổi một cài đặt

Mỗi hàm `set…` làm cùng một việc theo cùng thứ tự: chụp bản xác nhận, đổi bản hiển thị (và phát sự kiện để giao diện vẽ lại), tạo request, xếp hàng.

```js
// (rút gọn)
setVisibility(v) {
  confirmedVisibility = visibility;   // chụp
  applyVisibility(v);                 // đổi bản hiển thị, inform('privacy-changed')
  enqueue(request('/ajax/chat/privacy/visibility.php', { visibility: v }), { type: 'visibility', visibility: v });
}
```

Với danh sách bạn bè, bản xác nhận của từng người được chụp ngay trước khi đổi (`confirmedFriends[id] = friends[id]`). Các hàm `allow`, `disallow` còn ném lỗi nếu người đó đã ở đúng trạng thái cần đổi, hoặc nếu người dùng đang offline; đổi quyền thấy của chính mình cũng ném lỗi.

### Hàng đợi một chỗ

```js
// (rút gọn)
function enqueue(req, data) {
  queue.push({ req, data });
  if (!inFlight) send(queue.shift());
}
function onFinally() {
  inFlight = false;
  if (queue.length > 0) send(queue.shift());
}
```

Mỗi request có ba trình xử lý: thành công, lỗi (cả lỗi máy chủ lẫn lỗi đường truyền dùng chung một hàm), và `finally` gọi `onFinally`. Request được đánh dấu cho phép sống qua chuyển trang mềm, nên đổi trang giữa chừng không làm mất thay đổi.

Thành công thì cập nhật bản xác nhận từ chính dữ liệu đã gửi. Lỗi thì quay về:

```js
// (rút gọn)
function onError() {
  if (visibility !== confirmedVisibility) applyVisibility(confirmedVisibility);
  if (onlinePolicy !== confirmedPolicy) applyPolicy(confirmedPolicy);
  Object.assign(friends, confirmedFriends);
  inform('privacy-changed');
  queue = [];
}
```

Dòng `queue = []` là quyết định quan trọng nhất. Giả sử người dùng ẩn A, rồi cho phép B. Nếu "ẩn A" lỗi, có nên vẫn gửi "cho phép B" không? Về kỹ thuật thì được, hai thay đổi độc lập. Nhưng giao diện vừa quay về trạng thái trước "ẩn A", tức cũng trước "cho phép B". Gửi tiếp "cho phép B" thì máy chủ và giao diện lệch nhau. Facebook chọn bỏ hết: người dùng thấy mọi thứ quay về, và bấm lại nếu muốn.

### Kênh realtime và tiếng vọng

Mỗi request được gắn `window_id`, lấy từ id phiên của tab (`PresenceUtil.getSessionID()`). Máy chủ phát sự kiện `privacy_changed` tới mọi kết nối của người dùng, kèm `window_id` đó:

```js
// (rút gọn)
function onChannel(msg) {
  if (msg.viewer_id != CurrentUser.getID()) throw new Error('Viewer got from the channel is not the real viewer');
  if (msg.window_id === PresenceUtil.getSessionID()) return;
  if (msg.event == 'access_control_entry')
    msg.data.target_ids.forEach((id) => { setFriend(id, msg.data.setting); confirmedFriends[id] = msg.data.setting; });
  else if (msg.event == 'visibility_update') { applyVisibility(...); confirmedVisibility = ...; }
  else if (msg.event == 'online_policy_update') { applyPolicy(...); confirmedPolicy = ...; }
}
```

Sự kiện từ tab khác cập nhật **cả hai** bản, vì nó là sự thật từ máy chủ. Sự kiện của chính tab bị bỏ, vì nếu áp lại có thể ghi đè một thay đổi mới hơn mà tab này vừa làm và còn đang trong hàng đợi. Kiểm tra `viewer_id` là phòng hờ sự kiện của tài khoản khác lọt vào (ví dụ đổi tài khoản mà kênh cũ chưa đóng).

## Bên trong: bản xác nhận bị chụp sớm

Đọc kỹ thứ tự trong `setVisibility`: `confirmedVisibility = visibility` chạy **trước** khi gửi, và `visibility` lúc đó là bản hiển thị, có thể chưa được xác nhận.

Kịch bản: máy chủ đang giữ "online". Người dùng bấm tắt, rồi bấm bật lại thật nhanh, trong lúc request đầu còn chạy.

1. Bấm tắt: `confirmed = online` (đúng), `shown = offline`, gửi request 1.
2. Bấm bật: `confirmed = offline` (sai, máy chủ chưa xác nhận offline), `shown = online`, request 2 vào hàng.
3. Request 1 lỗi: `shown = confirmed = offline`, hàng đợi bị xoá.

Kết quả: giao diện hiển thị offline, máy chủ vẫn giữ online, và người dùng thì vừa bấm bật. Tôi không biết trường hợp này có xảy ra đủ nhiều để Facebook bận tâm không; công tắc online ít khi bị bấm hai lần trong vài trăm mili giây. Nhưng với cài đặt người dùng hay bấm liên tục (một danh sách checkbox), nó dễ xảy ra hơn.

Cách sửa: chỉ đổi bản xác nhận ở hai chỗ, phản hồi thành công và sự kiện realtime. Bản viết lại làm vậy: `set()` không đụng tới `confirmed`.

## Viết lại

::: spoiler `src/lib/confirmedSettings.ts`: store hai bản, hàng đợi một chỗ, quay về khi lỗi, bỏ tiếng vọng

```ts
/**
 * Viết lại ý tưởng của `PresencePrivacy` (facebook.com, cài đặt "ai thấy tôi đang online"):
 * - giữ HAI bản: bản hiển thị (đổi ngay khi người dùng bấm) và bản máy chủ đã xác nhận;
 * - request gửi lần lượt từng cái một;
 * - request lỗi: mọi thứ quay về bản đã xác nhận và các thay đổi còn xếp hàng bị bỏ;
 * - thay đổi đến từ kênh realtime mà do chính cửa sổ này gửi thì bỏ qua (đã áp rồi).
 * Khác bản gốc: bản xác nhận chỉ đổi khi máy chủ trả lời thành công (bản gốc chụp giá trị
 * hiển thị trước đó làm "bản xác nhận", nên hai thay đổi liên tiếp cùng khoá có thể quay về một giá trị chưa từng được xác nhận).
 */

export type Patch<T> = Partial<T>;

export interface RemoteChange<T> {
  windowId: string;
  patch: Patch<T>;
}

export interface ConfirmedStore<T extends object> {
  get(): T;
  getConfirmed(): T;
  set(patch: Patch<T>): void;
  applyRemote(change: RemoteChange<T>): void;
  pending(): number;
  subscribe(fn: (state: T, reason: 'local' | 'confirmed' | 'rollback' | 'remote') => void): () => void;
}

export interface ConfirmedOptions<T extends object> {
  initial: T;
  windowId: string;
  send(patch: Patch<T>, windowId: string): Promise<void>;
  validate?(patch: Patch<T>): void;
  onError?(err: unknown, patch: Patch<T>): void;
}

export function createConfirmedStore<T extends object>(opts: ConfirmedOptions<T>): ConfirmedStore<T> {
  let shown: T = { ...opts.initial };
  let confirmed: T = { ...opts.initial };
  const queue: Patch<T>[] = [];
  let inFlight = false;
  const subs = new Set<(s: T, r: 'local' | 'confirmed' | 'rollback' | 'remote') => void>();
  const emit = (r: 'local' | 'confirmed' | 'rollback' | 'remote') => subs.forEach((f) => f(shown, r));

  function pump() {
    if (inFlight || queue.length === 0) return;
    const patch = queue.shift()!;
    inFlight = true;
    opts.send(patch, opts.windowId).then(
      () => {
        confirmed = { ...confirmed, ...patch };
        emit('confirmed');
      },
      (err) => {
        shown = { ...confirmed };
        queue.length = 0; // các thay đổi sau được xây trên thay đổi vừa lỗi
        opts.onError?.(err, patch);
        emit('rollback');
      },
    ).finally(() => {
      inFlight = false;
      pump();
    });
  }

  return {
    get: () => shown,
    getConfirmed: () => confirmed,
    set(patch) {
      opts.validate?.(patch);
      shown = { ...shown, ...patch };
      queue.push(patch);
      emit('local');
      pump();
    },
    applyRemote(change) {
      if (change.windowId === opts.windowId) return;
      shown = { ...shown, ...change.patch };
      confirmed = { ...confirmed, ...change.patch };
      emit('remote');
    },
    pending: () => queue.length + (inFlight ? 1 : 0),
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

// --- Danh sách cho phép / chặn, theo cách PresencePrivacy dùng ---

export const ALLOWED = 1;
export const UNLISTED = 0;
export const BLOCKED = -1;
export type ListState = typeof ALLOWED | typeof UNLISTED | typeof BLOCKED;

/** `allowlist`: chỉ người trong danh sách cho phép thấy. `blocklist`: mọi người trừ danh sách chặn. */
export type OnlinePolicy = 'allowlist' | 'blocklist';

export function allows(policy: OnlinePolicy, online: boolean, state: ListState | undefined): boolean {
  if (!online) return false;
  return policy === 'allowlist' ? state === ALLOWED : state !== BLOCKED;
}

/** Giá trị cần ghi để cho phép một người: vào danh sách cho phép, hoặc ra khỏi danh sách chặn. */
export function allowValue(policy: OnlinePolicy): ListState {
  return policy === 'allowlist' ? ALLOWED : UNLISTED;
}

/** Giá trị cần ghi để không cho phép: vào danh sách chặn, hoặc ra khỏi danh sách cho phép. */
export function disallowValue(policy: OnlinePolicy): ListState {
  return policy === 'blocklist' ? BLOCKED : UNLISTED;
}
```

:::

## Đi qua code

- `createConfirmedStore({ initial, windowId, send })` dùng chung cho mọi loại cài đặt: `T` là một object, mỗi thay đổi là một `Partial<T>`.
- `set(patch)` chạy `validate` (nơi đặt các lỗi kiểu "đang offline thì không đổi danh sách"), gộp vào `shown`, đẩy vào hàng, phát `'local'`, rồi `pump()`.
- `pump()` không làm gì nếu đang có request chạy hoặc hàng trống. Khi `send` xong, `finally` hạ cờ và gọi lại `pump()`, giống `onFinally` của bản gốc.
- Thành công: `confirmed = { ...confirmed, ...patch }`. Đây là chỗ khác bản gốc.
- Lỗi: `shown = { ...confirmed }`, xoá hàng, gọi `onError`, phát `'rollback'`. Vì `confirmed` chỉ chứa giá trị đã được xác nhận, quay về luôn đúng.
- `applyRemote({ windowId, patch })` bỏ qua tiếng vọng và áp vào cả hai bản.
- `allows`, `allowValue`, `disallowValue` tách logic danh sách khỏi store. "Cho phép" dưới chế độ danh sách cho phép là ghi `1`, dưới chế độ danh sách chặn là ghi `0` (rút khỏi danh sách chặn); "không cho phép" là ngược lại.

## Tại sao không làm cách khác?

**Gửi song song, mỗi thay đổi một request.** Nhanh hơn, nhưng máy chủ có thể nhận theo thứ tự khác. "Tắt" rồi "bật" tới máy chủ thành "bật" rồi "tắt" là kết quả ngược với ý người dùng. Hàng đợi một chỗ loại bỏ hoàn toàn trường hợp này.

**Gộp các thay đổi đang chờ thành một request.** Tốt khi người dùng bấm rất nhiều (bài [#31](/blogs/facebook-ordered-send-queue) gộp tin nhắn theo cách gần giống). Nhưng nó làm phần quay về khi lỗi phức tạp hơn, và với cài đặt hiếm khi bấm thì không đáng.

**Chỉ một bản, tải lại từ máy chủ khi lỗi.** Đơn giản, nhưng thêm một request đúng lúc mạng đang có vấn đề, và giao diện ở trạng thái sai trong lúc chờ.

**Hoàn tác từng thay đổi (lưu giá trị cũ của từng patch).** Đây là cách của các store lạc quan tổng quát như Relay (bài [#88](/blogs/facebook-relay-optimistic-store)): mỗi cập nhật lạc quan là một lớp có thể gỡ riêng. Đúng hơn khi các thay đổi thật sự độc lập, nhưng nặng hơn nhiều so với một store cài đặt vài trường.

**So khớp tiếng vọng bằng giá trị thay vì id cửa sổ.** "Nếu giá trị từ kênh bằng giá trị đang hiển thị thì bỏ qua" có vẻ đủ, nhưng sai khi tab này đã đổi tiếp: giá trị từ kênh là giá trị cũ của chính tab, và áp nó sẽ lùi giao diện.

## Edge case và cạm bẫy

- **Tiếng vọng tới trước phản hồi HTTP.** Kênh realtime có thể nhanh hơn phản hồi của request. Vì tiếng vọng bị bỏ qua, bản xác nhận chỉ đổi khi phản hồi HTTP về. Không sai, chỉ trễ một chút.
- **Thay đổi từ tab khác khi tab này còn hàng đợi.** `applyRemote` ghi đè cả `shown`, nên thay đổi đang chờ của tab này tạm thời bị che. Khi request của tab này thành công, `confirmed` được gộp patch, nhưng `shown` không được áp lại. Nếu điều này quan trọng, áp lại hàng đợi lên `shown` sau `applyRemote`.
- **Hàng đợi bị xoá mà người dùng không biết.** Nên báo lỗi rõ ("Không lưu được, đã hoàn tác") thay vì chỉ để giao diện nhảy về.
- **`windowId` phải duy nhất cho mỗi tab.** Lưu trong `sessionStorage` thì tab mở bằng "nhân bản tab" sẽ chép cả giá trị. Tạo mới mỗi lần tải trang là an toàn hơn.
- **Đổi tài khoản.** Bản gốc ném lỗi khi `viewer_id` không khớp. Bản viết lại để phía gọi kiểm tra trước khi gọi `applyRemote`.

## Dùng trong dự án

```ts
import { allows, allowValue, createConfirmedStore, disallowValue, type ListState, type OnlinePolicy } from './confirmedSettings';

type Privacy = { online: boolean; policy: OnlinePolicy; friends: Record<string, ListState> };

const windowId = crypto.randomUUID();
export const privacy = createConfirmedStore<Privacy>({
  initial: await fetch('/api/privacy').then((r) => r.json()),
  windowId,
  send: (patch, windowId) =>
    fetch('/api/privacy', { method: 'PATCH', body: JSON.stringify({ patch, windowId }) }).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
    }),
  validate(patch) {
    if (patch.friends && !privacy.get().online) throw new Error('Đang offline, không đổi danh sách được');
  },
  onError: () => toast('Không lưu được cài đặt, đã hoàn tác'),
});

export function setFriend(id: string, visible: boolean) {
  const { policy, friends } = privacy.get();
  privacy.set({ friends: { ...friends, [id]: visible ? allowValue(policy) : disallowValue(policy) } });
}

socket.on('privacy_changed', (msg) => privacy.applyRemote({ windowId: msg.windowId, patch: msg.patch }));

export const canSee = (id: string) => {
  const s = privacy.get();
  return allows(s.policy, s.online, s.friends[id]);
};
```

Lưu ý `friends` được gửi cả bảng mỗi lần. Với danh sách lớn, gửi patch theo từng id và gộp phía máy chủ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { allows, BLOCKED, createConfirmedStore } from './confirmedSettings';

function deferredSend() {
  const calls: { patch: object; resolve(): void; reject(e: unknown): void }[] = [];
  const send = (patch: object) => new Promise<void>((resolve, reject) => calls.push({ patch, resolve, reject }));
  return { calls, send };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('confirmedSettings', () => {
  it('gửi từng request một, theo thứ tự', async () => {
    const { calls, send } = deferredSend();
    const s = createConfirmedStore({ initial: { a: 0 }, windowId: 'w1', send });
    s.set({ a: 1 });
    s.set({ a: 2 });
    expect(s.get().a).toBe(2);
    expect(calls).toHaveLength(1);
    calls[0].resolve();
    await tick();
    expect(s.getConfirmed().a).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it('lỗi thì quay về bản xác nhận và bỏ hàng đợi', async () => {
    const { calls, send } = deferredSend();
    const s = createConfirmedStore({ initial: { online: true }, windowId: 'w1', send });
    s.set({ online: false });
    s.set({ online: true });
    calls[0].reject(new Error('500'));
    await tick();
    expect(s.get().online).toBe(true);
    expect(s.pending()).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it('bỏ tiếng vọng của chính cửa sổ', () => {
    const s = createConfirmedStore({ initial: { a: 0 }, windowId: 'w1', send: async () => {} });
    s.applyRemote({ windowId: 'w1', patch: { a: 9 } });
    expect(s.get().a).toBe(0);
    s.applyRemote({ windowId: 'w2', patch: { a: 9 } });
    expect(s.getConfirmed().a).toBe(9);
  });

  it('quyền thấy theo chính sách', () => {
    expect(allows('blocklist', true, undefined)).toBe(true);
    expect(allows('blocklist', true, BLOCKED)).toBe(false);
    expect(allows('allowlist', true, undefined)).toBe(false);
    expect(allows('allowlist', false, 1)).toBe(false);
  });
});
```

:::

Test thứ hai là kịch bản "bấm tắt rồi bật nhanh, cái đầu lỗi". Với cách chụp của bản gốc, kết quả sẽ là `online: false`.

## So với thư viện và chuẩn web

- **TanStack Query `useMutation`** với `onMutate` / `onError` / `onSettled`: cùng ý tưởng lưu giá trị cũ và quay về khi lỗi, nhưng mặc định các mutation chạy song song. `scope` trong TanStack Query v5 cho phép xếp hàng mutation cùng phạm vi.
- **React 19 `useOptimistic`**: giữ một bản lạc quan trong lúc action chạy, tự quay về khi action kết thúc. Không có hàng đợi và không có khái niệm tiếng vọng.
- **Broadcast Channel API**: cách đồng bộ giữa các tab cùng trình duyệt không qua máy chủ; vẫn cần id cửa sổ để bỏ tin của chính mình nếu dùng cùng kênh cho gửi và nhận.
- Trong series: [#88 Store lạc quan của Relay](/blogs/facebook-relay-optimistic-store), [#163 Bài đăng lạc quan](/blogs/facebook-optimistic-post-preview), [#31 Hàng gửi giữ thứ tự](/blogs/facebook-ordered-send-queue), [#136 Sự kiện giữa các tab](/blogs/facebook-cross-tab-events), [#42 Trạng thái online theo khoảng](/blogs/facebook-threadlist-ranged-presence).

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
- **#178 Cài đặt hai bản: hiển thị và đã xác nhận** (bài này)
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




