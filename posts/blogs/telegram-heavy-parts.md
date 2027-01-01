---
title: 'Học từ Telegram #81: Giữ dòng, thả phần nặng của dòng đã cuộn xa'
description: 'Cuộn qua 100 ảnh là 214 MB ảnh đã giải mã nằm trong RAM. Telegram Desktop cho mỗi dòng tự khai khi nó ôm thứ gì nặng, và thả mọi thứ nằm ngoài hai màn hình. Cùng đoạn cuộn đó chỉ còn 17 MB.'
date: '2027-01-01T14:44'
series: telegram
seriesOrder: 81
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-heavy-parts.png
tags: ['telegram', 'performance', 'memory', 'virtualization', 'images']
---

Một ảnh 960×540 nặng chừng 80 KB trên mạng. Giải mã xong nó là 960 × 540 × 4 byte, tức 2,1 MB. Cuộn qua 100 ảnh là hơn 200 MB, và trên điện thoại thì hệ điều hành giết tab trước khi bạn kịp cuộn tiếp.

Ảo hoá danh sách giải quyết DOM: dòng ở xa không có phần tử nào. Nhưng nhiều thứ nặng **không nằm trong DOM**: `ImageBitmap`, canvas dựng sẵn, khung sticker, `AudioBuffer`, blob URL. Chúng nằm trong cache của bạn và không ai thả giúp.

> [!TIP]
> **Tóm tắt**
> - Chia mỗi dòng làm hai: phần **nhẹ** (kích thước, chữ, id) giữ mãi, phần **nặng** (ảnh đã giải mã) dựng lại được.
> - Dòng nào vừa nạp thứ nặng thì **tự đăng ký**. Danh sách đăng ký chỉ dài bằng số dòng đang nặng.
> - Mỗi lần cuộn, thả những dòng nằm ngoài **hai màn hình** mỗi phía.
> - Thả không được đổi chiều cao dòng, nếu không trang sẽ nhảy.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-heavy-parts" title="Demo tg-heavy-parts" loading="lazy" style="height: 660px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-heavy-parts" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgHeavyParts.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgHeavyParts.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Cuộn qua 100 ảnh** và nhìn ô "bộ nhớ ảnh đang giữ": nó đứng ở khoảng 17 MB. Bỏ tích ô thả phần nặng rồi cuộn lại: 214 MB. Cả hai lần đều giải mã 103 ảnh, vì chưa quay lại ảnh nào.

## Telegram làm thế nào?

### Dòng tự khai báo

Telegram Desktop giữ một tập hợp các dòng đang nặng. [registerHeavyViewPart](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/data/data_session.cpp#L2756-L2762) thêm vào, `unregisterHeavyViewPart` bỏ ra. Dòng tự gọi khi nó vừa nạp ảnh.

Thế nào là nặng thì mỗi loại tự trả lời. [Element::hasHeavyPart](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/history/view/history_view_element.cpp#L3029-L3034) hỏi emoji động, hỏi phần media, hỏi bài viết dài. Với ảnh:

```cpp
bool Photo::hasHeavyPart() const {
	return (_spoiler && _spoiler->animation) || _streamed || _dataMedia;
}
```

Gần như loại tin nào có ảnh, video hay hiệu ứng cũng tự viết `hasHeavyPart` của mình.

### Hai màn hình

[unloadHeavyViewParts](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/data/data_session.cpp#L2790-L2815) chạy mỗi khi vùng nhìn thấy đổi:

```cpp
const auto height = visibleBottom - visibleTop;
const auto from = visibleTop - kUnloadHeavyPartsPages * height;
const auto till = visibleBottom + kUnloadHeavyPartsPages * height;
```

`kUnloadHeavyPartsPages = 2`. Nó chỉ duyệt tập hợp các dòng đang nặng. Chat có 50.000 tin đã nạp thì vòng lặp này vẫn chỉ vài chục vòng.

### Thả cái gì

[Photo::unloadHeavyPart](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/history/view/media/history_view_photo.cpp#L295-L304) dừng hoạt hình, bỏ tham chiếu tới dữ liệu ảnh, xoá ảnh đã dựng sẵn cho đúng kích thước bong bóng. Nó **không** đụng tới chiều rộng, chiều cao hay vị trí. Ảnh trên đĩa vẫn còn, cuộn lại thì giải mã lại.

Cùng một tư tưởng có ở trình phát video: [media_streaming_reader](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_reader.cpp#L20-L30) chỉ giữ `kSlicesInMemory = 2` lát của file đang xem, dù file dài bao nhiêu.

## Cơ chế bên dưới

Đo trong demo, cuộn qua 100 ảnh 960×540, khung nhìn cao 380 điểm:

| | lúc cao nhất | số lần giải mã |
| --- | --- | --- |
| giữ tất cả | 214 MB | 103 |
| thả ngoài 2 màn hình | 17 MB | 103 |

Con số MB là tổng kích thước các `ImageBitmap` đang giữ, tính theo rộng × cao × 4. Trình duyệt có thể tốn hơn hoặc ít hơn bên trong, và JavaScript không đo được phần đó.

Vì sao hai màn hình? Người đọc hay cuộn lên xem lại một chút. Giữ sát quá thì mỗi lần như vậy là một lần giải mã lại và một nháy trống. Giữ rộng quá thì tốn RAM. Hai màn hình mỗi phía là tổng cộng năm màn hình, và con số này **không tăng theo độ dài danh sách**.

## Viết lại

```ts title=src/lib/tgHeavyParts.ts
/** Dòng tự báo khi nó vừa nạp phần nặng. */
register(row: Row) {
  this.heavy.add(row);
}

/** Gọi khi cuộn. Chi phí theo số dòng đang nặng, không theo độ dài danh sách. */
scrolled(top: number, bottom: number) {
  const margin = this.pages * (bottom - top);
  for (const row of this.heavy) {
    if (row.bottom >= top - margin && row.top <= bottom + margin) continue;
    this.heavy.delete(row);
    row.unload();
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgHeavyParts.ts

```ts title=src/lib/tgHeavyParts.ts
/**
 * Mỗi dòng trong danh sách có phần nhẹ (kích thước, chữ) giữ mãi, và phần nặng (ảnh đã giải mã) chỉ giữ quanh
 * vùng đang xem. Theo ý tưởng registerHeavyViewPart / unloadHeavyViewParts của Telegram Desktop. Viết lại từ đầu.
 */
export interface HeavyRow {
  top: number;
  bottom: number;
  /** thả phần nặng. Chiều cao không được đổi. */
  unload(): void;
}

export class HeavyParts<Row extends HeavyRow> {
  /** CHỈ những dòng đang giữ thứ gì nặng, không phải cả danh sách */
  private heavy = new Set<Row>();
  private pages: number;

  /** pages: giữ thêm bao nhiêu màn hình ở mỗi phía */
  constructor(pages = 2) {
    this.pages = pages;
  }

  get size() {
    return this.heavy.size;
  }

  /** Dòng tự báo khi nó vừa nạp phần nặng. */
  register(row: Row) {
    this.heavy.add(row);
  }
  forget(row: Row) {
    this.heavy.delete(row);
  }

  /** Gọi khi cuộn. Chi phí theo số dòng đang nặng, không theo độ dài danh sách. */
  scrolled(top: number, bottom: number) {
    const margin = this.pages * (bottom - top);
    for (const row of this.heavy) {
      if (row.bottom >= top - margin && row.top <= bottom + margin) continue;
      this.heavy.delete(row);
      row.unload();
    }
  }

  clear() {
    for (const row of this.heavy) row.unload();
    this.heavy.clear();
  }
}
```

:::

## Đi qua code

- **Lề tính theo màn hình, không theo điểm ảnh.** Cửa sổ cao thì giữ nhiều hơn, tự nhiên đúng.
- **Xoá khỏi `Set` trong lúc duyệt** là an toàn trong JavaScript: phần tử đã xoá không được ghé lại.
- **`unload` do dòng tự viết.** Lớp này không biết bên trong có gì. Với ảnh thì là `bitmap.close()`, với blob URL là `URL.revokeObjectURL`.
- **Gọi `register` khi nạp *xong*.** Người dùng có thể đã cuộn đi trong lúc chờ. Lần `scrolled` kế tiếp sẽ thả nó ngay, nên đừng bỏ qua lần gọi đó.

**Khác bản gốc:** Desktop có một tập hợp chung cho mọi khung chat đang mở, và phân biệt chúng bằng `delegate`. Bản của tôi mỗi danh sách một cái.

## Edge case và cạm bẫy

- **Kết quả về muộn.** Cuộn vèo qua, ảnh giải mã xong khi dòng đã ở xa và `scrolled` không chạy nữa vì đã dừng cuộn. Dòng đó sẽ giữ ảnh tới lần cuộn sau. Kiểm vị trí một lần khi nạp xong.
- **Dùng sau khi đã `close()`.** Vẽ một `ImageBitmap` đã đóng sẽ ném lỗi. Đặt `row.bitmap = undefined` cùng lúc.
- **Thứ đang phát thì đừng thả.** Video hay giọng nói đang chạy mà người dùng cuộn đi vẫn phải tiếp tục. Telegram kiểm điều này trong từng loại media.
- **Cuộn bằng cách nhảy** (bấm tới ngày cũ) bỏ lại cả cụm dòng phía sau. Vẫn đúng, vì vòng lặp xét mọi dòng đang nặng chứ không chỉ dòng vừa rời màn hình.

## Dùng trong dự án

Thử trên app của bạn: mở trang có nhiều ảnh, cuộn hết, rồi xem cột *Memory footprint* trong Task Manager của Chrome. Nếu nó chỉ tăng mà không giảm thì có gì đó đang giữ.

Với thẻ `<img>` bình thường, trình duyệt **tự** thả ảnh đã giải mã khi cần. Đừng viết thêm gì. Kỹ thuật này dành cho thứ bạn tự giữ: bitmap trong `Map`, canvas dựng sẵn, biểu đồ, cảnh WebGL, bản đồ con trong từng dòng.

Cũng khuôn đó cho tab: tab mở hơn 10 phút trước thì thả biểu đồ, giữ bộ lọc và vị trí cuộn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgHeavyParts.test.ts
import { describe, expect, it } from 'vitest';
import { HeavyParts } from './tgHeavyParts';

describe('HeavyParts', () => {
  it('cuộn hết một nghìn dòng, lúc nào cũng chỉ giữ quanh màn hình', () => {
    const heavy = new HeavyParts(2);
    let loaded = 0;
    let most = 0;
    const rows = Array.from({ length: 1000 }, (_, i) => ({ top: i * 100, bottom: i * 100 + 100, unload: () => void loaded-- }));
    for (let top = 0; top < 99_000; top += 100) {
      for (const row of rows.slice(top / 100, top / 100 + 5)) {
        if (!heavy['heavy'].has(row)) loaded++;
        heavy.register(row);
      }
      heavy.scrolled(top, top + 500);
      most = Math.max(most, loaded);
    }
    expect(most).toBeLessThan(5 * 5 + 1); // màn hình đang xem cộng hai màn mỗi phía
    heavy.clear();
    expect(loaded).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **[Facebook #139](/blogs/facebook-object-canvas-pools)** dùng lại canvas từ một cái bể thay vì thả hẳn. Hai cách ghép được: thả vào bể.
- **LRU theo số byte** chặn được tổng dung lượng nhưng không biết dòng nào đang được nhìn. Danh sách quá dài trong một màn hình sẽ khiến nó thả nhầm thứ đang hiện.
- **`WeakRef`** nghe hợp mà không dùng được: bạn không quyết định được lúc nào nó biến mất, và bộ dọn rác không biết một `ImageBitmap` nhỏ xíu trong JavaScript đang giữ 2 MB ở nơi khác.

## Nguồn

Đọc từ [Telegram Desktop](https://github.com/telegramdesktop/tdesktop/tree/2955f0e9e3) (giấy phép GPL-3.0 kèm ngoại lệ OpenSSL), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#81 Thả phần nặng của dòng đã cuộn xa** (bài này)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
