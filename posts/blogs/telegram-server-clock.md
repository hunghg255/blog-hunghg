---
title: 'Học từ Telegram #43: Giờ server suy từ mọi gói tin, giữ lại con số lớn nhất'
description: 'TDLib không hỏi giờ server. Mỗi gói tin tới đều mang giờ gửi, và trễ mạng chỉ làm phép trừ nhỏ đi, nên hiệu số lớn nhất từng thấy là hiệu số đúng nhất.'
date: '2027-01-01T08:36'
series: telegram
seriesOrder: 43
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-server-clock.png
tags: ['telegram', 'time', 'networking', 'realtime', 'protocol']
---

Đồng hồ máy người dùng sai là chuyện thường: lệch vài phút, lệch múi giờ, hoặc bị chỉnh tay để qua mặt một trò chơi. Trong khi đó "tin gửi lúc 14:03", "trực tuyến 2 phút trước", đếm ngược phiên đấu giá đều phải theo giờ server.

Cách quen thuộc là gọi một API hỏi giờ, rồi trừ nửa vòng đi về. TDLib, thư viện lõi của Telegram, không gọi API nào cả. Mỗi gói tin server gửi vốn đã có giờ gửi nằm trong id của nó, nên **mọi gói tin đều là một lần đo miễn phí**. Câu hỏi còn lại: hàng nghìn lần đo, mỗi lần một kiểu trễ, tin lần nào?

> [!TIP]
> **Tóm tắt**
> - Hiệu số = giờ server lúc gửi − giờ máy lúc nhận. Gói đi càng lâu, hiệu số càng **nhỏ** đi. Không gì làm nó lớn lên được.
> - Vì vậy không lấy trung bình, không lấy gói mới nhất, mà giữ **hiệu số lớn nhất từng thấy**.
> - Đồng hồ phía máy phải là đồng hồ chỉ tiến (`performance.now`), không phải `Date.now`.
> - Phải có một đường để đặt lại, phòng khi con số lớn nhất là con số sai.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-server-clock" title="Demo tg-server-clock" loading="lazy" style="height: 520px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-server-clock" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgServerClock.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgServerClock.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Máy giả lập chạy lệch server 137 giây, gói tin tới đều đều với độ trễ ngẫu nhiên. Nhìn ba ô sai số: ô "giữ hiệu số lớn nhất" chỉ có đi xuống rồi đứng yên. Bấm **Gửi một gói kẹt 4 giây**: ô "lấy gói mới nhất" sai hẳn 4 giây, ô "trung bình" bị kéo lệch, ô đầu không nhúc nhích. Bấm **Gửi một gói nhanh 20ms** để thấy nó chính xác thêm ngay lập tức.

## Telegram làm thế nào?

### Id của gói tin chính là giờ

Trong giao thức MTProto, id tin nhắn là giờ Unix nhân 2³²: nửa cao là giây, nửa thấp là phần lẻ. Nhận một gói, [AuthData::check_packet](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/AuthData.cpp#L156) lấy nửa cao trừ giờ máy rồi đưa vào [update_server_time_difference](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/AuthData.cpp#L70-L83):

```cpp
} else if (server_time_difference_ + 1e-4 < diff) {
  server_time_difference_ = diff;
} else {
  return false;
}
```

Lần đầu thì nhận luôn, các lần sau chỉ nhận khi lớn hơn. Không có bộ lọc, không có cửa sổ trượt.

### Vì sao phải đúng giờ tới thế

Giờ server không chỉ để hiển thị. Id của tin gửi đi cũng sinh từ nó ([next_message_id](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/AuthData.cpp#L107-L125)), và server bỏ qua tin có id cũ quá hoặc mới quá. Comment trong code ghi [quá 300 giây về trước hoặc 30 giây về sau](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/AuthData.cpp#L158-L164); đây là hàng rào chống phát lại gói tin cũ. Máy lệch 5 phút mà không tự sửa thì không gửi được gì.

Hàm sinh id còn trộn 22 bit thấp bằng số ngẫu nhiên, với lý do ghi trong comment là có máy đồng hồ không đủ mịn. Nếu kết quả vẫn không lớn hơn id trước thì lấy id trước cộng thêm.

### Con số lớn nhất mà sai thì sao?

Giữ số lớn nhất có một điểm yếu: nếu lỡ nhận một số quá lớn thì không bao giờ xuống lại. TDLib dò ra bằng một suy luận rất gọn ở [on_packet_rpc_result](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/SessionConnection.cpp#L251-L253):

```cpp
if (info.message_id.get() < req_msg_id - (static_cast<uint64>(15) << 32)) {
  reset_server_time_difference(info.message_id);
}
```

Câu trả lời mà lại được gửi **trước** câu hỏi 15 giây thì vô lý, vậy giờ dùng để đánh số câu hỏi đang chạy nhanh. Lúc đó mới cho phép đặt lại.

### Nhớ qua lần mở sau

[Global::init](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/Global.cpp#L92-L138) nạp độ lệch đã lưu cùng giờ hệ thống lúc lưu. Lần mở này giờ hệ thống lại **nhỏ hơn** lúc lưu, nghĩa là có người vặn ngược đồng hồ, thì nó cộng bù phần bị vặn. Nhảy tới hơn 367 ngày cũng bị kéo lại. Chưa có mạng mà giờ vẫn gần đúng.

## Cơ chế bên dưới: nhiễu một phía

Lấy trung bình hợp khi sai số lệch hai bên như nhau. Ở đây sai số chỉ lệch **một phía**: gói không thể tới trước lúc nó được gửi.

```mermaid
flowchart LR
  T[Độ lệch thật 137000] --> A[trễ 40ms: 136960]
  T --> B[trễ 300ms: 136700]
  T --> C[trễ 4000ms: 133000]
  A --> M[lấy số lớn nhất: sai đúng 40ms]
  B --> M
  C --> M
```

Với nhiễu một phía thì cực trị là ước lượng tốt: sai số còn lại đúng bằng độ trễ nhỏ nhất từng gặp, và nó chỉ có thể giảm theo thời gian. TCP cũng dùng ý này để đo đường truyền: BBR ước lượng độ trễ gốc bằng số **nhỏ nhất** trong một khoảng thời gian.

Cách "hỏi giờ rồi trừ nửa vòng" chính xác hơn khi hai chiều trễ bằng nhau, vì nó trừ được cả phần trễ nhỏ nhất. Cách ở đây luôn chậm hơn server một chút, đổi lại không tốn request nào và không bao giờ bị một gói xấu làm hỏng.

## Viết lại

```ts title=src/lib/tgServerClock.ts
/**
 * Gói tin mang giờ server lúc gửi. Trễ đường truyền chỉ làm hiệu số NHỎ đi, không bao giờ lớn lên,
 * nên hiệu số lớn nhất từng thấy là hiệu số ít trễ nhất.
 */
onPacket(serverSentAt: number, receivedAt = this.now()) {
  const candidate = serverSentAt - receivedAt;
  if (this.confirmed && candidate <= this.offset) return false;
  this.confirmed = true;
  this.offset = candidate;
  this.store?.save(candidate);
  return true;
}
```

Id luôn tăng, nhúng sẵn giờ:

```ts title=src/lib/tgServerClock.ts
/** ID luôn tăng, 32 bit cao là giây theo giờ server, 32 bit thấp là phần lẻ của giây. */
nextId() {
  const ms = this.serverNow();
  let id = (BigInt(Math.floor(ms)) << 32n) / 1000n;
  id &= ~3n; // chừa hai bit cuối để đánh dấu chiều gửi
  if (id <= this.lastId) id = this.lastId + 4n;
  this.lastId = id;
  return id;
}
```

::: spoiler Xem toàn bộ src/lib/tgServerClock.ts

```ts title=src/lib/tgServerClock.ts
/**
 * Đồng hồ server suy từ mọi gói tin nhận được, không cần gói hỏi giờ riêng. Theo ý tưởng của TDLib
 * (td/mtproto/AuthData.cpp, update_server_time_difference và next_message_id). Viết lại từ đầu.
 */
export interface ClockStore {
  load(): number | undefined;
  save(offset: number): void;
}

export class ServerClock {
  private offset: number;
  private confirmed = false;
  private lastId = 0n;
  private now: () => number;
  private store?: ClockStore;

  /**
   * `now` phải là đồng hồ chỉ tiến, không phải Date.now: người dùng chỉnh giờ máy là hỏng.
   * Có `store` thì dùng `performance.timeOrigin + performance.now()`, để độ lệch đã lưu còn nghĩa ở lần mở sau.
   */
  constructor(now: () => number, initialOffset: number, store?: ClockStore) {
    this.now = now;
    this.store = store;
    this.offset = store?.load() ?? initialOffset;
  }

  /**
   * Gói tin mang giờ server lúc gửi. Trễ đường truyền chỉ làm hiệu số NHỎ đi, không bao giờ lớn lên,
   * nên hiệu số lớn nhất từng thấy là hiệu số ít trễ nhất.
   */
  onPacket(serverSentAt: number, receivedAt = this.now()) {
    const candidate = serverSentAt - receivedAt;
    if (this.confirmed && candidate <= this.offset) return false;
    this.confirmed = true;
    this.offset = candidate;
    this.store?.save(candidate);
    return true;
  }

  /** Server báo thẳng "giờ của bạn sai": lúc này phải cho phép đi lùi. */
  reset(serverSentAt: number, receivedAt = this.now()) {
    this.confirmed = true;
    this.offset = serverSentAt - receivedAt;
    this.store?.save(this.offset);
  }

  get isReliable() {
    return this.confirmed;
  }

  serverNow() {
    return this.now() + this.offset;
  }

  /** ID luôn tăng, 32 bit cao là giây theo giờ server, 32 bit thấp là phần lẻ của giây. */
  nextId() {
    const ms = this.serverNow();
    let id = (BigInt(Math.floor(ms)) << 32n) / 1000n;
    id &= ~3n; // chừa hai bit cuối để đánh dấu chiều gửi
    if (id <= this.lastId) id = this.lastId + 4n;
    this.lastId = id;
    return id;
  }
}

export const idToTime = (id: bigint) => Number((id * 1000n) >> 32n);
```

:::

## Đi qua code

- **`confirmed`** tách "chưa có gói nào" với "đã có". Trước gói đầu tiên, độ lệch là đoán (từ lần mở trước, hoặc 0) và có thể lớn quá, nên gói đầu luôn được nhận dù nhỏ hơn.
- **`now` truyền từ ngoài vào**, và phải là đồng hồ chỉ tiến. Dùng `Date.now()` thì người dùng chỉnh giờ giữa phiên là cả phép tính lệch theo. TDLib cũng dùng đồng hồ đơn điệu của hệ điều hành.
- **Muốn lưu độ lệch** thì dùng `performance.timeOrigin + performance.now()`, vì gốc của `performance.now()` đổi sau mỗi lần mở trang.
- **`nextId` dùng BigInt** vì giờ tính bằng mili giây nhân 2³² vượt 2⁵³.

**Khác bản gốc:** TDLib đo bằng giây (giờ trong id cắt lẻ), bản này dùng mili giây. Bản này không có phần sửa khi giờ hệ thống bị vặn giữa hai lần mở.

## Edge case và cạm bẫy

- **Đồng hồ máy chạy nhanh chậm theo nhiệt độ.** Thạch anh lệch cỡ vài chục phần triệu, tức vài giây mỗi ngày. Nếu máy chạy **nhanh hơn** server thì hiệu số thật giảm dần mà số lớn nhất vẫn giữ. Phiên mở nhiều ngày nên bắt đầu lại phép đo mỗi vài giờ.
- **Máy ngủ.** Ở vài trình duyệt và hệ điều hành, `performance.now()` đứng lại khi máy ngủ. Thức dậy thì hiệu số mới lớn hơn hẳn, và luật "nhận số lớn hơn" tự sửa ngay ở gói đầu tiên.
- **Nhiều server.** Đồng hồ các server lệch nhau vài mili giây tới vài trăm mili giây. Số lớn nhất là theo server chạy nhanh nhất.

## Dùng trong dự án

Có WebSocket thì chỉ cần server đính kèm giờ gửi vào mỗi tin, một trường số. Ván 1v1 sẽ dùng nó để hai máy cùng đếm ngược tới một thời điểm, và để tính khung hình từ mốc chung như [bài 28](/blogs/telegram-free-run-clock). Không có WebSocket thì header `Date` của mọi phản hồi `fetch` cũng dùng được, nhưng nó chỉ chính xác tới giây.

Đừng dùng đồng hồ này để quyết định điều gì liên quan tới tiền hay thắng thua. Nó để hiển thị cho đúng; quyết định cuối vẫn ở server.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgServerClock.test.ts
import { describe, expect, it } from 'vitest';
import { ServerClock, idToTime } from './tgServerClock';

describe('server clock', () => {
  it('sai số bằng đúng độ trễ nhỏ nhất từng gặp', () => {
    let now = 0;
    const clock = new ServerClock(() => now, 0);
    for (const delay of [300, 80, 900, 40, 2000]) {
      now += 1000;
      clock.onPacket(now - delay + 5000, now); // giờ server = giờ máy + 5000
    }
    expect(clock.serverNow() - now).toBe(5000 - 40);
  });

  it('gói tới muộn không kéo đồng hồ lùi lại, trừ khi server bắt đặt lại', () => {
    const clock = new ServerClock(() => 1000, 0);
    clock.onPacket(6000);
    expect(clock.onPacket(5500)).toBe(false);
    expect(clock.serverNow()).toBe(6000);
    clock.reset(5500);
    expect(clock.serverNow()).toBe(5500);
  });

  it('ID luôn tăng, kể cả khi sinh trong cùng một mili giây', () => {
    const clock = new ServerClock(() => 0, 1_700_000_000_000);
    const ids = Array.from({ length: 50 }, () => clock.nextId());
    expect(ids.every((id, i) => !i || id > ids[i - 1])).toBe(true);
    expect(Math.abs(idToTime(ids[0]) - 1_700_000_000_000)).toBeLessThan(2);
  });
});
```

:::

## So với thư viện và chuẩn web

- **NTP** hỏi nhiều server, trừ vòng đi về và lọc thống kê. Chính xác hơn nhiều, và cần giao thức riêng.
- **Web A** đi đường khác: [updateTimeOffset](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/network/MTProtoState.ts#L834-L862) đặt thẳng độ lệch theo một id mà server vừa xác nhận, rồi kiểm xem id tiếp theo có còn hợp lệ không, nếu không thì bắt đầu phiên mới.
- **`Temporal.Now`** đọc đồng hồ máy, nên vẫn cần độ lệch này.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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

- **#43 Giờ server suy từ mọi gói tin** (bài này)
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
