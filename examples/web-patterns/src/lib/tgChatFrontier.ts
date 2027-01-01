/**
 * Danh sách tải từng trang mà có phần tử nhảy lung tung: chỉ hiện tới "mốc chắc chắn", phần sau mốc biết nhưng giấu.
 * Theo ý tưởng last_server_dialog_date của TDLib (td/telegram/MessagesManager.cpp). Viết lại từ đầu.
 */
export interface Chat {
  id: number;
  /** thời điểm tin mới nhất */
  date: number;
  title: string;
}

/** Thứ tự toàn phần: trùng thời điểm thì xét id. Thiếu vế sau là hai chat trùng giờ có thể bị bỏ sót ở ranh giới trang. */
export const isBefore = (a: Pick<Chat, 'id' | 'date'>, b: Pick<Chat, 'id' | 'date'>) => a.date > b.date || (a.date === b.date && a.id > b.id);

const START = { date: Infinity, id: Infinity };
const END = { date: -Infinity, id: -Infinity };

export class ChatList {
  private known = new Map<number, Chat>();
  /** mọi chat đứng trước hoặc đúng mốc này đều đã biết */
  private frontier: Pick<Chat, 'id' | 'date'> = START;

  /** Một trang từ server, xin từ đúng `cursor`. Chỉ trang server mới dời được mốc. */
  addPage(page: readonly Chat[], isLast: boolean) {
    for (const chat of page) this.remember(chat);
    const last = page.at(-1);
    if (isLast) this.frontier = END;
    else if (last && isBefore(this.frontier, last)) this.frontier = { date: last.date, id: last.id };
  }

  /** Cập nhật realtime: biết thêm một chat, nhưng không biết gì về những chat nằm giữa. Mốc đứng yên. */
  addUpdate(chat: Chat) {
    this.remember(chat);
  }

  get cursor() {
    return this.frontier;
  }

  get isComplete() {
    return this.frontier === END;
  }

  visible() {
    return this.sorted().filter((chat) => !isBefore(this.frontier, chat));
  }

  /** Đã biết mà chưa được phép hiện. */
  held() {
    return this.sorted().filter((chat) => isBefore(this.frontier, chat));
  }

  private remember(chat: Chat) {
    const old = this.known.get(chat.id);
    if (!old || old.date <= chat.date) this.known.set(chat.id, chat); // trang tới muộn không được đè tin mới hơn
  }

  private sorted() {
    return [...this.known.values()].sort((a, b) => (isBefore(a, b) ? -1 : 1));
  }
}
