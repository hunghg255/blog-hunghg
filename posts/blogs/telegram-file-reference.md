---
title: 'Học từ Telegram #50: Link file hết hạn thì hỏi lại nơi đã thấy file'
description: 'Link tải có chữ ký và hạn dùng thì sớm muộn cũng hỏng giữa lúc đang xem. TDLib nhớ mỗi file từng xuất hiện ở đâu, hỏi lại đúng nơi đó để xin link mới, và không để vòng lặp xảy ra.'
date: '2027-01-01T08:50'
series: telegram
seriesOrder: 50
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-file-reference.png
tags: ['telegram', 'caching', 'media', 'networking', 'error-handling']
---

Link ảnh trên S3 hay CDN thường có chữ ký và hạn dùng. Người dùng mở tab từ sáng, chiều quay lại cuộn lên: ảnh vỡ. Bấm tải lại trang thì lại được. Ai cũng từng gặp.

Telegram có cùng vấn đề, tên là *file reference*: mỗi tham chiếu tới file kèm một mẩu byte có hạn. Hết hạn thì server từ chối. Câu hỏi hay là **hỏi lại ở đâu**: server không có API "cho tôi link mới của file này", vì nó phải kiểm xem bạn có quyền thấy file qua **một nơi nào đó** hay không. TDLib trả lời bằng cách nhớ mọi nơi từng thấy file.

> [!TIP]
> **Tóm tắt**
> - Mỗi lần dữ liệu server nhắc tới một file, ghi lại **nơi thấy nó**: tin nhắn nào, hồ sơ ai, bộ sticker nào.
> - Link hỏng thì tải lại nơi đó, lấy link mới từ câu trả lời. Nơi này không còn file thì thử nơi kế tiếp.
> - Nhiều chỗ cùng cần một file thì chung một lần sửa.
> - Vừa sửa xong mà lại hỏng thì **dừng**, lỗi không nằm ở link.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-file-reference" title="Demo tg-file-reference" loading="lazy" style="height: 520px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-file-reference" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFileReference.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFileReference.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Tải sáu ô** rồi **Cho link hết hạn**, rồi tải lại. Sáu ô cùng hỏng nhưng ô "lượt hỏi lại link" chỉ tăng 1. Bỏ tick nơi đầu tiên (coi như tin nhắn đã bị xoá), cho hết hạn và tải lại: nó chuyển sang nơi kế tiếp. Bỏ tick hết để thấy lúc chịu thua.

## Telegram làm thế nào?

### Ghi lại nguồn gốc

[FileReferenceManager.h](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/FileReferenceManager.h) khai báo khoảng 30 loại nguồn: tin nhắn, ảnh hồ sơ, hình nền, trang web xem trước, bộ sticker đã lưu, story… Mỗi loại lưu đúng tham số để hỏi lại. Khi cần sửa, [send_query](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/FileReferenceManager.cpp#L514-L520) rẽ theo loại và gọi API tương ứng; nguồn là tin nhắn thì tải lại tin nhắn đó.

Việc tải lại không trả link về trực tiếp. Dữ liệu mới đi qua **đúng con đường xử lý bình thường** của tin nhắn, và con đường đó cập nhật link của file như mọi lần. Không có code phân tích riêng cho việc sửa.

### Thử lần lượt, có điểm dừng

[run_node](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/FileReferenceManager.cpp#L458-L493) là trái tim, và phần lớn là các điều kiện dừng:

```cpp
if (node.last_successful_repair_time >= Time::now() - 60) {
  VLOG(file_references) << "Recently repaired file reference for file " << node_id << ", do not try again";
```

- Đang có câu hỏi chạy thì không hỏi thêm.
- Không còn ai chờ thì thôi.
- Hết nguồn: nếu chưa từng có nguồn nào thì lỗi 400 "File source is not found", còn đã thử hết thì 429.
- Sửa **thành công** trong vòng 60 giây trước mà lại bị gọi: từ chối.

Điều kiện cuối nghe lạ: thành công rồi sao lại từ chối? Vì nếu link mới tinh vẫn bị server chê thì vấn đề là thứ khác, và sửa tiếp sẽ chạy mãi.

### Nhiều người chờ, một câu hỏi

[repair_file_reference](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/FileReferenceManager.cpp#L684-L697) chỉ tạo câu hỏi mới khi chưa có, còn lại thêm `promise` vào danh sách chờ. Mỗi câu hỏi có số thế hệ, để câu trả lời của lần sửa cũ không bị tính cho lần mới.

## Cơ chế bên dưới

```mermaid
flowchart TD
  A[tải bằng link đang có] -->|được| Z[xong]
  A -->|hết hạn| B{link trong kho đã khác link vừa dùng?}
  B -->|rồi, người khác vừa sửa| C[tải bằng link mới, một lần]
  B -->|chưa| D{vừa sửa trong 60 giây?}
  D -->|phải| X[báo lỗi]
  D -->|không| E[hỏi nơi thứ nhất, thứ hai...]
  E -->|có link| C
  E -->|hết chỗ hỏi| X
```

Ý chính là đảo câu hỏi. Thay vì "link của file này là gì", ta nhớ **vì sao tôi được thấy file này**, rồi lặp lại lý do đó. Quyền truy cập được kiểm lại tự nhiên: tin nhắn bị xoá, hay bạn bị ra khỏi nhóm, thì không xin được link nữa.

## Viết lại

```ts title=src/lib/tgFileReference.ts
/** Tải; link hết hạn thì sửa link rồi thử lại đúng một lần. */
async use<T>(fileId: string, download: (url: string) => Promise<T>): Promise<T> {
  const url = this.entry(fileId).url ?? (await this.repair(fileId));
  try {
    return await download(url);
  } catch (error) {
    if (!(error instanceof ExpiredError)) throw error;
  }
  // trong lúc mình tải, người khác có thể đã sửa xong: dùng luôn link đó
  const current = this.entry(fileId).url;
  return download(current && current !== url ? current : await this.repair(fileId));
}

/** Nhiều người cùng cần một file thì chung một lần sửa. */
repair(fileId: string) {
  const entry = this.entry(fileId);
  entry.repairing ??= this.tryEachSource(fileId, entry).finally(() => (entry.repairing = undefined));
  return entry.repairing;
}

private async tryEachSource(fileId: string, entry: Entry) {
  // vừa sửa xong mà link lại hỏng: lỗi nằm ở chỗ khác, hỏi tiếp chỉ thành vòng lặp
  if (this.now() - entry.repairedAt < this.cooldownMs) throw new Error('Vừa sửa xong, không thử lại ngay');
  if (!entry.sources.length) throw new Error('Không biết hỏi ở đâu');
  for (const source of [...entry.sources]) {
    const url = await source.refetch(fileId).catch(() => undefined);
    if (!url) continue;
    entry.url = url;
    entry.repairedAt = this.now();
    return url;
  }
  throw new Error('Không nơi nào còn file này');
}
```

::: spoiler Xem toàn bộ src/lib/tgFileReference.ts

```ts title=src/lib/tgFileReference.ts
/**
 * Link tải file hết hạn thì xin lại bằng cách hỏi nơi đã từng thấy file đó. Theo ý tưởng FileReferenceManager
 * của TDLib (td/telegram/FileReferenceManager.cpp). Viết lại từ đầu.
 */
/** Một nơi có thể xin lại link: tin nhắn, hồ sơ, bộ sticker đã lưu… `refetch` trả link mới, hoặc undefined nếu file không còn ở đó. */
export interface Source {
  name: string;
  refetch(fileId: string): Promise<string | undefined>;
}

export class ExpiredError extends Error {}

interface Entry {
  url?: string;
  sources: Source[];
  repairing?: Promise<string>;
  repairedAt: number;
}

export class FileReferences {
  private files = new Map<string, Entry>();
  private now: () => number;
  private cooldownMs: number;

  constructor(now: () => number = () => performance.now(), cooldownMs = 60_000) {
    this.now = now;
    this.cooldownMs = cooldownMs;
  }

  /** Gọi mỗi khi dữ liệu từ server có nhắc tới file: nhớ cả link lẫn NƠI đã thấy. */
  seen(fileId: string, url: string, source: Source) {
    const entry = this.entry(fileId);
    entry.url = url;
    if (!entry.sources.some((known) => known.name === source.name)) entry.sources.push(source);
  }

  forgetSource(fileId: string, name: string) {
    const entry = this.entry(fileId);
    entry.sources = entry.sources.filter((source) => source.name !== name);
  }

  /** Tải; link hết hạn thì sửa link rồi thử lại đúng một lần. */
  async use<T>(fileId: string, download: (url: string) => Promise<T>): Promise<T> {
    const url = this.entry(fileId).url ?? (await this.repair(fileId));
    try {
      return await download(url);
    } catch (error) {
      if (!(error instanceof ExpiredError)) throw error;
    }
    // trong lúc mình tải, người khác có thể đã sửa xong: dùng luôn link đó
    const current = this.entry(fileId).url;
    return download(current && current !== url ? current : await this.repair(fileId));
  }

  /** Nhiều người cùng cần một file thì chung một lần sửa. */
  repair(fileId: string) {
    const entry = this.entry(fileId);
    entry.repairing ??= this.tryEachSource(fileId, entry).finally(() => (entry.repairing = undefined));
    return entry.repairing;
  }

  private async tryEachSource(fileId: string, entry: Entry) {
    // vừa sửa xong mà link lại hỏng: lỗi nằm ở chỗ khác, hỏi tiếp chỉ thành vòng lặp
    if (this.now() - entry.repairedAt < this.cooldownMs) throw new Error('Vừa sửa xong, không thử lại ngay');
    if (!entry.sources.length) throw new Error('Không biết hỏi ở đâu');
    for (const source of [...entry.sources]) {
      const url = await source.refetch(fileId).catch(() => undefined);
      if (!url) continue;
      entry.url = url;
      entry.repairedAt = this.now();
      return url;
    }
    throw new Error('Không nơi nào còn file này');
  }

  private entry(fileId: string) {
    let entry = this.files.get(fileId);
    if (!entry) this.files.set(fileId, (entry = { sources: [], repairedAt: -Infinity }));
    return entry;
  }
}
```

:::

## Đi qua code

- **So `current !== url` trước khi sửa.** Sáu ảnh cùng hỏng, ảnh đầu sửa xong, năm ảnh còn lại nhận lỗi muộn hơn. Không so thì chúng sẽ đòi sửa lần nữa và đụng ngay luật 60 giây.
- **Thử lại đúng một lần.** Lần tải thứ hai mà hỏng thì lỗi đi thẳng ra ngoài, không có vòng lặp nào.
- **`refetch` lỗi mạng cũng coi như nơi đó không có**, rồi đi tiếp. Nếu hết nơi thì báo lỗi, lần cần sau sẽ thử lại từ đầu vì `repairedAt` chỉ ghi khi thành công.
- **`seen` cập nhật link mỗi lần.** Dữ liệu mới tới bằng bất cứ đường nào cũng làm link tươi lại, nên phần lớn thời gian không phải sửa gì.

**Khác bản gốc:** TDLib lưu nguồn qua lần khởi động sau, gộp được hai file hoá ra là một, và giới hạn việc bắt đầu lại danh sách nguồn. Bản này giữ trong bộ nhớ.

## Edge case và cạm bẫy

- **Phân biệt "hết hạn" với "cấm".** S3 trả 403 cho cả hai, chỉ khác nội dung. Với ảnh trong thẻ `<img>` thì bạn không thấy mã lỗi, chỉ có sự kiện `error`. Cách dễ nhất: nhúng hạn dùng vào dữ liệu, và làm mới **trước** khi hết hạn.
- **Cả danh sách hết hạn cùng lúc.** Một trang 50 ảnh xin từ cùng một API thì gộp theo nguồn: hỏi lại trang đó một lần, được 50 link.
- **Bộ nhớ của trình duyệt theo URL.** Link mới là URL mới, ảnh đã tải coi như chưa có. Lưu theo id file trong Cache API thì giữ được.
- **Quên nguồn.** Tin bị xoá thì gọi `forgetSource`, để lần sau khỏi hỏi thừa.

## Dùng trong dự án

Khi API trả link có hạn, hãy trả kèm id file ổn định, và trên client đặt một lớp giữa `id → link`. Component chỉ biết id. Lớp đó lo hạn dùng, gộp và sửa. Nếu sửa được server thì còn gọn hơn: một địa chỉ cố định `/files/:id` kiểm quyền rồi chuyển hướng tới link có chữ ký; trình duyệt tự đi theo và không bao giờ giữ link cũ.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFileReference.test.ts
import { describe, expect, it } from 'vitest';
import { ExpiredError, FileReferences, type Source } from './tgFileReference';

function setup() {
  let now = 0;
  let valid = 'url-1';
  let calls = 0;
  const files = new FileReferences(() => now);
  const source = (name: string, has = true): Source => ({
    name,
    async refetch() {
      calls++;
      return has ? valid : undefined;
    },
  });
  const download = async (url: string) => {
    if (url !== valid) throw new ExpiredError();
    return 'ảnh';
  };
  return { files, source, download, calls: () => calls, expire: (next: string) => (valid = next), wait: (ms: number) => (now += ms) };
}

describe('file reference', () => {
  it('link hết hạn thì tự xin lại, năm người chờ chỉ tốn một lần hỏi', async () => {
    const t = setup();
    t.files.seen('f', 'url-1', t.source('tin nhắn 7'));
    t.expire('url-2');
    const results = await Promise.all(Array.from({ length: 5 }, () => t.files.use('f', t.download)));
    expect(results).toEqual(Array(5).fill('ảnh'));
    expect(t.calls()).toBe(1);
  });

  it('tin nhắn đã xoá thì hỏi nơi kế tiếp', async () => {
    const t = setup();
    t.files.seen('f', 'url-1', t.source('tin nhắn 7', false));
    t.files.seen('f', 'url-1', t.source('bộ sticker'));
    t.expire('url-2');
    expect(await t.files.use('f', t.download)).toBe('ảnh');
    expect(t.calls()).toBe(2);
  });

  it('vừa sửa mà hỏng tiếp thì không quay vòng mãi', async () => {
    const t = setup();
    t.files.seen('f', 'url-1', t.source('tin nhắn 7'));
    t.expire('url-2');
    await t.files.use('f', t.download);
    t.expire('url-3');
    await expect(t.files.use('f', t.download)).rejects.toThrow('Vừa sửa');
    t.wait(61_000);
    expect(await t.files.use('f', t.download)).toBe('ảnh');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Gộp request** như [bài 18](/blogs/telegram-media-loader-blur-buffering) là một nửa của bài này: gộp lượt tải. Ở đây gộp lượt **sửa**.
- **Làm mới access token** có cùng hình dạng: nhiều request cùng nhận 401, chỉ một lần làm mới, rồi tất cả chạy lại.
- **CloudFront signed cookies** đặt chữ ký vào cookie thay vì URL, nên URL không đổi và bộ nhớ đệm trình duyệt vẫn dùng được.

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
- **#50 Link file hết hạn, hỏi lại nơi đã thấy** (bài này)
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
