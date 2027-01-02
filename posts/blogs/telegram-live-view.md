---
title: 'Học từ Telegram #86: Danh sách tự cập nhật mà không truy vấn lại'
description: 'Một tin mới tới, mười danh sách đang mở. Chạy lại mười truy vấn, hay đưa đúng thay đổi đó cho từng danh sách? Telegram iOS phát lại thay đổi vào từng khung nhìn và chỉ hỏi kho dữ liệu khi bị hụt dòng. Viết lại bằng TypeScript, có số đo.'
date: '2027-01-02T01:13'
series: telegram
seriesOrder: 86
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-live-view.png
tags: ['telegram', 'performance', 'database', 'data-structures', 'realtime']
---

Dữ liệu đổi thì giao diện phải đổi theo. Cách đơn giản nhất, và `useLiveQuery` nào cũng khởi đầu như thế: có thay đổi thì **chạy lại truy vấn**.

Với "50 tin mới nhất" thì rẻ. Với "50 ảnh mới nhất trong cuộc trò chuyện này" thì mỗi lần chạy phải lướt qua vài nghìn tin chữ. Rồi người dùng ở trong một nhóm đông, mỗi giây vài tin, và app đang mở mười danh sách như vậy.

Gần như lần nào truy vấn lại cũng trả về đúng cái đang có.

> [!TIP]
> **Tóm tắt**
> - Mỗi lần ghi để lại một danh sách thay đổi. Đưa nó cho từng khung nhìn, thay vì bảo chúng đi hỏi lại.
> - Khung nhìn nhớ mình biết chắc tới đâu (`floor`). Thay đổi nằm dưới mốc đó thì bỏ qua, khỏi đọc gì.
> - Xoá một dòng đang hiện thì thiếu một. Lúc đó mới hỏi kho, và chỉ xin đúng số dòng thiếu.
> - Test bằng cách so với truy vấn lại sau mỗi bước. Đừng tin mắt mình với loại code này.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-live-view" title="Demo tg-live-view" loading="lazy" style="height: 650px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-live-view" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgLiveView.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgLiveView.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn **khớp 1 trong 1.000 tin** rồi bấm **Đo**. Thử thêm: bấm vào một tin để xoá, và nhìn số dòng đã đọc.

## Telegram làm thế nào?

Kho dữ liệu của Telegram iOS tên là Postbox. Mỗi giao dịch kết thúc bằng một [bản kê mọi thứ vừa đổi](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/PostboxTransaction.swift). Với tin nhắn, đó là một dãy [MessageHistoryOperation](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/MessageHistoryOperation.swift#L3-L10):

```swift
enum MessageHistoryOperation {
    case InsertMessage(IntermediateMessage)
    case Remove([(MessageIndex, MessageTags, Int64?)])
    case UpdateReadState(PeerId, CombinedPeerReadState)
    case UpdateEmbeddedMedia(MessageIndex, ReadBuffer)
    case UpdateTimestamp(MessageIndex, Int32)
    case UpdateGroupInfos([MessageId: MessageGroupInfo])
}
```

[ViewTracker](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/ViewTracker.swift#L280-L287) đi qua mọi khung nhìn đang mở và gọi `replay`. Khung nào trả về `true` mới phải vẽ lại:

```swift
if mutableView.replay(postbox: postbox, transaction: transaction) {
    updated = true
}
```

Bên trong, [replay của lịch sử tin](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/MessageHistoryView.swift#L606-L706) lọc theo nhãn (ảnh, file, link), rồi gọi `add` hoặc `remove`. Và [add](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/MessageHistoryViewState.swift#L1852-L1870) có câu quyết định:

```swift
if insertionIndex == 0 && …lowerOrAtAnchor.count >= self.halfLimit {
    return updated
}
```

Tin cũ hơn mọi tin đang hiện, mà danh sách đã đầy, thì không phải việc của khung nhìn này.

Khi thiếu dòng, [fillSpace](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/Postbox/Sources/MessageHistoryViewState.swift#L1447-L1535) xin thêm từ kho, bắt đầu từ dòng cuối đang có, đúng `halfLimit - count` dòng.

## Cơ chế bên dưới

```mermaid
flowchart LR
  W["Giao dịch ghi"] --> K["Kho dữ liệu"]
  W -->|"danh sách thay đổi"| V1["Khung nhìn: ảnh"]
  W -->|"danh sách thay đổi"| V2["Khung nhìn: mọi tin"]
  V1 -.->|"chỉ khi hụt dòng"| K
```

Đo trong Node 22.24, máy ảo Xeon 2,1 GHz. Kho 100.000 tin trong bộ nhớ, 10 khung nhìn, mỗi khung 50 dòng, 500 giao dịch xen kẽ thêm và xoá:

| bộ lọc khớp | phát lại | truy vấn lại | dòng phải đọc |
| --- | --- | --- | --- |
| mọi tin | 2,5 ms | 18,6 ms | 0 và 250.000 |
| 1 trong 20 | 1,3 ms | 63 ms | 165 và 4,9 triệu |
| 1 trong 1.000 | 2,0 ms | 1.811 ms | 4.498 và 239 triệu |

Cột giữa phụ thuộc vào **độ hiếm của bộ lọc**. Cột đầu thì không. Nếu có [chỉ mục một phần](/blogs/telegram-partial-index) cho bộ lọc, truy vấn lại cũng rẻ đi nhiều. Hai cách bổ sung cho nhau: chỉ mục lo lần mở đầu tiên và lần hụt, phát lại lo mọi lần sau đó.

## Viết lại

```ts title=src/lib/tgLiveView.ts
export class LiveView<T extends Row> {
  /** mới nhất đứng đầu */
  rows: T[] = [];
  /** mọi dòng khớp có id >= floor đều đang nằm trong `rows`; dưới mốc này thì view không biết gì */
  private floor = Infinity;

  constructor(
    private table: Table<T>,
    private match: (row: T) => boolean,
    private limit: number,
  ) {
    this.fill();
  }

  /** Gọi sau khi kho đã ghi xong. Trả về true nếu danh sách đổi. */
  replay(changes: Change<T>[]) {
    let changed = false;
    for (const change of changes) {
      const id = change.type === 'put' ? change.row.id : change.id;
      if (id < this.floor) continue; // ngoài khung nhìn, không liên quan
      const at = this.find(id);
      const shown = this.rows[at]?.id === id;
      const wanted = change.type === 'put' && this.match(change.row);
      if (!shown && !wanted) continue;
      this.rows.splice(at, shown ? 1 : 0, ...(wanted ? [change.row] : []));
      changed = true;
    }
    if (this.rows.length > this.limit) {
      this.rows.length = this.limit;
      this.floor = this.rows[this.limit - 1].id;
    }
    this.fill();
    return changed;
  }

  /** Chỉ chạm tới kho khi bị hụt, và chỉ xin đúng số dòng thiếu. */
  private fill() {
    const missing = this.limit - this.rows.length;
    if (!missing || this.floor === -Infinity) return;
    const older = this.table.fetch(this.match, this.floor, missing);
    this.rows.push(...older);
    this.floor = older.length < missing ? -Infinity : this.rows[this.rows.length - 1].id;
  }

  private find(id: number) {
    let low = 0;
    let high = this.rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.rows[middle].id > id) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgLiveView.ts

```ts title=src/lib/tgLiveView.ts
/**
 * Danh sách "N dòng mới nhất" tự cập nhật bằng cách phát lại thay đổi, không truy vấn lại.
 * Theo ý tưởng MessageHistoryView.replay của Telegram iOS (submodules/Postbox). Viết lại từ đầu.
 */
export interface Row {
  id: number;
  tag: number;
}
export type Change<T extends Row> = { type: 'put'; row: T } | { type: 'remove'; id: number };

/** Kho dữ liệu: các dòng xếp theo id tăng dần. Đếm số dòng đã phải đọc. */
export class Table<T extends Row> {
  rows: T[] = [];
  reads = 0;

  /** Vị trí đầu tiên có id >= `id`. */
  private seek(id: number) {
    let low = 0;
    let high = this.rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.rows[middle].id < id) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  /** Ghi vào kho, trả lại chính danh sách thay đổi để phát cho các view. */
  commit(changes: Change<T>[]) {
    for (const change of changes) {
      const id = change.type === 'put' ? change.row.id : change.id;
      const at = this.seek(id);
      const exists = this.rows[at]?.id === id;
      if (change.type === 'put') this.rows.splice(at, exists ? 1 : 0, change.row);
      else if (exists) this.rows.splice(at, 1);
    }
    return changes;
  }

  /** Đọc lùi từ ngay trước `before`, tối đa `limit` dòng khớp. */
  fetch(match: (row: T) => boolean, before: number, limit: number) {
    const found: T[] = [];
    for (let i = this.seek(before) - 1; i >= 0 && found.length < limit; i--) {
      this.reads++;
      if (match(this.rows[i])) found.push(this.rows[i]);
    }
    return found;
  }
}

export class LiveView<T extends Row> {
  /** mới nhất đứng đầu */
  rows: T[] = [];
  /** mọi dòng khớp có id >= floor đều đang nằm trong `rows`; dưới mốc này thì view không biết gì */
  private floor = Infinity;

  constructor(
    private table: Table<T>,
    private match: (row: T) => boolean,
    private limit: number,
  ) {
    this.fill();
  }

  /** Gọi sau khi kho đã ghi xong. Trả về true nếu danh sách đổi. */
  replay(changes: Change<T>[]) {
    let changed = false;
    for (const change of changes) {
      const id = change.type === 'put' ? change.row.id : change.id;
      if (id < this.floor) continue; // ngoài khung nhìn, không liên quan
      const at = this.find(id);
      const shown = this.rows[at]?.id === id;
      const wanted = change.type === 'put' && this.match(change.row);
      if (!shown && !wanted) continue;
      this.rows.splice(at, shown ? 1 : 0, ...(wanted ? [change.row] : []));
      changed = true;
    }
    if (this.rows.length > this.limit) {
      this.rows.length = this.limit;
      this.floor = this.rows[this.limit - 1].id;
    }
    this.fill();
    return changed;
  }

  /** Chỉ chạm tới kho khi bị hụt, và chỉ xin đúng số dòng thiếu. */
  private fill() {
    const missing = this.limit - this.rows.length;
    if (!missing || this.floor === -Infinity) return;
    const older = this.table.fetch(this.match, this.floor, missing);
    this.rows.push(...older);
    this.floor = older.length < missing ? -Infinity : this.rows[this.rows.length - 1].id;
  }

  private find(id: number) {
    let low = 0;
    let high = this.rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.rows[middle].id > id) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}
```

:::

## Đi qua code

- **`floor` chứ không phải "dòng cuối cùng".** Bản đầu của tôi so với dòng cuối đang hiện, và sai trong một trường hợp: cùng một giao dịch vừa xoá một dòng, vừa thêm một dòng rất cũ. Danh sách đang hụt một chỗ nên dòng cũ chen vào, trong khi kho còn những dòng mới hơn nó. `floor` nói đúng điều cần nói: dưới mốc này tôi **không biết**, nên đừng đoán.
- **`-Infinity`** nghĩa là đã lấy hết. Từ đó trở đi không bao giờ phải hỏi kho nữa.
- **Sửa một dòng** đi qua cùng nhánh với thêm và xoá. Đổi nhãn từ "ảnh" thành "chữ" thì dòng tự rời khỏi khung nhìn.
- **Ghi kho trước, phát sau.** Nhờ vậy lần bù dòng đã thấy đủ thay đổi của chính giao dịch đó.

**Khác bản gốc:** Postbox giữ hai nửa quanh một điểm neo, để bạn đọc ở giữa lịch sử. Nó còn lo những khoảng chưa tải từ server, và tin được trả lời nằm ngoài khung nhìn. Bản này chỉ có một đầu: mới nhất.

## Edge case và cạm bẫy

- **Thứ tự phụ thuộc trường thay đổi được** (xếp theo lần sửa cuối): sửa là xoá ở chỗ cũ rồi thêm ở chỗ mới. Phải biết khoá cũ.
- **Giao dịch rất lớn.** Nhập 50.000 tin thì phát lại từng dòng thua truy vấn lại một lần. Đặt ngưỡng, quá thì tải lại từ đầu.
- **Bộ lọc nối nhiều bảng.** "Tin của người tôi theo dõi" đổi khi danh sách theo dõi đổi. Mỗi kiểu phụ thuộc cần một nhánh riêng, và đây là lúc nên cân nhắc truy vấn lại cho đơn giản.
- **Xoá dồn ở đầu.** Xoá 50 tin mới nhất trong 50 giao dịch thì bù dòng 50 lần. Xin dư vài dòng mỗi lần bù là xong.

## Dùng trong dự án

Không cần viết cho mọi truy vấn. Tìm danh sách nào vừa hay đổi vừa đắt: hộp thư, bảng đơn hàng đang mở, nhật ký. Nếu dữ liệu tới qua WebSocket thì bạn đã có sẵn danh sách thay đổi, chỉ là hay vứt nó đi để gọi `invalidateQueries()`.

## Kiểm thử

Test ngẫu nhiên bắt được lỗi `floor` ở trên: tôi đưa lại bản sai vào, và nó hỏng ngay. Nó chạy 3.000 giao dịch, và sau mỗi cái thì so bốn khung nhìn với truy vấn lại.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgLiveView.test.ts
import { expect, it } from 'vitest';
import { LiveView, Table, type Change, type Row } from './tgLiveView';

it('sau hàng nghìn giao dịch ngẫu nhiên vẫn trùng với truy vấn lại từ đầu', () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const table = new Table<Row>();
  table.commit(Array.from({ length: 300 }, (_, i) => ({ type: 'put', row: { id: i * 3, tag: random(4) } })));
  const views = [0, 1, 2, 3].map((tag) => new LiveView(table, (row) => row.tag === tag, 5 + tag * 20));
  for (let round = 0; round < 3000; round++) {
    const changes: Change<Row>[] = Array.from({ length: 1 + random(4) }, () =>
      random(5) < 3 ? { type: 'remove', id: random(1000) } : { type: 'put', row: { id: random(1000), tag: random(4) } },
    );
    table.commit(changes);
    views.forEach((view, tag) => {
      view.replay(changes);
      expect(view.rows.map((row) => row.id)).toEqual(table.fetch((row) => row.tag === tag, Infinity, 5 + tag * 20).map((row) => row.id));
    });
  }
});

it('thay đổi ngoài khung nhìn không đọc kho lần nào', () => {
  const table = new Table<Row>();
  table.commit(Array.from({ length: 1000 }, (_, id) => ({ type: 'put', row: { id, tag: 0 } })));
  const view = new LiveView(table, () => true, 50);
  table.reads = 0;
  const changes = table.commit([{ type: 'remove', id: 10 }, { type: 'put', row: { id: 20, tag: 0 } }]);
  expect(view.replay(changes)).toBe(false);
  expect(table.reads).toBe(0);
});
```

:::

## So với thư viện và chuẩn web

- **Dexie `useLiveQuery`** chạy lại truy vấn, nhưng chỉ khi vùng khoá nó từng đọc bị ghi vào. Nằm giữa hai cách.
- **TanStack DB, RxDB (event-reduce), Zero** làm đúng việc ở đây cho truy vấn tổng quát. Đáng dùng khi bạn có nhiều loại danh sách.
- **Trong server**, cùng ý tưởng có tên *incremental view maintenance*: Materialize, Feldera.

## Nguồn

Đọc từ [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- **#86 Danh sách sống không truy vấn lại** (bài này)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
