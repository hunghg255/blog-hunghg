---
title: 'Học từ Telegram #65: Chỉ đo vị trí khi có thứ gì đó thật sự dịch chuyển'
description: 'Emoji động vẽ trên một canvas phủ lên chữ, nên mỗi khung hình phải biết từng con đang ở đâu. Hỏi trình duyệt 60 lần mỗi giây rất đắt. Web K nghe ngóng xem có gì có thể làm chúng nhúc nhích, và chỉ đo khi đó.'
date: '2027-01-01T14:12'
series: telegram
seriesOrder: 65
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-layout-watch.png
tags: ['telegram', 'performance', 'layout', 'animation', 'dom']
---

Chú thích bám theo nút bấm, con trỏ của đồng nghiệp trên tài liệu, hiệu ứng vẽ trên canvas đè lên chữ. Chúng có chung một vòng lặp:

```ts
function tick() {
  const box = target.getBoundingClientRect();
  draw(box);
  requestAnimationFrame(tick);
}
```

`getBoundingClientRect` tự nó rẻ. Đắt là ở chỗ nó đòi câu trả lời **đúng ngay bây giờ**. Nếu có bất cứ gì trên trang vừa đổi, trình duyệt phải dừng lại tính style và bố cục xong mới trả lời được. Và một hiệu ứng lấp lánh ở góc khác của trang là đủ để "có gì vừa đổi" ở mọi khung hình.

> [!TIP]
> **Tóm tắt**
> - Đừng hỏi "nó đang ở đâu" mỗi khung. Hỏi "từ lần trước có gì **có thể** làm nó dời chỗ không".
> - Nguồn gây dời: DOM đổi, cuộn, đổi cỡ cửa sổ, `transition` và `animation`. Trình duyệt báo cho bạn tất cả.
> - Lọc bớt: đổi `aria-*`, đổi màu, đổi độ mờ không làm gì nhúc nhích.
> - Vẫn đo mỗi giây một lần, cho những thứ lọt lưới.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-layout-watch" title="Demo tg-layout-watch" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-layout-watch" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgLayoutWatch.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgLayoutWatch.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bốn trăm emoji được vẽ trên một canvas. Nhìn **lần đo mỗi giây**: 60. Tích vào ô **Chỉ đo khi có gì làm bố cục đổi**: còn 1. Giờ bấm **Đổi bề rộng**: trong nửa giây chữ chạy, số lần đo tăng vọt để emoji bám sát từng khung, rồi lại về 1.

## Telegram làm thế nào?

[layoutWatch.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/customEmoji/layoutWatch.ts#L1-L5) của Web K mở đầu bằng câu chuyện thật: hiệu ứng lấp lánh của phản ứng trả phí khiến mỗi lần đọc vị trí emoji tốn 2 tới 3 ms, 60 lần mỗi giây. Đó là một phần sáu ngân sách của mỗi khung hình, chỉ để nhận về đúng những con số cũ.

### Lưới lọc

[Hai hằng số](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/customEmoji/layoutWatch.ts#L9-L18) quyết định cái gì được tính là "có thể dời chỗ":

```ts
attributeFilter: ['class', 'style', 'hidden', 'dir', 'src', 'srcset', 'width', …]
```

Không có `aria-*` và `data-*`, vì theo lời họ chúng đổi suốt mà chẳng dời gì. Với `transitionrun` thì có một biểu thức chính quy chỉ nhận `transform`, `width`, `margin`, `font-size`… Nút bấm đổi màu khi rê chuột không làm ai phải đo lại.

### Đang chuyển động thì đo mỗi khung

Một `transition` bắt đầu nghĩa là từ giờ tới lúc nó xong, vị trí đổi **liên tục** mà không có sự kiện nào. Nên [onMotionStart](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/customEmoji/layoutWatch.ts#L37-L60) ghi lại chuyển động đó, và còn chuyển động nào thì còn đo mỗi khung. Mỗi chuyển động có hạn một giây, phòng khi sự kiện kết thúc không bao giờ tới vì phần tử đã bị gỡ.

### Người canh tự nghỉ

[MutationObserver](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/customEmoji/layoutWatch.ts#L28-L31) của họ ngắt ngay ở thay đổi đầu tiên. Đã biết là phải đo rồi thì nghìn thay đổi tiếp theo không thêm thông tin gì. Nó chỉ bật lại sau khi đã đo xong.

Nhờ vậy việc canh gác cũng rẻ trong lúc trang đang dựng một loạt tin nhắn.

## Cơ chế bên dưới

```mermaid
flowchart LR
  A[DOM đổi] --> D[đánh dấu]
  B[cuộn, đổi cỡ] --> D
  C[transition dời chỗ] --> M[đang chuyển động]
  T[đã 1 giây] --> Q
  D --> Q{đầu khung:\ncần đo?}
  M --> Q
  Q -->|có| R[đo, xoá dấu]
  Q -->|không| S[dùng số cũ]
```

Vì sao phải đo ở **đầu** khung hình? Ở đó, style và bố cục đằng nào cũng sắp được tính. Bạn chỉ kéo việc đó lên sớm một chút. Đo ở giữa, sau khi đã sửa DOM, thì trình duyệt phải tính, rồi sửa tiếp, rồi lại tính.

Trong demo (400 emoji, 120 chấm lấp lánh, Chromium trên máy ảo), mỗi lần đo tốn khoảng 1 ms. Bật canh gác thì trung bình mỗi khung còn 0,02 ms. Trang thật có nhiều phần tử hơn nên số của Telegram cao hơn.

## Viết lại

```ts title=src/lib/tgLayoutWatch.ts
/** Chạy hàm đo nếu cần. Trả về true nếu đã đo. Gọi ở đầu khung hình. */
measure(read: () => void) {
  const now = performance.now();
  if (this.moving.length) this.moving = this.moving.filter((m) => m.until > now);
  if (!this.changed && !this.moving.length && now - this.measuredAt < this.maxAge) return false;
  // những gì chính hàm đo gây ra không tính là thay đổi
  this.observer.disconnect();
  read();
  this.observer.observe(this.root, MUTATIONS);
  this.changed = false;
  this.measuredAt = now;
  return true;
}

on<TransitionEvent | AnimationEvent>(root, 'transitionrun animationstart', (event) => {
  const name = nameOf(event);
  if (event.type === 'transitionrun' && !MOVES.test(name)) return;
  this.moving.push({ target: event.target, name, until: performance.now() + maxMotion });
});

private observer = new MutationObserver(() => (this.changed = true));
```

::: spoiler Xem toàn bộ src/lib/tgLayoutWatch.ts

```ts title=src/lib/tgLayoutWatch.ts
/**
 * Biết khi nào vị trí các phần tử CÓ THỂ đã đổi, để vòng lặp animation không phải đo lại mỗi khung.
 * Theo ý tưởng customEmoji/layoutWatch.ts của Telegram Web K. Viết lại từ đầu.
 */
const MUTATIONS: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  // không có aria-* và data-*: chúng đổi suốt mà chẳng làm gì nhúc nhích
  attributeFilter: ['class', 'style', 'hidden', 'dir', 'src', 'width', 'height', 'open'],
};
/** transition trên các thuộc tính này thì phần tử mới di chuyển; color hay opacity thì không */
const MOVES = /^(transform|translate|scale|rotate|width|height|m(in|ax)-|inset|top|left|right|bottom|margin|padding|font-size|line-height|flex|grid|gap)/;

export class LayoutWatch {
  private changed = true;
  /** mỗi phần tử có thể chạy nhiều chuyển động cùng lúc, nên nhớ theo cả tên */
  private moving: { target: EventTarget | null; name: string; until: number }[] = [];
  private measuredAt = 0;
  private observer = new MutationObserver(() => (this.changed = true));
  private abort = new AbortController();
  private root: HTMLElement;
  private maxAge: number;

  /**
   * maxAge: quá lâu thì đo lại dù không thấy gì đổi, cho những thứ lọt lưới (ảnh vừa tải, font vừa tới).
   * maxMotion: một chuyển động tối đa kéo dài bao lâu, phòng khi sự kiện kết thúc không bao giờ tới.
   */
  constructor(root: HTMLElement, { maxAge = 1000, maxMotion = 1000 } = {}) {
    this.root = root;
    this.maxAge = maxAge;
    const on = <E extends Event>(target: EventTarget, types: string, handler: (event: E) => void) => {
      const options = { capture: true, passive: true, signal: this.abort.signal };
      for (const type of types.split(' ')) target.addEventListener(type, handler as EventListener, options);
    };
    const touch = () => (this.changed = true);
    on(document, 'scroll', touch); // capture: bắt được cả cuộn trong khung con
    on(window, 'resize', touch);
    const nameOf = (event: TransitionEvent | AnimationEvent) => ('propertyName' in event ? event.propertyName : event.animationName);
    on<TransitionEvent | AnimationEvent>(root, 'transitionrun animationstart', (event) => {
      const name = nameOf(event);
      if (event.type === 'transitionrun' && !MOVES.test(name)) return;
      this.moving.push({ target: event.target, name, until: performance.now() + maxMotion });
    });
    on<TransitionEvent | AnimationEvent>(root, 'transitionend transitioncancel animationend animationcancel', (event) => {
      const name = nameOf(event);
      const rest = this.moving.filter((m) => m.target !== event.target || m.name !== name);
      if (rest.length < this.moving.length) this.changed = true; // đo lần cuối ở chỗ dừng
      this.moving = rest;
    });
    this.observer.observe(root, MUTATIONS);
  }

  /** Chạy hàm đo nếu cần. Trả về true nếu đã đo. Gọi ở đầu khung hình. */
  measure(read: () => void) {
    const now = performance.now();
    if (this.moving.length) this.moving = this.moving.filter((m) => m.until > now);
    if (!this.changed && !this.moving.length && now - this.measuredAt < this.maxAge) return false;
    // những gì chính hàm đo gây ra không tính là thay đổi
    this.observer.disconnect();
    read();
    this.observer.observe(this.root, MUTATIONS);
    this.changed = false;
    this.measuredAt = now;
    return true;
  }

  stop() {
    this.observer.disconnect();
    this.abort.abort();
  }
}
```

:::

## Đi qua code

- **`measure(read)` nhận hàm đo** thay vì trả về `true/false` cho nơi gọi tự đo. Nhờ vậy nó tắt được người canh trong lúc đo. Hàm đo mà sửa kích thước canvas thì không tự báo động chính mình.
- **Chuyển động nhớ theo cả phần tử lẫn tên.** Một phần tử có thể đang chạy `width` và `transform` cùng lúc. `width` xong trước không có nghĩa là đã đứng yên. Bản đầu của tôi chỉ nhớ phần tử và sai đúng chỗ này.
- **Khi chuyển động kết thúc thì đánh dấu đo thêm một lần** để lấy vị trí dừng.
- **`capture: true` cho `scroll`.** Sự kiện cuộn của khung con không nổi lên, nhưng bắt được ở pha đi xuống.
- **Một `AbortController`** gỡ mọi sự kiện trong một dòng.

**Khác bản gốc:** tôi để `MutationObserver` chạy tiếp thay vì tự ngắt, và chỉ theo dõi bên trong `root` chứ không phải cả trang. Nếu thứ nằm **phía trên** `root` có thể giãn ra và đẩy nó xuống, hãy truyền phần tử cha.

## Edge case và cạm bẫy

- **Ảnh tải xong, phông chữ tới, `<details>` mở ra.** Không phải cái nào cũng có sự kiện. Đó là lý do có lần đo mỗi giây. Sai tối đa một giây rồi tự đúng lại.
- **Web Animations API** (`element.animate`) không bắn `animationstart`. Chính Telegram ghi rằng trường hợp này rơi vào lần đo mỗi giây. Thư viện animation dựa trên nó, hay sửa `style.transform` mỗi khung, thì khác: cái sau bị `MutationObserver` thấy và bạn sẽ đo mỗi khung, như mong muốn.
- **Animation vô hạn** chỉ báo `animationstart` một lần rồi hết hạn sau một giây. Nếu nó thật sự dời chỗ mục tiêu thì bạn phải đo mỗi khung bằng cách khác.
- **Đổi class hàng loạt ở nơi không liên quan** vẫn gây đo. Chọn `root` hẹp nhất có thể.

## Dùng trong dự án

Có vòng lặp nào gọi `getBoundingClientRect`, `offsetTop` hay `getComputedStyle` ở mỗi khung? Mở tab Performance, tìm các ô tím *Recalculate Style* có tam giác đỏ. Nếu có thì bài này dành cho bạn.

Với chú thích bám theo một nút, [Floating UI](https://floating-ui.com/docs/autoUpdate) có `autoUpdate` làm đúng việc này, và nên dùng nó thay vì tự viết. Cách ở đây hợp khi có **nhiều** mục tiêu và một người vẽ chung.

## Kiểm thử

Mọi thứ ở đây là sự kiện của trình duyệt thật, nên tôi kiểm trên demo: bật canh gác, đổi bề rộng và nhìn emoji có bám chữ trong lúc chạy không, rồi số lần đo có về 1 không. Trong dự án, Playwright làm được bằng cách đếm số lần `read` được gọi.

## So với thư viện và chuẩn web

- **`ResizeObserver`** báo đổi kích thước, không báo đổi vị trí.
- **`IntersectionObserver`** có thể bị lách để báo vị trí đổi, và Floating UI đang làm thế cho từng phần tử. Với 400 mục tiêu thì quá nhiều.
- **CSS Anchor Positioning** để trình duyệt tự lo phần bám theo. Với chú thích và menu thì đây là câu trả lời về lâu dài. Không giúp được canvas.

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
- **#65 Chỉ đo vị trí khi có gì có thể đã đổi** (bài này)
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
