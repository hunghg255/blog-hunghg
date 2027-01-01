/**
 * Xếp hạng "hay dùng gần đây" mà điểm cũ tự phai, không phải quét lại cả bảng. Theo ý tưởng TopDialogManager
 * của TDLib (td/telegram/TopDialogManager.cpp). Viết lại từ đầu.
 */
export interface RatingState {
  /** mốc mà mọi điểm đang được tính so với nó */
  epoch: number;
  scores: [id: string, score: number][];
}

export class DecayRating {
  private scores = new Map<string, number>();
  private epoch: number;
  private tau: number;

  /** `tau` là thời gian để một điểm phai còn 1/e ≈ 37%. Nửa đời = tau × ln 2. */
  constructor(tau: number, now: number, state?: RatingState) {
    this.tau = tau;
    this.epoch = state?.epoch ?? now;
    if (state) this.scores = new Map(state.scores);
  }

  /** Thay vì làm điểm cũ nhỏ đi, cho điểm mới to lên. Tỉ lệ giữa hai người vẫn y như nhau. */
  use(id: string, at: number) {
    const gain = Math.exp((at - this.epoch) / this.tau);
    this.scores.set(id, (this.scores.get(id) ?? 0) + gain);
    if (gain > 1e100) this.normalize(at);
  }

  /** Đưa điểm về số dễ đọc và kéo mốc về hiện tại. Thứ tự không đổi, nên lúc nào rảnh làm cũng được. */
  normalize(now: number) {
    const scale = Math.exp((now - this.epoch) / this.tau);
    for (const [id, score] of this.scores) {
      const next = score / scale;
      if (next < 1e-6) this.scores.delete(id); // quá cũ, quên hẳn
      else this.scores.set(id, next);
    }
    this.epoch = now;
  }

  /** Điểm theo thời điểm `now`, để hiện cho người xem. Xếp hạng thì không cần chia. */
  top(count: number, now = this.epoch) {
    const scale = Math.exp((now - this.epoch) / this.tau);
    return [...this.scores]
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([id, score]) => ({ id, score: score / scale }));
  }

  save(): RatingState {
    return { epoch: this.epoch, scores: [...this.scores] };
  }
}
