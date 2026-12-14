---
title: 'Học từ Facebook #237: Tin nhắn mới có đáng làm phiền không? Chuỗi cổng chặn thông báo, #quiet và tối đa 3 lần mỗi cuộc trò chuyện'
description: 'MessengerBrowserAlerts quyết định một tin nhắn tới sẽ thành thông báo máy tính, một tiếng "ting" hay im lặng. Bài này đọc chuỗi cổng theo thứ tự (Không làm phiền, tin của mình, đang xem, thư mục, tắt tiếng nhưng có nhắc tên, người bị chặn), lối tắt #quiet cho nhân viên, giới hạn 3 thông báo mỗi cuộc trò chuyện tự xoá khi focus, và vài chi tiết về tiêu đề, tiếng và cuộc gọi đã nghe.'
date: '2026-12-17T13:10'
series: facebook
seriesOrder: 237
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-message-notification-gate.png
tags: ['facebook', 'messenger', 'notification', 'javascript', 'ux']
---

Gửi thông báo thì dễ: `new Notification(title, { body })`. Khó là biết khi nào **không** gửi. Người dùng đang đọc đúng cuộc trò chuyện đó, nhóm đã bị tắt tiếng, tin của chính họ gửi từ điện thoại, mười tin liên tiếp trong một nhóm sôi nổi: mỗi trường hợp mà ứng dụng vẫn kêu là một lý do để người dùng tắt hẳn thông báo.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), module `MessengerBrowserAlerts` (bundle `262.js`) là chỗ Messenger bản web trả lời câu hỏi đó cho mỗi tin nhắn tới. Nó là một chuỗi cổng: tin đi qua từng điều kiện theo thứ tự, gặp cổng nào chặn thì dừng. Qua hết mới chọn giữa thông báo máy tính và tiếng chuông, rồi còn một giới hạn số lần nữa.

> [!TIP]
> **Tóm tắt**
> - Cổng theo thứ tự: Không làm phiền (của hệ thống hoặc trạng thái công việc) → tin của chính mình → tin đã đọc → đang mở đúng cuộc trò chuyện và tab đang hiện → thư mục khác Hộp thư/Lưu trữ.
> - Ở bản công việc, tin của nhân viên chứa `@silent`, `#quiet`, `#silence`… không báo (regex `/(@|#)(silent|quiet|silence)([^\w]|$)+/i`).
> - Cuộc trò chuyện đã tắt tiếng chỉ qua khi chưa tắt nhắc tên và tin có nhắc tới mình (`profile_ranges` chứa id người xem). Nhóm có người mình đã chặn thì im lặng.
> - Qua hết: tab ẩn và đã bật thông báo máy tính → thông báo; không thì → tiếng chuông, trừ tin "rời nhóm". Log cuộc gọi đã nghe máy không phát tiếng.
> - Tối đa 3 thông báo máy tính mỗi cuộc trò chuyện. Bộ đếm xoá khi cửa sổ có focus lại, và cứ 10 phút một lần trong lúc mất focus.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/notification-gate" title="Demo chuỗi cổng chặn thông báo tin nhắn" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/notification-gate" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/notificationGate.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/notificationGate.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Các công tắc ở trên là ngữ cảnh: Không làm phiền, tab có đang hiện, nhóm có bị tắt tiếng… Bấm các nút loại tin bên dưới, log ghi kết quả và cổng đã chặn. Bấm "Tin thường" bốn lần vào cùng một nhóm khi tab ẩn: lần thứ tư bị bỏ vì đã đủ 3. Bấm "Có focus" để xoá bộ đếm. Bật "Nhóm đã tắt tiếng" rồi so "Tin thường" với "Nhắc tên tôi".

## Facebook làm thế nào?

Hàm xử lý tin tới bắt đầu bằng một khối `if` lớn gom các cổng rẻ nhất, không cần gọi gì thêm:

```js
// MessengerBrowserAlerts.handleMessageReceived (rút gọn, đổi tên biến)
const dnd = WorkplaceChatHelper.getIsSystemDoNotDisturbOn() ||
  (availabilityStore && availabilityStore.getIsDoNotDisturb(viewer));
if (dnd || msg.author === viewer || !msg.is_unread ||
    (msg.thread_id === URIStore.getState().activeThreadID && UserActivity.isOnTab()) ||
    (msg.folder != INBOX && msg.folder != ARCHIVED)) return;

if (CurrentUser.isWorkUser() && CurrentUser.isEmployee() && !gk &&
    msg.body && msg.body.match(/(@|#)(silent|quiet|silence)([^\w]|$)+/i)) return;
```

Các cổng sau cần dữ liệu bất đồng bộ (thông tin cuộc trò chuyện, danh sách chặn), nên nằm trong callback:

```js
// tiếp theo (rút gọn)
MessengerState.getThreadMeta(viewer, msg.thread_id, (thread) => {
  if (ThreadInfo.isMuted(thread)) {
    if (ThreadInfo.areMentionsMuted(thread)) return;
    if (!msg.profile_ranges?.some((r) => r.id === viewer)) return;
  }
  MessengerState.compute(me, ({ blocked_ids }) => {
    if (IgnoredBlocked.isPresentInGroupThread(me, blocked_ids, thread)) return;
    settings.desktopNotifsEnabled && !UserActivity.isOnTab()
      ? this._attemptDesktopNotification(thread, msg)
      : msg.log_message_type !== 'log:unsubscribe' && playSound(msg);
    // ... đếm chưa xem, nháy tiêu đề tab nếu tab đang ẩn
  });
});
```

Giới hạn số lần nằm ở hàm dựng thông báo, ngay đầu:

```js
// (rút gọn)
const count = shownPerThread.get(thread.thread_id) || 0;
if (count >= 3) return;
shownPerThread.set(thread.thread_id, count + 1);

Event.listen(window, 'focus', () => { shownPerThread = new Map(); clearInterval(timer); });
Event.listen(window, 'blur', () => { timer = setIntervalAcrossTransitions(reset, 600000); });
```

## Bên trong: thứ tự cổng và vì sao mỗi cổng ở đó

Thứ tự trong khối `if` đầu không ngẫu nhiên: các điều kiện đều đọc được ngay từ bộ nhớ, rẻ, và loại được phần lớn tin. "Tin của chính mình" chặn trường hợp người dùng gửi từ điện thoại và bản web nhận lại qua kênh realtime. "Tin đã đọc" chặn tin mà thiết bị khác đã đánh dấu đọc trước khi tới đây. "Đang mở đúng cuộc trò chuyện" cần *cả hai* điều kiện: mở cuộc trò chuyện nhưng tab đang ẩn thì vẫn báo, vì người dùng không nhìn thấy nó.

Cổng tắt tiếng có một ngoại lệ dễ bỏ sót: nhóm bị tắt tiếng nhưng ai đó nhắc tên mình thì vẫn báo, trừ khi người dùng tắt cả nhắc tên. Nhắc tên được nhận ra qua `profile_ranges`, danh sách các đoạn trong tin trỏ tới một người (tôi đoán đây là cấu trúc ô soạn tin tạo ra khi chọn người từ danh sách gợi ý).

Khi đã qua mọi cổng, có hai đầu ra. Thông báo máy tính chỉ dùng khi tab ẩn, vì khi tab đang hiện người dùng đã thấy tin trong danh sách; lúc đó một tiếng chuông là đủ. Tiếng chuông có hai ngoại lệ: tin hệ thống "X đã rời nhóm" không kêu, và log cuộc gọi thoại/video đã nghe máy không kêu (người dùng vừa nói chuyện xong, không cần nhắc).

Thông báo máy tính có vài chi tiết đáng chép:

- `tag` là id tin nhắn, nên cùng một tin tới hai lần (ví dụ qua hai kênh) chỉ hiện một thông báo.
- `silent` bằng phủ định của cài đặt âm thanh, và tiếng chuông riêng chỉ phát nếu hệ thống không có tiếng mặc định cho thông báo, để không kêu hai lần.
- Tiêu đề: cuộc trò chuyện hai người dùng biệt danh hoặc tên đầy đủ; nhóm thì "Lan đến Nhóm Đà Lạt", nhóm chưa đặt tên thì "Lan đến nhóm của bạn". Nội dung trống (gửi ảnh, sticker) thì thay bằng mô tả tệp đính kèm.
- Bấm vào thông báo: `window.focus()` rồi mở đúng cuộc trò chuyện.

## Viết lại

::: spoiler `src/lib/notificationGate.ts`: quyết định cảnh báo, giới hạn theo cuộc trò chuyện, tiêu đề
```ts /**
 * Quyết định một tin nhắn mới có đáng làm phiền người dùng không, và làm phiền bằng gì.
 *
 * `decideAlert(message, ctx)` đi qua một chuỗi cổng theo đúng thứ tự, gặp cổng nào chặn thì
 * trả `{ kind: 'none', reason }` để biết vì sao im lặng:
 * 1. đang Không làm phiền;
 * 2. tin của chính mình;
 * 3. tin đã đọc;
 * 4. đang mở đúng cuộc trò chuyện đó và tab đang hiện;
 * 5. tin nằm ngoài Hộp thư và Lưu trữ (tin chờ, spam);
 * 6. (tuỳ chọn) nội dung có `@silent`, `#quiet`...: người gửi tự xin im lặng;
 * 7. cuộc trò chuyện đã tắt tiếng: chỉ qua khi chưa tắt nhắc tên và tin có nhắc tới mình;
 * 8. nhóm có người mình đã chặn.
 * Qua hết thì: tab đang ẩn và đã bật thông báo máy tính → `desktop`; không thì → `sound`, trừ tin
 * "rời nhóm" (không kêu) và log cuộc gọi đã nghe máy (không kêu).
 *
 * `ThreadAlertCap` giới hạn 3 thông báo máy tính cho mỗi cuộc trò chuyện. Bộ đếm về 0 khi cửa sổ
 * được focus lại, và cứ 10 phút một lần trong lúc cửa sổ mất focus.
 * `notificationTitle` dựng tiêu đề: biệt danh nếu có, nhóm thì "X đến <tên nhóm>".
 *
 * Ý tưởng từ MessengerBrowserAlerts của Facebook. Đây là bản viết lại, đã bỏ phần lấy ảnh, favicon
 * và nháy tiêu đề tab.
 */

export interface IncomingMessage {
  threadId: string;
  authorId: string;
  isUnread: boolean;
  folder: 'inbox' | 'archived' | 'pending' | 'spam' | 'other';
  body?: string;
  /** id những người được nhắc tên trong tin. */
  mentionIds?: string[];
  logType?: 'unsubscribe' | 'phone-call' | 'video-call' | 'other';
  callAnswered?: boolean;
}

export interface ThreadMeta {
  muted: boolean;
  mentionsMuted: boolean;
  /** Nhóm có thành viên mà mình đã chặn. */
  hasBlockedParticipant: boolean;
}

export interface AlertContext {
  viewerId: string;
  doNotDisturb: boolean;
  activeThreadId: string | null;
  tabVisible: boolean;
  desktopNotifsEnabled: boolean;
  soundEnabled: boolean;
  /** Bản gốc chỉ bật cho nhân viên dùng bản công việc. */
  honorQuietTags: boolean;
  thread: ThreadMeta;
}

export type AlertDecision =
  | { kind: 'none'; reason: string }
  | { kind: 'desktop'; playSound: boolean }
  | { kind: 'sound' };

export const QUIET_TAG = /(@|#)(silent|quiet|silence)([^\w]|$)+/i;

export function decideAlert(msg: IncomingMessage, ctx: AlertContext): AlertDecision {
  if (ctx.doNotDisturb) return { kind: 'none', reason: 'đang Không làm phiền' };
  if (msg.authorId === ctx.viewerId) return { kind: 'none', reason: 'tin của chính mình' };
  if (!msg.isUnread) return { kind: 'none', reason: 'tin đã đọc' };
  if (msg.threadId === ctx.activeThreadId && ctx.tabVisible) {
    return { kind: 'none', reason: 'đang xem đúng cuộc trò chuyện này' };
  }
  if (msg.folder !== 'inbox' && msg.folder !== 'archived') {
    return { kind: 'none', reason: `tin nằm trong thư mục ${msg.folder}` };
  }
  if (ctx.honorQuietTags && msg.body && QUIET_TAG.test(msg.body)) {
    return { kind: 'none', reason: 'người gửi đánh dấu im lặng' };
  }
  if (ctx.thread.muted) {
    if (ctx.thread.mentionsMuted) return { kind: 'none', reason: 'đã tắt tiếng cả nhắc tên' };
    if (!msg.mentionIds?.includes(ctx.viewerId)) {
      return { kind: 'none', reason: 'đã tắt tiếng và tin không nhắc tới mình' };
    }
  }
  if (ctx.thread.hasBlockedParticipant) return { kind: 'none', reason: 'nhóm có người đã chặn' };

  const answeredCall = (msg.logType === 'phone-call' || msg.logType === 'video-call') && !!msg.callAnswered;
  const soundAllowed = ctx.soundEnabled && !answeredCall;

  if (ctx.desktopNotifsEnabled && !ctx.tabVisible) return { kind: 'desktop', playSound: soundAllowed };
  if (msg.logType === 'unsubscribe') return { kind: 'none', reason: 'tin rời nhóm không phát tiếng' };
  if (!soundAllowed) return { kind: 'none', reason: ctx.soundEnabled ? 'cuộc gọi đã nghe máy' : 'đã tắt âm thanh' };
  return { kind: 'sound' };
}

export interface CapOptions {
  perThread?: number;
  resetEveryMs?: number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
}

export class ThreadAlertCap {
  private counts = new Map<string, number>();
  private interval: unknown = null;
  private perThread: number;
  private resetEveryMs: number;
  private setIntervalFn: (fn: () => void, ms: number) => unknown;
  private clearIntervalFn: (id: unknown) => void;

  constructor(options: CapOptions = {}) {
    this.perThread = options.perThread ?? 3;
    this.resetEveryMs = options.resetEveryMs ?? 10 * 60_000;
    this.setIntervalFn = options.setInterval ?? ((fn, ms) => setInterval(fn, ms));
    this.clearIntervalFn = options.clearInterval ?? ((id) => clearInterval(id as ReturnType<typeof setInterval>));
  }

  /** Trả true và tăng bộ đếm nếu cuộc trò chuyện còn lượt. */
  take(threadId: string): boolean {
    const n = this.counts.get(threadId) ?? 0;
    if (n >= this.perThread) return false;
    this.counts.set(threadId, n + 1);
    return true;
  }

  count(threadId: string) {
    return this.counts.get(threadId) ?? 0;
  }

  reset() {
    this.counts = new Map();
  }

  /** Cửa sổ có focus: xoá bộ đếm, ngừng hẹn giờ. */
  onFocus() {
    this.reset();
    this.stopInterval();
  }

  /**
   * Cửa sổ mất focus: hẹn xoá bộ đếm định kỳ. Bản gốc ghi đè biến hẹn giờ mỗi lần blur mà không xoá
   * cái cũ; ở đây xoá cái cũ trước.
   */
  onBlur() {
    this.stopInterval();
    this.interval = this.setIntervalFn(() => this.reset(), this.resetEveryMs);
  }

  dispose() {
    this.stopInterval();
  }

  private stopInterval() {
    if (this.interval !== null) this.clearIntervalFn(this.interval);
    this.interval = null;
  }
}

export interface TitleInput {
  senderShortName: string;
  senderFullName: string;
  nickname?: string;
  /** Cuộc trò chuyện hai người. */
  isOneToOne: boolean;
  groupName?: string;
}

export function notificationTitle(t: TitleInput): string {
  const short = t.nickname ?? t.senderShortName;
  if (t.isOneToOne) return t.nickname ?? t.senderFullName;
  return t.groupName ? `${short} đến ${t.groupName}` : `${short} đến nhóm của bạn`;
}
```
:::

## Đi qua code

- `decideAlert` là hàm thuần: nhận tin và ngữ cảnh, trả `none` kèm lý do, `sound`, hoặc `desktop` kèm cờ có phát tiếng không. Bản gốc trộn quyết định với việc gọi API; tách ra thì test được từng cổng và log được vì sao im lặng.
- Các cổng bất đồng bộ (tắt tiếng, người bị chặn) ở đây nhận sẵn qua `ctx.thread`. Trong ứng dụng thật bạn tải chúng trước khi gọi.
- `honorQuietTags` thay cho điều kiện "nhân viên dùng bản công việc và cờ tính năng tắt".
- `ThreadAlertCap` giữ bộ đếm. `onBlur` xoá hẹn giờ cũ trước khi hẹn cái mới; bản gốc ghi đè biến hẹn giờ mỗi lần `blur`, nên nếu `blur` tới hai lần liền (tôi đoán có thể xảy ra khi focus nhảy vào iframe) thì hẹn giờ cũ chạy mãi.
- `notificationTitle` dựng tiêu đề như trên. Phần ảnh đại diện (lấy một lần rồi nhớ trong `Map`), favicon và nháy tiêu đề tab đã bỏ; nháy tiêu đề có ở [#198](/blogs/facebook-title-blink-queue).

## Tại sao không làm cách khác?

- **Để người dùng tự tắt từng nhóm.** Vẫn cần, đó là cổng tắt tiếng. Nhưng không ai tắt tiếng chính mình hay cuộc trò chuyện đang mở; các cổng đó phải tự động.
- **Gộp thông báo ("Lan và 4 người khác") thay cho giới hạn 3.** Đẹp hơn, nhưng cần sửa thông báo đã hiện, mà API Notification không cho sửa nội dung; muốn thay phải đóng rồi mở lại cùng `tag`. Giới hạn cứng đơn giản và đủ dùng.
- **Hẹn xoá bộ đếm bằng thời gian từ thông báo cuối.** Chính xác hơn "10 phút một lần", nhưng cần thêm trạng thái. Bản gốc chọn: có focus là xoá ngay (người dùng đã quay lại), mất focus lâu thì xoá định kỳ để không im lặng mãi.
- **Chặn bằng cờ trong tin thay vì regex `#quiet`.** Regex cho phép người gửi tự xin im lặng ngay trong nội dung, không cần giao diện mới; cái giá là chữ `#quiet` hiện trong tin.

## Edge case và cạm bẫy

- **Đếm trước khi biết có hiện được không.** Bộ đếm tăng trước khi lấy thông tin người gửi; nếu hiện thông báo thất bại, lượt vẫn mất.
- **Giới hạn chỉ cho thông báo máy tính.** Tiếng chuông khi tab đang hiện không bị giới hạn: mười tin liên tiếp là mười tiếng "ting".
- **Regex `#quiet` khớp cả `#quietly`?** Không: phần đuôi `([^\w]|$)+` đòi một ký tự không phải chữ hoặc hết chuỗi ngay sau. Nhưng `#quiet-mode` thì khớp, vì `-` không phải `\w`.
- **`profile_ranges` thiếu.** Bản gốc kiểm `!a.profile_ranges || !a.profile_ranges.some`, nên tin không có cấu trúc nhắc tên không vượt được cổng tắt tiếng; nếu đoán ở trên đúng thì gõ tay "@Hùng" mà không chọn từ gợi ý cũng không tính.
- **Không làm phiền ở bản công việc tải chậm.** Kho trạng thái được tải bất đồng bộ; tin tới trước khi tải xong thì cổng đó coi như tắt.
- **Cuộc gọi.** Thông báo cuộc gọi tới đi đường riêng (`showRTCNotification`), có `closeTime` 8 giây và cũng tôn trọng Không làm phiền, nhưng không qua giới hạn 3 lần.

## Dùng trong dự án

```ts
const cap = new ThreadAlertCap();
window.addEventListener('focus', () => cap.onFocus());
window.addEventListener('blur', () => cap.onBlur());

socket.on('message', async (msg) => {
  const thread = await threads.meta(msg.threadId);
  const d = decideAlert(msg, { ...await alertContext(), thread });
  if (d.kind === 'sound') ding();
  if (d.kind === 'desktop' && cap.take(msg.threadId)) {
    new Notification(notificationTitle(titleInput(msg, thread)), { body: msg.body, tag: msg.id, silent: !d.playSound });
  }
  if (d.kind === 'none') debug('im lặng:', d.reason);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { decideAlert, notificationTitle, ThreadAlertCap, type AlertContext, type IncomingMessage } from './notificationGate';

const ctx = (over: Partial<AlertContext> = {}): AlertContext => ({
  viewerId: 'me',
  doNotDisturb: false,
  activeThreadId: null,
  tabVisible: false,
  desktopNotifsEnabled: true,
  soundEnabled: true,
  honorQuietTags: true,
  thread: { muted: false, mentionsMuted: false, hasBlockedParticipant: false },
  ...over,
});
const msg = (over: Partial<IncomingMessage> = {}): IncomingMessage => ({ threadId: 't', authorId: 'lan', isUnread: true, folder: 'inbox', ...over });

describe('decideAlert', () => {
  it('đang mở cuộc trò chuyện nhưng tab ẩn thì vẫn báo', () => {
    expect(decideAlert(msg(), ctx({ activeThreadId: 't', tabVisible: true })).kind).toBe('none');
    expect(decideAlert(msg(), ctx({ activeThreadId: 't', tabVisible: false })).kind).toBe('desktop');
  });
  it('tắt tiếng chỉ qua khi được nhắc tên', () => {
    const muted = ctx({ thread: { muted: true, mentionsMuted: false, hasBlockedParticipant: false } });
    expect(decideAlert(msg(), muted).kind).toBe('none');
    expect(decideAlert(msg({ mentionIds: ['me'] }), muted).kind).toBe('desktop');
  });
  it('#quiet và tin rời nhóm', () => {
    expect(decideAlert(msg({ body: 'ghi chú #quiet' }), ctx()).kind).toBe('none');
    expect(decideAlert(msg({ body: 'ghi chú #quietly' }), ctx()).kind).toBe('desktop');
    expect(decideAlert(msg({ logType: 'unsubscribe' }), ctx({ tabVisible: true })).kind).toBe('none');
  });
});

describe('ThreadAlertCap', () => {
  it('tối đa 3 mỗi cuộc trò chuyện, focus thì xoá', () => {
    const cap = new ThreadAlertCap({ setInterval: () => 1, clearInterval: () => {} });
    expect([1, 2, 3, 4].map(() => cap.take('t'))).toEqual([true, true, true, false]);
    expect(cap.take('khác')).toBe(true);
    cap.onFocus();
    expect(cap.take('t')).toBe(true);
  });
});

it('tiêu đề nhóm chưa đặt tên', () => {
  expect(notificationTitle({ senderShortName: 'Lan', senderFullName: 'Trần Lan', isOneToOne: false })).toBe('Lan đến nhóm của bạn');
});
```
:::

## So với thư viện và chuẩn web

- **Notification API**: `tag` để thay thông báo cùng loại, `silent`, `requireInteraction`; không có chỗ nào quyết định *có nên* báo hay không.
- **Page Visibility API** (`document.visibilityState`) là cách chuẩn cho điều kiện "tab đang hiện" mà bản gốc lấy qua `UserActivity.isOnTab()`.
- **Slack, Discord** có cùng các khái niệm: tắt tiếng kênh nhưng vẫn báo khi nhắc tên, Không làm phiền theo lịch; Slack còn có `@here`/`@channel` theo chiều ngược lại (ép báo).
- **Push API + Service Worker** cho thông báo khi tab đóng; chuỗi cổng ở đây vẫn áp dụng, chỉ là chạy trong service worker.
- Trong series: [#198 nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue), [#108 nhiều video, chỉ một tiếng](/blogs/facebook-audio-manager-one-sound), [#96 gom tin nhắn thành cụm](/blogs/facebook-message-grouping).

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
- **#237 Cổng quyết định có báo tin nhắn hay không** (bài này)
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




