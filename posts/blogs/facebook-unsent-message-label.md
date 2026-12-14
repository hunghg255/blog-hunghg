---
title: 'Học từ Facebook #287: "Bé Na đã thu hồi một tin nhắn" trong khung chat, "Lan đã thu hồi" ở danh sách: hai nơi, hai thứ tự chọn tên'
description: 'RemovedMessageTombstoneContent của Facebook dựng dòng thay thế cho tin nhắn đã bị thu hồi: bạn thu hồi, một người có tên thu hồi, hoặc một người liên hệ không rõ tên. Bài này đọc thứ tự chọn tên (người thu hồi trước tác giả, biệt danh, tên trong danh bạ, tên đi kèm sự kiện), chỗ lệch giữa khung chat và dòng xem trước dùng hai hàm khác nhau, chuỗi chỉ có dấu cách vẫn được coi là tên, và viết lại thành một hàm chọn tên dùng chung có ghi nguồn.'
date: '2026-12-24T17:30'
series: facebook
seriesOrder: 287
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-unsent-message-label.png
tags: ['facebook', 'messenger', 'i18n', 'display-name', 'javascript']
---

Thu hồi một tin nhắn trên Messenger không xoá hẳn dấu vết: chỗ tin nhắn cũ còn một dòng mờ, "Lan đã thu hồi một tin nhắn". Dòng đó xuất hiện ở hai nơi. Trong khung chat, nó nằm đúng vị trí của tin nhắn. Trong danh sách cuộc trò chuyện, nếu đó là tin mới nhất, nó là dòng xem trước dưới tên cuộc trò chuyện.

`RemovedMessageTombstoneContent` trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) dựng câu đó. ("Tombstone", bia mộ, là tên gọi quen thuộc cho bản ghi đánh dấu một thứ đã bị xoá.) Câu ngắn, nhưng phải trả lời một câu hỏi không đơn giản: gọi người đó bằng tên gì. Biệt danh, tên ngắn, tên đầy đủ, hay "một người liên hệ". Và module trả lời câu hỏi đó theo hai cách khác nhau cho hai nơi.

> [!TIP]
> **Tóm tắt**
> - Người được nêu tên là người thu hồi (`unsender`) nếu có, không thì là tác giả. Chính bạn thì câu là "Bạn đã thu hồi một tin nhắn".
> - Khung chat chọn tên theo thứ tự: biệt danh trong cuộc trò chuyện, tên ngắn trong danh bạ, tên ngắn rồi tên đầy đủ đi kèm sự kiện thu hồi. Không có gì thì "Một người liên hệ đã thu hồi tin nhắn".
> - Một cờ tính năng đổi chữ "thu hồi" và "gỡ". Giới tính chỉ có hai nhánh: nữ, hoặc nam cho mọi trường hợp còn lại.
> - Chỗ lệch 1: dòng xem trước dùng hàm khác, chỉ nhận một mã người và chỉ tra tên ngắn trong danh bạ: không biệt danh, không tên đi kèm sự kiện. Cùng một tin, khung chat nói "Bé Na", danh sách nói "Lan" hoặc "một người liên hệ".
> - Chỗ lệch 2: kiểm tên bằng `||`, nên `'   '` được coi là có tên và câu thành "   đã thu hồi một tin nhắn".
> - Bản viết lại có một hàm `resolveActor` dùng cho mọi nơi, bỏ qua chuỗi trắng, và trả kèm `source` cho biết tên lấy từ đâu.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/unsent-message-label" title="Demo tên trong dòng đã thu hồi tin nhắn" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/unsent-message-label" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/unsentLabel.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/unsentLabel.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có năm tin bị thu hồi trong cùng một cuộc trò chuyện, mỗi tin hiện hai dòng: "khung chat" và "xem trước", kèm nguồn của tên trong ngoặc. Lan có biệt danh "Bé Na", tên ngắn của Minh trong danh bạ chỉ có dấu cách, và một tin của Lan bị quản trị viên Hoa gỡ. Ở bản sửa, hai dòng luôn giống nhau và ô "Hai chỗ nói khác nhau" là 0. Bấm "Bật lỗi gốc": tin của Lan hiện "Bé Na" trong khung chat nhưng "Lan" ở dòng xem trước; tin quản trị viên gỡ nêu tên Hoa trong khung chat nhưng nêu Lan ở dòng xem trước, vì demo truyền mã tác giả cho hàm xem trước; tin của người đã rời nhóm hiện "Phạm Quang" trong khung chat nhưng "Một người liên hệ" ở danh sách. Ô đếm lên 3. Tin Minh thu hồi thì cả hai nơi cùng ra một câu bắt đầu bằng khoảng trắng. "Không có biệt danh" và hai nút chữ "thu hồi"/"gỡ" đổi dữ liệu và cách nói.

## Facebook làm thế nào?

Module xuất hai hàm chính và ba hàm dựng câu. Rút gọn, đặt lại tên, thay `fbt` bằng chuỗi:

```js
// RemovedMessageTombstoneContent (rút gọn, tên đặt lại)
function labelForThread(message, participants) {
  const actorParticipantId = message.unsender?.id || message.author;
  const actorUserId = userIdFromParticipantId(actorParticipantId);
  if (actorUserId === currentUserId()) return forViewer();

  const nickname = threadMeta(message.thread_id)?.custom_nickname?.[actorUserId];
  const name =
    nickname ||
    participants.get(actorParticipantId)?.short_name ||
    message.unsender?.short_name ||
    message.unsender?.name;
  const gender = participants.get(actorParticipantId)?.gender;
  return name ? forOther(name, gender) : forUnknown();
}

function labelForSnippet(participantId) {
  if (participantId == null) return forUnknown().toString();
  if (userIdFromParticipantId(participantId) === currentUserId()) return forViewer().toString();
  const p = participantsNow(participantId);
  return p?.short_name ? forOther(p.short_name, p.gender).toString() : forUnknown().toString();
}

const forViewer = () => (gate() ? 'Bạn đã thu hồi một tin nhắn' : 'Bạn đã gỡ một tin nhắn');
const forOther = (name, gender) => t('{name} đã thu hồi một tin nhắn', { name, gender: gender === FEMALE ? 'female' : 'male' });
const forUnknown = () => (gate() ? 'Một người liên hệ đã thu hồi tin nhắn' : 'Người liên hệ đã gỡ một tin nhắn');
```

Mã người có hai dạng: mã người tham gia (dạng có tiền tố, dùng làm khoá trong danh sách người tham gia) và mã người dùng (dùng làm khoá trong bảng biệt danh). Hàm khung chat đổi qua lại giữa hai dạng ở đúng chỗ.

## Bên trong: hai hàm, hai thứ tự

Đặt hai thứ tự cạnh nhau:

| Bước | Khung chat | Dòng xem trước |
| --- | --- | --- |
| Ai được nêu tên | người thu hồi, không có thì tác giả | mã mà nơi gọi truyền vào |
| 1 | biệt danh trong cuộc trò chuyện | tên ngắn trong danh bạ |
| 2 | tên ngắn trong danh bạ | (hết) |
| 3 | tên ngắn đi kèm sự kiện thu hồi | |
| 4 | tên đầy đủ đi kèm sự kiện thu hồi | |

Ba trường hợp mà hai cột cho câu khác nhau:

- **Có biệt danh.** Bạn đặt cho Lan biệt danh "Bé Na" trong cuộc trò chuyện. Khung chat: "Bé Na đã thu hồi một tin nhắn". Danh sách: "Lan đã thu hồi một tin nhắn". Biệt danh hiện ở mọi chỗ khác trong cuộc trò chuyện, nên dòng xem trước là chỗ duy nhất lệch.
- **Người đã rời nhóm.** Người thu hồi không còn trong danh bạ, nhưng sự kiện thu hồi mang theo tên của họ. Khung chat dùng được tên đó. Danh sách không có bước 3, 4, nên nói "Một người liên hệ".
- **Người khác gỡ tin.** Khi quản trị viên gỡ tin của một thành viên, khung chat nêu tên người gỡ. Hàm xem trước nêu tên người có mã được truyền vào. Tôi không thấy nơi gọi trong đoạn mã đã đọc, nên không chắc nơi gọi truyền mã nào; demo giả định là mã tác giả.

Cả hai hàm đều đúng nếu đọc riêng. Lệch nằm ở chỗ chúng là hai bản của cùng một quy tắc, được viết hai lần.

**`||` với chuỗi trắng.** `''` là falsy nên bị bỏ qua, nhưng `'   '` là truthy. Tên ngắn trong danh bạ có thể là chuỗi trắng khi dữ liệu nhập lỗi, hoặc khi một tên chỉ gồm ký tự không hiển thị. Câu khi đó bắt đầu bằng khoảng trắng.

**Giới tính.** `forOther` chuyển giới tính sang biến thể ngữ pháp của `fbt`: nữ thì nữ, mọi giá trị khác (kể cả không rõ) thì nam. Tiếng Việt không đổi câu theo giới tính nên không thấy khác; ở những ngôn ngữ đổi động từ hay tính từ theo giới tính, người không khai giới tính được nói như nam. Nhiều hệ thống dịch có biến thể trung tính cho trường hợp đó.

## Viết lại

::: spoiler `src/lib/unsentLabel.ts`: một hàm chọn tên cho mọi nơi hiển thị, có ghi nguồn
```ts /**
 * Dòng thay thế cho tin nhắn đã bị thu hồi: "Bạn đã thu hồi một tin nhắn", "Lan đã thu hồi một tin nhắn" hoặc
 * "Một người liên hệ đã thu hồi tin nhắn".
 *
 * - Người được nêu tên là người thu hồi (`unsender`) nếu có, không thì là tác giả.
 * - Tên lấy theo một thứ tự duy nhất cho mọi nơi hiển thị: biệt danh trong cuộc trò chuyện, tên ngắn trong danh
 *   bạ, tên ngắn rồi tên đầy đủ đi kèm sự kiện thu hồi. Chuỗi rỗng hoặc chỉ có khoảng trắng bị bỏ qua.
 * - `surface` chỉ đổi cách hiển thị (khung chat hay dòng xem trước trong danh sách), không đổi cách chọn tên, nên hai
 *   nơi luôn nói cùng một người.
 * - Kết quả có `source` cho biết tên lấy từ đâu, tiện kiểm thử và ghi log.
 *
 * `legacy: true` tái hiện bản gốc: khung chat dùng đủ thứ tự trên, còn dòng xem trước chỉ nhận một mã người và
 * chỉ tra tên ngắn trong danh bạ, không biết biệt danh hay tên đi kèm sự kiện; `'   '` vẫn được coi là có tên.
 *
 * Ý tưởng từ RemovedMessageTombstoneContent của Facebook. Đây là bản viết lại.
 */

export interface Person {
  id: string;
  shortName?: string;
  name?: string;
}

export interface RemovedMessage {
  threadId: string;
  author: string;
  unsender?: Person;
}

export interface LabelContext {
  viewerId: string;
  /** danh bạ theo mã người */
  people: Map<string, Person>;
  /** biệt danh theo cuộc trò chuyện rồi theo mã người */
  nicknames: Map<string, Record<string, string>>;
  wording?: 'unsend' | 'remove';
}

export type NameSource = 'self' | 'nickname' | 'contact' | 'unsender-short' | 'unsender-name' | 'unknown';

export interface UnsentLabel {
  text: string;
  source: NameSource;
  name?: string;
}

const present = (s: string | undefined): s is string => typeof s === 'string' && s.trim() !== '';

function sentence(source: NameSource, name: string | undefined, wording: 'unsend' | 'remove'): string {
  const verb = wording === 'unsend' ? 'thu hồi' : 'gỡ';
  if (source === 'self') return `Bạn đã ${verb} một tin nhắn`;
  if (source === 'unknown')
    return wording === 'unsend' ? 'Một người liên hệ đã thu hồi tin nhắn' : 'Người liên hệ đã gỡ một tin nhắn';
  return `${name} đã ${verb} một tin nhắn`;
}

export function resolveActor(msg: RemovedMessage, ctx: LabelContext): { source: NameSource; name?: string } {
  const actor = msg.unsender?.id || msg.author;
  if (actor === ctx.viewerId) return { source: 'self' };
  const candidates: [NameSource, string | undefined][] = [
    ['nickname', ctx.nicknames.get(msg.threadId)?.[actor]],
    ['contact', ctx.people.get(actor)?.shortName],
    ['unsender-short', msg.unsender?.shortName],
    ['unsender-name', msg.unsender?.name],
  ];
  for (const [source, name] of candidates) if (present(name)) return { source, name: name.trim() };
  return { source: 'unknown' };
}

export function unsentLabel(
  msg: RemovedMessage,
  ctx: LabelContext,
  opts: { surface?: 'thread' | 'snippet'; legacy?: boolean } = {},
): UnsentLabel {
  const wording = ctx.wording ?? 'unsend';
  if (opts.legacy) return legacyLabel(msg, ctx, opts.surface ?? 'thread', wording);
  const { source, name } = resolveActor(msg, ctx);
  return { text: sentence(source, name, wording), source, name };
}

function legacyLabel(
  msg: RemovedMessage,
  ctx: LabelContext,
  surface: 'thread' | 'snippet',
  wording: 'unsend' | 'remove',
): UnsentLabel {
  if (surface === 'snippet') {
    // bản gốc: hàm cho dòng xem trước nhận một mã người (ở đây là tác giả), tra danh bạ, hết
    const id = msg.author;
    if (id === ctx.viewerId) return { text: sentence('self', undefined, wording), source: 'self' };
    const short = ctx.people.get(id)?.shortName;
    if (short) return { text: sentence('contact', short, wording), source: 'contact', name: short };
    return { text: sentence('unknown', undefined, wording), source: 'unknown' };
  }
  const actor = msg.unsender?.id || msg.author;
  if (actor === ctx.viewerId) return { text: sentence('self', undefined, wording), source: 'self' };
  const chain: [NameSource, string | undefined][] = [
    ['nickname', ctx.nicknames.get(msg.threadId)?.[actor]],
    ['contact', ctx.people.get(actor)?.shortName],
    ['unsender-short', msg.unsender?.shortName],
    ['unsender-name', msg.unsender?.name],
  ];
  for (const [source, name] of chain) if (name) return { text: sentence(source, name, wording), source, name };
  return { text: sentence('unknown', undefined, wording), source: 'unknown' };
}
```
:::

## Đi qua code

**`resolveActor` là quy tắc duy nhất.** Nó nhận cả tin nhắn (để biết người thu hồi và tên đi kèm) và ngữ cảnh (người xem, danh bạ, biệt danh). Khung chat và dòng xem trước đều gọi nó; `surface` chỉ còn là tham số để dành cho việc trình bày.

**Thứ tự là một mảng.** `candidates` liệt kê bốn nguồn theo thứ tự ưu tiên. Thêm một nguồn (tên trong danh bạ điện thoại, chẳng hạn) là thêm một dòng, và mọi nơi hiển thị nhận cùng lúc.

**`present` bỏ qua chuỗi trắng** và tên được `trim` trước khi ghép câu.

**`source` cho biết tên lấy từ đâu.** Demo hiện nó trong ngoặc. Trong ứng dụng thật, đó là thứ để ghi log khi người dùng báo "tên hiện sai", và để test khẳng định đúng nhánh chứ không chỉ đúng chữ.

**`wording` thay cho cờ tính năng.** Bản gốc đọc cờ ở mỗi hàm dựng câu; bản viết lại nhận cách nói qua ngữ cảnh, để test chạy được cả hai mà không cần giả lập cờ.

**`legacy: true`** giữ hai hàm riêng như bản gốc, với hàm xem trước nhận mã tác giả.

## Tại sao không làm cách khác?

**Sao không lưu sẵn câu trong tin nhắn lúc thu hồi?** Câu phụ thuộc người xem: với người thu hồi là "Bạn", với người khác là tên. Biệt danh cũng đổi theo thời gian. Câu phải dựng lúc hiển thị.

**Sao không để dòng xem trước dùng chung component với khung chat?** Danh sách cuộc trò chuyện thường được dựng từ một bản tóm tắt nhẹ hơn (không tải đủ người tham gia và biệt danh của mọi cuộc trò chuyện). Đó là lý do hợp lý để có hàm riêng. Cách giữ chúng khớp là để hàm riêng đó gọi chung quy tắc chọn tên, và bảo đảm dữ liệu biệt danh có trong bản tóm tắt.

**Sao không dùng tên đầy đủ cho chắc?** Messenger dùng tên ngắn cho câu hệ thống ("Lan đã…"), và biệt danh là thứ người dùng chủ động đặt. Bỏ qua chúng làm câu xa lạ với phần còn lại của cuộc trò chuyện.

## Edge case và cạm bẫy

- **Tên chứa ký tự điều khiển hướng chữ.** Tên tiếng Ả Rập hay Hebrew ghép vào câu tiếng Việt cần cô lập hướng (`<bdi>` hoặc ký tự FSI/PDI), nếu không phần "đã thu hồi" có thể bị đảo vị trí.
- **Người xem là người thu hồi nhưng không phải tác giả** (quản trị viên gỡ tin người khác): câu là "Bạn đã thu hồi", đúng với người thu hồi.
- **Biệt danh bị xoá sau khi tin bị thu hồi**: câu đổi theo lần hiển thị kế tiếp, vì câu dựng lúc hiển thị.
- **Danh bạ chưa tải xong**: `resolveActor` rơi xuống tên đi kèm sự kiện, rồi "một người liên hệ". Nếu danh bạ tải xong sau đó, cần dựng lại câu; đừng lưu đệm kết quả "không rõ".
- **Nhóm rất lớn**: tra biệt danh theo cuộc trò chuyện rồi theo người là hai lần tra bảng băm, không cần tối ưu thêm.

## Dùng trong dự án

```ts
const ctx = { viewerId, people, nicknames, wording: 'unsend' as const };

// khung chat
<p className="tombstone">{unsentLabel(message, ctx).text}</p>

// danh sách cuộc trò chuyện
const preview = last.isRemoved ? unsentLabel(last, ctx, { surface: 'snippet' }).text : last.text;
```

Nếu ứng dụng có nhiều câu hệ thống khác cần tên người ("Lan đã đổi tên nhóm", "Lan đã thêm Minh"), `resolveActor` dùng lại được cho tất cả.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { resolveActor, unsentLabel, type LabelContext } from './unsentLabel';

const ctx: LabelContext = {
  viewerId: 'me',
  people: new Map([
    ['lan', { id: 'lan', shortName: 'Lan' }],
    ['minh', { id: 'minh', shortName: '   ' }],
  ]),
  nicknames: new Map([['t1', { lan: 'Bé Na' }]]),
};

describe('unsentLabel', () => {
  it('chính mình thu hồi', () => {
    expect(unsentLabel({ threadId: 't1', author: 'me' }, ctx).text).toBe('Bạn đã thu hồi một tin nhắn');
  });

  it('biệt danh đứng trước tên trong danh bạ, ở mọi nơi hiển thị', () => {
    const msg = { threadId: 't1', author: 'lan' };
    expect(unsentLabel(msg, ctx).text).toBe('Bé Na đã thu hồi một tin nhắn');
    expect(unsentLabel(msg, ctx, { surface: 'snippet' }).text).toBe('Bé Na đã thu hồi một tin nhắn');
  });

  it('bản gốc: dòng xem trước bỏ qua biệt danh', () => {
    const msg = { threadId: 't1', author: 'lan' };
    expect(unsentLabel(msg, ctx, { legacy: true, surface: 'snippet' }).text).toBe('Lan đã thu hồi một tin nhắn');
  });

  it('bỏ qua chuỗi trắng, rơi xuống tên đi kèm sự kiện', () => {
    const msg = { threadId: 't1', author: 'minh', unsender: { id: 'minh', name: 'Lê Minh' } };
    expect(resolveActor(msg, ctx)).toEqual({ source: 'unsender-name', name: 'Lê Minh' });
    expect(unsentLabel(msg, ctx, { legacy: true }).text.startsWith('   ')).toBe(true);
  });

  it('người thu hồi đứng trước tác giả; không rõ tên thì nói một người liên hệ', () => {
    const removedByAdmin = { threadId: 't1', author: 'lan', unsender: { id: 'x', shortName: 'Hoa' } };
    expect(unsentLabel(removedByAdmin, ctx).text).toBe('Hoa đã thu hồi một tin nhắn');
    expect(unsentLabel({ threadId: 't1', author: 'ghost' }, ctx).text).toBe('Một người liên hệ đã thu hồi tin nhắn');
  });

  it('đổi cách nói sang gỡ', () => {
    const msg = { threadId: 't2', author: 'lan' };
    expect(unsentLabel(msg, { ...ctx, wording: 'remove' }).text).toBe('Lan đã gỡ một tin nhắn');
  });
});
```
:::

## So với thư viện và chuẩn web

- **`Intl.DisplayNames`** dịch tên ngôn ngữ, vùng, tiền tệ, không dùng cho tên người; tên người luôn là dữ liệu của ứng dụng.
- **ICU MessageFormat** (và `fbt`) có `select` cho giới tính với nhánh `other` làm mặc định; đặt nhánh trung tính ở `other` tránh được việc mặc định là nam.
- **`<bdi>`** trong HTML cô lập hướng chữ cho tên người dùng ghép vào câu.
- **Slack, Discord** cũng có thứ tự tên hiển thị (tên trong không gian làm việc, tên hiển thị, tên tài khoản); cách giữ nhất quán là một hàm chọn tên duy nhất ở phía máy chủ hoặc trong store.
- Trong series: [cổng thông báo tin nhắn và tiêu đề có biệt danh](/blogs/facebook-message-notification-gate), [chỉ mục tìm kiếm cục bộ](/blogs/facebook-local-typeahead-index), [hướng chữ của đoạn văn](/blogs/facebook-bidi-paragraph-direction).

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
- **#287 Tên trong dòng đã thu hồi tin nhắn** (bài này)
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
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




