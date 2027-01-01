---
title: 'Học từ Telegram #76: Đọc ba trường mà không parse cả tin nhắn'
description: 'Danh sách chat chỉ cần id, giờ và tên người gửi, nhưng JSON.parse dựng cả tin kèm đoạn văn dài. Telegram iOS lưu tin dưới dạng bản ghi biết cách nhảy qua phần không cần. Viết lại, và với tin dài thì nhanh gấp hơn mười lần.'
date: '2027-01-01T14:34'
series: telegram
seriesOrder: 76
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-lazy-record.png
tags: ['telegram', 'performance', 'serialization', 'storage', 'binary']
---

Mở app, đọc 3.000 tin từ kho trên máy để dựng danh sách. Mỗi tin có vài chục trường: nội dung, định dạng, ảnh, nút bấm, phản ứng. Màn hình lúc này chỉ cần ba trường.

Với JSON thì không có lựa chọn: `JSON.parse` đọc từng ký tự và dựng mọi object, kể cả phần bạn vứt ngay sau đó. Với tin dài 200 từ, tôi đo 37 ms để parse 3.000 tin, và 2,5 ms để lấy đúng ba trường từ một định dạng biết nhảy.

> [!TIP]
> **Tóm tắt**
> - Mỗi trường ghi kèm **tên, kiểu và độ dài**. Biết độ dài thì nhảy qua mà không cần hiểu bên trong.
> - Người đọc hỏi từng trường theo tên. Chỉ trường được hỏi mới thành giá trị JavaScript.
> - Nhớ chỗ vừa đọc xong. Hỏi theo đúng thứ tự đã ghi thì cả bản ghi chỉ bị lướt một lượt.
> - Thêm trường mới không làm hỏng dữ liệu cũ, vì trường lạ bị nhảy qua.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-lazy-record" title="Demo tg-lazy-record" loading="lazy" style="height: 400px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-lazy-record" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgLazyRecord.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgLazyRecord.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn độ dài tin rồi bấm **Đo**. Tin càng dài, thanh `JSON.parse` càng dài, còn thanh kia gần như không nhúc nhích: đoạn văn dài bị nhảy qua bằng một phép cộng.

## Telegram làm thế nào?

Telegram iOS có kho dữ liệu riêng tên Postbox, và [PostboxDecoder](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/Coding.swift#L770-L778) đọc dữ liệu từ đó. Mỗi object là một dãy trường nối nhau: độ dài tên, tên, kiểu, giá trị.

### Nhảy qua giá trị

[skipValue](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/Coding.swift#L778-L820) là trái tim. Với mỗi kiểu, nó chỉ tính xem phải bước bao xa:

```swift
case .Int32:
    offset += 4
case .Int64:
    offset += 8
case .String:
    ...
    memcpy(&valueLength, bytes + offset, 4)
    ...
    offset += 4 + Int(valueLength)
```

Một đoạn văn 10 KB hay một object lồng mười tầng đều tốn như nhau: đọc bốn byte độ dài rồi cộng.

### Tìm, và nhớ chỗ

[positionOnKey](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/Coding.swift#L964-L1029) tìm trường theo tên. Nó bắt đầu từ `offset` **hiện tại** chứ không phải từ đầu. Tới cuối mà không thấy thì quay về đầu, tìm tới chỗ đã xuất phát:

```swift
if (startOffset != 0) {
    offset = 0
    return positionOnKey(bytes, offset: &offset, maxOffset: startOffset, ...)
}
```

Code ghi và code đọc thường viết theo cùng thứ tự. Khi đó mỗi trường nằm ngay sau trường trước, và việc "tìm" chỉ là so một cái tên. Đổi thứ tự vẫn chạy đúng, chỉ chậm hơn.

Trường không có thì trả `nil` hoặc giá trị mặc định. Nhờ vậy app bản mới đọc được dữ liệu do bản cũ ghi, và ngược lại.

Ở những chỗ nóng hơn nữa, họ đang chuyển sang [FlatBuffers](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramCore/Sources/SyncCore/SyncCore_CachedStickerPack.swift#L1-L24): bảng vị trí nằm sẵn đầu bản ghi, khỏi phải lướt. Trong `TelegramCore` tôi đếm được 43 file đã dùng nó.

## Cơ chế bên dưới

```
| 2 | id | số | 8 byte | 4 | text | chuỗi | 2300 | ......... | 4 | date | số | 8 byte |
  ^                      ^ tên khác: đọc độ dài, cộng 2300     ^ tên khớp: đọc
```

Đo 3.000 tin, đọc ba trường, Node 22, Xeon 2,1 GHz:

| mỗi tin | giải mã UTF-8 rồi `JSON.parse` | riêng `JSON.parse` | đọc đúng 3 trường |
| --- | --- | --- | --- |
| 20 từ (0,7 KB) | 15,1 ms | 8,3 ms | 1,5 ms |
| 200 từ (2,3 KB) | 37,2 ms | 18,6 ms | 2,5 ms |
| 1.500 từ (9,6 KB) | 101,7 ms | 41,7 ms | 1,7 ms |

Cột đầu là tình huống thật khi dữ liệu nằm dưới dạng byte. Nếu bạn đã có sẵn chuỗi thì nhìn cột giữa. Trong Chromium, 2.000 tin 200 từ cho 13,1 ms và 1 ms.

Một điều tôi không ngờ: **bản nhị phân không nhỏ hơn**. 2.442 byte so với 2.289 byte của JSON. Tên trường vẫn nằm đó, số luôn tốn 8 byte và độ dài tốn 4. Lợi ích nằm ở việc bỏ qua, không ở kích thước.

## Viết lại

```ts title=src/lib/tgLazyRecord.ts
private find(name: Uint8Array, type: number) {
  const found = this.scan(name, type, this.cursor, this.end);
  // không có ở phía sau thì vòng lại phần đầu đã đi qua
  return found >= 0 || this.cursor === this.start ? found : this.scan(name, type, this.start, this.cursor);
}

private scan(name: Uint8Array, type: number, from: number, to: number) {
  const { bytes } = this;
  let at = from;
  while (at < to) {
    const length = bytes[at];
    const kind = bytes[at + 1 + length];
    const value = at + 2 + length;
    if (length === name.length && kind === type && this.same(name, at + 1)) {
      this.cursor = at;
      return value;
    }
    at = value + (kind === Type.Number ? 8 : kind === Type.Bool ? 1 : 4 + this.view.getUint32(value));
  }
  return -1;
}
```

::: spoiler Xem toàn bộ src/lib/tgLazyRecord.ts

```ts title=src/lib/tgLazyRecord.ts
/**
 * Bản ghi nhị phân đọc được từng trường mà không phải dựng cả object. Theo ý tưởng PostboxDecoder của
 * Telegram iOS. Viết lại từ đầu, định dạng riêng.
 *
 *   mỗi trường: | dài tên u8 | tên | kiểu u8 | giá trị |
 *   chuỗi và bản ghi con có độ dài u32 đứng trước, nên bỏ qua chúng là một phép cộng
 */
const Type = { Number: 0, Bool: 1, String: 2, Record: 3, List: 4 } as const;

export type Value = number | boolean | string | Fields | Fields[];
export interface Fields {
  [name: string]: Value;
}

const utf8 = new TextEncoder();
const text = new TextDecoder();

/** Ghi vào một vùng nhớ dùng lại, tự nới khi thiếu. */
class Writer {
  bytes = new Uint8Array(1024);
  view = new DataView(this.bytes.buffer);
  length = 0;

  reserve(size: number) {
    if (this.length + size > this.bytes.length) {
      const bigger = new Uint8Array(Math.max(this.bytes.length * 2, this.length + size));
      bigger.set(this.bytes);
      this.bytes = bigger;
      this.view = new DataView(bigger.buffer);
    }
    const at = this.length;
    this.length += size;
    return at;
  }
  string(value: string) {
    const at = this.reserve(4 + value.length * 3);
    const { written } = utf8.encodeInto(value, this.bytes.subarray(at + 4));
    this.view.setUint32(at, written);
    this.length = at + 4 + written;
  }
  record(fields: Fields) {
    const at = this.reserve(4);
    for (const [name, value] of Object.entries(fields)) this.field(name, value);
    this.view.setUint32(at, this.length - at - 4);
  }
  field(name: string, value: Value) {
    const head = this.reserve(name.length + 2);
    this.bytes[head] = name.length; // tên trường là ASCII ngắn
    utf8.encodeInto(name, this.bytes.subarray(head + 1));
    const put = (type: number) => (this.bytes[head + 1 + name.length] = type);
    if (typeof value === 'number') {
      put(Type.Number);
      this.view.setFloat64(this.reserve(8), value);
    } else if (typeof value === 'boolean') {
      put(Type.Bool);
      this.bytes[this.reserve(1)] = value ? 1 : 0;
    } else if (typeof value === 'string') {
      put(Type.String);
      this.string(value);
    } else if (Array.isArray(value)) {
      put(Type.List);
      const at = this.reserve(4);
      for (const item of value) this.record(item);
      this.view.setUint32(at, this.length - at - 4);
    } else {
      put(Type.Record);
      this.record(value);
    }
  }
}

export function encodeRecord(fields: Fields) {
  const writer = new Writer();
  for (const [name, value] of Object.entries(fields)) writer.field(name, value);
  return writer.bytes.slice(0, writer.length);
}

/** Tên trường đã đổi sẵn ra byte, khai báo một lần ngoài vòng lặp. */
export const fieldName = (name: string) => utf8.encode(name);

export class RecordReader {
  private bytes!: Uint8Array;
  private view!: DataView;
  private start = 0;
  private end = 0;
  /** đọc tiếp từ chỗ trường vừa tìm thấy: hỏi đúng thứ tự ghi thì cả bản ghi chỉ bị quét một lượt */
  private cursor = 0;

  open(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    this.bytes = bytes;
    this.start = this.cursor = 0;
    this.end = bytes.length;
    return this;
  }

  number(name: Uint8Array, otherwise = 0) {
    const at = this.find(name, Type.Number);
    return at < 0 ? otherwise : this.view.getFloat64(at);
  }
  bool(name: Uint8Array) {
    const at = this.find(name, Type.Bool);
    return at >= 0 && this.bytes[at] === 1;
  }
  string(name: Uint8Array, otherwise = '') {
    const at = this.find(name, Type.String);
    return at < 0 ? otherwise : text.decode(this.bytes.subarray(at + 4, at + 4 + this.view.getUint32(at)));
  }
  /** Mở bản ghi con: vẫn trỏ vào vùng nhớ cũ, không chép. */
  record(name: Uint8Array) {
    const at = this.find(name, Type.Record);
    if (at < 0) return undefined;
    const child = new RecordReader();
    child.bytes = this.bytes;
    child.view = this.view;
    child.start = child.cursor = at + 4;
    child.end = at + 4 + this.view.getUint32(at);
    return child;
  }

  private find(name: Uint8Array, type: number) {
    const found = this.scan(name, type, this.cursor, this.end);
    // không có ở phía sau thì vòng lại phần đầu đã đi qua
    return found >= 0 || this.cursor === this.start ? found : this.scan(name, type, this.start, this.cursor);
  }

  private scan(name: Uint8Array, type: number, from: number, to: number) {
    const { bytes } = this;
    let at = from;
    while (at < to) {
      const length = bytes[at];
      const kind = bytes[at + 1 + length];
      const value = at + 2 + length;
      if (length === name.length && kind === type && this.same(name, at + 1)) {
        this.cursor = at;
        return value;
      }
      at = value + (kind === Type.Number ? 8 : kind === Type.Bool ? 1 : 4 + this.view.getUint32(value));
    }
    return -1;
  }

  private same(name: Uint8Array, at: number) {
    for (let i = 0; i < name.length; i++) if (this.bytes[at + i] !== name[i]) return false;
    return true;
  }
}
```

:::

## Đi qua code

- **Trường lưu tên dưới dạng byte.** `fieldName('id')` đổi sẵn một lần ở ngoài vòng lặp. Bản gốc đổi chuỗi ra byte ở **mỗi** lần đọc, kể cả khi trường không có.
- **So độ dài và kiểu trước khi so tên.** Phần lớn trường bị loại ngay bằng hai phép so số.
- **`open()` dùng lại một bộ đọc** cho mọi tin, không tạo rác.
- **`record()` mở bản ghi con mà không chép.** Nó trỏ vào cùng vùng nhớ, chỉ khác điểm đầu và điểm cuối.
- **`encodeInto`** ghi thẳng UTF-8 vào vùng nhớ có sẵn, nhanh hơn `encode` rồi `set`.

**Khác bản gốc:** định dạng của tôi nhỏ hơn nhiều: chỉ có số thực, đúng sai, chuỗi, bản ghi và danh sách. Postbox có hơn chục kiểu, và phân biệt kiểu `Int32` với `Int64`.

## Edge case và cạm bẫy

- **Đọc hết mọi trường thì JSON thắng.** `JSON.parse` viết bằng C++ và được tối ưu nhiều năm. Cách này chỉ lợi khi bạn đọc **ít** trong một bản ghi **lớn**.
- **Tên trường dài hơn 255 byte** sẽ hỏng, vì độ dài tên chỉ có một byte. Nên kiểm lúc ghi.
- **Dữ liệu hỏng.** Độ dài sai khiến con trỏ nhảy ra ngoài. `DataView` ném `RangeError`, nhưng `bytes[at]` thì trả `undefined` và lặng lẽ sai. Nếu dữ liệu không do bạn ghi, phải kiểm giới hạn như `skipValue`.
- **Khó gỡ lỗi.** Mở DevTools chỉ thấy byte. Viết thêm một hàm in ra JSON.

## Dùng trong dự án

Trước khi viết định dạng riêng, hãy thử cách rẻ hơn: **tách bản ghi**. Lưu phần danh sách cần (id, giờ, tên, xem trước) ở một kho, phần nặng ở kho khác, khoá giống nhau. Đọc danh sách không chạm tới phần nặng. Phần lớn ứng dụng dừng ở đây là đủ.

Định dạng đọc lười đáng dùng khi bản ghi đi qua worker, nằm trong `SharedArrayBuffer`, hoặc khi bạn lưu hàng chục nghìn bản ghi trong một file OPFS.

## Kiểm thử

Ba thứ phải kiểm: ghi rồi đọc lại đúng, hỏi trái thứ tự vẫn đúng, và trường lạ không làm hỏng trường quen.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgLazyRecord.test.ts
import { describe, expect, it } from 'vitest';
import { encodeRecord, fieldName, RecordReader } from './tgLazyRecord';

const bytes = encodeRecord({
  id: 2 ** 40 + 1,
  text: 'Chào 👋 cả nhà',
  author: { id: 7, name: 'Bình' },
  sizes: [{ w: 320 }, { w: 800 }],
  out: true,
});
const reader = new RecordReader();

describe('RecordReader', () => {
  it('đọc theo thứ tự nào cũng được', () => {
    reader.open(bytes);
    expect(reader.bool(fieldName('out'))).toBe(true);
    expect(reader.number(fieldName('id'))).toBe(2 ** 40 + 1);
    expect(reader.string(fieldName('text'))).toBe('Chào 👋 cả nhà');
    expect(reader.record(fieldName('author'))!.string(fieldName('name'))).toBe('Bình');
  });

  it('trường không có, hoặc sai kiểu, thì trả giá trị mặc định', () => {
    reader.open(bytes);
    expect(reader.string(fieldName('title'), '(trống)')).toBe('(trống)');
    expect(reader.number(fieldName('text'), -1)).toBe(-1);
  });

  it('id của bản ghi con không bị nhầm với id của bản ghi cha', () => {
    reader.open(bytes);
    expect(reader.record(fieldName('author'))!.number(fieldName('id'))).toBe(7);
    expect(reader.number(fieldName('id'))).toBe(2 ** 40 + 1);
  });
});
```

:::

## So với thư viện và chuẩn web

- **FlatBuffers và Cap'n Proto** có bảng vị trí nên tìm trường là O(1), đổi lại cần file mô tả và bước sinh code.
- **Protocol Buffers** cũng có độ dài để nhảy qua, nhưng thư viện JavaScript thường dựng cả object.
- **IndexedDB** dùng bản sao có cấu trúc: đọc một bản ghi là dựng cả bản ghi. Không có cách xin riêng vài trường, trừ khi chúng nằm trong khoá chỉ mục.

## Nguồn

Đọc từ [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#76 Đọc ba trường mà không parse cả tin** (bài này)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
