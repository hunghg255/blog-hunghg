---
title: 'Học từ Facebook #216: Danh sách bạn xếp hạng sẵn, trạng thái đổi thì thứ hạng cũ không còn tính'
description: 'Thanh chat bên phải của facebook.com không tự xếp hạng bạn bè: máy chủ gửi sẵn danh sách đã xếp, mỗi mục là "id-trạng thái" ghi trạng thái lúc xếp. OrderedFriendsList chỉ tin thứ hạng của người còn đúng trạng thái đó; ai đã đổi thì xuống cuối. Bài này đọc OrderedFriendsList và PresenceOrderedList, chỉ ra cách cắt chuỗi giả định trạng thái một chữ số và ô tìm kiếm trộn bạn, nhóm chat, Page theo cùng một con số.'
date: '2026-12-15T11:40'
series: facebook
seriesOrder: 216
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-ranked-buddy-list.png
tags: ['facebook', 'presence', 'ranking', 'chat', 'javascript']
---

Thanh chat bên phải của facebook.com hiện vài người bạn trên cùng, và thứ tự đó không phải bảng chữ cái hay "ai online gần nhất". Đó là thứ hạng máy chủ tính (người bạn hay nhắn, hay xem...), gửi về cùng trang. Phía trình duyệt không biết công thức xếp hạng; nó chỉ phải quyết định **khi nào còn tin được** thứ hạng đó.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), việc này nằm ở `OrderedFriendsList` (dùng bởi `BuddyListNub`, `MercuryTypeaheadDataSource`, `MercuryAudienceRestrictedTypeaheadDataSource`, `MessengerMount`) và `PresenceOrderedList` (dùng bởi danh sách người đang hoạt động của Messenger). Cả hai đọc cùng một nguồn: `ChatSidebarPreloadStore`, dữ liệu nạp sẵn lúc tải trang.

> [!TIP]
> **Tóm tắt**
> - Máy chủ gửi `buddies`: mảng chuỗi `"<id>-<trạng thái>"` đã xếp hạng, trạng thái 0 offline, 1 idle, 2 active, 3 mobile.
> - Thứ hạng chỉ giữ người có trạng thái hiện tại (kênh presence) **bằng** trạng thái lúc xếp; người khác có hạng bằng độ dài danh sách.
> - Thanh bên đi theo thứ hạng, bỏ người mình đã ẩn trạng thái với họ, dừng khi đủ chỗ.
> - Ô tìm kiếm ghép bạn (theo hạng), nhóm chat và Page (theo vị trí) rồi sắp chung theo một trường `order`, nên các loại xen kẽ.
> - Bản gốc cắt chuỗi bằng `slice(0, -2)` và `slice(-1)`: chỉ đúng khi trạng thái có một chữ số.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/ranked-buddies" title="Demo ranked buddies" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/ranked-buddies" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/rankedBuddies.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/rankedBuddies.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có tám người bạn, máy chủ gửi sẵn thứ tự An, Bình, Chi, Dũng, Giang, Hà, Khoa, Linh cùng trạng thái lúc xếp. Đổi trạng thái hiện tại của Bình từ active sang offline: Bình rơi khỏi bảng xếp hạng, hạng thành 7 (độ dài danh sách còn lại), thanh bên kéo Giang lên; còn danh sách "đang hoạt động" vẫn có Bình vì nó chỉ nhìn trạng thái lúc xếp. Tích ô chặn của An: thanh bên bỏ An. Ở ô tìm kiếm, An, "Nhóm đi Đà Lạt" và Page đều có `order` 0 nên đứng sát nhau; bật "sắp theo nhóm" để xem cách tách bạn, nhóm, Page.

## Facebook làm thế nào?

```js
// OrderedFriendsList (rút gọn, đổi tên)
let order = null;   const rank = {};          // thứ hạng còn tin được
const active = [];  const activeRank = {};    // người active lúc xếp

function buildRanking(buddies) {
  order = []; let n = 0;
  buddies.forEach((s) => {
    const id = s.slice(0, -2), status = s.slice(-1);
    if (PresenceStatus.get(id) == status) { order[n] = id; rank[id] = n++; }   // "2" == 2
  });
}
function buildActive(buddies) {
  let n = 0;
  buddies.forEach((s) => {
    const id = s.slice(0, -2), status = s.slice(-1);
    if (status == AvailableListConstants.ACTIVE) { active[n] = id; activeRank[id] = n++; }
  });
}

const OrderedFriendsList = {
  getRank: (id) => (id in rank ? rank[id] : order ? order.length : 0),
  getActiveRank: (id) => (id in activeRank ? activeRank[id] : OrderedFriendsList.getRank(id)),
  getList(cb) {
    if (order && order.length) return filterFriends(order, cb);
    ChatSidebarPreloadStore.onLoaded(({ buddies }) => { buildRanking(buddies); filterFriends(order, cb); });
  },
  getSearchableEntries(limit, withThreads, cb) {
    OrderedFriendsList.getList((ids) => ChatSidebarPreloadStore.onLoaded(({ groups, recentPageList }) =>
      ShortProfiles.getMulti(ids.slice(0, limit), (profiles) => {
        const friends = Object.entries(profiles).map(([id, p]) => entry(p, { order: getRank(id), type: p.type }));
        const threads = withThreads ? groups.map((g, i) => entry(g, { order: i, type: 'thread' })) : [];
        const pages = recentPageList.map((p, i) => entry(p, { order: i, type: 'page' }));
        cb([...friends, ...threads, ...pages].filter(Boolean).sort((a, b) => a.getOrder() - b.getOrder()));
      })));
  },
};
ChatSidebarPreloadStore.onLoaded(({ buddies, shortProfiles }) => {
  ShortProfiles.setMulti(shortProfiles); buildActive(buddies); buildRanking(buddies);
});
```

`filterFriends` giữ người chưa có hồ sơ, người có `type === 'friend'` (hoặc `'fb4c'` với tài khoản Workplace), và người là liên hệ Messenger không phải bạn.

```js
// PresenceOrderedList.getSorted (rút gọn)
function pick(entries, limit) {
  const out = [];
  entries.forEach(([id, status]) => {
    if (out.length >= limit) return;                                       // forEach không dừng được
    if (PresencePrivacy.getFriendVisibility(id) == PresencePrivacy.BLACKLISTED) return;
    if (status == PresenceStatus.get(id)) out.push(id);
  });
  return out;
}
```

`PresenceOrderedList` còn hai hàm sắp theo bảng chữ cái (`getAvailableSorted`, `getAllSorted`) cho những chỗ không cần thứ hạng.

## Bên trong: thứ hạng kèm điều kiện hết hạn

**Thứ hạng là một ảnh chụp.** Máy chủ xếp hạng tại một thời điểm, với trạng thái của từng người tại thời điểm đó. Từ lúc trang tải tới lúc người dùng nhìn thanh bên, kênh presence đã báo vài người đổi trạng thái. Thay vì tin mù quáng hoặc vứt cả ảnh chụp, code gắn một điều kiện vào mỗi mục: thứ hạng của bạn chỉ còn giá trị khi trạng thái của bạn chưa đổi. Trạng thái đổi là dấu hiệu dữ liệu xếp hạng đã cũ với người đó.

**Người không còn tin được thì xuống cuối, bằng nhau.** `getRank` trả về `order.length` cho mọi người không có trong bảng: không âm, không vô cực, lớn hơn mọi hạng thật và bằng nhau giữa họ. Ai sắp theo hạng sẽ đặt họ sau cùng, và thứ tự giữa họ do tiêu chí tiếp theo (hoặc sắp ổn định) quyết định.

**Hai danh sách cho hai câu hỏi.** "Ai nên đứng đầu thanh bên" dùng thứ hạng có điều kiện. "Ai đang active" dùng thứ hạng theo trạng thái lúc xếp, không đối chiếu hiện tại; nếu danh sách đó rỗng thì `getActiveList` rơi về danh sách xếp hạng chung. Tôi đoán danh sách thứ hai phục vụ chỗ cần một thứ tự ổn định, không nhảy mỗi khi presence báo tin.

**Vì sao `getList` tính lại khi bảng rỗng.** Bảng được tính một lần lúc dữ liệu nạp sẵn về. Nếu lúc đó kênh presence chưa có dữ liệu, mọi `PresenceStatus.get(id)` đều không khớp và bảng rỗng; lần gọi `getList` sau thấy rỗng thì tính lại. Đây là suy luận từ điều kiện `order && order.length`, code không ghi chú lý do.

## Viết lại

::: spoiler `src/lib/rankedBuddies.ts`: đọc mục, xếp hạng có điều kiện, thanh bên, ô tìm kiếm

```ts /**
 * Viết lại ý tưởng của `OrderedFriendsList` và `PresenceOrderedList` (danh sách bạn ở thanh chat bên
 * phải của facebook.com). Máy chủ gửi sẵn, lúc tải trang, danh sách bạn ĐÃ XẾP HẠNG, mỗi mục là chuỗi
 * `"<id>-<trạng thái>"` (0 offline, 1 idle, 2 active, 3 mobile) ghi trạng thái lúc máy chủ xếp hạng.
 * - xếp hạng: chỉ giữ người có trạng thái hiện tại (theo kênh presence) TRÙNG với trạng thái lúc xếp
 *   hạng; người đã đổi trạng thái thì thứ hạng cũ không còn đáng tin, bị coi như chưa xếp hạng;
 * - người chưa xếp hạng có hạng = độ dài danh sách (đứng cuối, bằng nhau);
 * - danh sách "đang hoạt động" chỉ lấy theo trạng thái lúc xếp hạng (không đối chiếu hiện tại);
 * - thanh bên: đi theo thứ hạng, bỏ người mình đã chặn thấy mình online, dừng khi đủ số chỗ;
 * - ô tìm kiếm: ghép bạn (theo hạng), nhóm chat và Page (theo vị trí trong danh sách của chúng) rồi sắp
 *   chung theo một trường `order`, nên các loại xen kẽ nhau.
 * Khác bản gốc: hàm thuần nhận trạng thái hiện tại qua tham số; trạng thái so bằng số (bản gốc so chuỗi
 * "2" với số 2 bằng `==`); id trạng thái nhiều chữ số được đọc đúng (bản gốc cắt 2 ký tự cuối);
 * có thêm cách sắp theo nhóm.
 */

export const Status = { OFFLINE: 0, IDLE: 1, ACTIVE: 2, MOBILE: 3 } as const;
export type StatusCode = (typeof Status)[keyof typeof Status];

export interface BuddyEntry {
  id: string;
  status: number;
}

/** `"123-2"` → { id: '123', status: 2 }. Cắt ở dấu gạch cuối cùng. */
export function parseBuddyEntry(s: string): BuddyEntry {
  const i = s.lastIndexOf('-');
  if (i <= 0) throw new Error(`mục không hợp lệ: ${s}`);
  return { id: s.slice(0, i), status: Number(s.slice(i + 1)) };
}

/** Cách cắt của bản gốc: id = bỏ 2 ký tự cuối, trạng thái = ký tự cuối. */
export function parseBuddyEntryLikeOriginal(s: string): BuddyEntry {
  return { id: s.slice(0, -2), status: Number(s.slice(-1)) };
}

export interface Ranking {
  order: string[];
  rank: Map<string, number>;
}

/** Giữ người có trạng thái hiện tại trùng trạng thái lúc xếp hạng; thứ hạng là vị trí sau khi lọc. */
export function buildRanking(entries: BuddyEntry[], currentStatus: (id: string) => number | undefined): Ranking {
  const order: string[] = [];
  const rank = new Map<string, number>();
  for (const e of entries) {
    if (currentStatus(e.id) === e.status) {
      rank.set(e.id, order.length);
      order.push(e.id);
    }
  }
  return { order, rank };
}

/** Danh sách đang hoạt động theo trạng thái lúc xếp hạng. */
export function buildActive(entries: BuddyEntry[]): Ranking {
  const order: string[] = [];
  const rank = new Map<string, number>();
  for (const e of entries) {
    if (e.status === Status.ACTIVE) {
      rank.set(e.id, order.length);
      order.push(e.id);
    }
  }
  return { order, rank };
}

export function getRank(r: Ranking, id: string): number {
  return r.rank.get(id) ?? r.order.length;
}

/** Thanh bên: theo thứ hạng, bỏ người bị chặn, chỉ người còn đúng trạng thái, tối đa `limit`. */
export function sidebarList(
  entries: BuddyEntry[],
  limit: number,
  currentStatus: (id: string) => number | undefined,
  isBlocked: (id: string) => boolean = () => false,
): string[] {
  const out: string[] = [];
  for (const e of entries) {
    if (out.length >= limit) break;
    if (isBlocked(e.id)) continue;
    if (currentStatus(e.id) === e.status) out.push(e.id);
  }
  return out;
}

export interface SearchEntry {
  id: string;
  title: string;
  kind: 'friend' | 'thread' | 'page';
  order: number;
}

export interface SearchSources {
  friends: { id: string; name: string }[];
  threads: { id: string; name: string }[];
  pages: { id: string; name: string }[];
}

/** Như bản gốc: một trường order cho cả ba loại, nên nhóm chat số 0 đứng ngang bạn hạng 0. */
export function mergeSearchInterleaved(src: SearchSources, ranking: Ranking, includeThreads = true): SearchEntry[] {
  const f = src.friends.map((p) => ({ id: p.id, title: p.name, kind: 'friend' as const, order: getRank(ranking, p.id) }));
  const t = includeThreads ? src.threads.map((x, i) => ({ id: x.id, title: x.name, kind: 'thread' as const, order: i })) : [];
  const p = src.pages.map((x, i) => ({ id: x.id, title: x.name, kind: 'page' as const, order: i }));
  return [...f, ...t, ...p].sort((a, b) => a.order - b.order);
}

/** Sắp theo nhóm: bạn trước (theo hạng), rồi nhóm chat, rồi Page. */
export function mergeSearchGrouped(src: SearchSources, ranking: Ranking, includeThreads = true): SearchEntry[] {
  const tier = { friend: 0, thread: 1, page: 2 } as const;
  return mergeSearchInterleaved(src, ranking, includeThreads).sort((a, b) => tier[a.kind] - tier[b.kind] || a.order - b.order);
}
```

:::

## Đi qua code

- **`parseBuddyEntry`** cắt ở dấu gạch cuối cùng; **`parseBuddyEntryLikeOriginal`** giữ cách cắt của bản gốc.
- **`buildRanking(entries, currentStatus)`** nhận trạng thái hiện tại qua tham số thay vì đọc một store toàn cục, nên là hàm thuần.
- **`buildActive`** chỉ nhìn trạng thái lúc xếp; **`getRank`** trả `order.length` cho người ngoài bảng.
- **`sidebarList`** dùng `for` và `break` thay cho `forEach` không dừng được.
- **`mergeSearchInterleaved`** giữ cách sắp của bản gốc; **`mergeSearchGrouped`** sắp theo loại trước rồi mới theo `order`.

## Tại sao không làm cách khác?

**Xếp hạng lại ở trình duyệt.** Phải gửi xuống mọi tín hiệu xếp hạng của mọi người bạn, nặng và lộ nhiều dữ liệu. Gửi kết quả gọn hơn nhiều.

**Bỏ cả ảnh chụp khi có người đổi trạng thái.** An toàn nhưng phí: chỉ một người đổi là cả thanh bên mất thứ tự. Điều kiện theo từng mục giữ được phần còn đúng.

**Gửi kèm thời điểm xếp hạng và hết hạn theo thời gian.** Có thể, nhưng thời gian không nói được dữ liệu của ai đã cũ. Trạng thái đổi là tín hiệu cụ thể hơn, và nó đã có sẵn từ kênh presence. Cách giữ trạng thái presence cập nhật được bàn ở [#187](/blogs/facebook-presence-expiry-timers).

## Edge case và cạm bẫy

- **Cắt chuỗi giả định trạng thái một chữ số.** `slice(0, -2)` và `slice(-1)` đúng với `"123-2"`, nhưng một trạng thái hai chữ số (`"123-10"`) cho ra id `"123-"` và trạng thái `0`. Cắt ở dấu gạch cuối an toàn hơn.
- **So sánh lỏng.** `PresenceStatus.get(id) == status` so số với chuỗi; chạy đúng nhờ `==` ép kiểu. Đổi sang `===` mà không đổi kiểu sẽ làm bảng rỗng.
- **Người offline vẫn lên thanh bên.** Điều kiện là "trạng thái không đổi", không phải "đang online": người offline lúc xếp và vẫn offline vẫn được giữ. Nếu muốn chỉ người online, phải lọc thêm.
- **Trước khi dữ liệu về, mọi người hạng 0.** `getRank` trả `0` khi `order` còn `null`, không phải độ dài danh sách. Ai sắp sớm sẽ được thứ tự tuỳ ý.
- **`rank` không được xoá khi tính lại.** `buildRanking` tạo lại `order` nhưng giữ đối tượng `rank`; nếu tính lại với dữ liệu khác, id cũ vẫn còn hạng cũ.
- **Nhóm chat và Page xen vào giữa bạn.** Ba loại dùng ba thang `order` khác nhau (hạng bạn, vị trí nhóm, vị trí Page) nhưng sắp chung một thang, nên nhóm đầu tiên đứng ngang người bạn hạng 0. Có thể là cố ý (để mục hay dùng của mỗi loại lên đầu), nhưng code không nói.

## Dùng trong dự án

```ts
import { buildRanking, getRank, parseBuddyEntry, sidebarList } from './rankedBuddies';

// dữ liệu nạp sẵn cùng trang
const entries = window.__PRELOAD__.buddies.map(parseBuddyEntry);

// mỗi khi kênh presence báo tin
function render() {
  const status = (id: string) => presence.get(id);
  const ranking = buildRanking(entries, status);
  setSidebar(sidebarList(entries, 12, status, (id) => privacy.hiddenFrom(id)));
  setContacts(contacts.slice().sort((a, b) => getRank(ranking, a.id) - getRank(ranking, b.id) || a.name.localeCompare(b.name)));
}
```

Mẫu chung: **kết quả máy chủ tính kèm điều kiện còn hiệu lực theo từng mục**. Hợp với gợi ý kết bạn kèm trạng thái quan hệ lúc tính, bảng xếp hạng kèm phiên bản điểm, giá kèm số lượng còn lại lúc báo giá.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import {
  buildActive, buildRanking, getRank, mergeSearchGrouped, mergeSearchInterleaved,
  parseBuddyEntry, parseBuddyEntryLikeOriginal, sidebarList,
} from './rankedBuddies';

const entries = ['11-2', '12-2', '13-1', '14-0'].map(parseBuddyEntry);
const now: Record<string, number> = { '11': 2, '12': 0, '13': 1, '14': 0 };
const status = (id: string) => now[id];

describe('rankedBuddies', () => {
  it('chỉ giữ người còn đúng trạng thái lúc xếp', () => {
    const r = buildRanking(entries, status);
    expect(r.order).toEqual(['11', '13', '14']);
    expect(getRank(r, '13')).toBe(1);
    expect(getRank(r, '12')).toBe(3);
  });

  it('danh sách đang hoạt động theo trạng thái lúc xếp', () => {
    expect(buildActive(entries).order).toEqual(['11', '12']);
  });

  it('thanh bên bỏ người bị chặn, dừng khi đủ chỗ, giữ cả người offline không đổi', () => {
    expect(sidebarList(entries, 2, status)).toEqual(['11', '13']);
    expect(sidebarList(entries, 5, status, (id) => id === '11')).toEqual(['13', '14']);
  });

  it('cách cắt của bản gốc sai với trạng thái hai chữ số', () => {
    expect(parseBuddyEntry('123-10')).toEqual({ id: '123', status: 10 });
    expect(parseBuddyEntryLikeOriginal('123-10')).toEqual({ id: '123-', status: 0 });
  });

  it('ô tìm kiếm: xen kẽ theo order, hoặc theo nhóm', () => {
    const r = buildRanking(entries, status);
    const src = {
      friends: [{ id: '11', name: 'An' }, { id: '13', name: 'Chi' }],
      threads: [{ id: 't1', name: 'Nhóm' }],
      pages: [{ id: 'p1', name: 'Page' }],
    };
    expect(mergeSearchInterleaved(src, r).map((e) => e.title)).toEqual(['An', 'Nhóm', 'Page', 'Chi']);
    expect(mergeSearchGrouped(src, r).map((e) => e.title)).toEqual(['An', 'Chi', 'Nhóm', 'Page']);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Bảng xếp hạng có phiên bản.** Hệ thống gợi ý thường gắn phiên bản mô hình hoặc thời điểm tính vào kết quả để biết khi nào bỏ; ở đây "phiên bản" là trạng thái presence của từng người.
- **HTTP `ETag` và `If-Match`.** Cùng ý ở mức một tài nguyên: kết quả kèm điều kiện, điều kiện không khớp thì không tin. Ở đây điều kiện gắn với từng mục.
- **Stale-while-revalidate.** Dùng dữ liệu cũ trong khi chờ dữ liệu mới; ở đây không có dữ liệu mới nào đến, chỉ có tín hiệu cho biết phần nào đã cũ.
- **Phoenix Presence, Ably presence.** Lo phần trạng thái online; thứ tự hiển thị vẫn là việc của ứng dụng.
- Trong series: [#42 trạng thái online theo khoảng hiển thị](/blogs/facebook-threadlist-ranged-presence), [#187 bộ hẹn giờ hết hạn presence](/blogs/facebook-presence-expiry-timers), [#100 kết quả typeahead ổn định](/blogs/facebook-typeahead-stable-results).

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
- **#216 Danh sách bạn xếp hạng sẵn** (bài này)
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




