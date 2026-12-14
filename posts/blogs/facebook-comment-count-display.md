---
title: 'Học từ Facebook #319: Số bình luận đổi ngay mà chuỗi hiển thị không lệch: chuỗi đã rút gọn như "1,2K" không cộng trừ được nên đứng yên, còn số cấp một bị trừ theo tổng'
description: 'displayCommentsConnectionCountUpdater là hàm của Facebook chạy trong updater của Relay khi thêm hoặc xoá bình luận, để số đếm đổi ngay trước khi server trả lời. Nó cộng trừ số thật, kẹp ở 0, và chỉ sửa chuỗi hiển thị khi chuỗi đó là một số trơn. Bài này đọc hàm, chỉ ra chuỗi "1,2K" đứng yên dù số thật đã xuống dưới 1000, số bình luận cấp một bị trừ bằng mức của tổng khi xoá bình luận có trả lời, rồi viết lại thành một bộ đếm chỉ giữ số, tự định dạng bằng Intl.NumberFormat và nhớ từng thay đổi lạc quan để hoàn tác hay đối chiếu với số từ server.'
date: '2026-12-24T22:50'
series: facebook
seriesOrder: 319
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-comment-count-display.png
tags: ['facebook', 'relay', 'optimistic-ui', 'i18n', 'comments']
---

Bạn viết một bình luận và bấm Gửi. Bình luận hiện ngay, và dòng "12 bình luận" dưới bài thành "13 bình luận" ngay, không chờ server. Xoá một bình luận có năm trả lời thì tổng giảm sáu. Việc cộng trừ này nghe đơn giản, cho tới khi số hiển thị không phải là số mà là chuỗi server đã định dạng sẵn: "1,2K bình luận".

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), phần cộng trừ nằm trong `displayCommentsConnectionCountUpdater`, một hàm dùng trong updater của Relay (hàm sửa thẳng store dữ liệu phía client) cho các mutation thêm và xoá bình luận. Cách nó xử lý chuỗi đã rút gọn là một lựa chọn thực dụng có cái giá thấy được.

> [!TIP]
> **Tóm tắt**
> - Hàm nhận id feedback (bản ghi chứa bình luận), mức thay đổi (+1 hoặc -1), và tuỳ chọn id feedback cấp một cùng mức thay đổi riêng cho tổng (ví dụ -6 khi xoá bình luận có năm trả lời).
> - Mọi danh sách bình luận đang hiển thị của feedback được cộng mức thay đổi, kẹp ở 0, và cập nhật cờ rỗng.
> - Tổng số bình luận của bài được cộng mức của tổng. Chuỗi hiển thị (`comment_count_reduced`) chỉ được sửa khi `Number(s).toString() === s`, tức là chuỗi là số trơn; "1,2K" hay "1.234" đứng yên.
> - Với bình luận cấp một, số đếm của danh sách cấp một cũng được cộng, nhưng bằng mức của tổng, nên xoá một bình luận có trả lời làm số cấp một giảm quá tay.
> - Thiếu bản ghi nào thì ghi cảnh báo kèm dữ liệu thô rồi dừng.
> - Bản viết lại chỉ giữ số, tách mức thay đổi của tổng và của cấp một, tự định dạng gọn theo ngôn ngữ, và nhớ từng thay đổi lạc quan theo id để hoàn tác hay đối chiếu mà không tính hai lần.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/comment-count-display" title="Demo Số bình luận đổi ngay mà chuỗi hiển thị không lệch" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/comment-count-display" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/commentCounts.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/commentCounts.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có ba bài: 'Bài 9 bình luận', 'Bài 999 bình luận' và 'Bài 1.234 bình luận' (server gửi chuỗi "1,2K"). Chọn bài 1.234 và bấm "Xoá 50 bình luận như vậy": số thật của cả hai bản xuống 934, nhưng ô 'Đang hiện (gốc / mới)' là "1,2K / 934". Ô 'Bình luận cấp một (gốc / mới)' là 500 / 750: bản gốc trừ 6 cho mỗi lần xoá ở cả số cấp một. Chọn bài 999 và bấm "Thêm bình luận": bản gốc hiện "1000", bản mới hiện dạng gọn tiếng Việt ("1 N", tuỳ dữ liệu ngôn ngữ của trình duyệt). "Gửi thất bại" hoàn tác thao tác cuối, "Server trả số mới" thay số bằng số từ server và bỏ các thao tác đã nằm trong số đó. "Thêm trả lời" chỉ tăng tổng, không tăng số cấp một, ở cả hai bản.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// displayCommentsConnectionCountUpdater (rút gọn, tên đặt lại)
function updateCommentCounts({ store, feedbackId, modifier, topLevelFeedbackId, totalCommentCountModifier }) {
  const targetId = topLevelFeedbackId || feedbackId;
  const totalDelta = totalCommentCountModifier || modifier;
  const warn = (msg) => logger('ufi2').addMetadata(/* id, các mức thay đổi */).warn(msg);

  const feedback = store.get(feedbackId);
  if (feedback == null) return warn('could not find feedback record');
  forEachDisplayCommentsConnection(store, feedback, (conn) => {
    const n = Math.max(0, Number(conn.getValue('count')) + modifier);
    conn.setValue(n, 'count');
    conn.setValue(n === 0, 'is_empty');
  });

  const target = store.get(targetId);
  if (target == null) return warn('could not find top level feedback record');
  const top = target.getLinkedRecord('top_level_comments');
  if (top == null) return warn('could not find top level comments');

  const total = Math.max(0, Number(top.getValue('total_count')) + totalDelta);
  top.setValue(total, 'total_count');
  const reduced = target.getValue('comment_count_reduced');
  if (Number(reduced).toString() === reduced) target.setValue(String(total), 'comment_count_reduced');
  top.setValue(total === 0, 'is_empty');

  if (topLevelFeedbackId == null) bumpTopLevelCount(top, totalDelta);
}

function bumpTopLevelCount(top, delta) {
  const count = top.getValue('count');
  if (count == null) return;
  const n = Math.max(0, Number(count) + delta);
  top.setValue(n, 'count');
  const display = top.getValue('display_count');
  if (Number(display).toString() === display) top.setValue(String(n), 'display_count');
}

updateCommentCounts.increment = (args) => updateCommentCounts({ ...args, modifier: 1 });
updateCommentCounts.decrement = (args) => updateCommentCounts({ ...args, modifier: -1 });
```

## Bên trong: số và chuỗi sống cạnh nhau

**Hai dạng của một con số.** Server gửi cả số (`total_count`) lẫn chuỗi đã định dạng (`comment_count_reduced`, `display_count`). Chuỗi do server định dạng theo ngôn ngữ của người xem và theo quy tắc rút gọn của Facebook (bài [#124](/blogs/facebook-compact-number) đọc quy tắc đó). Giao diện hiện chuỗi, không tự định dạng số. Lợi ích: một nguồn định dạng cho mọi nền tảng.

**Kiểm "số trơn".** Khi cộng trừ phía client, hàm không biết định dạng lại "1,2K" thành gì, nên nó chỉ sửa chuỗi khi chuỗi chính là số viết bằng chữ số: `Number('999').toString() === '999'`. Với "1,2K" hay "1.234" (dấu phân cách hàng nghìn), `Number()` cho `NaN` hoặc một số khác, phép so sai, chuỗi giữ nguyên. Đây là lựa chọn an toàn: thà hiện số cũ đúng định dạng còn hơn hiện "1233" giữa một giao diện toàn "1,2K".

**Cái giá.** Chuỗi đứng yên cho tới khi server gửi số mới. Với một bài có 1.234 bình luận, thêm hay xoá vài cái thì "1,2K" vẫn đúng. Nhưng xoá đủ nhiều (người quản trị dọn bình luận rác) thì số thật xuống 934 mà chuỗi vẫn "1,2K". Chiều ngược lại: bài 999 bình luận thêm một thì thành "1000", không phải "1K", lệch với cách server định dạng các bài khác trên cùng màn hình.

**Hai mức thay đổi.** `modifier` dành cho danh sách chứa bình luận (danh sách trả lời nếu là trả lời, danh sách cấp một nếu là bình luận cấp một). `totalCommentCountModifier` dành cho tổng, để xoá bình luận cấp một có năm trả lời trừ sáu. Nhưng `bumpTopLevelCount` được gọi với `totalDelta`, không phải `modifier`. Nếu `count` của danh sách cấp một đếm bình luận cấp một (tôi đoán vậy từ tên và từ việc nó chỉ được gọi cho bình luận cấp một), thì xoá một bình luận có trả lời làm nó giảm sáu thay vì một. Tôi không chắc nơi gọi có truyền `totalCommentCountModifier` khi xoá bình luận cấp một hay không; nếu không truyền, lỗi này không xảy ra và tổng lại thiếu phần trả lời.

**Kẹp ở 0 và cảnh báo.** `Math.max(0, …)` tránh số âm khi client đã lệch với server. Thiếu bản ghi thì ghi cảnh báo kèm các id và mức thay đổi rồi dừng, không ném: updater lỗi sẽ làm hỏng cả mutation, còn số đếm sai một chút thì server sẽ sửa.

## Viết lại

::: spoiler `src/lib/commentCounts.ts`: bản mô phỏng để so, và bộ đếm chỉ giữ số
```ts /**
 * Cập nhật số bình luận ngay khi thêm hoặc xoá, trước khi server trả lời: bản viết lại ý tưởng của
 * displayCommentsConnectionCountUpdater (Facebook). Viết lại từ đầu.
 * Bản gốc giữ cả số lẫn chuỗi hiển thị do server định dạng ("1,2K"); chuỗi đã rút gọn thì không sửa
 * được nên đứng yên. Bản mới chỉ giữ số và tự định dạng mỗi lần hiển thị.
 */

/* ---------------- Mô phỏng bản gốc ---------------- */

export interface LegacyFeedback {
  /** Tổng số bình luận, gồm cả trả lời. */
  total: number;
  /** Chuỗi server gửi cho tổng, có thể đã rút gọn: "9", "1,2K". */
  totalText: string;
  /** Số bình luận cấp một. */
  topCount: number;
  topText: string;
  isEmpty: boolean;
}

export interface LegacyChange {
  /** +1 hoặc -1 cho danh sách chứa bình luận. */
  modifier: number;
  /** Nếu có (khác 0) thì dùng cho tổng thay cho modifier, ví dụ xoá bình luận có 5 trả lời là -6. */
  totalModifier?: number;
  /** Bình luận là trả lời (có id bình luận cha cấp một). */
  isReply?: boolean;
}

const plainNumber = (s: string) => Number(s).toString() === s;

/**
 * Chuỗi chỉ được cập nhật khi nó là số trơn; "1,2K" hay "1.234" giữ nguyên. Số cấp một chỉ đổi khi
 * bình luận không phải trả lời, và đổi theo cùng mức như tổng.
 */
export function legacyUpdate(f: LegacyFeedback, c: LegacyChange): LegacyFeedback {
  const delta = c.totalModifier ? c.totalModifier : c.modifier;
  const next = { ...f };
  next.total = Math.max(0, f.total + delta);
  if (plainNumber(f.totalText)) next.totalText = String(next.total);
  next.isEmpty = next.total === 0;
  if (!c.isReply) {
    next.topCount = Math.max(0, f.topCount + delta);
    if (plainNumber(f.topText)) next.topText = String(next.topCount);
  }
  return next;
}

/* ---------------- Bản viết lại ---------------- */

const formatters = new Map<string, Intl.NumberFormat>();

/** Định dạng gọn theo ngôn ngữ: 1234 thành "1,2 N" (vi) hay "1.2K" (en). Dưới 1000 giữ nguyên số. */
export function formatCount(n: number, locale = 'vi-VN'): string {
  let f = formatters.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
    formatters.set(locale, f);
  }
  return f.format(n);
}

export interface CountDelta {
  /** Đổi tổng số bình luận. */
  total: number;
  /** Đổi số bình luận cấp một. */
  top: number;
}

export const addComment = (): CountDelta => ({ total: 1, top: 1 });
export const addReply = (): CountDelta => ({ total: 1, top: 0 });
/** Xoá bình luận cấp một kéo theo các trả lời của nó khỏi tổng, nhưng cấp một chỉ giảm 1. */
export const deleteComment = (replies: number): CountDelta => ({ total: -(1 + replies), top: -1 });
export const deleteReply = (): CountDelta => ({ total: -1, top: 0 });

export class CommentCounts {
  private baseTotal: number;
  private baseTop: number;
  /** Thay đổi lạc quan chưa được server xác nhận, theo id thao tác. */
  private pending = new Map<string, CountDelta>();

  constructor(total: number, top: number) {
    this.baseTotal = total;
    this.baseTop = top;
  }

  /** Ghi một thay đổi lạc quan. Gọi lại với cùng id thì thay thế, không cộng dồn. */
  apply(opId: string, d: CountDelta) {
    this.pending.set(opId, d);
  }

  /** Server từ chối: bỏ đúng thay đổi đó. */
  rollback(opId: string) {
    return this.pending.delete(opId);
  }

  /**
   * Server gửi số mới. `included` là các thao tác đã nằm trong số đó, bỏ khỏi danh sách chờ để không bị
   * tính hai lần; thao tác chưa có trong số đó vẫn được cộng thêm.
   */
  reconcile(total: number, top: number, included: Iterable<string>) {
    this.baseTotal = total;
    this.baseTop = top;
    for (const id of included) this.pending.delete(id);
  }

  private sum(key: keyof CountDelta) {
    let s = 0;
    for (const d of this.pending.values()) s += d[key];
    return s;
  }

  get total() {
    return Math.max(0, this.baseTotal + this.sum('total'));
  }
  get top() {
    return Math.max(0, this.baseTop + this.sum('top'));
  }
  get isEmpty() {
    return this.total === 0;
  }
  get pendingCount() {
    return this.pending.size;
  }
  display(locale?: string) {
    return formatCount(this.total, locale);
  }
}
```
:::

## Đi qua code

**`LegacyFeedback` và `legacyUpdate`** chép phần tổng và phần cấp một của hàm gốc trên một object thuần: tổng cộng `totalModifier || modifier`, chuỗi chỉ sửa khi là số trơn, số cấp một đổi cùng mức khi không phải trả lời. Phần danh sách hiển thị bị bỏ vì demo không cần.

**`formatCount(n, locale)`** dùng `Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 })`, giữ formatter theo ngôn ngữ trong một `Map` vì tạo formatter tốn hơn gọi `format`. Dưới 1000 là số trơn; từ 1000 là dạng gọn theo dữ liệu ngôn ngữ của trình duyệt.

**`CountDelta` và bốn hàm tạo**: `addComment` (+1 tổng, +1 cấp một), `addReply` (+1 tổng), `deleteComment(replies)` (-(1 + replies) tổng, -1 cấp một), `deleteReply` (-1 tổng). Hai mức thay đổi luôn đi cùng nhau và được đặt tên theo thao tác, nên không thể truyền nhầm.

**`CommentCounts`** giữ số gốc từ server và một `Map` các thay đổi chờ theo id thao tác:

- `apply(opId, delta)` ghi thay đổi; gọi lại cùng id thì thay thế, nên mutation thử lại không cộng hai lần.
- `rollback(opId)` bỏ đúng thay đổi đó, không đụng các thay đổi khác đang chờ.
- `reconcile(total, top, included)` thay số gốc bằng số server và bỏ các thao tác server đã tính; thao tác chưa được tính vẫn cộng thêm.
- `total`, `top` là số gốc cộng mọi thay đổi chờ, kẹp ở 0. `display(locale)` định dạng tại chỗ.

## Tại sao không làm cách khác?

**Phân tích ngược "1,2K" thành số.** Không được: "1,2K" là 1.200 tới 1.299, không biết chính xác. Chuỗi rút gọn là dữ liệu mất thông tin; chỉ có thể định dạng từ số, không thể làm ngược.

**Bản gốc dựa vào Relay để hoàn tác.** Với `optimisticUpdater`, Relay tự hoàn tác mọi thay đổi khi mutation lỗi hoặc khi có kết quả thật, rồi áp lại các optimistic update khác còn chờ (bài [#88](/blogs/facebook-relay-optimistic-store) đọc cơ chế này). Bộ đếm có `pending` theo id ở đây là làm lại phần đó bằng tay cho môi trường không có Relay. Nếu đã dùng Relay hay một store có optimistic layer, chỉ cần phần "giữ số, định dạng lúc hiển thị".

**Server luôn trả chuỗi mới trong kết quả mutation.** Đúng và nên làm: kết quả mutation thêm bình luận trả về `comment_count_reduced` mới, và chuỗi sai chỉ sống trong lúc chờ. Bản gốc có lẽ dựa vào đó; nhưng xoá hàng loạt hay các thay đổi qua cập nhật thời gian thực không phải lúc nào cũng kèm chuỗi mới.

**Ẩn số khi không chắc.** Một số giao diện hiện "1,2K+" hay bỏ số khi đang chờ. Đơn giản nhưng nhấp nháy.

## Edge case và cạm bẫy

- **Định dạng khác giữa client và server.** `Intl` của trình duyệt có thể định dạng khác quy tắc của server ("1,2 N" so với "1,2K"). Nếu sự nhất quán quan trọng, dùng cùng một hàm định dạng ở cả hai phía hoặc gửi quy tắc xuống client.
- **Dữ liệu ngôn ngữ.** Dạng gọn của `Intl` phụ thuộc vào dữ liệu CLDR mà trình duyệt mang theo; Node build với `small-icu` có thể chỉ có tiếng Anh. Test nên tránh so cứng chuỗi dạng gọn hoặc chạy với ICU đầy đủ.
- **Kẹp ở 0 che lỗi.** Số âm nghĩa là client lệch server; kẹp thì giao diện ổn nhưng nên ghi log như bản gốc để biết.
- **Bình luận bị ẩn bởi bộ lọc.** "Phù hợp nhất" và "Tất cả bình luận" có thể đếm khác nhau; bộ đếm ở đây là tổng của server, không phải số đang hiện.
- **Đối chiếu sớm.** Server trả số trước khi tính một thao tác vừa gửi thì thao tác đó phải còn trong `pending`; chỉ đưa vào `included` những thao tác server xác nhận đã tính.

## Dùng trong dự án

```ts
import { CommentCounts, addComment, deleteComment } from './lib/commentCounts';

const counts = new CommentCounts(post.totalComments, post.topLevelComments);

async function submitComment(text: string) {
  const opId = crypto.randomUUID();
  counts.apply(opId, addComment());
  render();
  try {
    const res = await api.addComment(post.id, text, opId);
    counts.reconcile(res.totalComments, res.topLevelComments, [opId]);
  } catch {
    counts.rollback(opId);
  }
  render();
}

function render() {
  label.textContent = `${counts.display(navigator.language)} bình luận`;
}
```

`post`, `api` và `label` là của dự án; server cần trả lại số mới trong kết quả mutation.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { CommentCounts, addComment, addReply, deleteComment, formatCount, legacyUpdate } from './commentCounts';

describe('commentCounts', () => {
  it('bản gốc: chuỗi rút gọn đứng yên khi số thật đổi', () => {
    let f = { total: 1234, totalText: '1,2K', topCount: 800, topText: '800', isEmpty: false };
    for (let i = 0; i < 300; i++) f = legacyUpdate(f, { modifier: -1 });
    expect(f.total).toBe(934);
    expect(f.totalText).toBe('1,2K');
  });

  it('bản gốc: chuỗi số trơn được cập nhật, kể cả khi vượt 999', () => {
    const f = legacyUpdate({ total: 999, totalText: '999', topCount: 999, topText: '999', isEmpty: false }, { modifier: 1 });
    expect(f.totalText).toBe('1000');
  });

  it('bản gốc: xoá bình luận có 5 trả lời trừ 6 ở cả số cấp một', () => {
    const f = legacyUpdate({ total: 20, totalText: '20', topCount: 10, topText: '10', isEmpty: false }, { modifier: -1, totalModifier: -6 });
    expect([f.total, f.topCount]).toEqual([14, 4]);
  });

  it('bản mới: tách tổng và cấp một, đối chiếu không tính hai lần', () => {
    const c = new CommentCounts(20, 10);
    c.apply('del', deleteComment(5));
    expect([c.total, c.top]).toEqual([14, 9]);
    c.apply('add', addComment());
    c.reconcile(15, 9, ['del']);
    expect([c.total, c.top, c.pendingCount]).toEqual([16, 10, 1]);
  });

  it('bản mới: hoàn tác đúng thao tác, apply cùng id không cộng dồn', () => {
    const c = new CommentCounts(5, 5);
    c.apply('a', addReply());
    c.apply('a', addReply());
    c.apply('b', addComment());
    c.rollback('a');
    expect([c.total, c.top]).toEqual([6, 6]);
  });

  it('kẹp ở 0 và định dạng dưới 1000 là số trơn', () => {
    const c = new CommentCounts(1, 1);
    c.apply('x', deleteComment(9));
    expect([c.total, c.isEmpty]).toEqual([0, true]);
    expect(formatCount(934)).toBe('934');
    expect(formatCount(1234, 'en-US')).toBe('1.2K');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Intl.NumberFormat` với `notation: 'compact'`** định dạng gọn theo ngôn ngữ ("1,2 N", "1.2K", "1234" với một số ngôn ngữ không rút gọn ở mức nghìn); `compactDisplay: 'long'` cho "1,2 nghìn".
- **`Intl.PluralRules`** chọn dạng số ít, số nhiều cho chữ "bình luận" ở ngôn ngữ có phân biệt, thay vì nối chuỗi.
- **Relay** có `optimisticUpdater` và `updater` riêng: cái đầu tự hoàn tác, cái sau áp kết quả thật, đúng cặp `apply`/`reconcile` ở trên.
- **TanStack Query** gợi ý mẫu `onMutate` lưu dữ liệu cũ và `onError` khôi phục, cùng `invalidateQueries` để lấy số thật sau khi xong.
- Trong series: [Rút gọn số "1,2K"](/blogs/facebook-compact-number), [Store optimistic, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store), [Danh sách bình luận là các trang có cờ ẩn/hiện](/blogs/facebook-comment-list-page-states).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- **#319 Số bình luận và chuỗi hiển thị** (bài này)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




