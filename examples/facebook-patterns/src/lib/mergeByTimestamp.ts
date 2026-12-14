/**
 * Trộn hai danh sách đã sắp theo một mốc thời gian (ví dụ: giây trong video mà bình luận được viết) thành một
 * danh sách, bỏ phần tử trùng id. Dùng khi hai trang bình luận được tải ở hai vị trí khác nhau của video và
 * vùng chồng lên nhau.
 *
 * - `mergeByTime(a, b, o)`: hai con trỏ, mỗi bước lấy phần tử có mốc nhỏ hơn. Bằng nhau thì lấy của `a` trước.
 *   Trùng id thì giữ lần gặp đầu. Thiếu id thì bỏ qua và đếm.
 * - Phần tử không có mốc thời gian: bản sửa giữ lại và đưa xuống cuối (`noTime: 'end'`) hoặc bỏ hẳn
 *   (`noTime: 'drop'`), nhưng làm giống nhau ở mọi vị trí. Bản gốc (`legacy: true`) bỏ chúng khi cả hai danh sách
 *   còn phần tử, rồi lại giữ khi chúng nằm ở đuôi.
 * - `outOfOrder` đếm số chỗ đầu vào không tăng dần, vì thuật toán chỉ đúng khi hai đầu vào đã sắp.
 *
 * Ý tưởng từ mergeCommentEdgesSortedByTimestampInVideo của Facebook. Đây là bản viết lại.
 */

export interface MergeOptions<T> {
  getTime: (item: T) => number | null | undefined;
  getId: (item: T) => string | null | undefined;
  /** Phần tử không có mốc: 'end' giữ và đưa xuống cuối, 'drop' bỏ. Mặc định 'end'. */
  noTime?: 'end' | 'drop';
  legacy?: boolean;
}

export interface MergeResult<T> {
  items: T[];
  /** Phần tử không có mốc đã bị bỏ. */
  droppedNoTime: T[];
  /** Số phần tử bị bỏ vì trùng id. */
  duplicates: number;
  /** Số phần tử bị bỏ vì thiếu id. */
  missingId: number;
  /** Số chỗ trong đầu vào mà mốc nhỏ hơn mốc trước nó. */
  outOfOrder: number;
}

function timeOf<T>(item: T, getTime: MergeOptions<T>['getTime']): number | null {
  const t = getTime(item);
  return typeof t === 'number' && Number.isFinite(t) ? t : null;
}

export function countOutOfOrder<T>(list: readonly T[], getTime: MergeOptions<T>['getTime']): number {
  let last = -Infinity;
  let n = 0;
  for (const item of list) {
    const t = timeOf(item, getTime);
    if (t == null) continue;
    if (t < last) n++;
    else last = t;
  }
  return n;
}

export function mergeByTime<T>(a: readonly T[], b: readonly T[], o: MergeOptions<T>): MergeResult<T> {
  const seen = new Set<string>();
  const items: T[] = [];
  const tail: T[] = [];
  const droppedNoTime: T[] = [];
  let duplicates = 0;
  let missingId = 0;

  const add = (item: T, into: T[] = items) => {
    const id = o.getId(item);
    if (id == null) {
      missingId++;
      return;
    }
    if (seen.has(id)) {
      duplicates++;
      return;
    }
    seen.add(id);
    into.push(item);
  };
  const noTime = (item: T) => {
    if (o.noTime === 'drop') droppedNoTime.push(item);
    else add(item, tail);
  };

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ta = timeOf(a[i], o.getTime);
    const tb = timeOf(b[j], o.getTime);
    if (ta == null) {
      if (o.legacy) droppedNoTime.push(a[i]);
      else noTime(a[i]);
      i++;
      continue;
    }
    if (tb == null) {
      if (o.legacy) droppedNoTime.push(b[j]);
      else noTime(b[j]);
      j++;
      continue;
    }
    if (ta < tb) add(a[i++]);
    else if (ta > tb) add(b[j++]);
    else {
      add(a[i++]);
      add(b[j++]);
    }
  }
  // Phần đuôi: bản gốc thêm thẳng, kể cả phần tử không có mốc.
  for (; i < a.length; i++) {
    if (o.legacy || timeOf(a[i], o.getTime) != null) add(a[i]);
    else noTime(a[i]);
  }
  for (; j < b.length; j++) {
    if (o.legacy || timeOf(b[j], o.getTime) != null) add(b[j]);
    else noTime(b[j]);
  }

  return {
    items: items.concat(tail),
    droppedNoTime,
    duplicates,
    missingId,
    outOfOrder: countOutOfOrder(a, o.getTime) + countOutOfOrder(b, o.getTime),
  };
}
