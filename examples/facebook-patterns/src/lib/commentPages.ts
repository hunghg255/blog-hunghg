/**
 * Trạng thái danh sách bình luận dạng "các trang có cờ ẩn/hiện", và danh sách thứ cần vẽ suy ra
 * từ đó (bình luận + nút "Xem thêm N bình luận").
 *
 * Mô hình:
 * - `pages`: các trang đã tải theo thứ tự. Mỗi trang nhớ `beforeCount`/`afterCount` (số bình luận
 *   nằm trước/sau trang đó) và cờ `VISIBLE`/`HIDDEN`. Trang ẩn là trang đã có dữ liệu nhưng chưa hiện,
 *   ví dụ tải sẵn hoặc lúc danh sách đang thu gọn.
 * - `fresh`: "trang bình luận mới", nơi bình luận tới theo thời gian thực đậu vào. Mỗi id có cờ riêng.
 *   Bình luận mình vừa viết luôn hiện; của người khác chỉ hiện ngay khi danh sách đang mở.
 * - Bình luận mới được tính vào `beforeCount` của mọi trang (hoặc `afterCount` khi đặt ở cuối),
 *   nên nút "Xem thêm" luôn đúng số.
 *
 * Các bước:
 * - `requestPage(state, dir)`: nếu cạnh trang hiện đầu/cuối có một trang ẩn, chỉ lật nó thành hiện,
 *   không gọi mạng (`fetch: false`). Không có thì đánh dấu đang tải và trả `fetch: true`.
 * - `receivePage`: thêm trang, đồng thời gỡ khỏi `fresh` các id đã có trong trang để không vẽ hai lần.
 * - `receiveNewComment`: bỏ qua nếu id đã có ở bất kỳ đâu; cập nhật số đếm của các trang.
 * - `collapse`/`expand`: thu gọn chỉ đổi cờ. Mở lại thì lật trang đầu và bình luận mới thành hiện,
 *   chỉ gọi mạng khi chưa có trang nào.
 * - `deleteComment`: gỡ id; trang đứng sau chỗ xoá giảm `beforeCount`, trang đứng trước giảm
 *   `afterCount`. Xoá trong `fresh` thì mọi trang giảm `beforeCount`.
 * - `renderItems(state)`: nút lùi, bình luận của các trang đang hiện, bình luận mới đang hiện, nút tới.
 *   Nút ghi `min(số còn lại, pageSize)` và biến mất khi hết.
 *
 * Ý tưởng từ UFI2CommentsListState của Facebook. Đây là bản viết lại cho một cấp bình luận; phần trả
 * lời lồng nhau, ẩn bình luận, chế độ xem và các lỗi phân trang đã bỏ hoặc rút gọn.
 */

export type Visibility = 'VISIBLE' | 'HIDDEN';
export type Direction = 'backward' | 'forward';

export interface CommentPage {
  ids: string[];
  beforeCount: number;
  afterCount: number;
  hasPrevious: boolean;
  hasNext: boolean;
  state: Visibility;
}

export interface ListState {
  pages: CommentPage[];
  fresh: { ids: string[]; visible: Record<string, Visibility> };
  expanded: boolean;
  loading: Record<Direction, boolean>;
  pageSize: number;
  /** Bình luận mới đứng đầu (mặc định) hay cuối danh sách. */
  freshAt: 'top' | 'bottom';
}

export type Item =
  | { type: 'pager'; direction: Direction; count: number; pending: boolean }
  | { type: 'comment'; id: string; fresh: boolean }
  | { type: 'expander'; count: number };

export function initialState(pageSize = 10, freshAt: 'top' | 'bottom' = 'top'): ListState {
  return {
    pages: [],
    fresh: { ids: [], visible: {} },
    expanded: true,
    loading: { backward: false, forward: false },
    pageSize,
    freshAt,
  };
}

const firstVisible = (s: ListState) => s.pages.findIndex((p) => p.state === 'VISIBLE');
function lastVisible(s: ListState) {
  for (let i = s.pages.length - 1; i >= 0; i--) if (s.pages[i].state === 'VISIBLE') return i;
  return -1;
}

export function hasId(s: ListState, id: string) {
  return id in s.fresh.visible || s.pages.some((p) => p.ids.includes(id));
}

export function requestPage(s: ListState, dir: Direction): { state: ListState; fetch: boolean } {
  if (s.loading[dir]) return { state: s, fetch: false };
  const edge = dir === 'backward' ? firstVisible(s) : lastVisible(s);
  let target = -1;
  if (edge > -1) {
    const page = s.pages[edge];
    if (dir === 'backward' ? !page.hasPrevious : !page.hasNext) return { state: s, fetch: false };
    target = dir === 'backward' ? edge - 1 : edge + 1;
  } else if (s.pages.length > 0) {
    target = dir === 'backward' ? s.pages.length - 1 : 0;
  }
  const candidate = s.pages[target];
  if (candidate && candidate.state === 'HIDDEN') {
    const pages = s.pages.slice();
    pages[target] = { ...candidate, state: 'VISIBLE' };
    return { state: { ...s, pages }, fetch: false };
  }
  return { state: { ...s, loading: { ...s.loading, [dir]: true } }, fetch: true };
}

export interface ReceivedPage {
  direction: Direction;
  ids: string[];
  beforeCount: number;
  afterCount: number;
  /** Tải sẵn: giữ ẩn. */
  hidden?: boolean;
}

export function receivePage(s: ListState, r: ReceivedPage): ListState {
  const freshIds = s.fresh.ids.filter((id) => !r.ids.includes(id));
  const visible: Record<string, Visibility> = {};
  for (const id of freshIds) visible[id] = s.fresh.visible[id];
  const page: CommentPage = {
    ids: r.ids,
    beforeCount: r.beforeCount,
    afterCount: r.afterCount,
    hasPrevious: r.beforeCount > 0,
    hasNext: r.afterCount > 0,
    state: r.hidden || !s.expanded ? 'HIDDEN' : 'VISIBLE',
  };
  const pages = r.direction === 'backward' ? [page, ...s.pages] : [...s.pages, page];
  return {
    ...s,
    pages,
    fresh: { ids: freshIds, visible },
    loading: r.hidden ? s.loading : { ...s.loading, [r.direction]: false },
  };
}

export function receiveNewComment(s: ListState, id: string, opts: { local?: boolean } = {}): ListState {
  if (hasId(s, id)) return s;
  const show: Visibility = s.expanded || opts.local ? 'VISIBLE' : 'HIDDEN';
  const atTop = s.freshAt === 'top';
  // Bình luận của mình luôn đứng sát chỗ người dùng đang nhìn: đầu danh sách.
  const ids = atTop || opts.local ? [id, ...s.fresh.ids] : [...s.fresh.ids, id];
  const pages = s.pages.map((p) =>
    atTop
      ? { ...p, beforeCount: p.beforeCount + 1, hasPrevious: true }
      : { ...p, afterCount: p.afterCount + 1, hasNext: true },
  );
  return { ...s, pages, fresh: { ids, visible: { ...s.fresh.visible, [id]: show } } };
}

/** Hiện mọi bình luận mới đang ẩn (nút "N bình luận mới"). */
export function revealFresh(s: ListState): ListState {
  const visible: Record<string, Visibility> = {};
  for (const id of s.fresh.ids) visible[id] = 'VISIBLE';
  return { ...s, fresh: { ...s.fresh, visible } };
}

export function hiddenFreshCount(s: ListState) {
  return s.fresh.ids.filter((id) => s.fresh.visible[id] === 'HIDDEN').length;
}

const dec = (p: CommentPage, dir: Direction): CommentPage => {
  if (dir === 'forward') {
    const afterCount = Math.max(0, p.afterCount - 1);
    return { ...p, afterCount, hasNext: afterCount > 0 };
  }
  const beforeCount = Math.max(0, p.beforeCount - 1);
  return { ...p, beforeCount, hasPrevious: beforeCount > 0 };
};

export function deleteComment(s: ListState, id: string): ListState {
  if (s.fresh.ids.includes(id)) {
    const ids = s.fresh.ids.filter((x) => x !== id);
    const visible = { ...s.fresh.visible };
    delete visible[id];
    return { ...s, fresh: { ids, visible }, pages: s.pages.map((p) => dec(p, s.freshAt === 'top' ? 'backward' : 'forward')) };
  }
  const at = s.pages.findIndex((p) => p.ids.includes(id));
  if (at === -1) return s;
  const pages = s.pages.map((p, i) => {
    if (i === at) return { ...p, ids: p.ids.filter((x) => x !== id) };
    return i > at ? dec(p, 'backward') : dec(p, 'forward');
  });
  return { ...s, pages };
}

/** Thu gọn: chỉ đổi cờ, các trang giữ nguyên dữ liệu và cờ của chúng. */
export function collapse(s: ListState): ListState {
  return s.expanded ? { ...s, expanded: false } : s;
}

/**
 * Mở lại: nếu chưa có trang nào thì cần tải (`fetch: true`). Có rồi thì chỉ lật trang đầu và mọi
 * bình luận mới thành hiện; các trang ẩn còn lại chờ người dùng bấm "Xem thêm".
 */
export function expand(s: ListState): { state: ListState; fetch: boolean } {
  if (s.expanded) return { state: s, fetch: false };
  if (s.pages.length === 0) {
    return { state: { ...s, expanded: true, loading: { ...s.loading, forward: true } }, fetch: true };
  }
  const pages = s.pages.slice();
  if (firstVisible(s) === -1) pages[0] = { ...pages[0], state: 'VISIBLE' };
  return { state: { ...revealFresh(s), expanded: true, pages }, fetch: false };
}

function pager(dir: Direction, remaining: number, hasMore: boolean, s: ListState): Item | null {
  if (!hasMore || remaining <= 0) return null;
  return { type: 'pager', direction: dir, count: Math.min(remaining, s.pageSize), pending: s.loading[dir] };
}

/** Tổng số bình luận theo hiểu biết hiện tại của client. */
export function totalCount(s: ListState): number {
  const p = s.pages[0];
  if (!p) return s.fresh.ids.length;
  const inPages = s.pages.reduce((n, x) => n + x.ids.length, 0);
  const last = s.pages[s.pages.length - 1];
  return p.beforeCount + inPages + last.afterCount;
}

export function renderItems(s: ListState): Item[] {
  if (!s.expanded) return [{ type: 'expander', count: totalCount(s) }];
  const items: Item[] = [];
  const fv = firstVisible(s);
  const lv = lastVisible(s);
  const visibleFresh = s.fresh.ids.filter((id) => s.fresh.visible[id] === 'VISIBLE');
  // Số bình luận mới đang hiện được trừ khỏi số "còn lại" của nút lùi khi chúng đứng đầu.
  const freshShownBefore = s.freshAt === 'top' ? visibleFresh.length : 0;
  const freshShownAfter = s.freshAt === 'bottom' ? visibleFresh.length : 0;
  if (fv > -1) {
    const p = s.pages[fv];
    const b = pager('backward', p.beforeCount - freshShownBefore, p.hasPrevious, s);
    if (b) items.push(b);
  }
  const body: Item[] = [];
  for (const p of s.pages) if (p.state === 'VISIBLE') for (const id of p.ids) body.push({ type: 'comment', id, fresh: false });
  const freshItems: Item[] = visibleFresh.map((id) => ({ type: 'comment', id, fresh: true }));
  if (s.freshAt === 'top') items.push(...freshItems, ...body);
  else items.push(...body, ...freshItems);
  if (lv > -1) {
    const p = s.pages[lv];
    const f = pager('forward', p.afterCount - freshShownAfter, p.hasNext, s);
    if (f) items.push(f);
  }
  return items;
}
