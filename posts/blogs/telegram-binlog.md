---
title: 'Học từ Telegram #54: Binlog, rút điện lúc nào cũng mở lại được'
description: 'TDLib ghi mọi thay đổi vào một file chỉ nối đuôi, có mã kiểm từng bản ghi và cờ giao dịch. Viết lại bằng TypeScript, cắt file ở byte bất kỳ, dữ liệu vẫn khớp.'
date: '2027-01-01T08:58'
series: telegram
seriesOrder: 54
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-binlog.png
tags: ['telegram', 'storage', 'database', 'reliability', 'files']
---

App đang ghi thì điện thoại hết pin. File ghi được một nửa. Lần mở sau: nếu là một file JSON thì `JSON.parse` báo lỗi, và **toàn bộ** dữ liệu mất vì một nửa cuối.

TDLib giữ những thứ không được phép mất (tin đang chờ gửi, khoá mã hoá, mốc đồng bộ) trong một *binlog*: file chỉ ghi nối đuôi, không sửa chỗ cũ. Ý tưởng này là nền của gần như mọi cơ sở dữ liệu, và bản nhỏ nhất của nó ngắn bất ngờ. Bài này viết lại nó trong khoảng 130 dòng rồi **cắt file ở từng byte một** để xem có hỏng không.

> [!TIP]
> **Tóm tắt**
> - Không sửa tại chỗ. Mỗi thay đổi là một bản ghi nối vào cuối.
> - Mỗi bản ghi có **độ dài** ở đầu và **mã kiểm** ở cuối. Đọc tới bản ghi hỏng đầu tiên thì dừng, cắt bỏ phần đuôi.
> - Nhiều thay đổi phải đi cùng nhau thì đánh cờ "còn nữa". Thiếu bản ghi cuối thì bỏ cả nhóm.
> - File phình ra vì rác. Khi rác quá nhiều so với dữ liệu thật, viết lại file mới rồi đổi tên.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-binlog" title="Demo tg-binlog" loading="lazy" style="height: 520px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-binlog" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgBinlog.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgBinlog.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

An và Bình có tổng 200 đồng; mỗi lần chuyển là hai bản ghi trong một giao dịch. Bấm **Rút điện giữa lúc ghi** nhiều lần: mỗi lần file bị cắt ở một byte ngẫu nhiên rồi mở lại. Tổng luôn là 200. Bấm **Chuyển 200 lần** để thấy file bị viết lại khi rác quá nhiều (thanh xanh là phần còn dùng).

## Telegram làm thế nào?

### Một bản ghi

[BinlogEvent](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/BinlogEvent.h#L50-L70) có phần đầu 28 byte (độ dài, id, loại, cờ, số phụ) và đuôi 4 byte là CRC32. [validate](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/BinlogEvent.cpp#L47-L51) tính lại mã và so. Hai cờ đáng chú ý:

```cpp
enum Flags { Rewrite = 1, Partial = 2 };
```

`Rewrite` nghĩa là "bản ghi này thay cho bản ghi có cùng id". `Partial` nghĩa là "chưa hết giao dịch".

### Giao dịch bằng một cờ

[do_add_event](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/Binlog.cpp#L313-L324) cất bản ghi `Partial` sang một bên, và chỉ áp dụng cả nhóm khi gặp bản ghi không có cờ:

```cpp
if (event.flags_ & BinlogEvent::Flags::Partial) {
  event.flags_ &= ~BinlogEvent::Flags::Partial;
  pending_events_.emplace_back(std::move(event));
} else {
```

Điện mất giữa nhóm thì bản ghi cuối không có, cả nhóm nằm trong `pending_events_` và không bao giờ được áp dụng.

### Mở lại

[load_binlog](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/Binlog.cpp#L592-L661) đọc từng bản ghi. Hết vòng lặp, nó so chỗ đọc được cuối cùng với kích thước file; lệch thì [cắt file](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/Binlog.cpp#L652-L658). Cắt thật, không chỉ bỏ qua: nếu để đuôi hỏng ở đó rồi ghi nối tiếp, lần mở sau sẽ dừng ở chỗ hỏng và mất hết phần mới.

### Dọn rác

Sửa một giá trị nghìn lần là có nghìn bản ghi, chỉ cái cuối còn nghĩa. [add_event](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/Binlog.cpp#L288-L295) có một bảng ngưỡng rất thực tế:

```cpp
if (need_reindex(50000, 5) || need_reindex(100000, 4) || need_reindex(300000, 3) || need_reindex(500000, 2)) {
```

File trên 50KB mà gấp 5 lần dữ liệu thật thì dọn; file càng lớn, tỉ lệ chịu được càng thấp, tới 2 lần khi quá 500KB. Các con số này là hằng số trong code, tôi không đo hiệu quả của chúng.

[do_reindex](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/Binlog.cpp#L714-L765) ghi sang file `.new`, ép xuống đĩa, xoá file cũ, rồi đổi tên. Điện mất giữa "xoá" và "đổi tên" thì sao? [init](https://github.com/tdlib/td/blob/61f2c63ee8/tddb/td/db/binlog/Binlog.cpp#L228-L231) có sẵn câu trả lời: không thấy file chính thì lấy file `.new`.

## Cơ chế bên dưới

```mermaid
flowchart LR
  A["Put 1 = 100<br/>còn nữa"] --> B["Put 2 = 100"]
  B --> C["Put 1 = 60<br/>còn nữa"]
  C --> D["Put 2 = 14… ✂"]
  B -. mốc an toàn .-> E[cắt tại đây khi mở lại]
```

Vì sao ghi nối đuôi lại an toàn hơn sửa tại chỗ? Vì nó **không bao giờ chạm vào dữ liệu cũ**. Hỏng thì chỉ hỏng phần đang thêm, và phần đó nằm ở đuôi. Mã kiểm biến câu hỏi "phần đuôi này có nguyên không" thành một phép so.

## Viết lại

Mở file, phần quan trọng nhất:

```ts title=src/lib/tgBinlog.ts
private load() {
  const bytes = this.disk.read();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let offset = 0;
  let committed = 0;
  let pending: Change[] = [];
  while (offset + HEADER + TAIL <= bytes.length) {
    const size = view.getUint32(offset);
    // độ dài vô lý, hoặc bản ghi chưa ghi hết
    if (size < HEADER + TAIL || offset + size > bytes.length) break;
    const body = bytes.subarray(offset, offset + size - TAIL);
    if (crc32(body) !== view.getUint32(offset + size - TAIL)) break;
    const value = body[8] === Type.Erase ? undefined : new TextDecoder().decode(body.subarray(HEADER));
    pending.push({ id: view.getUint32(offset + 4), value });
    offset += size;
    if (body[9] & MORE) continue;
    // tới đây mới là hết một giao dịch: áp dụng cả nhóm và dời mốc an toàn
    for (const change of pending) this.apply(change);
    pending = [];
    committed = offset;
  }
  this.fileSize = committed;
  this.stats.droppedBytes = bytes.length - committed;
  // phải cắt thật: ghi nối sau một đuôi hỏng thì lần mở sau không đọc tới được phần mới
  if (this.stats.droppedBytes) this.disk.truncate(committed);
}
```

Ghi một nhóm và dọn rác:

```ts title=src/lib/tgBinlog.ts
/** Cả nhóm được ghi, hoặc không gì cả. */
write(changes: Change[]) {
  const bytes = concat(changes.map((change, i) => encode(change, i < changes.length - 1)));
  this.disk.append(bytes);
  this.fileSize += bytes.length;
  for (const change of changes) this.apply(change);
  this.compactIfWasteful();
}

private compactIfWasteful() {
  // file càng lớn thì càng sớm dọn: file nhỏ phí vài lần cũng chẳng sao, file lớn thì không
  const wasteful = (minSize: number, rate: number) => this.fileSize > minSize && this.fileSize / rate > this.liveSize;
  if (!(wasteful(2_000, 5) || wasteful(4_000, 4) || wasteful(12_000, 3) || wasteful(20_000, 2))) return;
  const bytes = concat([...this.live].map(([id, value]) => encode({ id, value }, false)));
  this.disk.replace(bytes);
  this.fileSize = bytes.length;
  this.stats.rewrites++;
}
```

::: spoiler Xem toàn bộ src/lib/tgBinlog.ts

```ts title=src/lib/tgBinlog.ts
/**
 * Nhật ký chỉ ghi nối đuôi, mở lại được dù bị cắt điện giữa lúc ghi. Theo ý tưởng binlog của TDLib
 * (tddb/td/db/binlog). Viết lại từ đầu, định dạng riêng, không đọc được file của Telegram.
 *
 *   mỗi bản ghi: | độ dài u32 | id u32 | loại u8 | cờ u8 | dữ liệu… | crc32 u32 |
 */
export interface Disk {
  read(): Uint8Array;
  append(bytes: Uint8Array): void;
  truncate(size: number): void;
  /** thay toàn bộ nội dung trong một bước: ghi file mới, rồi đổi tên đè lên file cũ */
  replace(bytes: Uint8Array): void;
}

const HEADER = 10;
const TAIL = 4;
const Type = { Put: 1, Erase: 2 } as const;
const MORE = 1; // cờ: còn bản ghi khác thuộc cùng giao dịch

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of bytes) c = table[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

interface Change {
  id: number;
  /** undefined là xoá */
  value?: string;
}

function encode({ id, value }: Change, more: boolean) {
  const data = new TextEncoder().encode(value ?? '');
  const bytes = new Uint8Array(HEADER + data.length + TAIL);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, bytes.length);
  view.setUint32(4, id);
  view.setUint8(8, value === undefined ? Type.Erase : Type.Put);
  view.setUint8(9, more ? MORE : 0);
  bytes.set(data, HEADER);
  view.setUint32(bytes.length - TAIL, crc32(bytes.subarray(0, bytes.length - TAIL)));
  return bytes;
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

export class Binlog {
  private live = new Map<number, string>();
  private fileSize = 0;
  private liveSize = 0;
  private disk: Disk;
  /** số byte đuôi hỏng đã bỏ khi mở, và số lần viết lại file */
  readonly stats = { droppedBytes: 0, rewrites: 0 };

  constructor(disk: Disk) {
    this.disk = disk;
    this.load();
  }

  get(id: number) {
    return this.live.get(id);
  }
  entries() {
    return [...this.live];
  }
  get size() {
    return { file: this.fileSize, live: this.liveSize };
  }

  /** Cả nhóm được ghi, hoặc không gì cả. */
  write(changes: Change[]) {
    const bytes = concat(changes.map((change, i) => encode(change, i < changes.length - 1)));
    this.disk.append(bytes);
    this.fileSize += bytes.length;
    for (const change of changes) this.apply(change);
    this.compactIfWasteful();
  }

  private apply({ id, value }: Change) {
    const old = this.live.get(id);
    if (old !== undefined) this.liveSize -= encode({ id, value: old }, false).length;
    if (value === undefined) this.live.delete(id);
    else {
      this.live.set(id, value);
      this.liveSize += encode({ id, value }, false).length;
    }
  }

  private load() {
    const bytes = this.disk.read();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    let offset = 0;
    let committed = 0;
    let pending: Change[] = [];
    while (offset + HEADER + TAIL <= bytes.length) {
      const size = view.getUint32(offset);
      // độ dài vô lý, hoặc bản ghi chưa ghi hết
      if (size < HEADER + TAIL || offset + size > bytes.length) break;
      const body = bytes.subarray(offset, offset + size - TAIL);
      if (crc32(body) !== view.getUint32(offset + size - TAIL)) break;
      const value = body[8] === Type.Erase ? undefined : new TextDecoder().decode(body.subarray(HEADER));
      pending.push({ id: view.getUint32(offset + 4), value });
      offset += size;
      if (body[9] & MORE) continue;
      // tới đây mới là hết một giao dịch: áp dụng cả nhóm và dời mốc an toàn
      for (const change of pending) this.apply(change);
      pending = [];
      committed = offset;
    }
    this.fileSize = committed;
    this.stats.droppedBytes = bytes.length - committed;
    // phải cắt thật: ghi nối sau một đuôi hỏng thì lần mở sau không đọc tới được phần mới
    if (this.stats.droppedBytes) this.disk.truncate(committed);
  }

  private compactIfWasteful() {
    // file càng lớn thì càng sớm dọn: file nhỏ phí vài lần cũng chẳng sao, file lớn thì không
    const wasteful = (minSize: number, rate: number) => this.fileSize > minSize && this.fileSize / rate > this.liveSize;
    if (!(wasteful(2_000, 5) || wasteful(4_000, 4) || wasteful(12_000, 3) || wasteful(20_000, 2))) return;
    const bytes = concat([...this.live].map(([id, value]) => encode({ id, value }, false)));
    this.disk.replace(bytes);
    this.fileSize = bytes.length;
    this.stats.rewrites++;
  }
}
```

:::

## Đi qua code

- **`committed` chỉ dời khi hết một giao dịch**, khác với `offset` là chỗ đang đọc. Trộn hai biến này là mất tính "cả nhóm hoặc không gì".
- **Kiểm độ dài trước khi tính CRC.** Bốn byte độ dài cũng có thể là rác, ví dụ 3 tỉ.
- **`liveSize` cộng trừ dần** theo từng thay đổi, để quyết định dọn rác không phải quét lại tất cả.
- **Bảng CRC tính lúc nạp module**, 256 số, đúng đa thức của zip và PNG.
- **Test cắt ở mọi byte** của giao dịch thứ hai. Đây là loại code mà test ví dụ gần như vô dụng, còn test vét cạn thì ngắn và chắc.

**Khác bản gốc:** TDLib có id 64 bit, mã hoá AES-CTR cho cả file, khoá file để hai tiến trình không mở cùng lúc, và chạy ghi trong luồng riêng. Ngưỡng dọn rác ở đây giảm xuống vài KB để thấy được trong demo.

## Edge case và cạm bẫy

- **"Đã ghi" chưa phải "đã xuống đĩa".** Hệ điều hành giữ trong bộ nhớ trước. TDLib có `sync` cho những lúc cần chắc, và gom nhiều lần lại vì mỗi lần ép đĩa rất chậm.
- **CRC32 chống hỏng ngẫu nhiên**, không chống người sửa.
- **Dọn rác làm đứng một nhịp** với file lớn. TDLib ghi cảnh báo khi quá một giây.
- **Hai tab cùng ghi** là hỏng. Trên web phải khoá, xem [Web Locks](/blogs/telegram-web-locks-peer-alive).

## Dùng trong dự án

Trên web, **OPFS** cho bạn file thật: `createSyncAccessHandle()` trong worker có `write`, `flush` và `truncate`, đủ để cài interface `Disk` ở trên. Hợp với nhật ký thao tác của trình soạn thảo, hàng đợi gửi khi mất mạng, bản ghi nước đi của ván chơi.

Với dữ liệu vừa phải, **IndexedDB** đã có giao dịch và tự lo chuyện mất điện. Chỉ tự viết khi cần ghi rất nhiều bản ghi nhỏ, vì mỗi giao dịch IndexedDB tốn cỡ mili giây.

Với một file cấu hình nhỏ trong Node, không cần binlog: ghi ra file tạm rồi `rename` là đủ an toàn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgBinlog.test.ts
import { describe, expect, it } from 'vitest';
import { Binlog, crc32, type Disk } from './tgBinlog';

function memoryDisk(bytes = new Uint8Array()) {
  const disk = {
    bytes,
    read: () => disk.bytes,
    append(more: Uint8Array) {
      disk.bytes = Uint8Array.from([...disk.bytes, ...more]);
    },
    truncate: (size: number) => void (disk.bytes = disk.bytes.slice(0, size)),
    replace: (next: Uint8Array) => void (disk.bytes = next.slice()),
  };
  return disk satisfies Disk;
}

describe('binlog', () => {
  it('crc32 khớp giá trị chuẩn', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('cắt ở BẤT KỲ byte nào cũng mở lại được, và giao dịch không bao giờ bị nửa vời', () => {
    const disk = memoryDisk();
    const log = new Binlog(disk);
    log.write([{ id: 1, value: 'số dư 100' }, { id: 2, value: 'số dư 0' }]);
    const before = disk.bytes.length;
    log.write([{ id: 1, value: 'số dư 60' }, { id: 2, value: 'số dư 40' }]);
    for (let cut = before; cut <= disk.bytes.length; cut++) {
      const reopened = new Binlog(memoryDisk(disk.bytes.slice(0, cut)));
      const pair = [reopened.get(1), reopened.get(2)].join(' | ');
      expect(pair).toBe(cut === disk.bytes.length ? 'số dư 60 | số dư 40' : 'số dư 100 | số dư 0');
    }
  });

  it('ghi tiếp sau khi cắt đuôi hỏng thì lần sau vẫn đọc được', () => {
    const disk = memoryDisk();
    new Binlog(disk).write([{ id: 1, value: 'a' }]);
    disk.append(Uint8Array.of(0, 0, 0, 40, 1, 2, 3));
    const log = new Binlog(disk);
    expect(log.stats.droppedBytes).toBe(7);
    log.write([{ id: 2, value: 'b' }]);
    expect(new Binlog(disk).entries()).toEqual([[1, 'a'], [2, 'b']]);
  });

  it('sửa một chỗ nghìn lần thì file không phình mãi', () => {
    const disk = memoryDisk();
    const log = new Binlog(disk);
    for (let i = 0; i < 5000; i++) log.write([{ id: 1, value: `lần ${i}` }]);
    expect(disk.bytes.length).toBeLessThan(2100);
    expect(new Binlog(disk).get(1)).toBe('lần 4999');
  });
});
```

:::

## So với thư viện và chuẩn web

- **SQLite** ở chế độ WAL làm đúng thế, và chạy được trên web qua WASM và OPFS. Cần truy vấn thì dùng nó.
- **Redis AOF** có cùng cách dọn: viết lại khi file lớn gấp đôi lần dọn trước.
- **LevelDB, RocksDB** dùng nhật ký ghi trước cho phần dữ liệu còn trong bộ nhớ.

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
- **#54 Binlog: rút điện lúc nào cũng mở lại được** (bài này)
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
