---
title: 'Học từ Telegram #90: Nhớ đúng những mẩu đã mở được file'
description: 'Mở một video cần đọc vài chỗ rải rác, chỗ sau phụ thuộc chỗ trước. Telegram Desktop ghi lại những mẩu đã đọc trước khung hình đầu tiên và cất thành một bản ghi. Lần sau mở không phải ra mạng. Viết lại bằng TypeScript.'
date: '2027-01-02T01:21'
series: telegram
seriesOrder: 90
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-startup-parts.png
tags: ['telegram', 'performance', 'caching', 'video', 'networking']
---

Một file MP4 quay bằng điện thoại thường để bảng mục lục (`moov`) ở **cuối** file. Trình phát muốn hiện khung hình đầu phải đọc theo kiểu dò đường:

1. Đọc vài byte đầu. À, mục lục không ở đây.
2. Nhảy xuống cuối, đọc mục lục. À, khung đầu nằm ở byte 48.
3. Quay lại đầu, đọc khung đó.

Bước sau cần kết quả bước trước, nên **không tải song song được**. Mỗi bước là một vài lượt đi về. Và lần sau mở lại đúng video ấy, bạn dò lại từ đầu.

Cache cả file thì tốn: 60 MB cho một video xem ba giây rồi lướt qua.

> [!TIP]
> **Tóm tắt**
> - Chia file thành mẩu cố định. Trong lúc mở, ghi lại mẩu nào được đọc.
> - Khung hình đầu hiện ra thì **ngừng ghi**, cất các mẩu đó thành **một** bản ghi duy nhất.
> - Lần sau: đọc một bản ghi từ đĩa, mở được ngay, không ra mạng.
> - Lớp cache không cần hiểu định dạng file. Nó chỉ nhớ người ta đã đọc gì.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-startup-parts" title="Demo tg-startup-parts" loading="lazy" style="height: 420px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-startup-parts" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgStartupParts.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgStartupParts.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Mở video** hai lần. Ô đỏ là mẩu vừa tải, ô xanh là mẩu lấy từ bản ghi.

## Telegram làm thế nào?

Trong Telegram Desktop, [Reader chia file thành mẩu 128 KB, 64 mẩu là một lát 8 MB](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_reader.cpp#L20-L25), và cache theo lát. Riêng lúc mở, nó gom thêm một bộ gọi là *header*. Mỗi khi một lần đọc thành công, [addToHeader](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_reader.cpp#L603-L613) giữ lại các mẩu vừa dùng:

```cpp
if (_headerMode == HeaderMode::Unknown) {
  for (const auto &part : parts) {
    const auto totalOffset = slice * kInSlice + part.first;
    if (!_header.parts.contains(totalOffset)
      && _header.parts.size() < kMaxPartsInHeader) {
      _header.addPart(totalOffset, part.second);
    }
  }
}
```

Nơi biết khi nào "đã mở xong" là bộ giải mã. Khởi tạo luồng hình và tiếng xong, nó gọi [_reader->headerDone()](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_file.cpp#L363-L375). Từ đó chế độ ghi khép lại.

### Khi nào thì không đáng

[ComputeIsGoodHeader](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_reader.cpp#L47-L58) chỉ nhận header nếu có **không quá tám mẩu** nằm ngoài lát đầu tiên. Nhiều hơn nghĩa là file bố trí quá rải rác, và header được cất riêng thay vì gộp với lát đầu.

Còn nếu đã đọc tới [64 mẩu](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_reader.cpp#L408-L411) mà vẫn chưa mở được thì sao? Nó kết luận luôn là [file này không phát trực tuyến được](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/media/streaming/media_streaming_reader.cpp#L1291-L1295), và chuyển sang tải cả file. Một giới hạn, dùng cho hai việc.

File nhỏ hơn 80 mẩu (10 MB) thì cất nguyên, khỏi phân biệt.

## Cơ chế bên dưới

Cache thường trả lời câu "byte này có chưa?". Cache này trả lời câu "**để bắt đầu** thì cần những byte nào?". Câu thứ hai khó hơn nhiều nếu phải phân tích định dạng, và rất dễ nếu chỉ cần quan sát một lần.

Demo giả lập mỗi yêu cầu chờ 90 ms, bố cục có mục lục ở cuối, đo trong Chromium:

| | yêu cầu mạng | tới khung hình đầu |
| --- | --- | --- |
| lần đầu | 5 | 459 ms |
| lần sau | 0 | 0,3 ms |

Gói vào **một** bản ghi cũng là một phần của mẹo. Năm lần đọc rải rác từ IndexedDB là năm giao dịch. Một bản ghi 600 KB là một.

## Viết lại

```ts title=src/lib/tgStartupParts.ts
async read(offset: number, length: number) {
  await this.ready;
  const out = new Uint8Array(Math.min(length, this.source.size - offset));
  for (let at = offset; at < offset + out.length; ) {
    const start = at - (at % this.partSize);
    const part = await this.part(start);
    const piece = part.subarray(at - start, at - start + offset + out.length - at);
    out.set(piece, at - offset);
    at += piece.length;
  }
  return out;
}

private async part(start: number) {
  const known = this.parts.get(start);
  if (known) return known;
  this.requests++;
  const bytes = await this.source.load(start, Math.min(this.partSize, this.source.size - start));
  if (this.recording) {
    // quá nhiều mẩu tức là không còn là "phần mở đầu" nữa: thôi, không cất
    if (this.parts.size < MAX_PARTS) this.parts.set(start, bytes);
    else this.recording = false;
  }
  return bytes;
}

/** Gọi khi khung hình đầu tiên đã hiện: từ đây trở đi là phần thân, không ghi nữa. */
async started() {
  if (!this.recording) return;
  this.recording = false;
  await this.store.set(this.key, new Map(this.parts));
}
```

::: spoiler Xem toàn bộ src/lib/tgStartupParts.ts

```ts title=src/lib/tgStartupParts.ts
/**
 * Ghi lại những mẩu file đã phải đọc để mở được nó, cất thành một bản ghi, lần sau lấy ra một lần.
 * Theo ý tưởng "header" trong Reader của Telegram Desktop (media/streaming/media_streaming_reader.cpp). Viết lại từ đầu.
 */
export interface PartSource {
  size: number;
  /** tải một mẩu qua mạng */
  load(offset: number, length: number): Promise<Uint8Array>;
}

/** Một bản ghi cho mỗi file. IndexedDB hay Cache API đều được. */
export interface PartStore {
  get(key: string): Promise<Map<number, Uint8Array> | undefined>;
  set(key: string, parts: Map<number, Uint8Array>): Promise<void>;
}

const MAX_PARTS = 64;

export class StartupReader {
  private parts = new Map<number, Uint8Array>();
  private recording = true;
  private ready: Promise<void>;
  /** số lần phải ra mạng, để đo */
  requests = 0;

  constructor(
    private key: string,
    private source: PartSource,
    private store: PartStore,
    private partSize = 128 * 1024,
  ) {
    this.ready = store.get(key).then((saved) => {
      if (!saved) return;
      this.parts = saved;
      this.recording = false; // lần trước đã ghi rồi
    });
  }

  async read(offset: number, length: number) {
    await this.ready;
    const out = new Uint8Array(Math.min(length, this.source.size - offset));
    for (let at = offset; at < offset + out.length; ) {
      const start = at - (at % this.partSize);
      const part = await this.part(start);
      const piece = part.subarray(at - start, at - start + offset + out.length - at);
      out.set(piece, at - offset);
      at += piece.length;
    }
    return out;
  }

  private async part(start: number) {
    const known = this.parts.get(start);
    if (known) return known;
    this.requests++;
    const bytes = await this.source.load(start, Math.min(this.partSize, this.source.size - start));
    if (this.recording) {
      // quá nhiều mẩu tức là không còn là "phần mở đầu" nữa: thôi, không cất
      if (this.parts.size < MAX_PARTS) this.parts.set(start, bytes);
      else this.recording = false;
    }
    return bytes;
  }

  /** Gọi khi khung hình đầu tiên đã hiện: từ đây trở đi là phần thân, không ghi nữa. */
  async started() {
    if (!this.recording) return;
    this.recording = false;
    await this.store.set(this.key, new Map(this.parts));
  }
}
```

:::

## Đi qua code

- **`this.ready`** đọc bản ghi cũ ngay khi tạo, trước khi ai hỏi gì. Mọi lần `read` chờ nó.
- **Có bản ghi cũ thì không ghi lại.** Nếu lần này trình phát cần thêm một mẩu mới, mẩu đó lấy từ mạng và thôi. Muốn bản ghi lớn dần thì bỏ điều kiện này, đổi lại phải lo giới hạn.
- **Quá 64 mẩu thì bỏ cuộc.** Không có chốt này, một trình phát quên gọi `started()` sẽ biến bản ghi thành cả file.
- **Ghi cả mẩu**, không ghi đúng đoạn byte được xin. Lần sau trình phát có thể xin lệch vài byte.

**Khác bản gốc:** Telegram xử lý nhiều luồng, tải trước, hạ ưu tiên, và gộp header với lát đầu. Bản này chỉ giữ ý chính.

## Edge case và cạm bẫy

- **File đổi mà địa chỉ không đổi.** Khoá phải kèm kích thước và `ETag`. Mẩu cũ trộn với mẩu mới cho ra lỗi giải mã rất khó hiểu.
- **Trình phát khác, trình duyệt khác** đọc những chỗ khác. Bản ghi của Chrome không chắc đủ cho Safari, và như vậy không sao: thiếu thì ra mạng.
- **Hai lần đọc cùng lúc cùng một mẩu** sẽ tải hai lần trong bản này. Nhớ cả promise đang chờ nếu trình phát của bạn đọc song song.
- **Chỗ trống có hạn.** 600 KB nhân với nghìn video là 600 MB. Xoá theo lần dùng cuối.

## Dùng trong dự án

Không riêng gì video. Mọi định dạng "đọc nhảy chỗ" đều hợp: PDF lớn (mục lục ở cuối), ZIP (danh sách file ở cuối), Parquet, SQLite qua HTTP, ảnh bản đồ COG. Nơi đặt tự nhiên là service worker:

```ts
// trong service worker, sau khi trang báo khung hình đầu đã hiện
self.addEventListener('message', ({ data }) => data.type === 'first-frame' && readers.get(data.url)?.started());
```

Trong trang, `video.requestVideoFrameCallback` cho biết đúng lúc đó.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgStartupParts.test.ts
import { expect, it } from 'vitest';
import { StartupReader, type PartStore } from './tgStartupParts';

const file = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const source = { size: 1000, load: async (offset: number, length: number) => file.slice(offset, offset + length) };
const memory = (): PartStore => {
  const saved = new Map<string, Map<number, Uint8Array>>();
  return { get: async (key) => saved.get(key), set: async (key, parts) => void saved.set(key, parts) };
};
const open = async (reader: StartupReader) => {
  const parts = [await reader.read(0, 20), await reader.read(930, 70), await reader.read(95, 110)];
  await reader.started();
  return parts;
};

it('lần đầu ra mạng từng mẩu, lần sau không ra mạng lần nào', async () => {
  const store = memory();
  const first = new StartupReader('a', source, store, 100);
  const parts = await open(first);
  expect(first.requests).toBe(4);
  const second = new StartupReader('a', source, store, 100);
  expect(await open(second)).toEqual(parts);
  expect(second.requests).toBe(0);
  expect(parts[2]).toEqual(file.slice(95, 205));
});

it('đọc sau khi đã mở xong thì không lẫn vào bản ghi', async () => {
  const store = memory();
  const reader = new StartupReader('a', source, store, 100);
  await open(reader);
  await reader.read(500, 100);
  expect([...(await store.get('a'))!.keys()]).toEqual([0, 900, 100, 200]);
});
```

:::

## So với thư viện và chuẩn web

- **`ffmpeg -movflags +faststart`** dời mục lục lên đầu. Nếu video là của bạn, làm việc này trước đã. Kỹ thuật trong bài dành cho file người khác gửi.
- **HLS và DASH** có sẵn đoạn khởi tạo riêng, nên cache đúng một file nhỏ là xong.
- **Cache HTTP của trình duyệt** có lưu từng phần của phản hồi 206, nhưng bạn không kiểm soát được phần nào được giữ lại.
- **[Web lớn #39](/blogs/web-service-worker-range-streaming)** chỉ cách phát video qua service worker, tức nền móng để gắn bài này vào.

## Nguồn

Đọc từ [Telegram Desktop](https://github.com/telegramdesktop/tdesktop/tree/2955f0e9e3) (giấy phép GPL-3.0 kèm ngoại lệ OpenSSL), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- **#90 Nhớ những mẩu đã mở được file** (bài này)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
