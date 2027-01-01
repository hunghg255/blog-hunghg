---
title: 'Học từ Telegram #49: Hỏi "có gì đổi không" bằng một con số'
description: 'Mở app, Telegram phải biết sticker, gif, chat hay dùng có đổi không. Client gửi một số 64 bit tính từ bản đang giữ, server đáp "chưa đổi" và không gửi gì thêm.'
date: '2027-01-01T08:48'
series: telegram
seriesOrder: 49
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-list-hash.png
tags: ['telegram', 'networking', 'caching', 'sync', 'hash']
---

Mỗi lần mở app, Telegram cần đồng bộ hơn chục danh sách: bộ sticker đã cài, sticker gần đây, gif đã lưu, chat hay dùng. Gần như lần nào cũng chưa có gì đổi. Tải lại hết là phí; lưu phiên bản cho từng danh sách của từng người thì server phải nhớ thêm.

Cách của Telegram không cần ai nhớ gì thêm: client **tính một con số từ những gì nó đang giữ** rồi gửi kèm câu hỏi. Server tính con số đó từ dữ liệu của mình. Trùng thì trả lời một câu "chưa đổi". Hàm tính dài bốn dòng.

> [!TIP]
> **Tóm tắt**
> - Băm cả danh sách thành một số 64 bit. Đổi thứ tự, thêm, bớt đều ra số khác.
> - Không cần server lưu phiên bản, và tự sửa được khi client lưu sai vì lỗi cũ.
> - Băm **id và phiên bản** của phần tử. Chỉ băm id thì sửa nội dung không ai biết.
> - Số 0 để dành cho "tôi chưa có gì".

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-list-hash" title="Demo tg-list-hash" loading="lazy" style="height: 620px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-list-hash" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgListHash.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgListHash.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đồng bộ** lần đầu: tải cả danh sách. Bấm thêm vài lần: mỗi lần chỉ vài byte. Rồi cho server đổi chỗ, đổi tên hoặc xoá một bộ, và đồng bộ lại. So hai ô byte ở dưới.

## Telegram làm thế nào?

### Bốn dòng

[get_vector_hash](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/misc.cpp#L312-L321) trong TDLib:

```cpp
uint64 acc = 0;
for (auto number : numbers) {
  acc ^= acc >> 21;
  acc ^= acc << 35;
  acc ^= acc >> 4;
  acc += number;
}
```

Ba phép dịch trộn tổng cũ, rồi mới cộng số mới. Không có bước trộn thì đây chỉ là phép cộng, và đổi chỗ hai phần tử ra cùng kết quả. Với danh sách sticker, **thứ tự là dữ liệu**: người dùng kéo bộ yêu thích lên đầu là một thay đổi thật.

### Gửi đi và nhận về

Ví dụ với danh sách chat hay dùng: [TopDialogManager](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.cpp#L517) gửi `get_vector_hash(peer_ids)` kèm câu hỏi. Câu trả lời có ba loại, và loại đầu tiên được [xử lý](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/TopDialogManager.cpp#L535-L538) bằng đúng một comment:

```cpp
case telegram_api::contacts_topPeersNotModified::ID:
  // nothing to do
  break;
```

Cùng hàm băm này được gọi ở khắp nơi trong TDLib: sticker, gif đã lưu, phản ứng, danh sách thành viên. Mỗi danh sách tự quyết định đưa những số nào vào.

## Cơ chế bên dưới: ETag mà phía client tự tính

HTTP có sẵn ý này: server gửi `ETag`, client gửi lại trong `If-None-Match`, trùng thì trả `304`. Khác nhau ở chỗ ai tính:

| | ETag | Băm danh sách |
| --- | --- | --- |
| Ai tạo con số | server, client chỉ giữ hộ | cả hai cùng tính |
| Client sửa bản cục bộ (kéo sticker lên đầu, server đã biết) | ETag cũ, phải tải lại | tính lại là trùng ngay |
| Bản lưu ở client bị lỗi, thiếu phần tử | vẫn 304, sai mãi | số khác, tự tải lại |
| Hàm băm | riêng của server | là một phần của giao thức, không đổi được |

Hàng thứ ba đáng giá nhất. Con số tính từ **thứ đang thật sự có** nên mọi sai lệch đều tự lộ ra.

## Viết lại

```ts title=src/lib/tgListHash.ts
/** Mỗi bước trộn tổng cũ rồi mới cộng số mới, nên đổi chỗ hai phần tử là ra kết quả khác. */
export function listHash(numbers: Iterable<bigint | number>) {
  let acc = 0n;
  for (const number of numbers) {
    acc ^= acc >> 21n;
    acc ^= u64(acc << 35n);
    acc ^= acc >> 4n;
    acc = u64(acc + BigInt(number));
  }
  return acc;
}

/** Băm cả id lẫn phiên bản: chỉ băm id thì sửa tên một bộ sticker sẽ không ai biết. */
export const itemsHash = (items: readonly Item[]) => listHash(items.flatMap((item) => [item.id, item.version]));

export function answer<T extends Item>(current: readonly T[], clientHash: bigint): Reply<T> {
  // 0 nghĩa là "tôi chưa có gì". Danh sách rỗng cũng băm ra 0, nên phải xét riêng
  if (clientHash !== 0n && clientHash === itemsHash(current)) return { kind: 'notModified' };
  return { kind: 'full', items: [...current] };
}
```

::: spoiler Xem toàn bộ src/lib/tgListHash.ts

```ts title=src/lib/tgListHash.ts
/**
 * Một số 64 bit đại diện cho cả danh sách: client gửi số này, server trả lời "không đổi" nếu trùng.
 * Cùng kiểu với get_vector_hash của TDLib (td/telegram/misc.cpp). Hằng số dịch bit là của giao thức Telegram.
 */
const u64 = (value: bigint) => BigInt.asUintN(64, value);

/** Mỗi bước trộn tổng cũ rồi mới cộng số mới, nên đổi chỗ hai phần tử là ra kết quả khác. */
export function listHash(numbers: Iterable<bigint | number>) {
  let acc = 0n;
  for (const number of numbers) {
    acc ^= acc >> 21n;
    acc ^= u64(acc << 35n);
    acc ^= acc >> 4n;
    acc = u64(acc + BigInt(number));
  }
  return acc;
}

export interface Item {
  id: number;
  /** tăng mỗi khi nội dung phần tử đổi */
  version: number;
}

/** Băm cả id lẫn phiên bản: chỉ băm id thì sửa tên một bộ sticker sẽ không ai biết. */
export const itemsHash = (items: readonly Item[]) => listHash(items.flatMap((item) => [item.id, item.version]));

export type Reply<T> = { kind: 'notModified' } | { kind: 'full'; items: T[] };

export function answer<T extends Item>(current: readonly T[], clientHash: bigint): Reply<T> {
  // 0 nghĩa là "tôi chưa có gì". Danh sách rỗng cũng băm ra 0, nên phải xét riêng
  if (clientHash !== 0n && clientHash === itemsHash(current)) return { kind: 'notModified' };
  return { kind: 'full', items: [...current] };
}
```

:::

## Đi qua code

- **BigInt và `asUintN(64, …)`** vì số nguyên của JavaScript chỉ chính xác tới 53 bit. Phép dịch trái của BigInt không tự cắt, phải cắt tay.
- **`itemsHash` đưa cả `version`.** Đổi tên một bộ sticker thì id giữ nguyên. Telegram cũng vậy: mỗi bộ sticker có trường `hash` riêng đổi theo nội dung.
- **Số 0 xét riêng.** Danh sách rỗng băm ra 0, và client mới cài cũng gửi 0. Nếu không xét riêng, server có danh sách rỗng sẽ trả "chưa đổi" cho máy chưa có gì; ở đây kết quả tình cờ vẫn đúng, nhưng giao diện không phân biệt được "rỗng" với "chưa tải".

**Khác bản gốc:** hằng số dịch bit giữ nguyên vì đó là giao thức công khai. Cách chọn số đưa vào băm là của riêng demo.

## Edge case và cạm bẫy

- **Trùng ngẫu nhiên:** 64 bit thì coi như không xảy ra. Nhưng hàm này **không chống người cố ý**; ai chọn được id phần tử thì tạo ra va chạm dễ dàng. Đừng dùng nó để chứng minh điều gì.
- **Khoảng trống:** số 64 bit qua JSON phải gửi dạng chuỗi, nếu không `JSON.parse` làm tròn mất.
- **Danh sách rất dài, đổi liên tục** thì cách này tải lại tất cả chỉ vì một phần tử. Lúc đó chia thành nhiều khúc, hoặc dùng cây như [bài 48](/blogs/telegram-merkle-proof).
- **Hai bên phải sắp xếp như nhau.** Với tập hợp không có thứ tự, hãy sắp theo id trước khi băm.

## Dùng trong dự án

Hợp với dữ liệu nhỏ tới vừa, đổi chậm, hỏi thường xuyên: cài đặt, danh mục, quyền của người dùng, cờ tính năng. Gửi mã băm của nhiều danh sách trong **một request lúc mở app**, nhận về chỉ những danh sách đã đổi.

Nếu API đang chạy qua HTTP và chỉ client đọc, `ETag` là đủ và không phải viết gì.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgListHash.test.ts
import { describe, expect, it } from 'vitest';
import { answer, itemsHash, listHash } from './tgListHash';

const items = [
  { id: 11, version: 1 },
  { id: 22, version: 1 },
  { id: 33, version: 4 },
];

describe('list hash', () => {
  it('đổi thứ tự, đổi phiên bản, bớt phần tử đều ra số khác', () => {
    const base = itemsHash(items);
    expect(itemsHash([items[1], items[0], items[2]]) === base).toBe(false);
    expect(itemsHash([{ id: 11, version: 2 }, items[1], items[2]]) === base).toBe(false);
    expect(itemsHash(items.slice(0, 2)) === base).toBe(false);
    expect(itemsHash(structuredClone(items)) === base).toBe(true);
  });

  it('luôn nằm trong 64 bit', () => {
    expect(listHash(Array.from({ length: 1000 }, (_, i) => i * 7919)) < 1n << 64n).toBe(true);
  });

  it('chỉ trả danh sách khi cần', () => {
    expect(answer(items, itemsHash(items)).kind).toBe('notModified');
    expect(answer(items, 0n).kind).toBe('full');
    expect(answer([], itemsHash([])).kind).toBe('full');
  });
});
```

:::

## So với thư viện và chuẩn web

- **`ETag` / `If-None-Match`** đã nói ở trên. `fetch` tự xử lý khi để `cache: 'default'` hoặc `'no-cache'`.
- **SWR và TanStack Query** so sâu kết quả để khỏi render lại, nhưng dữ liệu vẫn phải tải về.
- **rsync** dùng mã băm lăn để tìm phần khác nhau trong file lớn, bước tiếp theo khi "khác là tải lại hết" trở nên quá phí.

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
- **#49 Hỏi “có gì đổi không” bằng một con số** (bài này)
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
