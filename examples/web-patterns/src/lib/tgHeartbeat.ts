/**
 * Nhịp tim co giãn theo độ trễ của chính kết nối, và ưu tiên đi nhờ gói khác.
 * Theo ý tưởng SessionConnection của TDLib (td/mtproto/SessionConnection). Viết lại từ đầu. Đơn vị: giây.
 */
export interface HeartbeatOptions {
  /** gửi riêng một ping */
  sendPing(): void;
  /** kết nối coi như đã chết */
  onDead(): void;
  rtt: number;
  online?: boolean;
  /** 0..1, để nghìn máy không ping cùng lúc khi chạy nền */
  random?: () => number;
}

export class Heartbeat {
  private lastPing = -Infinity;
  private lastPong: number;
  private jitter: number;
  rtt: number;
  online: boolean;
  dead = false;

  constructor(
    private options: HeartbeatOptions,
    now: number,
  ) {
    this.rtt = options.rtt;
    this.online = options.online ?? true;
    this.jitter = (options.random ?? Math.random)() * 5;
    this.lastPong = now;
  }

  /** Một lượt đi về "rộng rãi": mạng nhanh vẫn được ít nhất 2 giây. */
  private get budget() {
    return Math.max(2, this.rtt * 1.5 + 1);
  }
  /** sớm hơn mốc này thì chưa cần ping */
  get mayPingAfter() {
    return this.online ? this.budget * 0.5 : 30 + this.jitter;
  }
  /** tới mốc này mà chưa có gói nào để đi nhờ thì gửi riêng */
  get mustPingAfter() {
    return this.online ? this.budget : 60 + this.jitter;
  }
  /** lâu hơn mốc này không có pong thì coi như đứt */
  get deadAfter() {
    return this.online ? this.budget * 2.5 : 135 + this.jitter;
  }

  /** Gọi khi sắp gửi một gói bất kỳ. Trả true nếu nên gắn kèm ping vào gói đó. */
  piggyback(now: number) {
    if (this.dead || now - this.lastPing < this.mayPingAfter) return false;
    this.lastPing = now;
    return true;
  }

  pong(now: number) {
    this.lastPong = now;
    this.rtt = now - this.lastPing;
  }

  /** Từ nền ra trước: cho kết nối cũ đúng một lượt đi về để chứng minh nó còn sống. */
  setOnline(online: boolean, now: number) {
    if (online && !this.online) {
      this.online = true;
      this.lastPong = now - this.deadAfter + this.budget;
      this.lastPing = -Infinity;
    }
    this.online = online;
    this.tick(now);
  }

  /** Làm việc tới hạn rồi trả về mốc cần gọi lại: một hẹn giờ là đủ. */
  tick(now: number) {
    if (this.dead) return Infinity;
    if (now >= this.lastPong + this.deadAfter) {
      this.dead = true;
      this.options.onDead();
      return Infinity;
    }
    if (now >= this.lastPing + this.mustPingAfter) {
      this.lastPing = now;
      this.options.sendPing();
    }
    return Math.min(this.lastPong + this.deadAfter, this.lastPing + this.mustPingAfter);
  }
}
