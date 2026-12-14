/**
 * Giữ lại cập nhật realtime của một cuộc trò chuyện (thread) mà client chưa biết, tới khi thread đó được tải về
 * và có id phía client, rồi mới đưa cập nhật vào store.
 *
 * - `handle(update)`: thread đã có id client thì đưa đi ngay. Chưa có thì xếp hàng và nhờ tải thread
 *   (`fetchThread`, mỗi thread chỉ nhờ một lần cho tới khi có kết quả).
 * - `resolve(serverId, clientId)`: thread đã về. Bản sửa đưa đi ngay mọi cập nhật đang chờ của thread đó, theo
 *   đúng thứ tự đến; cập nhật mới của thread đó đến trong lúc còn hàng chờ cũng xếp sau hàng chờ.
 * - `fail(serverId)`: tải thread lỗi. Bản sửa bỏ hàng chờ của thread đó và báo `onDrop`.
 *
 * Bản gốc (`legacy: true`): khi thread về, cập nhật chỉ được đẩy vào một hàng chờ chung, và mỗi lần store báo
 * "cập nhật xong" (`modelUpdateCompleted`) mới lấy ra một cái. Một cập nhật mới của chính thread đó, đến sau khi
 * thread đã có id, được đưa đi ngay, nên có thể đi trước cập nhật cũ còn nằm trong hàng chờ.
 *
 * Ý tưởng từ MercuryDelayedDispatcher của Facebook. Đây là bản viết lại.
 */

export interface ThreadUpdate {
  threadId: string;
  seq: number;
  fromClient?: boolean;
  text?: string;
}

export interface DelayedDispatchOptions {
  fetchThread: (serverId: string) => void;
  /** Cập nhật do chính client gửi đi vào `dispatch`, còn lại vào `preprocess` (giống bản gốc tách hai đường). */
  dispatch: (u: ThreadUpdate, clientId: string) => void;
  preprocess?: (u: ThreadUpdate, clientId: string) => void;
  onDrop?: (u: ThreadUpdate, reason: string) => void;
  legacy?: boolean;
}

export class DelayedDispatcher {
  private readonly ids = new Map<string, string>();
  private readonly waiting = new Map<string, ThreadUpdate[]>();
  private readonly fetching = new Set<string>();
  /** Hàng chờ chung của bản gốc: cập nhật của thread đã về, chờ một lần "cập nhật xong". */
  private readonly ready: ThreadUpdate[] = [];
  fetchCount = 0;
  private readonly o: DelayedDispatchOptions;

  constructor(o: DelayedDispatchOptions) {
    this.o = o;
  }

  clientIdOf(serverId: string): string | undefined {
    return this.ids.get(serverId);
  }

  pendingCount(): number {
    let n = this.ready.length;
    for (const list of this.waiting.values()) n += list.length;
    return n;
  }

  private send(u: ThreadUpdate, clientId: string): void {
    if (u.fromClient || !this.o.preprocess) this.o.dispatch(u, clientId);
    else this.o.preprocess(u, clientId);
  }

  private requestFetch(serverId: string): void {
    if (!this.o.legacy && this.fetching.has(serverId)) return;
    this.fetching.add(serverId);
    this.fetchCount++;
    this.o.fetchThread(serverId);
  }

  handle(u: ThreadUpdate): void {
    const clientId = this.ids.get(u.threadId);
    const queued = this.waiting.get(u.threadId);
    if (clientId && (this.o.legacy || !queued?.length)) {
      this.send(u, clientId);
      return;
    }
    const list = queued ?? [];
    list.push(u);
    this.waiting.set(u.threadId, list);
    if (!clientId) this.requestFetch(u.threadId);
  }

  resolve(serverId: string, clientId: string): void {
    this.ids.set(serverId, clientId);
    this.fetching.delete(serverId);
    const list = this.waiting.get(serverId) ?? [];
    this.waiting.delete(serverId);
    if (this.o.legacy) {
      this.ready.push(...list);
      return;
    }
    for (const u of list) this.send(u, clientId);
  }

  fail(serverId: string): void {
    this.fetching.delete(serverId);
    if (this.o.legacy) return; // bản gốc không có nhánh lỗi: hàng chờ nằm đó
    const list = this.waiting.get(serverId) ?? [];
    this.waiting.delete(serverId);
    for (const u of list) this.o.onDrop?.(u, 'fetch-failed');
  }

  /** Store báo vừa xử lý xong một cập nhật. Bản gốc lấy ra đúng một cập nhật đã sẵn sàng. */
  modelUpdateCompleted(): void {
    if (!this.o.legacy) return;
    const u = this.ready.shift();
    if (!u) return;
    const clientId = this.ids.get(u.threadId);
    if (clientId) this.send(u, clientId);
  }
}
