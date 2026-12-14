/**
 * Tìm trong một cuộc trò chuyện: bước qua từng kết quả (tải thêm khi bước quá phần đã có), mở một
 * cửa sổ ngữ cảnh quanh tin khớp, và tô đậm từ khoá bằng offset.
 *
 * - `stepResult(state, delta)`: kẹp chỉ số vào [0, tổng − 1]. Chỉ số mới nằm ngoài phần kết quả đã
 *   tải thì cần tải thêm; còn trong thì chỉ cần lấy ngữ cảnh cho tin đó.
 * - `ContextWindow`: xin N + 1 tin mỗi phía. Server trả ít hơn số đã xin thì phía đó đã hết; trả đủ thì
 *   bỏ tin thừa (tin xa nhất) trước khi hiện, để biết "còn nữa" mà không cần một request riêng. Mỗi lần
 *   "xem thêm" xin số hiện có cộng thêm một bước, và chỉ thay mảng khi mảng mới không ngắn hơn.
 * - `highlightRanges(body, result)`: kết quả tìm kiếm trả một đoạn trích (`snippet`) cùng offset của
 *   từ khoá trong đoạn trích; vị trí trong tin là `body.indexOf(snippet) + offset`.
 * - Truy vấn một ký tự không gửi đi.
 *
 * Ý tưởng từ MessengerThreadSearchStore và MercurySearchContextResults của Facebook. Đây là bản viết
 * lại; phần gọi server được thay bằng hàm truyền vào.
 */

export interface SearchResult {
  message_id: string;
  /** Đoạn trích chứa từ khoá. */
  snippet: string;
  /** offset trong đoạn trích → từ khoá. */
  matched_keywords: Record<string, string>;
}

export interface SearchState {
  query: string | null;
  results: SearchResult[];
  totalCount: number;
  selectedIndex: number;
}

export const emptySearch = (): SearchState => ({ query: null, results: [], totalCount: 0, selectedIndex: 0 });

export const shouldSearch = (query: string) => query.length > 1;

export type StepNeed = 'none' | 'more' | 'context';

export function stepResult(s: SearchState, delta: number): { state: SearchState; need: StepNeed } {
  const next = Math.max(Math.min(s.totalCount - 1, s.selectedIndex + delta), 0);
  if (next === s.selectedIndex) return { state: s, need: 'none' };
  return { state: { ...s, selectedIndex: next }, need: next >= s.results.length ? 'more' : 'context' };
}

/** Ghép trang kết quả mới vào (server trả cả danh sách đến thời điểm đó). */
export function receiveResults(s: SearchState, query: string, results: SearchResult[], total: number, selectedIndex = s.selectedIndex): SearchState {
  return { query, results, totalCount: total, selectedIndex };
}

/** Tin làm tâm cửa sổ ngữ cảnh: chỉ số vượt phần đã tải thì lấy kết quả cuối. */
export function anchorId(s: SearchState, mid: string | null = null) {
  if (mid) return mid;
  const i = s.selectedIndex >= s.results.length ? s.results.length - 1 : s.selectedIndex;
  return s.results[i]?.message_id;
}

export interface HighlightRange {
  offset: number;
  length: number;
}

export function highlightRanges(body: string, r: SearchResult): HighlightRange[] {
  const base = body.indexOf(r.snippet);
  // Bản gốc không kiểm tra -1: đoạn trích không có trong tin thì các khoảng bị lệch về đầu tin.
  if (base < 0) return [];
  return Object.keys(r.matched_keywords).map((k) => ({ offset: base + Number(k), length: r.matched_keywords[k].length }));
}

export type Direction = 'up' | 'down';

export interface ContextFetch {
  messageId: string;
  limit: number;
  direction?: Direction;
}

export interface ContextResponse {
  up_message_ids?: string[];
  down_message_ids?: string[];
}

export interface ContextView {
  messageId: string;
  up: string[];
  down: string[];
  upExhausted: boolean;
  downExhausted: boolean;
}

class Side {
  ids: string[] = [];
  exhausted = false;

  /** Thay mảng (không bao giờ thay bằng mảng ngắn hơn) và đánh dấu hết nếu server trả thiếu. */
  accept(incoming: string[], requested: number) {
    if (this.ids.length !== 0 && incoming.length < this.ids.length) return;
    const ended = incoming.length < requested;
    if (incoming.length) this.ids = incoming.slice();
    if (ended) this.exhausted = true;
  }
}

export class ContextWindow {
  readonly messageId: string;
  readonly size: number;
  readonly step: number;
  private up = new Side();
  private down = new Side();
  private loaded = false;

  constructor(options: { messageId: string; size?: number; step?: number }) {
    this.messageId = options.messageId;
    this.size = options.size ?? 5;
    this.step = options.step ?? 10;
  }

  /** Lần đầu: xin size + 1 mỗi phía. */
  firstRequest(): ContextFetch {
    return { messageId: this.messageId, limit: this.size + 1 };
  }

  moreRequest(direction: Direction): ContextFetch {
    const side = direction === 'up' ? this.up : this.down;
    return { messageId: this.messageId, limit: side.ids.length + this.step, direction };
  }

  canLoadMore(direction: Direction) {
    return !(direction === 'up' ? this.up : this.down).exhausted;
  }

  receive(res: ContextResponse, req: ContextFetch) {
    const requested = this.loaded ? req.limit : this.size + 1;
    if (res.up_message_ids && (!req.direction || req.direction === 'up')) this.up.accept(res.up_message_ids, requested);
    if (res.down_message_ids && (!req.direction || req.direction === 'down')) this.down.accept(res.down_message_ids, requested);
    this.loaded = true;
  }

  /**
   * Phía chưa hết thì bỏ tin xa nhất (tin "lính canh" xin thêm để biết còn nữa). Mảng phía trên xếp
   * từ xa tới gần nên bỏ đầu, phía dưới xếp từ gần tới xa nên bỏ cuối.
   */
  view(): ContextView {
    const up = this.up.ids.slice();
    const down = this.down.ids.slice();
    if (!this.up.exhausted) up.shift();
    if (!this.down.exhausted) down.pop();
    return { messageId: this.messageId, up, down, upExhausted: this.up.exhausted, downExhausted: this.down.exhausted };
  }
}
