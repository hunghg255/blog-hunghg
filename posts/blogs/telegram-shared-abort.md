---
title: 'Học từ Telegram #51: Huỷ việc chung khi người cuối cùng rút lui'
description: 'Ba chỗ cùng chờ một lượt tải. Một chỗ bấm huỷ thì hai chỗ kia không được hỏng theo, nhưng cả ba cùng bỏ thì phải dừng thật. Telegram Web K làm việc này trong 109 dòng.'
date: '2027-01-01T08:52'
series: telegram
seriesOrder: 51
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-shared-abort.png
tags: ['telegram', 'abortcontroller', 'promise', 'concurrency', 'patterns']
---

Gộp nhiều request giống nhau thành một là chuyện quen. Cái khó nằm ở nút huỷ. Ba component cùng chờ một video. Một cái biến mất khỏi màn hình và gọi `abort()`. Nếu signal của nó đã được đưa vào `fetch` chung, hai cái kia nhận lỗi vô cớ. Nếu không đưa signal nào vào cả thì video 200MB vẫn tải dù chẳng còn ai xem.

Telegram Web K mới thêm một file nhỏ giải quyết trọn việc này, dùng cho nhận dạng giọng nói và tải mô hình. Ý tưởng: **đếm người chờ**, và việc chung có một signal riêng mà không ai bên ngoài cầm.

> [!TIP]
> **Tóm tắt**
> - Việc chung có `AbortController` của riêng nó. Signal của từng người chờ **không bao giờ** đưa vào `run`.
> - Một người rút: người đó nhận lỗi huỷ ngay, việc chung chạy tiếp.
> - Người cuối cùng rút: huỷ thật, và quên việc này để người tới sau bắt đầu việc mới.
> - Ai chờ mà không đưa signal thì coi như chờ tới cùng.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-shared-abort" title="Demo tg-shared-abort" loading="lazy" style="height: 580px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-shared-abort" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgSharedOperation.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgSharedOperation.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Cần video** ở cả ba chỗ: "lượt tải thật" vẫn là 1. Cho một chỗ rút lui, thanh tiến độ chạy tiếp. Cho cả ba rút: "lượt bị huỷ thật" tăng lên 1. Bấm cần lại thì bắt đầu một lượt mới từ 0%.

## Telegram làm thế nào?

### Đếm người giữ

[OperationHolds](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/sharedOperation.ts#L3-L30) là một `Set` người giữ, cộng cờ `kept`:

```ts
public release(key: K) {
  if(!this.leave(key)) return false;
  if(!this.holders.size && !this.kept && !this.isKept?.()) this.onReleased();
  return true;
}
```

Có hai cách rời đi: `release` là bỏ cuộc, `leave` là xong việc. Chỉ bỏ cuộc mới có thể kích hoạt huỷ. Nhầm hai cái này thì việc chạy xong bình thường cũng gọi `abort()`.

### Vào và ra

[waitForSharedOperation](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/sharedOperation.ts#L65-L109) xử lý hai kiểu người chờ. Không có signal thì gọi `keep()`: người này không có cách nào báo bỏ cuộc, nên từ nay việc không được huỷ. Có signal thì mỗi người có một promise riêng, và huỷ chỉ từ chối promise đó.

[createSharedOperation](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/helpers/sharedOperation.ts#L42-L63) gọi `forget` khi việc xong **hoặc** bị huỷ. Khi dùng, [messageTranscription.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/dictation/messageTranscription.ts#L226-L228) có một bước kiểm nhỏ:

```ts
if(jobs.get(key) === job) jobs.delete(key);
```

Không kiểm `=== job` thì việc cũ kết thúc muộn sẽ xoá nhầm việc mới mang cùng khoá.

### Nối với vòng đời giao diện

Nơi gọi không cần biết tới `AbortController`. [Ba dòng cuối](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/dictation/messageTranscription.ts#L235-L237) nối bộ dọn dẹp của component vào signal: component biến mất thì tự rút.

## Cơ chế bên dưới

```mermaid
stateDiagram-v2
  [*] --> Running: người đầu tiên tới
  Running --> Running: thêm người, hoặc một người rút
  Running --> Done: việc xong, trả cho mọi người còn chờ
  Running --> Aborted: người cuối cùng rút
  Done --> [*]
  Aborted --> [*]
```

Đây là đếm tham chiếu, giống cách bộ nhớ được giải phóng khi không ai trỏ tới, áp dụng cho **công việc đang chạy**. Bài [cache promise và chạy đua với preload](/blogs/facebook-promise-cache-preload-race) trong series Facebook khuyên đừng đưa signal của người gọi vào request chung. Bài này là bước tiếp: vậy thì huỷ bằng cách nào.

## Viết lại

```ts title=src/lib/tgSharedOperation.ts
/** `run` chỉ nhận signal CHUNG. Signal riêng của từng người không bao giờ tới được đây. */
join(key: K, run: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(abortError());
  const operation = this.running.get(key) ?? this.start(key, run);
  if (!signal) {
    operation.pinned = true;
    return operation.promise;
  }

  const waiter = {};
  operation.waiters.add(waiter);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      operation.waiters.delete(waiter);
      reject(abortError()); // trả lời người này ngay, dù việc chung còn chạy
      if (operation.waiters.size || operation.pinned) return;
      this.forget(key, operation); // quên trước khi huỷ: người tới sau phải bắt đầu một việc mới
      operation.controller.abort();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    operation.promise.then(resolve, reject).finally(() => {
      operation.waiters.delete(waiter);
      signal.removeEventListener('abort', onAbort);
    });
  });
}
```

::: spoiler Xem toàn bộ src/lib/tgSharedOperation.ts

```ts title=src/lib/tgSharedOperation.ts
/**
 * Một việc, nhiều người chờ: ai cũng rút lui được, và chỉ khi người cuối cùng rút thì việc mới bị huỷ thật.
 * Theo ý tưởng helpers/sharedOperation.ts của Telegram Web K. Viết lại từ đầu.
 */
const abortError = () => new DOMException('Đã huỷ', 'AbortError');

interface Operation<T> {
  promise: Promise<T>;
  controller: AbortController;
  waiters: Set<object>;
  /** có người chờ mà không đưa signal: người đó không bao giờ rút, nên không được huỷ */
  pinned: boolean;
}

export class SharedOperations<K, T> {
  private running = new Map<K, Operation<T>>();

  /** `run` chỉ nhận signal CHUNG. Signal riêng của từng người không bao giờ tới được đây. */
  join(key: K, run: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError());
    const operation = this.running.get(key) ?? this.start(key, run);
    if (!signal) {
      operation.pinned = true;
      return operation.promise;
    }

    const waiter = {};
    operation.waiters.add(waiter);
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        operation.waiters.delete(waiter);
        reject(abortError()); // trả lời người này ngay, dù việc chung còn chạy
        if (operation.waiters.size || operation.pinned) return;
        this.forget(key, operation); // quên trước khi huỷ: người tới sau phải bắt đầu một việc mới
        operation.controller.abort();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      operation.promise.then(resolve, reject).finally(() => {
        operation.waiters.delete(waiter);
        signal.removeEventListener('abort', onAbort);
      });
    });
  }

  waiting(key: K) {
    return this.running.get(key)?.waiters.size ?? 0;
  }

  private start(key: K, run: (signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    const operation: Operation<T> = { promise: run(controller.signal), controller, waiters: new Set(), pinned: false };
    this.running.set(key, operation);
    const done = () => this.forget(key, operation);
    operation.promise.then(done, done);
    return operation;
  }

  private forget(key: K, operation: Operation<T>) {
    // chỉ xoá đúng việc của mình, không xoá nhầm việc mới mang cùng khoá
    if (this.running.get(key) === operation) this.running.delete(key);
  }
}
```

:::

## Đi qua code

- **Quên trước, huỷ sau.** `controller.abort()` gọi các trình nghe ngay lập tức. Nếu trong đó có ai gọi lại `join` cùng khoá mà việc đang chết vẫn còn trong Map, họ sẽ nhận một promise sắp hỏng.
- **Gỡ trình nghe khi xong.** Signal thường sống lâu hơn việc (ví dụ signal của cả trang). Không gỡ thì mỗi lần gọi để lại một closure.
- **`waiters` là Set các object rỗng**, không phải bộ đếm số. Đếm số thì một người rút hai lần là sai; với Set, xoá hai lần vô hại.
- **Signal đã huỷ từ trước** thì từ chối ngay, không khởi động việc rồi huỷ liền.

**Khác bản gốc:** bản này gộp việc quản lý khoá vào trong lớp, và bỏ phần nghe tiến độ. Bản gốc tách riêng để mỗi nơi tự giữ Map của mình.

## Edge case và cạm bẫy

- **`run` phải thật sự nghe signal.** Không truyền nó xuống `fetch` thì huỷ chỉ là hình thức.
- **React StrictMode** chạy effect hai lần: vào, rút, vào. Người duy nhất rút là huỷ thật, rồi bắt đầu lại. Nếu việc đắt, hoãn việc huỷ vài trăm mili giây để ai đó kịp vào lại.
- **Ưu tiên.** Người đầu xin "tải nền", người sau xin "tải gấp", nhưng việc chung đã chạy theo ưu tiên đầu.
- **Lỗi thật** thì mọi người đều nhận cùng một đối tượng lỗi. Đừng sửa nó.

## Dùng trong dự án

Ô tìm kiếm gợi ý, xem trước khi rê chuột, tải mô hình hay WASM nặng, nén ảnh trong worker: mọi việc vừa đắt vừa có nhiều chỗ cần. Nếu việc rẻ (một request JSON nhỏ), cứ để nó chạy xong và lưu lại, đừng thêm cơ chế huỷ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgSharedOperation.test.ts
import { describe, expect, it } from 'vitest';
import { SharedOperations } from './tgSharedOperation';

function setup() {
  const shared = new SharedOperations<string, string>();
  const runs: { aborted: boolean; finish: (value: string) => void }[] = [];
  const run = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      const entry = { aborted: false, finish: resolve };
      runs.push(entry);
      signal.addEventListener('abort', () => {
        entry.aborted = true;
        reject(new Error('dừng'));
      });
    });
  return { shared, runs, run };
}

describe('shared operations', () => {
  it('một người rút thì người kia vẫn nhận kết quả', async () => {
    const { shared, runs, run } = setup();
    const a = new AbortController();
    const first = shared.join('k', run, a.signal);
    const second = shared.join('k', run, new AbortController().signal);
    a.abort();
    await expect(first).rejects.toThrow('huỷ');
    runs[0].finish('xong');
    expect(await second).toBe('xong');
    expect(runs.length).toBe(1);
  });

  it('người cuối rút thì việc bị huỷ thật, người tới sau bắt đầu việc mới', async () => {
    const { shared, runs, run } = setup();
    const a = new AbortController();
    const first = shared.join('k', run, a.signal);
    a.abort();
    await expect(first).rejects.toThrow('huỷ');
    expect(runs[0].aborted).toBe(true);
    const next = shared.join('k', run, new AbortController().signal);
    runs[1].finish('lần hai');
    expect(await next).toBe('lần hai');
  });

  it('có người chờ không kèm signal thì không bao giờ huỷ', async () => {
    const { shared, runs, run } = setup();
    const a = new AbortController();
    const first = shared.join('k', run, a.signal);
    const pinned = shared.join('k', run);
    a.abort();
    await expect(first).rejects.toThrow('huỷ');
    expect(runs[0].aborted).toBe(false);
    runs[0].finish('ok');
    expect(await pinned).toBe('ok');
  });
});
```

:::

## So với thư viện và chuẩn web

- **TanStack Query** làm đúng thế: query chỉ bị huỷ khi không còn component nào dùng **và** hàm tải có đọc `signal`.
- **`AbortSignal.any([...])`** gộp nhiều signal theo kiểu "một người huỷ là huỷ". Ở đây cần ngược lại: "tất cả huỷ mới huỷ", và chuẩn web chưa có.
- **RxJS** có `share()` với `refCount`: người đăng ký cuối cùng rời đi thì nguồn bị dừng.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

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
- **#51 Huỷ việc chung khi người cuối cùng rút lui** (bài này)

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
