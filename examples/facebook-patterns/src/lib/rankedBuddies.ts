/**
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
