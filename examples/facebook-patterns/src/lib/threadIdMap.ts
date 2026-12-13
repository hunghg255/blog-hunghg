/**
 * Id cuộc trò chuyện có kiểu ("user:123", "thread:456", "root:<id tạm>") và bảng hai chiều giữa id
 * phía client với id phía server.
 *
 * - `parseId("thread:456")` → `{ type: "thread", value: "456" }`. Id hợp lệ có dạng
 *   `kiểu:giá trị`, kiểu dài 3 tới 12 ký tự chữ/số/gạch dưới.
 * - Cuộc trò chuyện hai người không cần id server: `user:<id người kia>` là đủ. Nhóm mới tạo ở client
 *   mang id tạm `root:...` cho tới khi server trả id thật.
 * - `pairKey(a, b)` dựng khoá chung cho cặp hai người: số nhỏ hơn + "u" + số lớn hơn, so sánh số
 *   dạng chuỗi theo độ dài rồi theo từng chữ số, không cần BigInt.
 * - `ThreadIdMap` dùng id server thô (fbid) làm khoá một chiều, id client có kiểu làm khoá chiều kia.
 *   `link(serverId, clientId)` chỉ ghi nếu server id chưa có client id (lần đầu thắng),
 *   `forceLink` ghi đè cả hai chiều. Hỏi trước khi có câu trả lời thì xếp hàng (`whenServerId`),
 *   có id là gọi hết hàng chờ. Id `root:` chưa có server id thì không đi hỏi server, vì server chưa
 *   biết nó; chỉ chờ phản hồi của lần gửi tin.
 * - `canLinkExternally`: chỉ dựng được đường dẫn ra ngoài khi là `user:` hoặc đã có server id.
 * - `normalizeIncoming(payload, map)`: ở cửa vào, đổi mọi id server trong gói tin thành id client,
 *   và khi gặp phản hồi gửi tin có `client_thread_id` thì nối hai id lại. Phần còn lại của ứng dụng
 *   chỉ thấy id client.
 *
 * Ý tưởng từ MercuryIDs, MercuryThreadIDMap và MercuryServerPayloadPreprocessor của Facebook. Đây là
 * bản viết lại, gói tin được rút gọn còn vài trường.
 */

export interface ParsedId {
  type: string;
  value: string;
}

const ID_RE = /^\w{3,12}:.+/;

export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id !== '' && ID_RE.test(id);
}

export function parseId(id: string): ParsedId {
  if (!isValidId(id)) throw new Error('bad_id_format ' + String(id));
  const i = id.indexOf(':');
  return { type: id.slice(0, i), value: id.slice(i + 1) };
}

export const threadIdFromUser = (userId: string) => 'user:' + userId;
export const threadIdFromFbid = (fbid: string) => 'thread:' + fbid;

/** So sánh hai số nguyên không âm viết dạng chuỗi (không có số 0 đứng đầu). */
export function compareNumericStrings(a: string, b: string): number {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

/** Khoá cho cuộc trò chuyện hai người, không phụ thuộc ai là người xem. Nhóm: "g" + id. */
export function pairKey(threadId: string, viewerId: string): string {
  const { type, value } = parseId(threadId);
  if (type !== 'user') return 'g' + value;
  const [lo, hi] = compareNumericStrings(value, viewerId) <= 0 ? [value, viewerId] : [viewerId, value];
  return lo + 'u' + hi;
}

type Callback = (value: string) => void;

class KeyedWaiters {
  private values = new Map<string, string>();
  private waiting = new Map<string, Callback[]>();

  get(key: string) {
    return this.values.get(key);
  }

  set(key: string, value: string) {
    this.values.set(key, value);
    const queue = this.waiting.get(key);
    if (queue) {
      this.waiting.delete(key);
      for (const cb of queue) cb(value);
    }
  }

  /** Có thì gọi ngay, chưa có thì xếp hàng. Trả true nếu phải chờ. */
  executeOrEnqueue(key: string, cb: Callback): boolean {
    const v = this.values.get(key);
    if (v !== undefined) {
      cb(v);
      return false;
    }
    const q = this.waiting.get(key) ?? [];
    q.push(cb);
    this.waiting.set(key, q);
    return true;
  }

  pendingCount() {
    let n = 0;
    for (const q of this.waiting.values()) n += q.length;
    return n;
  }

  reset() {
    this.values.clear();
    this.waiting.clear();
  }
}

export interface ThreadIdMapOptions {
  /** Hỏi server thông tin cuộc trò chuyện còn thiếu id server. */
  fetchThread?: (clientId: string) => void;
}

export class ThreadIdMap {
  private serverToClient = new KeyedWaiters();
  private clientToServer = new KeyedWaiters();
  private fetchThread?: (clientId: string) => void;

  constructor(options: ThreadIdMapOptions = {}) {
    this.fetchThread = options.fetchThread;
  }

  /** Lần đầu thắng: server id đã có client id thì bỏ qua. */
  link(serverId: string, clientId: string) {
    if (this.serverToClient.get(serverId)) return false;
    this.forceLink(serverId, clientId);
    return true;
  }

  forceLink(serverId: string, clientId: string) {
    this.serverToClient.set(serverId, clientId);
    this.clientToServer.set(clientId, serverId);
  }

  clientIdNow(serverId: string) {
    return this.serverToClient.get(serverId);
  }

  serverIdNow(clientId: string) {
    return this.clientToServer.get(clientId);
  }

  /** Id client nếu đã biết, không thì giữ nguyên id đưa vào. */
  toClient(serverId: string) {
    return this.clientIdNow(serverId) ?? serverId;
  }

  whenServerId(clientId: string, cb: Callback) {
    const waiting = this.clientToServer.executeOrEnqueue(clientId, cb);
    if (waiting && parseId(clientId).type !== 'root') this.fetchThread?.(clientId);
  }

  canLinkExternally(clientId: string) {
    return parseId(clientId).type === 'user' || !!this.serverIdNow(clientId);
  }

  pendingCount() {
    return this.serverToClient.pendingCount() + this.clientToServer.pendingCount();
  }

  reset() {
    this.serverToClient.reset();
    this.clientToServer.reset();
  }
}

export interface IncomingAction {
  action_type: string;
  other_user_fbid?: string;
  thread_fbid?: string;
  client_thread_id?: string;
  /** Được điền sau khi chuẩn hoá. */
  thread_id?: string;
}

export interface IncomingPayload {
  actions?: IncomingAction[];
  /** id server của các cuộc trò chuyện được ghim. */
  pinned_thread_ids?: string[];
  /** id cuộc trò chuyện → thời điểm đã giao. Đầu vào: id người kia hoặc id server. */
  delivery_receipts?: { other_user_fbid?: string; thread_fbid?: string; time: number }[];
}

export interface NormalizedPayload {
  actions: (IncomingAction & { thread_id: string })[];
  pinned_thread_ids: string[];
  delivery_receipts: Record<string, number>;
  /** Các cặp server → client vừa được nối nhờ phản hồi gửi tin. */
  linked: Record<string, string>;
}

export function normalizeIncoming(p: IncomingPayload, map: ThreadIdMap): NormalizedPayload {
  const linked: Record<string, string> = {};

  const actions = (p.actions ?? []).map((a) => {
    // Khoá trong bảng là id server thô (fbid), còn id client luôn có kiểu.
    const serverKey = a.other_user_fbid ?? a.thread_fbid ?? null;
    const fallback = a.other_user_fbid
      ? threadIdFromUser(a.other_user_fbid)
      : a.thread_fbid
        ? threadIdFromFbid(a.thread_fbid)
        : (a.client_thread_id ?? null);
    if (!fallback) throw new Error('Không xác định được cuộc trò chuyện của ' + a.action_type);
    let threadId = (serverKey && map.clientIdNow(serverKey)) || fallback;
    // Phản hồi gửi tin vào cuộc trò chuyện tạo ở client: nối id server với id tạm, ghi đè.
    if (a.action_type === 'send-message' && a.client_thread_id && serverKey) {
      threadId = a.client_thread_id;
      map.forceLink(serverKey, a.client_thread_id);
      linked[serverKey] = a.client_thread_id;
    }
    return { ...a, thread_id: threadId };
  });

  const delivery_receipts: Record<string, number> = {};
  for (const r of p.delivery_receipts ?? []) {
    const id = r.other_user_fbid
      ? threadIdFromUser(r.other_user_fbid)
      : r.thread_fbid
        ? (map.clientIdNow(r.thread_fbid) ?? threadIdFromFbid(r.thread_fbid))
        : null;
    if (id) delivery_receipts[id] = r.time;
  }

  return {
    actions,
    // Bản gốc trả undefined cho id chưa có trong bảng; ở đây rơi về id dạng "thread:".
    pinned_thread_ids: (p.pinned_thread_ids ?? []).map((fbid) => map.clientIdNow(fbid) ?? threadIdFromFbid(fbid)),
    delivery_receipts,
    linked,
  };
}
