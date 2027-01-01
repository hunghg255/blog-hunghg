/**
 * Bong bóng chat đang được AI viết dần, và lúc tin thật tới thì nhận lại đúng bong bóng đó thay vì xoá rồi thêm.
 * Theo ý tưởng của Telegram Web K (lib/appManagers/utils/messages/streamedMessageDrafts.ts). Viết lại từ đầu, rút gọn.
 */
export interface StreamDraft {
  /** id của luồng, do bên gửi đặt, giống nhau qua mọi lần cập nhật */
  streamId: string;
  chatId: string;
  /** khoá để vẽ. Không đổi từ lúc hiện tới khi thành tin thật, nên component không bị gắn lại */
  key: string;
  text: string;
  updatedAt: number;
  expiresAt: number;
}

export interface FinalMessage {
  id: number;
  chatId: string;
  text: string;
  /** server có nói tin này thuộc luồng nào không. Thường là không, nên phải đoán bằng nội dung */
  streamId?: string;
}

export function commonPrefixLength(a: string, b: string) {
  const max = Math.min(a.length, b.length);
  let length = 0;
  while (length < max && a[length] === b[length]) length++;
  return length;
}

export class StreamDrafts {
  private drafts = new Map<string, StreamDraft>();
  /** luồng đã kết thúc hoặc bị người dùng dừng: cập nhật tới muộn phải bị bỏ */
  private closed = new Map<string, number>();
  private nextKey = 1;

  constructor(private ttlMs = 30_000) {}

  /** Một lần cập nhật từ server. Trả về undefined nếu luồng này đã đóng. */
  update(chatId: string, streamId: string, text: string, now: number): StreamDraft | undefined {
    this.expire(now);
    if (this.closed.has(streamId)) return undefined;
    const previous = this.drafts.get(streamId);
    const draft: StreamDraft = {
      streamId,
      chatId,
      key: previous?.key ?? `draft-${this.nextKey++}`,
      text,
      updatedAt: now,
      expiresAt: now + this.ttlMs,
    };
    this.drafts.set(streamId, draft);
    return draft;
  }

  /**
   * Tin thật tới: tìm bản nháp mà nó viết tiếp. Ưu tiên streamId, rồi tới bản có đoạn đầu trùng dài nhất.
   * Trùng bằng nhau thì lấy bản mới cập nhật hơn. Không trùng chữ nào thì coi là tin khác.
   */
  adopt(message: FinalMessage, now: number): StreamDraft | undefined {
    this.expire(now);
    let best: StreamDraft | undefined;
    let bestPrefix = 0;
    for (const draft of this.drafts.values()) {
      if (draft.chatId !== message.chatId) continue;
      if (message.streamId !== undefined && draft.streamId === message.streamId) {
        best = draft;
        break;
      }
      const prefix = commonPrefixLength(draft.text, message.text);
      if (prefix > bestPrefix || (prefix > 0 && prefix === bestPrefix && best && draft.updatedAt > best.updatedAt)) {
        best = draft;
        bestPrefix = prefix;
      }
    }
    if (best) this.close(best.streamId, now);
    return best;
  }

  /** Người dùng bấm Dừng. Cập nhật đang bay trên mạng không được làm bong bóng sống lại. */
  stop(streamId: string, now: number) {
    const draft = this.drafts.get(streamId);
    this.close(streamId, now);
    return draft;
  }

  list(chatId: string, now: number) {
    this.expire(now);
    return [...this.drafts.values()].filter((draft) => draft.chatId === chatId);
  }

  private close(streamId: string, now: number) {
    this.drafts.delete(streamId);
    this.closed.set(streamId, now + this.ttlMs);
  }

  /** Bot chết giữa chừng thì nháp tự biến mất, và sổ "đã đóng" cũng không phình mãi. */
  private expire(now: number) {
    for (const [id, draft] of this.drafts) if (draft.expiresAt <= now) this.drafts.delete(id);
    for (const [id, expiresAt] of this.closed) if (expiresAt <= now) this.closed.delete(id);
  }
}
