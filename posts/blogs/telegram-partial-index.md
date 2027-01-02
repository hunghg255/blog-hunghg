---
title: 'Học từ Telegram #79: Chỉ mục chỉ chứa những dòng cần tìm'
description: 'Mở tab Ảnh của một chat là tìm 50 ảnh gần nhất trong hàng chục nghìn tin. TDLib tạo một chỉ mục riêng cho mỗi loại, và mỗi chỉ mục chỉ chứa đúng loại đó. IndexedDB làm được y như vậy mà ít ai để ý.'
date: '2027-01-01T14:40'
series: telegram
seriesOrder: 79
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-partial-index.png
tags: ['telegram', 'performance', 'storage', 'indexeddb', 'database']
---

Tab Ảnh, tab File, tab Link. Người dùng bấm một cái, app phải ra 50 mục gần nhất **ngay**, kể cả khi chat có 30.000 tin và chỉ 1% là ảnh.

Cách thẳng: đọc ngược từng tin, giữ lại tin có ảnh, tới khi đủ 50. Trung bình phải đọc 5.000 tin. Trong Chromium, tôi đo mất 174 ms. Có chỉ mục đúng kiểu thì đọc đúng 50 tin, 4,1 ms.

Ai cũng biết phải đánh chỉ mục. Câu hỏi hay hơn là: làm sao có 20 loại nội dung mà **không** trả tiền 20 lần cho mỗi tin nhắn chữ bình thường?

> [!TIP]
> **Tóm tắt**
> - Chỉ mục **một phần** chỉ chứa những dòng thoả điều kiện. 1% tin có ảnh thì chỉ mục ảnh bằng 1% kích thước.
> - Tin chỉ có chữ không nằm trong chỉ mục nào, nên ghi nó không tốn thêm gì.
> - IndexedDB có sẵn điều này: bản ghi **thiếu khoá** thì không vào chỉ mục. Thêm `multiEntry`, một chỉ mục phục vụ mọi loại.
> - Trong cùng một khoá chỉ mục, kết quả tự xếp theo khoá chính, tức là đã đúng thứ tự thời gian.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-partial-index" title="Demo tg-partial-index" loading="lazy" style="height: 500px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-partial-index" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgPartialIndex.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgPartialIndex.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **1. Tạo dữ liệu** để ghi 30.000 tin vào IndexedDB, rồi **2. Tìm**. Đổi sang **file** (0,1% số tin): cách đọc rồi lọc phải đi hết cả chat vì không bao giờ đủ 50.

## Telegram làm thế nào?

### Ba mươi chỉ mục

[MessageDb.cpp](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageDb.cpp#L42) khai báo `MESSAGE_DB_INDEX_COUNT = 30`, rồi [tạo chúng trong một vòng lặp](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageDb.cpp#L57-L65):

```cpp
CREATE INDEX IF NOT EXISTS message_index_<i>
  ON messages (dialog_id, message_id)
  WHERE (index_mask & <1 << i>) != 0
```

Phần `WHERE` là điểm mấu chốt. SQLite chỉ đưa vào chỉ mục những dòng thoả điều kiện. Mỗi tin có một số nguyên `index_mask`, mỗi bit là một loại.

### Một tin, nhiều loại

[MessageSearchFilter](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageSearchFilter.h#L15-L38) liệt kê các loại: ảnh, video, link, giọng nói, được nhắc tên, đã ghim, chưa đọc phản ứng… [get_message_index_mask](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.cpp#L3914-L3945) bật các bit tương ứng. Ảnh có chú thích chứa link và được ghim thì nằm trong vài chỉ mục cùng lúc. Tin "ok" có `index_mask = 0` và không nằm ở đâu cả.

Hôm nay mới có 20 loại được dùng. Họ tạo sẵn 30 để thêm loại mới mà không phải sửa cấu trúc.

Khi tìm, [câu truy vấn](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessageDb.cpp#L242-L260) lặp lại **đúng nguyên văn** điều kiện đó:

```sql
SELECT data, message_id FROM messages
WHERE dialog_id = ?1 AND message_id < ?2 AND (index_mask & 8) != 0
ORDER BY message_id DESC LIMIT ?3
```

SQLite chỉ dùng chỉ mục một phần khi nó nhìn ra điều kiện của câu hỏi khớp điều kiện của chỉ mục. Viết khác đi, dù cùng nghĩa, là nó quay về quét bảng. Vì vậy mỗi loại có một câu lệnh dựng sẵn với con số được ghép thẳng vào, không phải tham số.

### Đếm cũng nhớ riêng

Tab Ảnh hiện "1.204 ảnh". [update_message_count_by_index](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/MessagesManager.cpp#L3876-L3912) giữ sẵn số đếm cho từng loại trong từng chat, cộng trừ mỗi khi tin thay đổi. Số ra âm thì coi là "không biết" (-1) và hỏi lại server, chứ không hiện số sai.

## Cơ chế bên dưới

Đo với 30.000 tin trong một chat, Chromium trên máy ảo:

| tìm 50 ảnh gần nhất | số tin phải đọc | thời gian |
| --- | --- | --- |
| đọc rồi tự lọc | 5.000 | 174 ms |
| qua chỉ mục | 50 | 4,1 ms |

Chỉ mục ở đây gồm các dòng xếp theo `(khoá, khoá chính)`:

```
7:photo │ [7, 29700] [7, 29800] [7, 29900]
7:link  │ [7, 29896] [7, 29933] [7, 29970]
7:file  │ [7, 27007] [7, 28007] [7, 29007]
```

Khoá chính là `[chat, id]`, và `id` tăng theo thời gian. Nên đi lùi trong phần `7:photo` là đi từ ảnh mới nhất về cũ, không phải sắp xếp gì.

## Viết lại

```ts title=src/lib/tgPartialIndex.ts
export function message(chat: number, id: number, text: string, kinds: Kind[] = []): StoredMessage {
  return kinds.length ? { chat, id, text, kinds: kinds.map((kind) => kindKey(chat, kind)) } : { chat, id, text };
}

export const openMessages = (name: string) =>

export const latestByIndex = (db: IDBDatabase, chat: number, kind: Kind, limit: number) =>

/** Đi lùi theo con trỏ, mới nhất trước, tới khi đủ. */
function collect(source: IDBObjectStore | IDBIndex, range: IDBKeyRange, limit: number, keep: (m: StoredMessage) => boolean) {
  return new Promise<{ found: StoredMessage[]; visited: number }>((resolve, reject) => {
    const found: StoredMessage[] = [];
    let visited = 0;
    const request = source.openCursor(range, 'prev');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || found.length === limit) return resolve({ found, visited });
      visited++;
      if (keep(cursor.value as StoredMessage)) found.push(cursor.value as StoredMessage);
      cursor.continue();
    };
  });
}
```

::: spoiler Xem toàn bộ src/lib/tgPartialIndex.ts

```ts title=src/lib/tgPartialIndex.ts
/**
 * Tìm "50 ảnh gần nhất của chat này" trong kho hàng chục nghìn tin mà chỉ đọc đúng 50 tin. TDLib làm bằng 30 chỉ mục
 * một phần của SQLite; ở IndexedDB, một chỉ mục multiEntry là đủ. Viết lại từ đầu.
 */
export type Kind = 'photo' | 'video' | 'link' | 'file';

export interface StoredMessage {
  chat: number;
  id: number;
  text: string;
  /**
   * Vắng mặt ở tin chỉ có chữ. IndexedDB không đưa bản ghi thiếu khoá vào chỉ mục, nên tin thường
   * không tốn gì, cả lúc ghi lẫn trên đĩa.
   */
  kinds?: string[];
}

const kindKey = (chat: number, kind: Kind) => `${chat}:${kind}`;

export function message(chat: number, id: number, text: string, kinds: Kind[] = []): StoredMessage {
  return kinds.length ? { chat, id, text, kinds: kinds.map((kind) => kindKey(chat, kind)) } : { chat, id, text };
}

export const openMessages = (name: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('messages', { keyPath: ['chat', 'id'] });
      // multiEntry: mỗi phần tử của mảng thành một dòng chỉ mục. Trong cùng một khoá, các dòng xếp theo
      // khoá chính [chat, id], tức là đã đúng thứ tự thời gian.
      store.createIndex('kinds', 'kinds', { multiEntry: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export function saveAll(db: IDBDatabase, messages: Iterable<StoredMessage>) {
  const tx = db.transaction('messages', 'readwrite');
  const store = tx.objectStore('messages');
  for (const item of messages) store.put(item);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

/** Đi lùi theo con trỏ, mới nhất trước, tới khi đủ. */
function collect(source: IDBObjectStore | IDBIndex, range: IDBKeyRange, limit: number, keep: (m: StoredMessage) => boolean) {
  return new Promise<{ found: StoredMessage[]; visited: number }>((resolve, reject) => {
    const found: StoredMessage[] = [];
    let visited = 0;
    const request = source.openCursor(range, 'prev');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || found.length === limit) return resolve({ found, visited });
      visited++;
      if (keep(cursor.value as StoredMessage)) found.push(cursor.value as StoredMessage);
      cursor.continue();
    };
  });
}

const store = (db: IDBDatabase) => db.transaction('messages').objectStore('messages');

export const latestByIndex = (db: IDBDatabase, chat: number, kind: Kind, limit: number) =>
  collect(store(db).index('kinds'), IDBKeyRange.only(kindKey(chat, kind)), limit, () => true);

/** Không có chỉ mục: đọc từng tin của chat rồi tự lọc. Để so sánh. */
export const latestByScan = (db: IDBDatabase, chat: number, kind: Kind, limit: number) =>
  collect(store(db), IDBKeyRange.bound([chat, 0], [chat, Infinity]), limit, (m) => !!m.kinds?.includes(kindKey(chat, kind)));

/** Đếm mà không đọc bản ghi nào. */
export const countKind = (db: IDBDatabase, chat: number, kind: Kind) =>
  new Promise<number>((resolve, reject) => {
    const request = store(db).index('kinds').count(IDBKeyRange.only(kindKey(chat, kind)));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
```

:::

## Đi qua code

- **Không ghi `kinds: []`.** Mảng rỗng với `multiEntry` cũng không tạo dòng nào, nhưng bỏ hẳn trường thì gọn hơn và ý định rõ hơn.
- **Khoá là `'7:photo'`**, gộp chat với loại. Muốn tìm ảnh ở **mọi** chat thì thêm một phần tử `'photo'` vào mảng.
- **`multiEntry`** biến mỗi phần tử của mảng thành một dòng chỉ mục. Nó không dùng được với khoá ghép, nên phải gộp thành chuỗi.
- **`'prev'`** cho con trỏ đi lùi.
- **`count`** trên chỉ mục không đọc bản ghi nào.

**Khác bản gốc:** TDLib có một chỉ mục cho mỗi loại, tôi có một chỉ mục cho tất cả. Về kích thước thì như nhau. Thêm loại mới ở đây không phải nâng phiên bản cơ sở dữ liệu.

## Edge case và cạm bẫy

- **Sửa tin phải sửa `kinds`.** Xoá ảnh khỏi tin mà quên bỏ `photo` thì tab Ảnh hiện một tin không có ảnh. Hãy tính `kinds` từ nội dung ở một chỗ duy nhất, đừng để nơi gọi truyền vào.
- **Thêm loại mới cho dữ liệu cũ.** Tin đã lưu chưa có nhãn mới. Phải chạy qua một lượt, hoặc chấp nhận chỉ có từ nay về sau.
- **Con trỏ thì chậm theo từng bước.** 50 bước vẫn ổn. Cần vài trăm thì dùng `getAllKeys` rồi `getAll` theo khoảng. Bản mới của chuẩn có `getAllRecords` với hướng đi lùi.
- **Chỉ mục trên trường ít giá trị** như `isRead` gần như vô dụng nếu hai bên đều nhau. Chỉ mục một phần sinh ra cho trường hợp lệch: chỉ đánh dấu số ít.

## Dùng trong dự án

Ở phía server, Postgres có y hệt:

```sql
CREATE INDEX ON orders (created_at) WHERE status = 'pending';
```

Bảng 10 triệu đơn mà chỉ 2.000 đơn đang chờ thì chỉ mục này bằng vài chục KB. Tìm những truy vấn có điều kiện cố định kiểu "chưa xử lý", "chưa xoá", "bị lỗi" và thử.

Ở phía trình duyệt, chỗ nào đang `getAll()` rồi `.filter()` là ứng viên đầu tiên.

## Kiểm thử

Không có IndexedDB trong Node nên tôi kiểm trong demo: mỗi lần bấm **Tìm**, hai cách cùng chạy và danh sách id phải trùng nhau, nếu không thì demo báo lỗi. Trong dự án, gói `fake-indexeddb` cho bạn chạy cùng phép so đó trong test.

## So với thư viện và chuẩn web

- **Dexie** viết `multiEntry` bằng dấu sao: `messages: '[chat+id], *kinds'`.
- **SQLite trong trình duyệt** (bản WASM với OPFS) cho bạn đúng chỉ mục một phần như TDLib, đổi lại vài trăm KB phải tải.
- **[Bài 76](/blogs/telegram-lazy-record)** giải nửa còn lại: đã tìm đúng dòng thì đọc ít trong dòng đó.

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

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- **#79 Chỉ mục chỉ chứa những dòng cần tìm** (bài này)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
