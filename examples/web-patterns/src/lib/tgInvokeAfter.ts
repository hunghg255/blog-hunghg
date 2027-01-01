/**
 * Gửi cả chuỗi lệnh không chờ nhau mà server vẫn chạy đúng thứ tự: mỗi lệnh kèm id của lệnh đứng trước.
 * Theo ý tưởng SequenceDispatcher của TDLib và MessagePacker của Telegram Web A. Viết lại từ đầu.
 */
export interface Envelope<T> {
  id: number;
  /** server chỉ chạy lệnh này sau khi lệnh `after` đã thành công */
  after?: number;
  payload: T;
}

/** Lệnh đứng trước hỏng, nên server không chạy lệnh này. Không phải lỗi của chính nó. */
export class WaitFailedError extends Error {}

interface Task<T, R> {
  payload: T;
  state: 'queued' | 'sent' | 'done';
  id?: number;
  generation: number;
  resolve: (value: R) => void;
  reject: (error: unknown) => void;
}

export class SequenceSender<T, R> {
  private tasks: Task<T, R>[] = [];
  private nextId = 1;
  /** tăng lên mỗi khi chuỗi đứt: câu trả lời hỏng của chuỗi cũ không được làm đứt chuỗi mới */
  private generation = 1;
  private lastSent?: Task<T, R>;
  private transport: (envelope: Envelope<T>) => Promise<R>;
  private maxInFlight: number;

  constructor(transport: (envelope: Envelope<T>) => Promise<R>, maxInFlight = 10) {
    this.transport = transport;
    this.maxInFlight = maxInFlight;
  }

  send(payload: T) {
    return new Promise<R>((resolve, reject) => {
      this.tasks.push({ payload, state: 'queued', generation: 0, resolve, reject });
      this.pump();
    });
  }

  private pump() {
    while (this.tasks[0]?.state === 'done') this.tasks.shift();
    // chuỗi cũ chưa trả lời hết thì chưa gửi gì: gửi lúc này là lệnh mới chen lên trước lệnh phải gửi lại
    if (this.tasks.some((task) => task.state === 'sent' && task.generation < this.generation)) return;
    let inFlight = this.tasks.filter((task) => task.state === 'sent').length;
    for (const task of this.tasks) {
      if (inFlight >= this.maxInFlight) return;
      if (task.state !== 'queued') continue;
      inFlight++;
      this.dispatch(task);
    }
  }

  private dispatch(task: Task<T, R>) {
    // lệnh trước đã xong thì không cần dựa vào nữa, server có thể đã quên id của nó
    const after = this.lastSent?.state === 'sent' ? this.lastSent.id : undefined;
    task.id = this.nextId++; // gửi lại là một id mới
    task.state = 'sent';
    task.generation = this.generation;
    this.lastSent = task;
    this.transport({ id: task.id, after, payload: task.payload }).then(
      (value) => this.finish(task, () => task.resolve(value)),
      (error) => (error instanceof WaitFailedError ? this.retry(task) : this.finish(task, () => task.reject(error))),
    );
  }

  private finish(task: Task<T, R>, settle: () => void) {
    task.state = 'done';
    settle();
    this.pump();
  }

  private retry(task: Task<T, R>) {
    task.state = 'queued';
    if (task.generation === this.generation) {
      // lệnh đầu tiên của đợt này báo hỏng: bắt đầu chuỗi mới, không nối vào chuỗi đã đứt
      this.generation++;
      this.lastSent = undefined;
    }
    this.pump();
  }
}
