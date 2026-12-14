/**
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
