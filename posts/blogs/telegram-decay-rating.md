---
title: 'Học từ Telegram #56: Xếp hạng "hay dùng gần đây" bằng điểm tự phai'
description: 'Chat hay nhắn dạo này, không phải từ trước tới giờ. TDLib không hạ điểm cũ mỗi ngày mà cho điểm mới to dần lên, nên cả bảng xếp hạng chỉ cần một phép cộng.'
date: '2027-01-01T09:02'
series: telegram
seriesOrder: 56
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-decay-rating.png
tags: ['telegram', 'algorithms', 'ranking', 'data-structures', 'personalization']
---

Mở ô chia sẻ, hàng đầu là những người bạn hay nhắn. Đếm tổng số lần thì bạn cũ từ ba năm trước đứng đầu mãi. Đếm trong 7 ngày gần nhất thì phải lưu từng lần nhắn, và người vừa qua ngày thứ 8 rơi cái rụp.

Thứ cần là **điểm phai dần**: lần nhắn hôm nay được 1, hôm qua được ít hơn chút, tháng trước gần như 0. Nghe như phải hạ điểm của tất cả mọi người, liên tục. TDLib làm với một phép cộng cho mỗi lần nhắn và không có bộ hẹn giờ nào, nhờ lật ngược bài toán: điểm cũ đứng yên, **điểm mới to lên**.

> [!TIP]
> **Tóm tắt**
> - Mỗi lần dùng cộng `e^((bây giờ − mốc) / τ)`, thay vì 1.
> - So hai người với nhau thì kết quả giống hệt cách hạ điểm cũ, vì cả hai cùng nhân một số.
> - Không lưu lịch sử. Mỗi người một con số.
> - Thỉnh thoảng chia tất cả cho cùng một số để khỏi quá lớn. Làm lúc nào cũng được.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-decay-rating" title="Demo tg-decay-rating" loading="lazy" style="height: 600px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-decay-rating" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgDecayRating.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgDecayRating.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Shop hoa +30** (đợt mua hoa ngày lễ), rồi **Qua 7 ngày**, rồi nhắn cho Lan vài lần. Bên phải, Shop hoa vẫn đứng đầu. Bên trái, Lan đã vượt. Nhìn "điểm thô lớn nhất đang lưu": nó phình theo thời gian dù không ai hạ điểm ai. Bấm **Chuẩn hoá điểm** thì con số đó về nhỏ còn thứ hạng và điểm hiển thị giữ nguyên.

## Telegram làm thế nào?

Cả thuật toán là [một dòng](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.cpp#L374-L376):

```cpp
return std::exp((now - rating_timestamp) / rating_e_decay_);
```

[on_dialog_used](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.cpp#L193-L222) cộng số đó vào điểm, rồi đẩy chat lên trên chừng nào còn hơn người đứng trước. Danh sách đã sắp sẵn và mỗi lần chỉ một điểm **tăng**, nên vài lần đổi chỗ là xong, không phải sắp lại.

`rating_e_decay_` mặc định là [241920 giây](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.h#L61), tức 2,8 ngày để phai còn khoảng 37%. Đổi ra nửa đời thì gần hai ngày. Nửa đời ngắn như vậy nghĩa là danh sách phản ánh **tuần này**, không phải năm nay. Con số này có thể được server thay đổi; tôi lấy giá trị mặc định trong code.

[normalize_rating](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.cpp#L382-L400) chia mọi điểm cho hệ số hiện tại và dời mốc về bây giờ. Nó chạy cùng lần đồng bộ hằng ngày với server, kèm comment ["once a day too"](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.cpp#L521).

Còn một chi tiết: điểm tính riêng theo **loại** (người, nhóm, kênh, bot, cuộc gọi…), nên kênh tin tức đọc mỗi giờ không đẩy bạn bè ra khỏi danh sách.

## Cơ chế bên dưới: vì sao lật ngược được

Cách tự nhiên: lúc `t`, điểm của một người là tổng `e^(−(t − tᵢ)/τ)` qua mọi lần dùng `tᵢ`. Tách ra:

```
e^(−(t − tᵢ)/τ) = e^(−(t − mốc)/τ) × e^((tᵢ − mốc)/τ)
```

Thừa số đầu **giống nhau cho mọi người**, chỉ phụ thuộc bây giờ là lúc nào. Xếp hạng thì bỏ nó đi được. Thừa số sau chỉ phụ thuộc lúc dùng, tính một lần rồi cộng luôn.

Hàm mũ là hàm duy nhất tách được như vậy. Chọn phai kiểu `1/(1 + số ngày)` thì nghe cũng hợp lý, nhưng phải tính lại từ lịch sử mỗi lần.

Con số lớn nhanh cỡ nào? Sau 28 ngày, một lần dùng cộng e¹⁰ ≈ 22.000. Số thực 64 bit chịu được tới khoảng e⁷⁰⁹, tức hơn 5 năm với τ này. Chuẩn hoá mỗi ngày là quá dư.

## Viết lại

```ts title=src/lib/tgDecayRating.ts
/** Thay vì làm điểm cũ nhỏ đi, cho điểm mới to lên. Tỉ lệ giữa hai người vẫn y như nhau. */
use(id: string, at: number) {
  const gain = Math.exp((at - this.epoch) / this.tau);
  this.scores.set(id, (this.scores.get(id) ?? 0) + gain);
  if (gain > 1e100) this.normalize(at);
}

/** Đưa điểm về số dễ đọc và kéo mốc về hiện tại. Thứ tự không đổi, nên lúc nào rảnh làm cũng được. */
normalize(now: number) {
  const scale = Math.exp((now - this.epoch) / this.tau);
  for (const [id, score] of this.scores) {
    const next = score / scale;
    if (next < 1e-6) this.scores.delete(id); // quá cũ, quên hẳn
    else this.scores.set(id, next);
  }
  this.epoch = now;
}

/** Điểm theo thời điểm `now`, để hiện cho người xem. Xếp hạng thì không cần chia. */
top(count: number, now = this.epoch) {
  const scale = Math.exp((now - this.epoch) / this.tau);
  return [...this.scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([id, score]) => ({ id, score: score / scale }));
}
```

::: spoiler Xem toàn bộ src/lib/tgDecayRating.ts

```ts title=src/lib/tgDecayRating.ts
/**
 * Xếp hạng "hay dùng gần đây" mà điểm cũ tự phai, không phải quét lại cả bảng. Theo ý tưởng TopDialogManager
 * của TDLib (td/telegram/TopDialogManager.cpp). Viết lại từ đầu.
 */
export interface RatingState {
  /** mốc mà mọi điểm đang được tính so với nó */
  epoch: number;
  scores: [id: string, score: number][];
}

export class DecayRating {
  private scores = new Map<string, number>();
  private epoch: number;
  private tau: number;

  /** `tau` là thời gian để một điểm phai còn 1/e ≈ 37%. Nửa đời = tau × ln 2. */
  constructor(tau: number, now: number, state?: RatingState) {
    this.tau = tau;
    this.epoch = state?.epoch ?? now;
    if (state) this.scores = new Map(state.scores);
  }

  /** Thay vì làm điểm cũ nhỏ đi, cho điểm mới to lên. Tỉ lệ giữa hai người vẫn y như nhau. */
  use(id: string, at: number) {
    const gain = Math.exp((at - this.epoch) / this.tau);
    this.scores.set(id, (this.scores.get(id) ?? 0) + gain);
    if (gain > 1e100) this.normalize(at);
  }

  /** Đưa điểm về số dễ đọc và kéo mốc về hiện tại. Thứ tự không đổi, nên lúc nào rảnh làm cũng được. */
  normalize(now: number) {
    const scale = Math.exp((now - this.epoch) / this.tau);
    for (const [id, score] of this.scores) {
      const next = score / scale;
      if (next < 1e-6) this.scores.delete(id); // quá cũ, quên hẳn
      else this.scores.set(id, next);
    }
    this.epoch = now;
  }

  /** Điểm theo thời điểm `now`, để hiện cho người xem. Xếp hạng thì không cần chia. */
  top(count: number, now = this.epoch) {
    const scale = Math.exp((now - this.epoch) / this.tau);
    return [...this.scores]
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([id, score]) => ({ id, score: score / scale }));
  }

  save(): RatingState {
    return { epoch: this.epoch, scores: [...this.scores] };
  }
}
```

:::

## Đi qua code

- **`gain > 1e100` thì tự chuẩn hoá**, để quên gọi `normalize` cũng không tràn. Test chạy mười năm không gọi tay lần nào.
- **`next < 1e-6` thì xoá hẳn.** Nhờ vậy bảng không lớn mãi, người hai tháng không nhắn tự biến mất.
- **`top` chỉ chia cho hệ số khi cần hiện điểm.** Chỉ cần thứ hạng thì bỏ bước đó.
- **`save` lưu cả `epoch`.** Lưu điểm mà quên mốc thì lần mở sau mọi điểm mới đều sai tỉ lệ.

**Khác bản gốc:** sắp xếp khi hỏi, thay vì giữ danh sách luôn đúng thứ tự. Thêm ngưỡng xoá.

## Edge case và cạm bẫy

- **Đồng hồ máy chạy lùi** làm lần dùng mới được ít điểm hơn. Dùng giờ server ([bài 43](/blogs/telegram-server-clock)), như TDLib.
- **Một hành động, nhiều lần đếm.** Gửi album 10 ảnh là 1 lần hay 10 lần? Quyết định ở nơi gọi.
- **Người mới không bao giờ được thấy** nếu danh sách chỉ hiện người có điểm. Chừa một chỗ cho gợi ý khác.
- **Riêng tư.** Bảng này nói khá rõ ai quan trọng với người dùng. Cho họ tắt (Telegram có tuỳ chọn đó) và xoá khi họ tắt.

## Dùng trong dự án

Lệnh hay dùng trong bảng lệnh, màu dùng gần đây, emoji hay chọn, nhãn gợi ý, xếp kết quả tìm kiếm theo thói quen. Chọn τ theo nhịp của việc: emoji vài tuần, lệnh trong công cụ làm việc mỗi ngày thì vài ngày.

Trong cơ sở dữ liệu, cách này đặc biệt tiện: điểm là **một cột**, cập nhật bằng `score = score + :gain`, có chỉ mục để lấy top, không có tác vụ chạy đêm hạ điểm cả bảng.

## Kiểm thử

Test đầu so với cách tính đúng nhưng chậm: giữ toàn bộ lịch sử và tính lại từ đầu.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgDecayRating.test.ts
import { describe, expect, it } from 'vitest';
import { DecayRating } from './tgDecayRating';

const DAY = 86_400;
const TAU = 2.8 * DAY;

/** Cách đúng nhưng chậm: giữ mọi lần dùng, mỗi lần hỏi thì tính lại từ đầu. */
const exact = (events: [string, number][], now: number) => {
  const scores = new Map<string, number>();
  for (const [id, at] of events) scores.set(id, (scores.get(id) ?? 0) + Math.exp((at - now) / TAU));
  return scores;
};

describe('decay rating', () => {
  it('khớp với cách tính lại từ đầu, kể cả khi chuẩn hoá giữa chừng', () => {
    const rating = new DecayRating(TAU, 0);
    const events: [string, number][] = [];
    for (let i = 0; i < 500; i++) {
      const event: [string, number] = [`p${(i * i) % 7}`, i * 2000];
      events.push(event);
      rating.use(...event);
      if (i % 97 === 0) rating.normalize(i * 2000);
    }
    const now = 500 * 2000;
    const expected = exact(events, now);
    for (const { id, score } of rating.top(10, now)) expect(Math.abs(score - expected.get(id)!)).toBeLessThan(1e-3);
  });

  it('người mới nhắn nhiều vượt người từng nhắn rất nhiều nhưng đã lâu', () => {
    const rating = new DecayRating(TAU, 0);
    for (let i = 0; i < 50; i++) rating.use('bạn cũ', i * 60);
    for (let i = 0; i < 3; i++) rating.use('bạn mới', 14 * DAY + i);
    expect(rating.top(1)[0].id).toBe('bạn mới');
  });

  it('chạy mười năm không chuẩn hoá tay vẫn không tràn số', () => {
    const rating = new DecayRating(TAU, 0);
    for (let day = 0; day < 3650; day++) rating.use('a', day * DAY);
    expect(Number.isFinite(rating.top(1)[0].score)).toBe(true);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`frecency`** của Firefox (ô địa chỉ) và các công cụ như `zoxide` cùng mục đích; phần lớn chia thời gian thành vài bậc thay vì phai trơn.
- **Trung bình trượt mũ** dùng để đo tốc độ mạng là cùng công thức, nhưng tính trên giá trị thay vì số lần.
- **Redis** hợp với cách này: `ZINCRBY` cộng điểm, `ZREVRANGE` lấy top.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#56 Xếp hạng hay dùng bằng điểm tự phai** (bài này)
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
