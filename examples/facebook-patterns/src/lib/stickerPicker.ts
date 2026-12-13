/**
 * Bảng chọn sticker, viết lại theo CometStickerPickerCard + StickersStateStore + StickerUtils.
 *
 * - Tab mở lần trước được nhớ ở biến cấp module: đóng bảng rồi mở lại vẫn đúng tab, không cần state toàn cục.
 * - Tab mặc định chọn theo một chuỗi ưu tiên: tab lần trước → bộ sticker riêng → tìm kiếm.
 * - "Dùng gần đây" là danh sách MRU: chọn sticker thì đưa lên đầu, bỏ bản trùng, cắt theo giới hạn.
 * - Bấm trong chính tab "gần đây" thì không xếp lại danh sách (để ô không nhảy dưới con trỏ).
 */

export type PickerTab =
  | { type: 'SEARCH' }
  | { type: 'RECENTLY_USED' }
  | { type: 'CUSTOM_PACK'; id: string }
  | { type: 'STICKER_PACK'; packID: string };

export type TabPriority = 'LAST_SELECTED_TAB' | 'CUSTOM_PACK' | 'SEARCH';

export const tabKey = (t: PickerTab) => (t.type === 'STICKER_PACK' ? `pack:${t.packID}` : t.type === 'CUSTOM_PACK' ? `custom:${t.id}` : t.type);

/**
 * Chọn tab lúc mở bảng: đi theo danh sách ưu tiên, lấy mục đầu tiên còn tồn tại.
 * (Bản gốc làm trong `useCometStickerPickerStickerTabs`, không có trong bundle; đây là bản suy luận từ tham số.)
 */
export function pickInitialTab(available: PickerTab[], last: PickerTab | null, priorities: TabPriority[]): PickerTab {
  for (const p of priorities) {
    if (p === 'LAST_SELECTED_TAB' && last && available.some((t) => tabKey(t) === tabKey(last))) return last;
    if (p === 'CUSTOM_PACK') {
      const custom = available.find((t) => t.type === 'CUSTOM_PACK');
      if (custom) return custom;
    }
    if (p === 'SEARCH' && available.some((t) => t.type === 'SEARCH')) return { type: 'SEARCH' };
  }
  return available[0] ?? { type: 'SEARCH' };
}

/** Nhớ tab ở cấp module, giống `var m = {type: "SEARCH"}` của bản gốc. */
let lastSelectedTab: PickerTab | null = null;
export const getLastSelectedTab = () => lastSelectedTab;
export const setLastSelectedTab = (t: PickerTab | null) => {
  lastSelectedTab = t;
};

/** MRU: đưa lên đầu, bỏ bản trùng theo id, cắt còn `max` phần tử. Không đổi mảng cũ. */
export function pushRecent<T extends { id: string }>(list: readonly T[], item: T, max: number): T[] {
  const next = [item];
  for (const x of list) if (x.id !== item.id) next.push(x);
  return next.slice(0, max);
}

/**
 * Bản gốc: `getScaledDimensions(height, width, target)`, co cạnh dài nhất về `target`.
 * Chú ý thứ tự tham số là (cao, rộng): gọi nhầm (rộng, cao) thì sticker dài bị xoay tỉ lệ.
 */
export function getScaledDimensions(height: number, width: number, target: number) {
  const longest = Math.max(height, width);
  if (longest === 0) return { height: 0, width: 0 };
  const k = target / longest;
  return { height: Math.round(height * k), width: Math.round(width * k) };
}

/**
 * Store "gần đây" có hai chính sách khi chọn trong chính tab gần đây:
 * - 'skip' (bản gốc): không ghi nhận gì → sticker hay dùng từ tab này dần bị đẩy ra khỏi danh sách.
 * - 'defer' (bản sửa): ghi nhận, nhưng chỉ áp dụng thứ tự mới khi bảng được mở lại.
 */
export function createRecentStore<T extends { id: string }>(max: number, policy: 'skip' | 'defer' = 'defer') {
  let committed: T[] = [];
  let pending: T[] | null = null;
  return {
    /** Danh sách đang hiển thị (không đổi trong lúc bảng đang mở và đang ở tab gần đây). */
    get list() {
      return committed;
    },
    select(item: T, fromTab: PickerTab['type']) {
      if (fromTab === 'RECENTLY_USED') {
        if (policy === 'skip') return;
        pending = pushRecent(pending ?? committed, item, max);
        return;
      }
      committed = pushRecent(pending ?? committed, item, max);
      pending = null;
    },
    /** Gọi khi bảng đóng (hoặc mở lại): áp các lựa chọn đã hoãn. */
    flush() {
      if (pending) committed = pending;
      pending = null;
    },
    reset(items: T[] = []) {
      committed = items.slice(0, max);
      pending = null;
    },
  };
}

/**
 * Phân trang khi cuộn chạm đáy: bỏ qua nếu đang tải, mỗi lần lấy `pageSize` (bản gốc: 10).
 */
export function createPager<T>(fetchPage: (cursor: number, count: number) => Promise<{ items: T[]; next: number | null }>, pageSize = 10) {
  let cursor: number | null = 0;
  let loading = false;
  return {
    get loading() {
      return loading;
    },
    get done() {
      return cursor == null;
    },
    async loadNext(): Promise<T[] | null> {
      if (loading || cursor == null) return null;
      loading = true;
      try {
        const page = await fetchPage(cursor, pageSize);
        cursor = page.next;
        return page.items;
      } finally {
        loading = false;
      }
    },
  };
}
