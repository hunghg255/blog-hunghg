---
title: 'Học từ Telegram #32: Năm nghìn chat, một tin mới, chỉ xét lại một'
description: 'Thư mục chat được cập nhật bằng cách so tham chiếu: state bất biến nên chat không đổi vẫn là object cũ. Nhanh hơn hẳn, và cái bẫy khi ai đó sửa state tại chỗ.'
date: '2027-01-01T08:14'
series: telegram
seriesOrder: 32
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-ref-diff.png
tags: ['telegram', 'state', 'performance', 'immutability', 'data-structure']
---

Telegram cho phép tạo thư mục chat: "Chưa đọc", "Nhóm", "Công việc"… Mỗi thư mục là một bộ lọc trên toàn bộ danh sách. Người dùng nặng có vài nghìn chat và cả chục thư mục. Một tin nhắn mới tới thì: chat nào thuộc thư mục nào, thư mục nào đổi thứ tự, con số chưa đọc ở mỗi thư mục là bao nhiêu?

Tính lại hết là nghìn chat nhân chục thư mục, cộng với sắp xếp, cho **mỗi** tin nhắn. Telegram Web A không làm vậy, và cũng không dùng thư viện nào. Họ dùng một tính chất sẵn có của state bất biến: **không đổi thì vẫn là object cũ**.

> [!TIP]
> **Tóm tắt**
> - State bất biến: sửa một chat thì chỉ chat đó thành object mới. So `===` là biết chat nào đổi, không cần nhìn vào bên trong.
> - Nhớ state lần trước, so từng chat, chỉ xét lại những chat khác tham chiếu, rồi chỉ dựng lại những thư mục bị chạm tới.
> - Kết quả của thư mục không đổi cũng **giữ nguyên tham chiếu**, nên component bên dưới cũng so `===` được.
> - Giá phải trả: chỉ một chỗ sửa state tại chỗ là kết quả sai, và không có lỗi nào hiện ra.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-ref-diff" title="Demo tg-ref-diff" loading="lazy" style="height: 540px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-ref-diff" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgRefDiff.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgRefDiff.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **1 tin mới**: trong 5.000 chat chỉ một chat phải xét lại. So thời gian "tính phần đổi" với "tính lại hết". Rồi chọn **Sửa state tại chỗ** và bấm vài lần: demo đối chiếu hai cách tính và báo kết quả đã lệch.

## Telegram làm thế nào?

### Chín cái cờ trước khi làm gì

[`util/folderManager.ts, updateFolderManager`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/folderManager.ts#L252-L309) mở đầu bằng một loạt so sánh, mỗi nhánh của state một dòng:

```ts
const areFoldersChanged = global.chatFolders.byId !== prevGlobal.foldersById;
const areChatsChanged = global.chats.byId !== prevGlobal.chatsById;
const areUsersChanged = global.users.byId !== prevGlobal.usersById;
```

Nếu không nhánh nào đổi thì thoát luôn. Với một app mà state thay đổi hàng chục lần mỗi giây vì những thứ chẳng liên quan (ai đó đang gõ, lượt xem tăng), phần lớn lần gọi dừng ngay ở đây.

### Chạy thưa, chạy lúc rảnh, và tự đo

Ba quyết định nhỏ bao quanh thuật toán:

- [`updateFolderManagerThrottled`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/folderManager.ts#L132-L136) gộp các lần gọi trong 500ms, rồi chờ lúc trình duyệt rảnh **và** không có animation nặng (xem [bài #25](/blogs/telegram-heavy-animation-gate)).
- `DEBUG_DURATION_LIMIT = 6`: ở bản dev, lượt nào quá 6ms thì in cảnh báo. Ngân sách thời gian nằm ngay trong code, nên ai làm nó chậm đi sẽ biết trong cùng buổi chiều.
- Kết quả phát ra theo từng thư mục. Component hiển thị "Nhóm" chỉ nghe thư mục "Nhóm".

### Lưu kết quả trung gian

Thuật toán giữ thêm một bảng ngược: chat này **đang** thuộc những thư mục nào. Khi chat đổi, cả thư mục cũ lẫn thư mục mới đều phải dựng lại. Quên vế "thư mục cũ" là lỗi dễ mắc nhất khi tự viết: chat đã đọc xong mà vẫn nằm trong "Chưa đọc".

## Cơ chế: vì sao `===` là đủ

Khi cập nhật bất biến một chat, ba object được tạo mới trên đường từ gốc tới nó, còn lại dùng chung:

```mermaid
flowchart TD
  G1["state cũ"] --> C1["byId cũ"]
  G2["state mới"] --> C2["byId mới"]
  C1 --> A["chat a"]
  C1 --> B["chat b"]
  C1 --> X["chat c (cũ)"]
  C2 --> A
  C2 --> B
  C2 --> Y["chat c (mới)"]
```

So 5.000 tham chiếu là 5.000 phép so con trỏ, cỡ phần trăm mili giây. So nội dung từng chat thì đắt hơn nhiều lần, và còn phải biết so những trường nào.

## Viết lại

```ts title=src/lib/tgRefDiff.ts
export class FolderIndex {
  private prevChats: ChatsById = {};
  private members = new Map<string, Set<string>>();
  private foldersByChat = new Map<string, string[]>();
  private results = new Map<string, FolderResult>();

  constructor(private folders: readonly Folder[]) {
    for (const folder of folders) {
      this.members.set(folder.id, new Set());
      this.results.set(folder.id, { orderedIds: [], unreadChats: 0 });
    }
  }

  /** Kết quả giữ nguyên tham chiếu nếu thư mục không đổi, nên component nhận nó cũng so `===` được. */
  get(folderId: string) {
    return this.results.get(folderId);
  }

  update(chats: ChatsById): Work {
    const work: Work = { compared: 0, recomputed: 0, rebuilt: 0 };
    const prev = this.prevChats;
    if (chats === prev) return work;

    const affected = new Set<string>();
    for (const id in chats) {
      work.compared++;
      if (chats[id] === prev[id]) continue;
      work.recomputed++;
      this.placeChat(chats[id], affected);
    }
    for (const id in prev) {
      if (id in chats) continue;
      work.recomputed++;
      this.removeChat(id, affected);
    }

    for (const folderId of affected) {
      work.rebuilt++;
      this.rebuild(folderId, chats);
    }
    this.prevChats = chats;
    return work;
  }

  private placeChat(chat: Chat, affected: Set<string>) {
    const before = this.foldersByChat.get(chat.id) ?? [];
    const after = this.folders.filter((folder) => folder.matches(chat)).map((folder) => folder.id);
    // thư mục cũ cũng bị ảnh hưởng: chat vừa rời khỏi nó
    for (const id of before) {
      this.members.get(id)?.delete(chat.id);
      affected.add(id);
    }
    for (const id of after) {
      this.members.get(id)?.add(chat.id);
      affected.add(id);
    }
    this.foldersByChat.set(chat.id, after);
  }

  private removeChat(chatId: string, affected: Set<string>) {
    for (const id of this.foldersByChat.get(chatId) ?? []) {
      this.members.get(id)?.delete(chatId);
      affected.add(id);
    }
    this.foldersByChat.delete(chatId);
  }

  private rebuild(folderId: string, chats: ChatsById) {
    const orderedIds = [...(this.members.get(folderId) ?? [])].sort((a, b) => chats[b].lastAt - chats[a].lastAt);
    const unreadChats = orderedIds.reduce((count, id) => count + (chats[id].unread > 0 ? 1 : 0), 0);
    this.results.set(folderId, { orderedIds, unreadChats });
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgRefDiff.ts

```ts title=src/lib/tgRefDiff.ts
/**
 * Tính lại theo tham chiếu: state bất biến thì `===` đủ để biết món nào đổi. Theo ý tưởng folderManager của
 * Telegram Web A (util/folderManager.ts). Viết lại từ đầu cho bài toán "chat thuộc thư mục nào".
 */
export interface Chat {
  id: string;
  isMuted: boolean;
  isGroup: boolean;
  unread: number;
  lastAt: number;
}

export interface Folder {
  id: string;
  matches: (chat: Chat) => boolean;
}

export type ChatsById = Readonly<Record<string, Chat>>;

export interface FolderResult {
  orderedIds: string[];
  unreadChats: number;
}

export interface Work {
  /** số chat phải so sánh tham chiếu (rẻ) */
  compared: number;
  /** số chat phải xét lại từng thư mục (đắt) */
  recomputed: number;
  /** số thư mục phải sắp xếp lại */
  rebuilt: number;
}

export class FolderIndex {
  private prevChats: ChatsById = {};
  private members = new Map<string, Set<string>>();
  private foldersByChat = new Map<string, string[]>();
  private results = new Map<string, FolderResult>();

  constructor(private folders: readonly Folder[]) {
    for (const folder of folders) {
      this.members.set(folder.id, new Set());
      this.results.set(folder.id, { orderedIds: [], unreadChats: 0 });
    }
  }

  /** Kết quả giữ nguyên tham chiếu nếu thư mục không đổi, nên component nhận nó cũng so `===` được. */
  get(folderId: string) {
    return this.results.get(folderId);
  }

  update(chats: ChatsById): Work {
    const work: Work = { compared: 0, recomputed: 0, rebuilt: 0 };
    const prev = this.prevChats;
    if (chats === prev) return work;

    const affected = new Set<string>();
    for (const id in chats) {
      work.compared++;
      if (chats[id] === prev[id]) continue;
      work.recomputed++;
      this.placeChat(chats[id], affected);
    }
    for (const id in prev) {
      if (id in chats) continue;
      work.recomputed++;
      this.removeChat(id, affected);
    }

    for (const folderId of affected) {
      work.rebuilt++;
      this.rebuild(folderId, chats);
    }
    this.prevChats = chats;
    return work;
  }

  private placeChat(chat: Chat, affected: Set<string>) {
    const before = this.foldersByChat.get(chat.id) ?? [];
    const after = this.folders.filter((folder) => folder.matches(chat)).map((folder) => folder.id);
    // thư mục cũ cũng bị ảnh hưởng: chat vừa rời khỏi nó
    for (const id of before) {
      this.members.get(id)?.delete(chat.id);
      affected.add(id);
    }
    for (const id of after) {
      this.members.get(id)?.add(chat.id);
      affected.add(id);
    }
    this.foldersByChat.set(chat.id, after);
  }

  private removeChat(chatId: string, affected: Set<string>) {
    for (const id of this.foldersByChat.get(chatId) ?? []) {
      this.members.get(id)?.delete(chatId);
      affected.add(id);
    }
    this.foldersByChat.delete(chatId);
  }

  private rebuild(folderId: string, chats: ChatsById) {
    const orderedIds = [...(this.members.get(folderId) ?? [])].sort((a, b) => chats[b].lastAt - chats[a].lastAt);
    const unreadChats = orderedIds.reduce((count, id) => count + (chats[id].unread > 0 ? 1 : 0), 0);
    this.results.set(folderId, { orderedIds, unreadChats });
  }
}
```

:::

## Đi qua code

- **Hai vòng lặp**: một vòng tìm chat mới và chat đổi, một vòng tìm chat đã biến mất. Thiếu vòng sau thì chat bị xoá sống mãi trong thư mục.
- **`placeChat` đánh dấu cả thư mục cũ lẫn mới**, như vừa nói.
- **`rebuild` tạo object mới chỉ cho thư mục bị chạm.** Test kiểm tra đúng điều này: `expect(index.get('groups')).toBe(groups)`.

**Khác bản gốc:** quy tắc thư mục là một hàm `matches`, không có chat ghim, không có throttle. Bản gốc còn một tối ưu nữa: nếu chỉ thứ tự đổi thì vá mảng cũ thay vì sắp lại từ đầu.

## Edge case và cạm bẫy

- **Sửa tại chỗ.** `chat.unread++` làm mọi thứ sai trong im lặng. Khi dev, hãy `Object.freeze` state, hoặc dùng Immer, vốn tự đóng băng kết quả.
- **Tạo object mới khi không có gì đổi.** `{ ...chat }` vô cớ khiến chat bị coi là đã đổi. Không sai, chỉ mất hết lợi ích. Hàm cập nhật nên trả lại object cũ khi giá trị không khác.
- **Điều kiện phụ thuộc thứ khác.** Thư mục "Người lạ" phụ thuộc danh bạ, không chỉ chat. Danh bạ đổi thì phải xét lại hết, nên Telegram có riêng cờ `areUsersChanged`.
- **Điều kiện phụ thuộc thời gian** ("tắt tiếng tới 8 giờ") không có gì đổi tham chiếu khi hết hạn. Cần hẹn giờ riêng.

## Dùng trong dự án

Mẫu này hợp với mọi dữ liệu dẫn xuất từ một danh sách lớn: bộ lọc và bộ đếm ở trang quản trị, bảng xếp hạng nhiều hạng mục, mục lục theo tag của blog. Dưới vài trăm phần tử thì `useMemo` tính lại hết là đủ, và ít chỗ sai hơn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgRefDiff.test.ts
import { describe, expect, it } from 'vitest';
import { FolderIndex, type Chat, type ChatsById } from './tgRefDiff';

const chat = (id: string, patch: Partial<Chat> = {}): Chat => ({ id, isMuted: false, isGroup: false, unread: 0, lastAt: 0, ...patch });
const folders = [
  { id: 'all', matches: () => true },
  { id: 'unread', matches: (item: Chat) => item.unread > 0 },
  { id: 'groups', matches: (item: Chat) => item.isGroup },
];
const start: ChatsById = {
  a: chat('a', { lastAt: 1 }),
  b: chat('b', { lastAt: 2, isGroup: true }),
  c: chat('c', { lastAt: 3 }),
};

describe('folder index', () => {
  it('một tin mới chỉ xét lại một chat và hai thư mục', () => {
    const index = new FolderIndex(folders);
    index.update(start);
    const groups = index.get('groups');
    const work = index.update({ ...start, a: { ...start.a, unread: 1, lastAt: 9 } });
    expect(work).toEqual({ compared: 3, recomputed: 1, rebuilt: 2 });
    expect(index.get('all')?.orderedIds).toEqual(['a', 'c', 'b']);
    expect(index.get('unread')).toEqual({ orderedIds: ['a'], unreadChats: 1 });
    expect(index.get('groups')).toBe(groups); // không đổi thì giữ nguyên tham chiếu
  });

  it('đọc hết tin: chat rời thư mục "chưa đọc"', () => {
    const index = new FolderIndex(folders);
    const unread = { ...start, a: { ...start.a, unread: 2 } };
    index.update(unread);
    index.update({ ...unread, a: { ...unread.a, unread: 0 } });
    expect(index.get('unread')?.orderedIds).toEqual([]);
  });

  it('xoá chat, và không làm gì khi state không đổi', () => {
    const index = new FolderIndex(folders);
    index.update(start);
    const { b: _removed, ...rest } = start;
    index.update(rest);
    expect(index.get('groups')?.orderedIds).toEqual([]);
    expect(index.update(rest)).toEqual({ compared: 0, recomputed: 0, rebuilt: 0 });
  });

  it('sửa tại chỗ thì kết quả sai mà không có lỗi nào', () => {
    const index = new FolderIndex(folders);
    const mutable = { ...start, a: { ...start.a } };
    index.update(mutable);
    mutable.a.unread = 5;
    index.update({ ...mutable });
    expect(index.get('unread')?.orderedIds).toEqual([]); // đáng lẽ phải có 'a'
  });
});
```

:::

Test cuối cố ý chứng minh điểm yếu: sửa tại chỗ thì sai mà không báo.

## So với thư viện và chuẩn web

- **Reselect** nhớ kết quả theo tham chiếu đầu vào, nhưng khi `byId` đổi thì tính lại cả danh sách. Nó chặn được lần gọi thừa, không chia nhỏ được việc bên trong.
- **Signals** (Solid, Preact) theo dõi phụ thuộc tới từng giá trị. Gọn hơn nếu cả app đã dùng, còn khó thêm vào một store bất biến có sẵn.
- **Cơ sở dữ liệu có truy vấn sống** (TanStack DB, các thư viện đồng bộ) tổng quát hoá đúng ý này: cập nhật kết quả từ phần thay đổi, không chạy lại truy vấn.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#32 Cập nhật thư mục chat bằng so tham chiếu** (bài này)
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
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
