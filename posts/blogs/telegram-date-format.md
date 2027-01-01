---
title: 'Học từ Telegram #75: toLocaleTimeString trong vòng lặp, và cái giá của việc dựng lại bộ định dạng'
description: 'Định dạng giờ cho 2.000 tin bằng toLocaleTimeString mất hơn 100 ms, lấy bộ định dạng ra ngoài thì còn dưới 2 ms. Telegram Web A giữ hai tầng cache. Đo thử thì tầng thứ hai gần như không đáng.'
date: '2027-01-01T14:32'
series: telegram
seriesOrder: 75
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-date-format.png
tags: ['telegram', 'performance', 'intl', 'caching', 'javascript']
---

Có một dòng code mà dự án nào cũng có:

```ts
date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
```

Nó đúng, dễ đọc, và chậm tới mức khó tin. Với 2.000 tin nhắn, Chromium mất 113 ms chỉ để ra chuỗi "14:05". Cùng kết quả, viết khác đi một chút thì còn 1,6 ms.

> [!TIP]
> **Tóm tắt**
> - Phần đắt là **dựng** `Intl.DateTimeFormat`, không phải gọi `format()`. Mỗi lần dựng phải nạp quy tắc ngôn ngữ, lịch và múi giờ.
> - `toLocaleTimeString` có tuỳ chọn thì mỗi lần gọi gần như dựng lại từ đầu.
> - Giữ bộ định dạng trong `Map`, khoá là ngôn ngữ cộng tuỳ chọn. Tốt hơn nữa: lấy nó ra **ngoài vòng lặp**.
> - Cache luôn cả chuỗi kết quả nghe hấp dẫn, nhưng đo ra thì lợi rất ít mà mất nhiều thứ.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-date-format" title="Demo tg-date-format" loading="lazy" style="height: 400px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-date-format" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgDateFormat.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgDateFormat.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đo**. Năm dòng ra cùng những chuỗi y hệt nhau. Hai dòng đầu đỏ chót, ba dòng sau ngắn tới mức khó thấy.

## Telegram làm thế nào?

### Web A: hai tầng

[dateFormat.ts](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/localization/dateFormat.ts#L73-L88) khai báo ba thứ: một `Map` giữ `Intl.DateTimeFormat`, một `Map` giữ `Intl.RelativeTimeFormat`, và một bộ nhớ kết quả tối đa 200 chuỗi.

[getDateTimeFormatter](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/localization/dateFormat.ts#L393-L403) là tầng một, đúng mẫu kinh điển:

```ts
const key = `dateTime:${locale}:${timeFormat}:${serializeDateFormatOptions(options)}`;
const cachedFormatter = dateTimeFormatters.get(key);
if (cachedFormatter) {
  return cachedFormatter;
}
```

[serializeDateFormatOptions](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/localization/dateFormat.ts#L482-L488) sắp xếp các tuỳ chọn theo tên trước khi ghép chuỗi, để `{ hour, minute }` và `{ minute, hour }` ra cùng khoá.

[formatAbsoluteDateTime](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/localization/dateFormat.ts#L279-L298) là tầng hai: khoá thêm cả `date.getTime()`, và trúng thì trả luôn chuỗi.

### Xoá khi nào?

[setTimeFormat](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/localization/index.ts#L468-L476) gọi `resetDateFormatCache()` khi người dùng đổi giữa 12 và 24 giờ, và chỗ đổi ngôn ngữ cũng gọi. Quên chỗ này thì app hiện nửa giờ kiểu cũ, nửa kiểu mới.

### Android: mỗi kiểu một ô

Android cũng gặp vấn đề y hệt. [LocaleController](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/messenger/LocaleController.java#L84-L101) không dùng bảng mà có một trường `volatile` cho mỗi kiểu giờ, dựng khi cần lần đầu, với khoá hai lớp. Số kiểu là cố định nên không cần khoá chuỗi nào.

## Cơ chế bên dưới

2.000 tin nhắn, giờ và phút, tiếng Việt:

| cách | Chromium (máy ảo) | Node 22 |
| --- | --- | --- |
| `toLocaleTimeString` có tuỳ chọn | 113 ms | 91 ms |
| `new Intl.DateTimeFormat` mỗi lần | 103 ms | 87 ms |
| tìm bộ định dạng trong `Map` mỗi lần | 2,8 ms | 4,7 ms |
| lấy bộ định dạng một lần, ngoài vòng lặp | 1,6 ms | 1,3 ms |
| cache kết quả, trúng 100% | 1,1 ms | 2,3 ms |
| cache kết quả, lần đầu (trượt hết) | | 16,4 ms |

Từ dòng hai xuống dòng bốn là 60 lần. Đó là cả câu chuyện.

Ba dòng cuối thì đáng nghĩ. Gọi `format()` chỉ mất chừng 0,7 micro giây. Còn để **hỏi** cache kết quả, bạn phải ghép một chuỗi khoá, băm nó, rồi tìm. Hai việc đó tốn gần bằng nhau. Trúng 100% thì hoà hoặc nhỉnh hơn chút, còn trượt thì đắt gấp mười. Cache của Web A chỉ giữ 200 chuỗi, nên danh sách dài hơn thế sẽ trượt liên tục.

Tôi đo trên V8. Ở JavaScriptCore hay SpiderMonkey, `format()` có thể đắt hơn và cán cân nghiêng khác. Trong app của họ, chuỗi cũng có thể cần thêm bước xử lý mà tôi không đo. Kết luận của tôi chỉ là: **đo trước khi thêm tầng thứ hai**.

## Viết lại

```ts title=src/lib/tgDateFormat.ts
/** Lấy một lần ở ngoài vòng lặp thì bên trong chỉ còn format(). */
formatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const key = keyOf(locale, options);
  let formatter = this.formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    this.formatters.set(key, formatter);
    this.created++;
  }
  return formatter;
}

// { hour, minute } và { minute, hour } phải ra cùng một khoá
const keyOf = (locale: string, options: Intl.DateTimeFormatOptions) => {
  let key = locale;
  for (const name of Object.keys(options).sort()) key += `;${name}=${options[name as keyof Intl.DateTimeFormatOptions]}`;
  return key;
};
```

::: spoiler Xem toàn bộ src/lib/tgDateFormat.ts

```ts title=src/lib/tgDateFormat.ts
/**
 * Định dạng giờ cho danh sách dài: dựng bộ định dạng một lần rồi dùng mãi. Theo ý tưởng cache hai tầng trong
 * util/localization/dateFormat.ts của Telegram Web A. Viết lại từ đầu, tầng kết quả để tuỳ chọn vì nó chỉ có lợi
 * khi format() đắt hơn việc dựng khoá.
 */
export class DateFormats {
  private formatters = new Map<string, Intl.DateTimeFormat>();
  private results = new Map<string, string>();
  private keepResults: number;
  /** số lần phải dựng Intl.DateTimeFormat thật */
  created = 0;

  /** keepResults: giữ bao nhiêu chuỗi kết quả, 0 là không giữ */
  constructor(keepResults = 0) {
    this.keepResults = keepResults;
  }

  /** Lấy một lần ở ngoài vòng lặp thì bên trong chỉ còn format(). */
  formatter(locale: string, options: Intl.DateTimeFormatOptions) {
    const key = keyOf(locale, options);
    let formatter = this.formatters.get(key);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(locale, options);
      this.formatters.set(key, formatter);
      this.created++;
    }
    return formatter;
  }

  format(locale: string, date: Date, options: Intl.DateTimeFormatOptions) {
    if (!this.keepResults) return this.formatter(locale, options).format(date);
    const key = `${date.getTime()}${keyOf(locale, options)}`;
    let text = this.results.get(key);
    if (text === undefined) {
      text = this.formatter(locale, options).format(date);
      // Map nhớ thứ tự thêm vào, nên phần tử đầu là phần tử cũ nhất
      if (this.results.size >= this.keepResults) this.results.delete(this.results.keys().next().value!);
      this.results.set(key, text);
    }
    return text;
  }

  /** Gọi khi đổi ngôn ngữ, đổi kiểu 12/24 giờ, hoặc máy đổi múi giờ: bộ định dạng giữ múi giờ lúc nó được dựng. */
  reset() {
    this.formatters.clear();
    this.results.clear();
  }
}

// { hour, minute } và { minute, hour } phải ra cùng một khoá
const keyOf = (locale: string, options: Intl.DateTimeFormatOptions) => {
  let key = locale;
  for (const name of Object.keys(options).sort()) key += `;${name}=${options[name as keyof Intl.DateTimeFormatOptions]}`;
  return key;
};
```

:::

## Đi qua code

- **Mở `formatter()` ra cho bên ngoài.** Đây là khác biệt chính. Nơi gọi trong vòng lặp lấy một lần rồi dùng, khỏi dựng khoá 2.000 lần.
- **`keepResults` mặc định là 0.** Tầng hai là tuỳ chọn, để bạn bật sau khi đã đo.
- **Bỏ phần tử cũ nhất** nhờ `Map` nhớ thứ tự thêm vào. Đó không phải LRU thật: dùng lại một chuỗi không làm nó trẻ ra.
- **`reset()` cho cả ba trường hợp:** đổi ngôn ngữ, đổi 12/24 giờ, và máy đổi múi giờ.

**Khác bản gốc:** Web A còn có giờ tương đối ("5 phút trước"), chọn kiểu theo độ xa, và ngôn ngữ dự phòng khi mã lạ làm `Intl` ném lỗi.

## Edge case và cạm bẫy

- **Múi giờ bị đóng băng.** `Intl.DateTimeFormat` chốt múi giờ lúc được dựng. Bay từ Hà Nội sang Tokyo với tab vẫn mở, bộ định dạng cũ vẫn ra giờ Hà Nội. Không có sự kiện nào báo đổi múi giờ. So `Intl.DateTimeFormat().resolvedOptions().timeZone` khi tab hiện lại.
- **Ngôn ngữ lạ** như mã rác từ server làm hàm dựng ném `RangeError`. Bọc `try` và lùi về `en`.
- **Ghi cứng `vi-VN`** thì trên máy người dùng nước ngoài vẫn ra kiểu Việt Nam. Truyền `undefined` để theo ngôn ngữ của trình duyệt.
- **Server và client khác múi giờ** sẽ ra hai chuỗi khác nhau, và React báo lỗi hydrate. Truyền `timeZone` cố định, hoặc chỉ định dạng ở client.

## Dùng trong dự án

Tìm trong code: `toLocaleString`, `toLocaleDateString`, `toLocaleTimeString`, `new Intl.` và `Number.prototype.toLocaleString`. Cái nào nằm trong `map`, trong ô của bảng, hay trong component lặp nhiều lần thì đưa ra ngoài:

```ts
const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });
// trong vòng lặp
time.format(date);
```

Một hằng số ở đầu file là đủ cho phần lớn dự án. `Intl.NumberFormat`, `Intl.Collator` cũng vậy: sắp xếp bằng `localeCompare` với nhiều nghìn dòng nên đổi sang `new Intl.Collator('vi').compare`.

## Kiểm thử

Đếm số lần dựng, đừng đo thời gian: test đo thời gian sẽ đỏ thất thường trên máy CI.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgDateFormat.test.ts
import { describe, expect, it } from 'vitest';
import { DateFormats } from './tgDateFormat';

describe('DateFormats', () => {
  it('một bộ định dạng cho nghìn lần gọi, dù thứ tự tuỳ chọn khác nhau', () => {
    const formats = new DateFormats();
    for (let i = 0; i < 1000; i++) {
      const options = i % 2 ? ({ hour: '2-digit', minute: '2-digit' } as const) : ({ minute: '2-digit', hour: '2-digit' } as const);
      formats.format('vi-VN', new Date(i * 6e4), options);
    }
    expect(formats.created).toBe(1);
  });

  it('kết quả giữ lại khớp kết quả tính mới', () => {
    const kept = new DateFormats(3);
    const fresh = new DateFormats();
    for (const day of [1, 2, 3, 4, 1, 2, 9]) {
      const date = new Date(2027, 0, day);
      expect(kept.format('vi-VN', date, { weekday: 'long' })).toBe(fresh.format('vi-VN', date, { weekday: 'long' }));
    }
  });
});
```

:::

## So với thư viện và chuẩn web

- **date-fns và Day.js** tự ghép chuỗi theo mẫu, không qua `Intl`, nên không dính giá này. Đổi lại phải nạp file ngôn ngữ.
- **`formatToParts`** cho từng mảnh để bạn tô riêng giờ và phút. Cùng một bộ định dạng dùng lại được.
- **Temporal** có `toLocaleString` và cùng cái bẫy.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#75 Cái giá của toLocaleTimeString trong vòng lặp** (bài này)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
