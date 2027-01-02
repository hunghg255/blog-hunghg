---
title: 'Học từ Telegram #89: Mốc "đã xử lý tới đây" chỉ được tiến khi phía trước đã xong'
description: 'Nhiều việc chạy song song và xong lộn xộn. Lưu số lớn nhất đã xong thì một lần tắt máy là mất tin vĩnh viễn. TDLib giữ một hàng đợi nhỏ và chỉ đẩy mốc khi đoạn đầu đã liền mạch. Viết lại bằng TypeScript.'
date: '2027-01-02T01:19'
series: telegram
seriesOrder: 89
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-prefix-commit.png
tags: ['telegram', 'data-structures', 'sync', 'reliability', 'concurrency']
---

Server đánh số từng tin: 101, 102, 103. Client nhận, ghi xuống đĩa, rồi lưu lại "tôi đã có tới 103". Lần mở app sau, nó xin server mọi thứ **sau 103**.

Giờ cho ba lần ghi chạy song song. Tin 103 là chữ nên xong ngay. Tin 101 kèm ảnh nên còn đang ghi. Code lưu `max(đã xong) = 103`. Đúng lúc đó app bị tắt.

Mở lại: client xin từ 104. Tin 101 không bao giờ tới nữa. Không lỗi, không log, chỉ thiếu một tin.

> [!TIP]
> **Tóm tắt**
> - Xếp việc vào hàng theo thứ tự nhận. Mỗi việc có một cờ "xong".
> - Một việc xong thì bật cờ, rồi đẩy mốc qua **mọi việc liền nhau đã xong ở đầu hàng**.
> - Tắt máy giữa chừng thì làm lại vài việc đã xong. Làm lại thì được, làm thiếu thì không.
> - Có hai mốc: một trong bộ nhớ (đã nhận), một trên đĩa (đã chắc). Đừng gộp chúng.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-prefix-commit" title="Demo tg-prefix-commit" loading="lazy" style="height: 460px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-prefix-commit" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgPrefixCommit.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgPrefixCommit.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Chạy từ đầu**, đợi vài ô vàng xuất hiện sau ô còn trống, rồi bấm **Tắt máy**. Ô vàng là việc đã xong nhưng chưa được tính.

## Telegram làm thế nào?

Telegram gọi con số đó là `pts`. [PtsManager](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/PtsManager.h#L14-L56) giữ hai bản: `mem_pts` là mới nhất đã nhận, `db_pts` là mốc chắc chắn. Comment đầu file nói thẳng nó lo việc gì:

```cpp
// It is not about handling gaps.
// It is about finding mem processed PTS.
```

Phần việc thật nằm trong [ChangesProcessor](https://github.com/tdlib/td/blob/61f2c63ee8/tdutils/td/utils/ChangesProcessor.h#L15-L59), một lớp năm mươi dòng:

```cpp
void finish(Id token, F &&func) {
  size_t pos = static_cast<size_t>(token) - offset_;
  if (pos >= data_array_.size()) {
    return;
  }
  data_array_[pos].second = true;
  while (ready_i_ < data_array_.size() && data_array_[ready_i_].second) {
    func(std::move(data_array_[ready_i_].first));
    ready_i_++;
  }
  try_compactify();
}
```

Nơi gọi không phải nhớ gì cả. [add_pts](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/UpdatesManager.cpp#L566-L569) trả về một promise. Ai xử lý bản cập nhật thì nhận lấy promise đó và hoàn thành nó khi đã ghi xong. Lúc đó [on_pts_ack](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/UpdatesManager.cpp#L576-L582) chạy, và chỉ lưu khi mốc thật sự đổi:

```cpp
auto old_pts = pts_manager_.db_pts();
auto new_pts = pts_manager_.finish(ack_token);
if (old_pts != new_pts) {
  save_pts(new_pts);
}
```

## Cơ chế bên dưới

Theo dõi bốn tin, xong theo thứ tự 3, 1, 4, 2:

| vừa xong | hàng đợi | mốc trên đĩa | nếu tắt máy lúc này |
| --- | --- | --- | --- |
| 3 | `. . ✓ .` | 0 | nhận lại 1, 2, 3, 4 |
| 1 | `✓ . ✓ .` | 1 | nhận lại 2, 3, 4 |
| 4 | `✓ . ✓ ✓` | 1 | nhận lại 2, 3, 4 |
| 2 | `✓ ✓ ✓ ✓` | **4** | không thiếu gì |

Mỗi việc được thêm một lần và được mốc đi qua một lần, nên chi phí chia đều là O(1) cho mỗi việc, dù có lần `finish` đẩy mốc qua cả nghìn ô.

Cái giá là **làm lại**. Tin 3 và 4 sẽ tới lần thứ hai. Vì vậy ghi tin phải chịu được việc lặp: ghi theo id, đừng cộng dồn.

## Viết lại

::: spoiler Xem toàn bộ src/lib/tgPrefixCommit.ts

```ts title=src/lib/tgPrefixCommit.ts
/**
 * Việc xong lộn xộn, nhưng mốc "đã xử lý tới đây" chỉ tiến khi mọi việc đứng trước đều xong.
 * Theo ý tưởng ChangesProcessor và PtsManager của TDLib. Viết lại từ đầu.
 */
export class PrefixCommit<T> {
  private items: { mark: T; done: boolean }[] = [];
  /** token của items[0] */
  private offset = 0;
  /** số phần tử đầu hàng đã xong nhưng chưa dọn */
  private ready = 0;
  committed: T;

  constructor(initial: T) {
    this.committed = initial;
  }

  get waiting() {
    return this.items.length - this.ready;
  }

  /** Ghi nhận một việc bắt đầu, theo đúng thứ tự nhận. */
  add(mark: T) {
    this.items.push({ mark, done: false });
    return this.offset + this.items.length - 1;
  }

  /** Trả về true khi mốc vừa tiến, tức là lúc nên lưu lại. */
  finish(token: number) {
    const item = this.items[token - this.offset];
    if (!item || item.done) return false;
    item.done = true;
    const before = this.ready;
    while (this.ready < this.items.length && this.items[this.ready].done) this.committed = this.items[this.ready++].mark;
    const moved = this.ready !== before;
    // dọn khi phần đã xong chiếm quá nửa: chi phí chia đều ra, mỗi lần gọi vẫn là O(1)
    if (this.ready > 5 && this.ready * 2 > this.items.length) {
      this.items.splice(0, this.ready);
      this.offset += this.ready;
      this.ready = 0;
    }
    return moved;
  }
}
```

:::

## Đi qua code

- **Token là vị trí, không phải object.** `token - offset` ra ngay chỉ số trong mảng, không cần `Map`.
- **`finish` trả về `boolean`** để nơi gọi biết lúc nào đáng ghi đĩa. Phần lớn lần gọi trả `false`.
- **Gọi hai lần cùng token** thì lần sau không làm gì. Code bất đồng bộ hay gọi trùng khi thử lại.
- **Dọn khi phần đã xong chiếm quá nửa.** `shift()` từng phần tử thì mảng dài sẽ chậm. Cắt thưa thế này thì mỗi phần tử chỉ bị dời một số lần cố định.
- **`waiting`** là con số nên đưa lên bảng theo dõi. Nó tăng mãi nghĩa là có một việc kẹt ở đầu hàng.

**Khác bản gốc:** TDLib cho phép thêm một mục có `pts = 0`: nó chiếm chỗ và phải xong, nhưng không đẩy mốc. Dùng cho bản cập nhật không có số. Ở đây bạn làm được điều đó bằng cách truyền lại mốc cũ.

## Edge case và cạm bẫy

- **Một việc không bao giờ xong** thì mốc đứng mãi, và mỗi lần mở app phải làm lại ngày càng nhiều. Việc nào cũng phải có kết cục: xong, hoặc hỏng và được ghi vào chỗ khác rồi cũng tính là xong.
- **Hỏng khác với chưa xong.** Ảnh tải lỗi không nên chặn cả hàng. Lưu tin trước, đẩy ảnh sang hàng thử lại, rồi gọi `finish`.
- **Mốc và dữ liệu nằm ở hai nơi** thì phải ghi dữ liệu trước. Nếu cùng IndexedDB thì đặt chung một giao dịch là yên tâm nhất.
- **Nhiều luồng nhận** (mỗi kênh một dãy số) thì mỗi dãy một `PrefixCommit`.

## Dùng trong dự án

Bất cứ chỗ nào đọc một dòng có thứ tự và xử lý song song: hàng đợi tin từ server, nhập file CSV theo lô, đồng bộ từ `changes?since=…`, tải nhiều phần của một file mà chỉ nhớ được một con số.

```ts
const token = commit.add(update.seq);
await saveToDisk(update);
if (commit.finish(token)) await saveCursor(commit.committed);
```

Ba dòng, và thứ tự của chúng là toàn bộ bài này.

## Kiểm thử

Mô phỏng hai mươi nghìn lần thêm và xong ngẫu nhiên, sau mỗi lần thì tính lại mốc bằng cách ngây thơ rồi so.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgPrefixCommit.test.ts
import { expect, it } from 'vitest';
import { PrefixCommit } from './tgPrefixCommit';

it('xong trước cũng phải chờ người đứng trước', () => {
  const commit = new PrefixCommit(0);
  const [a, b, c] = [10, 20, 30].map((mark) => commit.add(mark));
  expect(commit.finish(c)).toBe(false);
  expect(commit.finish(b)).toBe(false);
  expect(commit.committed).toBe(0);
  expect(commit.finish(a)).toBe(true);
  expect(commit.committed).toBe(30);
  expect(commit.finish(a)).toBe(false);
});

it('thứ tự xong ngẫu nhiên: mốc luôn đúng bằng đoạn đầu đã xong', () => {
  const commit = new PrefixCommit(0);
  const done = new Set<number>();
  const open: { token: number; mark: number }[] = [];
  let seed = 3;
  let mark = 0;
  for (let i = 0; i < 20000; i++) {
    seed = (seed * 48271) % 2147483647;
    if (seed % 2 || !open.length) open.push({ mark: ++mark, token: commit.add(mark) });
    else {
      const [item] = open.splice(seed % open.length, 1);
      done.add(item.mark);
      commit.finish(item.token);
      let expected = commit.committed;
      if (!done.has(expected) && expected !== 0) throw new Error('mốc vượt quá việc chưa xong');
      while (done.has(expected + 1)) expected++;
      expect(commit.committed).toBe(expected);
    }
  }
});
```

:::

## So với thư viện và chuẩn web

- **Kafka** lưu vị trí đọc theo đúng ngữ nghĩa này, và tự động lưu khi xử lý song song là lỗi kinh điển gây mất tin. Thư viện `confluent-parallel-consumer` làm việc của `ChangesProcessor`.
- **TCP** xác nhận cũng vậy: số ACK là byte liền mạch tiếp theo đang chờ, dù các gói sau đã tới.
- **[Facebook #38](/blogs/facebook-messenger-sync-seqid-gaps)** lo phần còn lại: khi chính dãy số bị thủng vì mạng mất gói.
- **[Bài 54](/blogs/telegram-binlog)** lo việc ghi xuống đĩa sao cho rút điện không hỏng file.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn** (bài này)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
