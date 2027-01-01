/**
 * Đồng hồ server suy từ mọi gói tin nhận được, không cần gói hỏi giờ riêng. Theo ý tưởng của TDLib
 * (td/mtproto/AuthData.cpp, update_server_time_difference và next_message_id). Viết lại từ đầu.
 */
export interface ClockStore {
  load(): number | undefined;
  save(offset: number): void;
}

export class ServerClock {
  private offset: number;
  private confirmed = false;
  private lastId = 0n;
  private now: () => number;
  private store?: ClockStore;

  /**
   * `now` phải là đồng hồ chỉ tiến, không phải Date.now: người dùng chỉnh giờ máy là hỏng.
   * Có `store` thì dùng `performance.timeOrigin + performance.now()`, để độ lệch đã lưu còn nghĩa ở lần mở sau.
   */
  constructor(now: () => number, initialOffset: number, store?: ClockStore) {
    this.now = now;
    this.store = store;
    this.offset = store?.load() ?? initialOffset;
  }

  /**
   * Gói tin mang giờ server lúc gửi. Trễ đường truyền chỉ làm hiệu số NHỎ đi, không bao giờ lớn lên,
   * nên hiệu số lớn nhất từng thấy là hiệu số ít trễ nhất.
   */
  onPacket(serverSentAt: number, receivedAt = this.now()) {
    const candidate = serverSentAt - receivedAt;
    if (this.confirmed && candidate <= this.offset) return false;
    this.confirmed = true;
    this.offset = candidate;
    this.store?.save(candidate);
    return true;
  }

  /** Server báo thẳng "giờ của bạn sai": lúc này phải cho phép đi lùi. */
  reset(serverSentAt: number, receivedAt = this.now()) {
    this.confirmed = true;
    this.offset = serverSentAt - receivedAt;
    this.store?.save(this.offset);
  }

  get isReliable() {
    return this.confirmed;
  }

  serverNow() {
    return this.now() + this.offset;
  }

  /** ID luôn tăng, 32 bit cao là giây theo giờ server, 32 bit thấp là phần lẻ của giây. */
  nextId() {
    const ms = this.serverNow();
    let id = (BigInt(Math.floor(ms)) << 32n) / 1000n;
    id &= ~3n; // chừa hai bit cuối để đánh dấu chiều gửi
    if (id <= this.lastId) id = this.lastId + 4n;
    this.lastId = id;
    return id;
  }
}

export const idToTime = (id: bigint) => Number((id * 1000n) >> 32n);
