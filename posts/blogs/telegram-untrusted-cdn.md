---
title: 'Học từ Telegram #47: Để file ở CDN mà không cần tin CDN'
description: 'Kênh triệu người xem thì file nằm ở CDN nước khác. Telegram đưa CDN bản mã hoá, giữ khoá và mã băm ở server gốc, và client tự kiểm từng khúc trước khi dùng.'
date: '2027-01-01T08:44'
series: telegram
seriesOrder: 47
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-untrusted-cdn.png
tags: ['telegram', 'security', 'cdn', 'webcrypto', 'download', 'streaming']
---

Một video đăng lên kênh năm triệu người theo dõi. Phát từ trung tâm dữ liệu gốc thì nghẽn, phải đặt bản sao ở máy chủ gần người xem. Những máy chủ đó có thể do bên khác vận hành, ở nơi mình không kiểm soát. Nếu họ tò mò xem file thì sao? Nếu họ sửa file thì sao?

Telegram coi CDN là **máy chủ không đáng tin** và thiết kế để điều đó không quan trọng. CDN chỉ giữ những byte vô nghĩa, và sửa một byte là bị phát hiện ở đúng khúc đó. Trên web, ý này làm được trọn vẹn bằng WebCrypto trong chưa tới 50 dòng.

> [!TIP]
> **Tóm tắt**
> - File được mã hoá **một lần** rồi đẩy lên CDN. Khoá không bao giờ tới CDN.
> - Client xin server gốc một tấm "vé": khoá, IV và mã băm từng khúc. Vé vài trăm byte, file vài trăm megabyte.
> - Mã hoá kiểu **CTR** nên giải được từ giữa file: bộ đếm = vị trí chia 16. Vẫn tua và tải song song được.
> - Kiểm mã băm **từng khúc**, trước khi đưa cho ai dùng.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-untrusted-cdn" title="Demo tg-untrusted-cdn" loading="lazy" style="height: 670px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-untrusted-cdn" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgCdnFile.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgCdnFile.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bên trái là những gì CDN đang giữ, vẽ thành ảnh: nhiễu. Bấm **Tải từ CDN** để thấy các khúc về theo thứ tự ngẫu nhiên và ảnh hiện dần bên phải. Bấm **CDN sửa trộm một đoạn** rồi tải lại: đúng một khúc bị từ chối, các khúc khác vẫn dùng được.

## Telegram làm thế nào?

### Server gốc chuyển hướng

Client luôn hỏi server gốc trước. File đang nóng thì câu trả lời không phải dữ liệu mà là `upload.fileCdnRedirect`. [FileDownloader::should_restart_part](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/files/FileDownloader.cpp#L75-L107) trong TDLib lấy từ đó mọi thứ cần để không phải tin CDN:

```cpp
cdn_encryption_key_ = file->encryption_key_.as_slice().str();
cdn_encryption_iv_ = file->encryption_iv_.as_slice().str();
TRY_STATUS(add_hash_info(file->file_hashes_));
```

`need_check_` bật lên cùng lúc với `use_cdn_`: tải từ CDN là bắt buộc kiểm.

### Giải mã từ giữa file

Mỗi khúc về, [process_part](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/files/FileDownloader.cpp#L263-L274) đặt vị trí khúc chia 16 vào bốn byte cuối của IV rồi giải AES-CTR. Đoạn dịch bit dài trong code chỉ là đảo thứ tự byte sang big-endian. Nhờ vậy mười khúc tải song song giải độc lập nhau.

### Kiểm trước khi báo "sẵn sàng"

[check_loop](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/files/FileDownloader.cpp#L338-L384) đọc lại khúc đã ghi xuống đĩa, băm SHA-256 và so:

```cpp
if (hash != it->hash) {
  ...
  return Status::Error("Hash mismatch");
}
checked_prefix_size = end_offset;
```

`checked_prefix_size` là chỗ hay: phần **đã kiểm** tính riêng với phần **đã tải**. Chưa có mã băm của khúc tiếp theo thì hỏi server gốc ([upload.getFileHashes](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/files/FileDownloader.cpp#L386-L393)), chứ không đoán.

Web A chưa đi đường này: gặp câu trả lời chuyển hướng thì nó [báo lỗi "CDN download not supported"](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/gramjs/client/downloadFile.ts#L287-L289). Nên bài này là bản web của một ý tưởng hiện chỉ có ở app cài máy.

## Cơ chế bên dưới

```mermaid
sequenceDiagram
  participant C as Máy bạn
  participant O as Server gốc (tin được)
  participant E as CDN (không tin)
  C->>O: cho tôi file X
  O->>C: vé: khoá, IV, mã băm từng khúc
  C->>E: byte 32768 tới 49151
  E->>C: bản mã
  Note over C: giải mã, băm, so với vé
```

AES-CTR không mã hoá trực tiếp dữ liệu. Nó mã hoá các số đếm 0, 1, 2… để ra một dòng byte ngẫu nhiên, rồi XOR với dữ liệu. Muốn giải khúc ở byte 32768 thì chỉ cần bắt đầu đếm từ 2048.

Cái giá của CTR: sửa một bit trong bản mã là lật đúng bit đó trong bản rõ, không có gì báo lỗi. CTR **che** chứ không **bảo vệ**. Vì vậy phần mã băm không phải thêm cho chắc, nó là một nửa của thiết kế.

## Viết lại

Bộ đếm cho một vị trí bất kỳ:

```ts title=src/lib/tgCdnFile.ts
/** AES-CTR: bộ đếm của đoạn bắt đầu ở byte `offset` là offset / 16, nên giải mã được từ giữa file. */
export function counterAt(iv: Uint8Array, offset: number) {
  if (offset % 16) throw new Error('Đoạn phải bắt đầu ở bội của 16 byte');
  const counter = new Uint8Array(iv);
  new DataView(counter.buffer).setUint32(12, offset / 16);
  return counter;
}
```

Mở một khúc:

```ts title=src/lib/tgCdnFile.ts
/** Client: lấy một đoạn bất kỳ từ CDN, giải mã, so mã băm rồi mới đưa cho ai dùng. */
export async function openChunk(ticket: Ticket, index: number, fetchRange: (start: number, end: number) => Promise<Uint8Array<ArrayBuffer>>) {
  const start = index * ticket.chunkSize;
  const end = Math.min(ticket.size, start + ticket.chunkSize);
  const data = await fetchRange(start, end);
  const plain = new Uint8Array(await crypto.subtle.decrypt(ctr(ticket.iv, start), await importKey(ticket.key), data));
  if (plain.length !== end - start || (await sha256(plain)) !== ticket.hashes[index]) throw new TamperedError(`Đoạn ${index} không khớp mã băm`);
  return plain;
}
```

::: spoiler Xem toàn bộ src/lib/tgCdnFile.ts

```ts title=src/lib/tgCdnFile.ts
/**
 * Để file ở một máy chủ không đáng tin: nó chỉ giữ bản mã hoá, còn khoá và mã băm từng đoạn lấy từ server gốc.
 * Theo cách TDLib tải file qua CDN (td/telegram/files/FileDownloader.cpp). Viết lại từ đầu bằng WebCrypto.
 */
export interface Ticket {
  size: number;
  chunkSize: number;
  key: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  /** SHA-256 của từng đoạn sau khi giải mã */
  hashes: string[];
}

const toHex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (data: Uint8Array<ArrayBuffer>) => toHex(await crypto.subtle.digest('SHA-256', data));
const importKey = (key: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', key, 'AES-CTR', false, ['encrypt', 'decrypt']);

/** AES-CTR: bộ đếm của đoạn bắt đầu ở byte `offset` là offset / 16, nên giải mã được từ giữa file. */
export function counterAt(iv: Uint8Array, offset: number) {
  if (offset % 16) throw new Error('Đoạn phải bắt đầu ở bội của 16 byte');
  const counter = new Uint8Array(iv);
  new DataView(counter.buffer).setUint32(12, offset / 16);
  return counter;
}

const ctr = (iv: Uint8Array, offset: number) => ({ name: 'AES-CTR', counter: counterAt(iv, offset), length: 32 });

/** Server gốc: mã hoá một lần, đưa bản mã cho CDN, giữ lại tấm vé. */
export async function seal(file: Uint8Array<ArrayBuffer>, chunkSize: number): Promise<{ sealed: Uint8Array<ArrayBuffer>; ticket: Ticket }> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(16));
  iv.fill(0, 12); // bốn byte cuối để dành cho bộ đếm
  const sealed = new Uint8Array(await crypto.subtle.encrypt(ctr(iv, 0), await importKey(key), file));
  const hashes: string[] = [];
  for (let offset = 0; offset < file.length; offset += chunkSize) hashes.push(await sha256(file.slice(offset, offset + chunkSize)));
  return { sealed, ticket: { size: file.length, chunkSize, key, iv, hashes } };
}

export class TamperedError extends Error {}

/** Client: lấy một đoạn bất kỳ từ CDN, giải mã, so mã băm rồi mới đưa cho ai dùng. */
export async function openChunk(ticket: Ticket, index: number, fetchRange: (start: number, end: number) => Promise<Uint8Array<ArrayBuffer>>) {
  const start = index * ticket.chunkSize;
  const end = Math.min(ticket.size, start + ticket.chunkSize);
  const data = await fetchRange(start, end);
  const plain = new Uint8Array(await crypto.subtle.decrypt(ctr(ticket.iv, start), await importKey(ticket.key), data));
  if (plain.length !== end - start || (await sha256(plain)) !== ticket.hashes[index]) throw new TamperedError(`Đoạn ${index} không khớp mã băm`);
  return plain;
}
```

:::

## Đi qua code

- **`openChunk` không trả dữ liệu khi sai**, nó ném lỗi. Không có đường nào để dữ liệu chưa kiểm lọt ra ngoài.
- **Kiểm cả độ dài.** CDN trả thiếu byte ở cuối khúc thì mã băm cũng sai, nhưng viết rõ ra dễ đọc hơn.
- **`iv.fill(0, 12)`** chừa bốn byte cuối cho bộ đếm. 2³² khối 16 byte là 64GB, đủ cho một file.
- **`length: 32`** trong tham số WebCrypto nói bộ đếm dài 32 bit, khớp với bốn byte đó.
- **Mã băm tính trên bản rõ.** Băm bản mã cũng được, và phát hiện sớm hơn một bước.

**Khác bản gốc:** TDLib băm khi đọc lại từ đĩa; bản này băm trong bộ nhớ. Bỏ phần CDN chưa có file nên phải nhờ server gốc đẩy lên.

## Edge case và cạm bẫy

- **Không dùng lại cặp khoá và IV** cho file khác. Hai bản mã cùng dòng byte, XOR với nhau là ra XOR của hai bản rõ. Mỗi file một khoá mới, như `seal` làm.
- **CDN biết ai tải file nào và lúc nào**, chỉ không biết trong đó có gì.
- **Ai có vé thì có file.** Khoá giống nhau cho mọi người xem, nên cách này chỉ hợp với nội dung công khai được phép lan ra.
- **`<img>` và `<video>` không hiểu bản mã.** Ảnh thì giải xong rồi tạo `Blob`. Video thì cần Service Worker trả từng khúc, như [Service Worker trả Range](/blogs/web-service-worker-range-streaming).
- **`crypto.subtle` chỉ có ở HTTPS.**

## Dùng trong dự án

Gói dữ liệu lớn đặt ở kho lưu trữ công cộng rẻ tiền (màn chơi, bộ từ điển, mô hình AI chạy trong trình duyệt) không cần mã hoá, nhưng rất nên kiểm mã băm theo khúc: lỗi truyền hay file bị thay giữa chừng sẽ lộ ra ở đúng khúc hỏng, chỉ phải tải lại khúc đó.

Có mã hoá thì hợp với nội dung chỉ mở vào một thời điểm: đẩy file lên CDN trước, tới giờ mới phát khoá. Cả triệu người mở cùng lúc mà server gốc chỉ phải gửi 32 byte.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgCdnFile.test.ts
import { describe, expect, it } from 'vitest';
import { TamperedError, openChunk, seal } from './tgCdnFile';

const file = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31) % 251);
const serve = (bytes: Uint8Array<ArrayBuffer>) => async (start: number, end: number) => bytes.slice(start, end);

describe('file trên CDN không đáng tin', () => {
  it('mở được từng đoạn theo thứ tự bất kỳ', async () => {
    const { sealed, ticket } = await seal(file, 16_384);
    for (const index of [5, 0, 6, 2]) {
      const chunk = await openChunk(ticket, index, serve(sealed));
      const start = index * 16_384;
      expect([...chunk]).toEqual([...file.slice(start, start + 16_384)]);
    }
  });

  it('CDN sửa một bit thì chỉ đoạn đó bị từ chối', async () => {
    const { sealed, ticket } = await seal(file, 16_384);
    sealed[20_000] ^= 1;
    await expect(openChunk(ticket, 1, serve(sealed))).rejects.toBeInstanceOf(TamperedError);
    await openChunk(ticket, 0, serve(sealed));
  });

  it('CDN trả thiếu byte thì cũng bị từ chối', async () => {
    const { sealed, ticket } = await seal(file, 16_384);
    await expect(openChunk(ticket, 0, async (start, end) => sealed.slice(start, end - 1))).rejects.toBeInstanceOf(TamperedError);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Subresource Integrity** (`integrity="sha384-…"`) kiểm script và CSS từ CDN, nhưng kiểm **cả file** một lần sau khi tải xong, và không che nội dung.
- **BitTorrent** kiểm từng mảnh bằng mã băm trong file .torrent, đúng ý tưởng này.
- **AES-GCM** vừa che vừa chống sửa, nhưng mỗi khúc phải kèm thẻ 16 byte và một IV riêng. CTR cộng với danh sách mã băm cho phép chọn ranh giới khúc tuỳ ý.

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

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- **#47 Để file ở CDN mà không cần tin CDN** (bài này)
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
