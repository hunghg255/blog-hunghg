/**
 * Việc xong lộn xộn, nhưng mốc "đã xử lý tới đây" chỉ tiến khi mọi việc đứng trước đều xong.
 * Theo ý tưởng ChangesProcessor và PtsManager của TDLib. Viết lại từ đầu.
 */
export class PrefixCommit<T> {
  private items: { mark: T; done: boolean }[] = [];
  /** token của items[0] */
  private offset = 0;
  /** số phần tử đầu hàng đã xong nhưng chưa dọn */
  private ready = 0;
  committed: T;

  constructor(initial: T) {
    this.committed = initial;
  }

  get waiting() {
    return this.items.length - this.ready;
  }

  /** Ghi nhận một việc bắt đầu, theo đúng thứ tự nhận. */
  add(mark: T) {
    this.items.push({ mark, done: false });
    return this.offset + this.items.length - 1;
  }

  /** Trả về true khi mốc vừa tiến, tức là lúc nên lưu lại. */
  finish(token: number) {
    const item = this.items[token - this.offset];
    if (!item || item.done) return false;
    item.done = true;
    const before = this.ready;
    while (this.ready < this.items.length && this.items[this.ready].done) this.committed = this.items[this.ready++].mark;
    const moved = this.ready !== before;
    // dọn khi phần đã xong chiếm quá nửa: chi phí chia đều ra, mỗi lần gọi vẫn là O(1)
    if (this.ready > 5 && this.ready * 2 > this.items.length) {
      this.items.splice(0, this.ready);
      this.offset += this.ready;
      this.ready = 0;
    }
    return moved;
  }
}
