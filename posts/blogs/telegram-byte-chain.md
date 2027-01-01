---
title: 'Học từ Telegram #77: Ráp gói mạng từ từng mẩu mà không chép đi chép lại'
description: 'Ghép mỗi mẩu mới vào một mảng lớn hơn nghe vô hại, nhưng một gói 12 MB phải chép 4,4 GB. TDLib giữ nguyên các mẩu thành một chuỗi và chỉ chép đúng một lần. Viết lại cho ReadableStream và WebSocket.'
date: '2027-01-01T14:36'
series: telegram
seriesOrder: 77
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-byte-chain.png
tags: ['telegram', 'performance', 'networking', 'streams', 'memory']
---

Dữ liệu từ mạng không tới theo gói của bạn. Nó tới từng mẩu: 16 KB, rồi 3 KB, rồi 64 KB. Gói tin bắt đầu giữa mẩu này và kết thúc giữa mẩu kia. Việc đầu tiên của mọi giao thức là ráp chúng lại.

Cách ai cũng viết lần đầu:

```ts
buffer = concat(buffer, chunk);
if (buffer.length >= need) { /* lấy gói ra */ }
```

Nó đúng. Với gói nhỏ nó cũng nhanh. Rồi một ngày có người gửi file 12 MB, và trang đứng một giây rưỡi. Mỗi mẩu 16 KB tới là **chép lại toàn bộ** những gì đã nhận. Tổng cộng 4,4 GB cho một gói 12 MB.

> [!TIP]
> **Tóm tắt**
> - Giữ các mẩu trong một danh sách. Mẩu mới tới chỉ là thêm một phần tử, không chép gì.
> - Hỏi "đủ chưa" là so một con số, không cần ghép.
> - Lúc đọc: nằm gọn trong một mẩu thì trả một **khung nhìn** (`subarray`), vắt qua nhiều mẩu thì mới chép, và chép đúng một lần.
> - Đọc xong mẩu nào thả mẩu đó ngay.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-byte-chain" title="Demo tg-byte-chain" loading="lazy" style="height: 460px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-byte-chain" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgByteChain.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgByteChain.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn **1 gói 12 MB** rồi bấm **Đo**. Sau đó thử **4.000 gói, mỗi gói 2 KB**: hai cách gần như hoà. Lỗi này chỉ hiện ra khi gói lớn, nên rất dễ lọt qua lúc thử.

## Telegram làm thế nào?

### Chuỗi mẩu

[ChainBufferWriter](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/buffer.h#L677-L760) và [ChainBufferReader](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/buffer.h#L576-L675) của TDLib là hai đầu của một danh sách liên kết. Mạng ghi vào đuôi, giao thức đọc ở đầu. Mọi lớp ở giữa (TCP, giải mã, HTTP, giải nén) đều nói chuyện bằng chuỗi này.

Chỗ quyết định là [move_as_buffer_slice](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/buffer.h#L651-L662), khi ai đó cần một gói liền mạch:

```cpp
if (begin_.head().size() >= size()) {
  res = begin_.read_as_buffer_slice(size());
} else {
  auto save_size = size();
  res = BufferSlice{save_size};
  advance(save_size, res.as_mutable_slice());
}
```

Gói nằm gọn trong mẩu đầu: trả một lát cắt, không chép byte nào. Vắt qua nhiều mẩu: cấp đúng kích thước rồi chép một lần.

### Biết mình cần bao nhiêu

[read_from_stream](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/TcpTransport.cpp#L19-L47) đọc bốn byte độ dài trên một **bản sao** của vị trí đọc. Chưa đủ dữ liệu thì trả về số byte cần có và để nguyên chuỗi:

```cpp
size_t total_size = data_size + header_size;
if (stream_size < total_size) {
  return total_size;
}
```

Nơi gọi biết con số đó, và không gọi lại cho tới khi có đủ.

### Mẩu nhỏ thì vẫn chép

Giữ nguyên mọi mẩu cũng có cái giá: mỗi mẩu là một nút, một lần cấp phát. Nên [append](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/buffer.h#L732-L746) có một ngưỡng: lát cắt dưới 256 byte, hoặc vừa chỗ trống của mẩu cuối, thì chép luôn vào đó. Và [create_reader_fast](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/buffer.cpp#L63-L77) cấp các vùng nhỏ từ một khối 16 KB dùng chung cho mỗi luồng. Chép 100 byte rẻ hơn nhiều so với cấp phát.

## Cơ chế bên dưới

Gói dài `S`, tới từng mẩu dài `c`. Cách ghép mảng chép `c + 2c + 3c + … + S`, khoảng `S² / 2c`. Gấp đôi gói thì gấp bốn lần việc.

| | số byte phải chép | Node 22 | Chromium |
| --- | --- | --- | --- |
| 1 gói 16 MB, ghép mảng | 7,8 GB | 1.515 ms | |
| 1 gói 16 MB, chuỗi mẩu | 16 MB | 3,8 ms | |
| 1 gói 12 MB, ghép mảng | 4,4 GB | | 1.538 ms |
| 1 gói 12 MB, chuỗi mẩu | 12 MB | | 3,9 ms |
| 4 gói 4 MB, ghép mảng | | 416 ms | |
| 4 gói 4 MB, chuỗi mẩu | | 6,3 ms | |
| 8.000 gói 2 KB, ghép mảng | | 28,3 ms | |
| 8.000 gói 2 KB, chuỗi mẩu | | 26,9 ms | |

Mẩu dài 16 KB trong mọi trường hợp. Hai dòng cuối là phần cần đọc kỹ: gói nhỏ thì **không được lợi gì**. Nếu giao thức của bạn không bao giờ có gói trên vài chục KB, cứ ghép mảng cho đơn giản.

## Viết lại

```ts title=src/lib/tgByteChain.ts
/** Xem trước, không lấy ra. Trả undefined khi chưa đủ. */
peek(count: number): Uint8Array | undefined {
  if (count > this.size) return undefined;
  const first = this.chunks[this.head];
  // nằm gọn trong một mẩu: trả về một khung nhìn, không chép byte nào
  if (!count || this.offset + count <= first.length) return first ? first.subarray(this.offset, this.offset + count) : new Uint8Array();
  const out = new Uint8Array(count);
  let filled = 0;
  let offset = this.offset;
  for (let i = this.head; filled < count; i++) {
    const part = this.chunks[i].subarray(offset, offset + count - filled);
    out.set(part, filled);
    filled += part.length;
    offset = 0;
  }
  this.copied += count;
  return out;
}

skip(count: number) {
  this.size -= count;
  this.offset += count;
  while (this.head < this.chunks.length && this.offset >= this.chunks[this.head].length) {
    this.offset -= this.chunks[this.head].length;
    this.chunks[this.head++] = EMPTY; // thả mẩu đã đọc xong cho bộ dọn rác
  }
  // dời mảng thưa thôi: shift() ở mỗi mẩu lại thành một vòng chép khác
  if (this.head > 64 && this.head * 2 > this.chunks.length) {
    this.chunks.splice(0, this.head);
    this.head = 0;
  }
}

*push(chunk: Uint8Array): IterableIterator<Uint8Array> {
  this.input.push(chunk);
  for (;;) {
    if (this.need < 0) {
      const head = this.input.read(4);
      if (!head) return;
      this.need = new DataView(head.buffer, head.byteOffset).getUint32(0);
    }
    // chưa đủ thì chỉ so một phép length, không ghép gì cả
    const body = this.input.read(this.need);
    if (!body) return;
    this.need = -1;
    yield body;
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgByteChain.ts

```ts title=src/lib/tgByteChain.ts
/**
 * Hàng đợi byte cho dữ liệu tới từng mẩu: giữ nguyên các mẩu, chỉ nối khi một lần đọc vắt qua ranh giới.
 * Theo ý tưởng ChainBufferReader và ChainBufferWriter của TDLib (tdutils/td/utils/buffer.h). Viết lại từ đầu.
 */
export class ByteChain {
  private chunks: Uint8Array[] = [];
  /** mẩu đầu tiên còn dùng, và vị trí đang đọc trong mẩu đó */
  private head = 0;
  private offset = 0;
  private size = 0;
  /** số byte đã phải chép, để đo */
  copied = 0;

  get length() {
    return this.size;
  }

  push(chunk: Uint8Array) {
    if (!chunk.length) return;
    this.chunks.push(chunk);
    this.size += chunk.length;
  }

  /** Xem trước, không lấy ra. Trả undefined khi chưa đủ. */
  peek(count: number): Uint8Array | undefined {
    if (count > this.size) return undefined;
    const first = this.chunks[this.head];
    // nằm gọn trong một mẩu: trả về một khung nhìn, không chép byte nào
    if (!count || this.offset + count <= first.length) return first ? first.subarray(this.offset, this.offset + count) : new Uint8Array();
    const out = new Uint8Array(count);
    let filled = 0;
    let offset = this.offset;
    for (let i = this.head; filled < count; i++) {
      const part = this.chunks[i].subarray(offset, offset + count - filled);
      out.set(part, filled);
      filled += part.length;
      offset = 0;
    }
    this.copied += count;
    return out;
  }

  read(count: number) {
    const bytes = this.peek(count);
    if (bytes) this.skip(count);
    return bytes;
  }

  skip(count: number) {
    this.size -= count;
    this.offset += count;
    while (this.head < this.chunks.length && this.offset >= this.chunks[this.head].length) {
      this.offset -= this.chunks[this.head].length;
      this.chunks[this.head++] = EMPTY; // thả mẩu đã đọc xong cho bộ dọn rác
    }
    // dời mảng thưa thôi: shift() ở mỗi mẩu lại thành một vòng chép khác
    if (this.head > 64 && this.head * 2 > this.chunks.length) {
      this.chunks.splice(0, this.head);
      this.head = 0;
    }
  }
}
const EMPTY = new Uint8Array();

/** Tách dòng byte thành các gói | độ dài u32 | nội dung |. */
export class FrameSplitter {
  readonly input = new ByteChain();
  private need = -1;

  *push(chunk: Uint8Array): IterableIterator<Uint8Array> {
    this.input.push(chunk);
    for (;;) {
      if (this.need < 0) {
        const head = this.input.read(4);
        if (!head) return;
        this.need = new DataView(head.buffer, head.byteOffset).getUint32(0);
      }
      // chưa đủ thì chỉ so một phép length, không ghép gì cả
      const body = this.input.read(this.need);
      if (!body) return;
      this.need = -1;
      yield body;
    }
  }
}

/** Cách hay gặp: có mẩu mới là ghép vào một mảng lớn hơn. Để so sánh. */
export class ConcatSplitter {
  private buffer = new Uint8Array();
  copied = 0;

  *push(chunk: Uint8Array): IterableIterator<Uint8Array> {
    const joined = new Uint8Array(this.buffer.length + chunk.length);
    joined.set(this.buffer);
    joined.set(chunk, this.buffer.length);
    this.copied += joined.length;
    this.buffer = joined;
    while (this.buffer.length >= 4) {
      const size = new DataView(this.buffer.buffer, this.buffer.byteOffset).getUint32(0);
      if (this.buffer.length < 4 + size) return;
      yield this.buffer.subarray(4, 4 + size);
      this.buffer = this.buffer.subarray(4 + size);
    }
  }
}
```

:::

## Đi qua code

- **`peek` có đường tắt.** Phần lớn lần đọc là bốn byte độ dài, nằm gọn trong một mẩu, và trả về `subarray`.
- **`need` được nhớ giữa các lần gọi.** Đọc độ dài xong rồi mà chưa đủ nội dung thì lần sau khỏi đọc lại. Mỗi mẩu tới chỉ tốn một phép so.
- **Không dùng `shift()`.** Với mảng dài, `shift()` dời mọi phần tử, lại là một vòng chép khác. Ở đây `head` tiến lên, và mảng chỉ được cắt khi hơn nửa đã dùng xong.
- **Gán `EMPTY` cho mẩu đã đọc** để bộ dọn rác lấy lại 16 KB ngay, không phải đợi tới lần cắt.
- **Hàm sinh `*push`.** Một mẩu có thể chứa ba gói, hoặc không gói nào. Nơi gọi chỉ việc `for…of`.

**Khác bản gốc:** TDLib đếm tham chiếu cho từng vùng nhớ, cho phép một luồng ghi trong lúc luồng khác đọc, và gộp mẩu nhỏ. Trong JavaScript bộ dọn rác lo phần đầu, và hai phần sau không cần.

## Edge case và cạm bẫy

- **Khung nhìn giữ cả mẩu.** Một gói 10 byte trả về bằng `subarray` giữ sống cả mẩu 64 KB bên dưới. Cất lâu dài thì gọi `.slice()` để chép riêng.
- **Vùng nhớ bị dùng lại.** Với `ReadableStreamBYOBReader`, bạn đưa vùng nhớ vào và nhận lại. Ghi đè lên nó trong khi còn khung nhìn là hỏng dữ liệu đã trả ra.
- **Độ dài không đáng tin.** Bốn byte đầu nói 3 GB thì bạn sẽ đợi và gom mãi. Đặt giới hạn, quá thì đóng kết nối. Bản của tôi chưa có phần này.
- **Kết nối đóng giữa chừng.** `input.length > 0` lúc kết thúc nghĩa là gói cuối bị cụt. Phải coi là lỗi, đừng lặng lẽ bỏ.

## Dùng trong dự án

Cùng lỗi này ẩn dưới nhiều hình dạng:

```ts
text += decoder.decode(chunk);            // rồi JSON.parse(text) ở mỗi mẩu
chunks = [...chunks, chunk];              // chép danh sách mỗi lần
setMessages((old) => [...old, message]);  // nghìn tin tới lần lượt
```

Dòng đầu nguy hiểm vì phép parse, không phải phép nối: V8 nối chuỗi khá khéo. Cách chữa chung là gom lại và chỉ làm việc nặng khi biết đã đủ. Còn nếu chỉ cần cả file thì đừng ráp tay: `new Response(stream).arrayBuffer()` hoặc `new Blob(chunks)` làm hộ.

## Kiểm thử

Chia cùng một dòng byte theo mọi cách có thể rồi bắt kết quả phải giống nhau. Cắt từng byte một là trường hợp khó nhất, và cũng hay lộ lỗi nhất.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgByteChain.test.ts
import { describe, expect, it } from 'vitest';
import { ByteChain, ConcatSplitter, FrameSplitter } from './tgByteChain';

function packets(sizes: number[]) {
  const out = new Uint8Array(sizes.reduce((sum, size) => sum + size + 4, 0));
  let at = 0;
  for (const size of sizes) {
    new DataView(out.buffer).setUint32(at, size);
    for (let i = 0; i < size; i++) out[at + 4 + i] = (size + i) & 255;
    at += size + 4;
  }
  return out;
}

describe('FrameSplitter', () => {
  it('cắt dòng byte ở chỗ nào cũng ra đúng các gói', () => {
    const sizes = [5, 0, 300, 1, 77];
    const stream = packets(sizes);
    for (let chunk = 1; chunk < 50; chunk++) {
      const splitter = new FrameSplitter();
      const reference = new ConcatSplitter();
      const got: number[][] = [];
      const expected: number[][] = [];
      for (let i = 0; i < stream.length; i += chunk) {
        for (const body of splitter.push(stream.slice(i, i + chunk))) got.push([...body]);
        for (const body of reference.push(stream.slice(i, i + chunk))) expected.push([...body]);
      }
      expect(got).toEqual(expected);
      expect(got.map((body) => body.length)).toEqual(sizes);
    }
  });

  it('đọc gọn trong một mẩu thì không chép', () => {
    const chain = new ByteChain();
    const chunk = Uint8Array.of(1, 2, 3, 4);
    chain.push(chunk);
    chain.skip(1);
    expect(chain.read(2)!.buffer === chunk.buffer).toBe(true);
    expect(chain.copied).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Blob`** cũng là một chuỗi mẩu ở bên trong. Gom lâu dài và chỉ cần đọc một lần thì dùng nó.
- **WebSocket** đã ráp khung giúp bạn. Vấn đề này quay lại khi bạn đặt giao thức riêng bên trên, hoặc dùng WebTransport và `fetch` dạng stream.
- **`bl`** trong Node là cùng ý tưởng, đủ tính năng hơn.
- **[Bài 33](/blogs/telegram-adaptive-download-sessions)** nói về phía trước của việc này: nên xin bao nhiêu byte một lần.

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

- **#77 Ráp gói mạng mà không chép đi chép lại** (bài này)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
