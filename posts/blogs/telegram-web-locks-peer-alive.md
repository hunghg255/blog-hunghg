---
title: 'Học từ Telegram #34: Biết tab kia đã chết mà không cần ping'
description: 'Mỗi trang giữ một Web Lock suốt đời mình. Worker xin đúng khoá đó, và được trao nghĩa là trang đã đóng hoặc sập. Kèm cái bẫy khi xin quá sớm.'
date: '2027-01-01T08:18'
series: telegram
seriesOrder: 34
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-peer-lock.png
tags: ['telegram', 'web-locks', 'web-worker', 'shared-worker', 'reliability']
---

Một `SharedWorker` phục vụ năm tab. Một tab bị đóng. Worker làm sao biết để dọn phần của tab đó?

`MessagePort` không có sự kiện "đầu kia đã đóng" dùng được ở mọi trình duyệt. `beforeunload` và `pagehide` không chắc chạy khi tab bị sập, hay khi hệ điều hành giết tiến trình. Còn lại là ping: mỗi giây hỏi một lần, 3 giây không trả lời thì coi như chết. Chờ ngắn thì giết nhầm một tab đang bận, chờ dài thì phát hiện muộn.

Blog đã có bài [dùng Web Locks để bầu tab chủ](/blogs/web-leader-tab-notifications). Telegram Web K dùng cùng API đó cho việc khác hẳn: **biến cái chết của một trang thành một sự kiện**.

> [!TIP]
> **Tóm tắt**
> - Mỗi trang giữ một khoá mang tên riêng, suốt đời mình, và nói tên khoá cho worker.
> - Worker **xin đúng khoá đó**. Trình duyệt chỉ trao khi trang kia đã nhả, mà trang chỉ nhả khi nó biến mất.
> - Không ping, không timeout, không báo nhầm khi trang chỉ đang bận.
> - Cái bẫy: xin quá sớm, trước khi trang kia kịp giữ khoá, thì được trao ngay và tưởng nó đã chết.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-peer-lock" title="Demo tg-peer-lock" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-peer-lock" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgPeerLock.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgPeerLock.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Chạy worker** rồi **Giết worker**: cách dùng khoá báo sau vài mili giây, cách ping mất hơn 3 giây. Chạy lại và bấm **Bắt nó bận 5 giây**: nó vẫn sống, nhưng ping kết luận là đã mất. Khoá thì không nhầm.

## Telegram làm thế nào?

### Phía trang: giữ khoá và nói tên

[`superMessagePort.ts, holdLock`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/superMessagePort.ts#L256-L268) tạo một tên ngẫu nhiên, xin khoá với một Promise không bao giờ xong, rồi gửi tên đó cho phía kia:

```ts
const promise = new Promise<void>((resolve) => this.heldLocks.set(port, {resolve, id}))
.then(() => this.heldLocks.delete(port));
navigator.locks.request(id, () => promise);
```

Khoá được giữ tới khi Promise xong. Trang đóng, tải lại hay sập thì trình duyệt tự nhả, vì khoá thuộc về trang chứ không thuộc về code.

### Phía worker: xin chính khoá đó

[`processLockTask`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/superMessagePort.ts#L604-L621) nhận tên và làm một việc rất gọn: `navigator.locks.request(id, onGone)`. Được trao khoá nghĩa là trang kia không còn.

### Cái bẫy, và cách họ vá

Xin khoá là bất đồng bộ. Trang gọi `locks.request` rồi gửi tên ngay, nên có thể worker nhận được tên và xin khoá **trước** khi trình duyệt ghi nhận yêu cầu của trang. Khi đó worker được trao ngay, và kết luận trang đã chết khi nó vừa mới mở.

[`isLockRequested`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/superMessagePort.ts#L624-L639) vá chỗ này: hỏi `navigator.locks.query()` tới khi thấy tên khoá trong danh sách đang giữ hoặc đang chờ, rồi mới xin. Khoảng chờ tăng dần từ 50ms tới 1 giây.

Một comment gần đó còn kể lỗi ngược lại. Trước đây trang đợi được trao khoá rồi mới nói tên. Trang nào bị đóng đúng trong khe đó thì worker không bao giờ biết, và một lời gọi chờ "mọi tab trả lời" treo mãi mãi.

## Bên trong trình duyệt: khoá nằm ở đâu

Web Locks do tiến trình chính của trình duyệt quản lý, chung cho mọi tab, iframe và worker cùng nguồn gốc. Tiến trình của tab chết thì trình duyệt thấy kết nối tới nó đứt, và mọi khoá nó giữ được thu hồi.

```mermaid
sequenceDiagram
  participant A as Trang
  participant B as Trình duyệt
  participant W as Worker
  A->>B: xin khoá "life-7f3", được trao
  A->>W: tên khoá của tôi là "life-7f3"
  W->>B: query(): thấy "life-7f3"
  W->>B: xin "life-7f3", phải xếp hàng
  Note over A: trang bị đóng hoặc sập
  B->>W: trao khoá
  Note over W: trang kia không còn, dọn dẹp
```

## Viết lại

```ts title=src/lib/tgPeerLock.ts
/** Gọi ở bên cần được theo dõi. Trả về tên khoá để gửi cho bên kia, và hàm tự nhả. */
export function holdLifeLock(name = `life-${crypto.randomUUID()}`, locks: Locks = navigator.locks) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // không await: khoá được giữ tới khi `held` xong, hoặc tới khi trang/worker này biến mất
  void locks.request(name, () => held);
  return { name, release };
}
```

```ts title=src/lib/tgPeerLock.ts
/**
 * Gọi ở bên theo dõi. Xong khi bên kia không còn.
 *
 * Bẫy chính: xin khoá TRƯỚC khi bên kia kịp xin thì được trao ngay, và ta tưởng bên kia đã chết.
 * Vì vậy phải thấy tên khoá trong query() rồi mới xin.
 */
export async function waitForPeerGone(name: string, options: WatchOptions = {}): Promise<'gone' | 'never-seen'> {
  const { locks = navigator.locks, appearMs = 5000, signal } = options;
  const deadline = Date.now() + appearMs;
  for (let delay = 20; ; delay = Math.min(delay * 2, 500)) {
    const { held = [], pending = [] } = await locks.query();
    signal?.throwIfAborted();
    if ([...held, ...pending].some((lock) => lock.name === name)) break;
    if (Date.now() >= deadline) return 'never-seen';
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  await locks.request(name, signal ? { signal } : {}, () => {});
  return 'gone';
}
```

::: spoiler Xem toàn bộ src/lib/tgPeerLock.ts

```ts title=src/lib/tgPeerLock.ts
/**
 * Biết bên kia đã chết mà không cần ping, theo ý tưởng khoá sự sống trong Telegram Web K
 * (lib/superMessagePort.ts). Viết lại từ đầu.
 *
 * Bên A giữ một Web Lock suốt đời mình và nói tên khoá cho bên B. Bên B xin đúng khoá đó: trình duyệt chỉ trao
 * khi A đã nhả, tức là A đã đóng, tải lại, bị sập hoặc bị terminate().
 */
type Locks = Pick<LockManager, 'request' | 'query'>;

/** Gọi ở bên cần được theo dõi. Trả về tên khoá để gửi cho bên kia, và hàm tự nhả. */
export function holdLifeLock(name = `life-${crypto.randomUUID()}`, locks: Locks = navigator.locks) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // không await: khoá được giữ tới khi `held` xong, hoặc tới khi trang/worker này biến mất
  void locks.request(name, () => held);
  return { name, release };
}

export interface WatchOptions {
  locks?: Locks;
  /** chờ tối đa chừng này để thấy khoá xuất hiện */
  appearMs?: number;
  signal?: AbortSignal;
}

/**
 * Gọi ở bên theo dõi. Xong khi bên kia không còn.
 *
 * Bẫy chính: xin khoá TRƯỚC khi bên kia kịp xin thì được trao ngay, và ta tưởng bên kia đã chết.
 * Vì vậy phải thấy tên khoá trong query() rồi mới xin.
 */
export async function waitForPeerGone(name: string, options: WatchOptions = {}): Promise<'gone' | 'never-seen'> {
  const { locks = navigator.locks, appearMs = 5000, signal } = options;
  const deadline = Date.now() + appearMs;
  for (let delay = 20; ; delay = Math.min(delay * 2, 500)) {
    const { held = [], pending = [] } = await locks.query();
    signal?.throwIfAborted();
    if ([...held, ...pending].some((lock) => lock.name === name)) break;
    if (Date.now() >= deadline) return 'never-seen';
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  await locks.request(name, signal ? { signal } : {}, () => {});
  return 'gone';
}
```

:::

## Đi qua code

- **Ba kết quả, không phải hai.** `never-seen` khác `gone`: chưa từng thấy khoá thì có thể trình duyệt chặn, hoặc tên bị sai. Gộp chung là tự tạo lỗi khó tìm.
- **Xem cả `held` lẫn `pending`.** Yêu cầu đang xếp hàng cũng chứng minh bên kia đã bắt đầu.
- **`signal`** cho phép thôi theo dõi. Không có nó, lời xin nằm trong hàng đợi của trình duyệt tới khi worker kết thúc.

**Khác bản gốc:** tách khỏi lớp nhắn tin, và phân biệt "chưa từng thấy" với "đã mất". Bản gốc coi hết hạn chờ là đã mất.

## Edge case và cạm bẫy

- **bfcache.** Trang đang giữ khoá thường không được trình duyệt đưa vào bộ nhớ đệm lùi trang. Người dùng bấm Back sẽ tải lại từ đầu, chậm hơn một chút.
- **Chỉ có trên HTTPS** và chỉ trong cùng nguồn gốc. Iframe khác tên miền thì không theo dõi được.
- **Nhả khoá khác với chết.** Nếu code gọi `release()` ở đâu đó thì bên kia nhận tín hiệu y hệt. Chỉ nhả khi thật sự muốn nói "tôi đi đây".
- **Trang bị đóng băng** (tab nền trên mobile) vẫn giữ khoá. Nó còn sống, chỉ là không trả lời. Nếu cần câu trả lời thì vẫn phải có timeout.

## Dùng trong dự án

- **WebSocket trong `SharedWorker`:** biết tab cuối cùng đã đóng để ngắt kết nối, biết tab nào mất để huỷ đăng ký của nó.
- **Chỉnh sửa chung một bản nháp ở hai tab:** tab đang sửa giữ khoá. Nó sập thì tab kia được mở khoá soạn thảo ngay.
- **Worker tính nặng:** trang chính biết worker sập vì hết bộ nhớ, trong khi `worker.onerror` có thể im lặng.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgPeerLock.test.ts
import { describe, expect, it } from 'vitest';
import { holdLifeLock, waitForPeerGone } from './tgPeerLock';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Node 24 có sẵn navigator.locks; bản cũ hơn cần một bản giả
describe('peer lock', () => {
  it('bên kia còn sống thì chờ, nhả khoá thì biết ngay', async () => {
    const life = holdLifeLock();
    let result = '';
    const watching = waitForPeerGone(life.name).then((value) => (result = value));
    await pause(60);
    expect(result).toBe('');
    life.release();
    await watching;
    expect(result).toBe('gone');
  });

  it('chưa từng thấy khoá thì nói là chưa thấy, không nói là đã chết', async () => {
    expect(await waitForPeerGone('khong-co-ai', { appearMs: 50 })).toBe('never-seen');
  });

  it('xin trước khi bên kia giữ khoá: vẫn không báo nhầm', async () => {
    let result = '';
    const watching = waitForPeerGone('toi-muon').then((value) => (result = value));
    await pause(50);
    const life = holdLifeLock('toi-muon');
    await pause(150);
    expect(result).toBe('');
    life.release();
    await watching;
    expect(result).toBe('gone');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Sự kiện `close` của `MessagePort`** đã có trong đặc tả HTML và một số trình duyệt. Nó làm đúng việc này mà không cần mẹo, nhưng phải kiểm tra độ phủ trước khi dựa vào.
- **`clients.matchAll()`** trong service worker liệt kê các tab đang mở. Phải hỏi lại định kỳ, không có sự kiện báo khi tab biến mất.
- **`FinalizationRegistry`** báo khi object bị dọn rác, nhưng thời điểm không được đảm bảo, nên đừng dùng cho việc này.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- **#34 Web Locks báo tab kia đã đóng hoặc sập** (bài này)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
