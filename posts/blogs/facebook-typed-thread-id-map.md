---
title: 'Học từ Facebook #241: Id cuộc trò chuyện có kiểu và bảng nối id client với id server'
description: 'Messenger trên web đặt tên cuộc trò chuyện bằng id có kiểu như "user:123", "thread:456" hay "root:<id tạm>", và giữ một bảng hai chiều giữa id phía client với id phía server. Bài này đọc MercuryIDs, MercuryThreadIDMap và bước tiền xử lý gói tin: id tạm cho nhóm tạo ở client, khoá chung cho cặp hai người mà không cần BigInt, hàng chờ cho câu hỏi "id server của cuộc này là gì", và việc đổi id ngay ở cửa vào.'
date: '2026-12-17T13:50'
series: facebook
seriesOrder: 241
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-typed-thread-id-map.png
tags: ['facebook', 'messenger', 'id', 'optimistic-ui', 'architecture']
---

Khi bạn bấm "Tin nhắn mới", chọn ba người rồi gõ câu đầu tiên, cuộc trò chuyện đã hiện trong danh sách trước khi server kịp tạo nó. Nó cần một id ngay lúc đó để làm khoá cho store, cho URL, cho ô soạn tin. Vài trăm mili giây sau server trả về id thật, và mọi chỗ đang giữ id tạm phải tiếp tục chạy như không có chuyện gì.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), Messenger bản web cũ (tên nội bộ Mercury) giải bài này bằng ba mảnh nhỏ: `MercuryIDs` định nghĩa id có kiểu, `MercuryThreadIDMap` giữ bảng hai chiều giữa id client với id server, và `MercuryServerPayloadPreprocessor` đổi id trong mọi gói tin ở cửa vào để phần còn lại của ứng dụng chỉ thấy id client.

> [!TIP]
> **Tóm tắt**
> - Id cuộc trò chuyện là chuỗi `kiểu:giá trị`: `user:<id người kia>` cho chat hai người, `thread:<fbid>` cho nhóm, `root:<id tạm>` cho nhóm vừa tạo ở client, `support:` cho hộp thư hỗ trợ. Kiểm bằng `/^\w{3,12}:.+/`.
> - Chat hai người không cần id server: `user:123` đã đủ duy nhất từ phía người xem. Khoá chung cho cả hai phía là `số nhỏ + "u" + số lớn`, so số dạng chuỗi theo độ dài rồi từng chữ số.
> - Bảng có hai chiều, mỗi chiều là một `KeyedCallbackManager`: hỏi trước khi có câu trả lời thì xếp hàng, có là gọi hết. `setServerIDToClientID` chỉ ghi lần đầu, `forceSet…` ghi đè cả hai chiều.
> - Hỏi id server của một id `root:` thì không đi hỏi server, vì server chưa biết id tạm; chỉ chờ phản hồi của lần gửi tin.
> - Ở cửa vào, mỗi hành động được gắn `thread_id` là id client. Phản hồi gửi tin có `client_thread_id` là lúc hai id được nối.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/thread-id-map" title="Demo id có kiểu và bảng nối id" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/thread-id-map" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/threadIdMap.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/threadIdMap.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "Tạo nhóm ở client": một thẻ mới mang id `root:tmp1`, dòng server ghi "chưa có". Bấm "Sao chép liên kết" trên thẻ đó: chưa dựng được liên kết, việc này vào hàng chờ (ô "Việc đang chờ id" tăng) và không có request nào. Bấm "Server xác nhận": gói tin phản hồi gửi tin đi qua bước chuẩn hoá, hai id được nối, hàng chờ chạy và nhật ký in liên kết. "Server đẩy gói tin" gửi một gói có cuộc trò chuyện ghim và xác nhận đã giao để xem id được đổi ở cửa vào. Hai ô dưới cùng tính khoá cặp; thử với id dài hơn giới hạn của `Number`.

## Facebook làm thế nào?

Id có kiểu và phép tách:

```js
// MercuryIDs (rút gọn)
isValid: (a) => a == null || a === '' || typeof a !== 'string' ? false : /^\w{3,12}:.+/.test(a),
tokenize(a) {
  if (!isValid(a)) throw new Error('bad_id_format ' + String(a));
  const i = a.indexOf(':');
  return { type: a.substr(0, i), value: a.substr(i + 1) };
},
getThreadIDFromUserID: (id) => 'user:' + id,
getThreadIDFromThreadFBID: (fbid) => 'thread:' + fbid,
isLocalThread: (a) => isValid(a) && tokenize(a).type === 'root',
```

Khoá chung cho một cặp, so số dạng chuỗi bằng tay:

```js
// getThreadKeyfromThreadIDUserID (rút gọn, đổi tên biến)
const { type, value } = tokenize(threadID);
if (type !== 'user') return 'g' + value;
let hi = '', lo = '';
if (value.length !== viewer.length) [hi, lo] = value.length > viewer.length ? [value, viewer] : [viewer, value];
else if (viewer === value) return viewer + 'u' + value;
else for (let i = 0; i < value.length; i++) if (value[i] !== viewer[i]) {
  [hi, lo] = value[i] > viewer[i] ? [value, viewer] : [viewer, value];
  break;
}
return lo + 'u' + hi;
```

Bảng hai chiều:

```js
// MercuryThreadIDMap (rút gọn)
setServerIDToClientID(server, client) {
  if (this.getClientIDFromServerIDNow(server)) return;   // lần đầu thắng
  this.forceSetServerIDToClientID(server, client);
}
forceSetServerIDToClientID(server, client) {
  this.serverToClient.setResource(server, client);
  this.clientToServer.setResource(client, server);
}
getServerIDFromClientID(client, cb) {
  const req = this.clientToServer.executeOrEnqueue(client, cb);
  // sau khi nạp module request (rút gọn):
  const missing = this.clientToServer.getUnavailableResources(req);
  if (missing.length && tokenize(client).type != 'root') fetchThreadData(missing);
}
canLinkExternally(client) {
  return tokenize(client).type == 'user' || !!this.getServerIDFromClientIDNow(client);
}
```

Và ở cửa vào, với mỗi hành động trong gói tin:

```js
// MercuryServerPayloadPreprocessor.handleUpdate (rút gọn)
let serverKey = null, fallback = null;
if (act.other_user_fbid) { fallback = getThreadIDFromUserID(act.other_user_fbid); serverKey = act.other_user_fbid; }
else if (act.thread_fbid) { fallback = getThreadIDFromThreadFBID(act.thread_fbid); serverKey = act.thread_fbid; }
else if (act.status && act.status != 1 && act.client_thread_id) fallback = act.client_thread_id;
act.thread_id = map.hasClientIDForServerID(serverKey) ? map.getClientIDFromServerIDNow(serverKey) : fallback;
if (act.action_type == 'ma-type:send-message' && act.client_thread_id && serverKey) {
  act.thread_id = act.client_thread_id;
  map.forceSetServerIDToClientID(serverKey, act.client_thread_id);   // kèm một dòng log độ tin cậy
}
```

## Bên trong: id nào là "của ứng dụng"

**Id client là id duy nhất ứng dụng dùng.** Store, URL, component đều giữ id client. Id server chỉ xuất hiện ở hai biên: gói tin vào (đổi ngay ở bước tiền xử lý) và request ra (hỏi bảng khi cần). Vì vậy một cuộc trò chuyện bắt đầu bằng `root:abc` có thể giữ id đó suốt phiên, kể cả sau khi server đã cấp `thread:456`; bảng chỉ cần nhớ rằng fbid 456 là `root:abc`. Ứng dụng không phải "đổi tên" cuộc trò chuyện ở mọi nơi đang giữ nó.

**Kiểu nằm trong chính chuỗi.** Một chuỗi `kiểu:giá trị` cho biết ngay phải làm gì với nó: `user:` thì đã đủ để dựng liên kết, `root:` thì chưa có gì ở server. Không cần bảng tra phụ, và lỗi trộn id người dùng với id cuộc trò chuyện thành lỗi định dạng (`bad_id_format`) thay vì một tra cứu lặng lẽ trả về sai.

**Khoá cặp không cần số lớn.** Id người dùng Facebook vượt `Number.MAX_SAFE_INTEGER`, nên so sánh bằng `Number()` có thể sai. Hai số nguyên không âm không có số 0 đứng đầu thì số dài hơn là số lớn hơn; cùng độ dài thì so từng chữ số, cũng chính là so chuỗi theo thứ tự từ điển. Khoá `lo + 'u' + hi` giống nhau từ cả hai phía của cuộc trò chuyện, nên dùng được làm khoá chung cho những thứ thuộc về cặp. Tôi đoán đó là khoá khớp với cách server đặt khoá cho chat hai người, nhưng trong bundle tôi chỉ thấy hàm, không thấy chỗ giải thích.

**Hai kiểu ghi.** Đường thường (`setServerIDToClientID`) là lần đầu thắng: nếu một server id đã được nối với một id client, gói tin sau không được đổi ý. Đường phản hồi gửi tin dùng `forceSet…`: đây là nguồn đáng tin nhất, vì chính client đã gửi `client_thread_id` lên và server trả nó về cùng fbid mới. Bản gốc còn có `setDeprecatedServerIDToClientID` chỉ ghi một chiều, giữ lại cho đường cũ.

**Hàng chờ thay cho callback lặp lại.** Mỗi chiều là một `KeyedCallbackManager` ([bài về KeyedCallbackManager](/blogs/facebook-keyed-callback-manager)): hỏi id chưa có thì callback vào hàng, `setResource` gọi hết hàng của khoá đó. Với id `root:`, câu trả lời chỉ đến từ phản hồi gửi tin, nên `getServerIDFromClientID` không đi hỏi server mà chỉ chờ.

## Viết lại

::: spoiler `src/lib/threadIdMap.ts`: id có kiểu, khoá cặp, bảng hai chiều và chuẩn hoá gói tin
```ts /**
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
```
:::

## Đi qua code

- `isValidId` và `parseId` giữ đúng biểu thức và thông báo lỗi `bad_id_format`.
- `compareNumericStrings` gọn hơn vòng lặp gốc: cùng độ dài thì so chuỗi trực tiếp, kết quả như nhau với số không có số 0 đứng đầu.
- `KeyedWaiters` là phần tối thiểu của `KeyedCallbackManager` cần cho bảng: `get`, `set` gọi hàng chờ, `executeOrEnqueue`.
- `ThreadIdMap` dùng fbid thô làm khoá một chiều và id client có kiểu làm khoá chiều kia, như bản gốc. `whenServerId` gọi `fetchThread` khi phải chờ và id không phải `root:`.
- `normalizeIncoming` làm ba việc của bước tiền xử lý mà bài cần: hành động, cuộc trò chuyện được ghim, và xác nhận đã giao. Hai chỗ khác bản gốc: id ghim chưa có trong bảng rơi về `thread:<fbid>` (bản gốc trả `undefined`), và xác nhận đã giao của nhóm chưa có trong bảng cũng rơi về `thread:<fbid>` thay vì bị bỏ.

## Tại sao không làm cách khác?

- **Đổi id tạm thành id thật ở mọi nơi khi server trả về.** Phải tìm mọi store, mọi URL, mọi component đang giữ id; bỏ sót một chỗ là có hai cuộc trò chuyện trùng. Giữ id client ổn định và đổi ở biên thì chỉ có một chỗ phải đúng.
- **Chờ server cấp id rồi mới hiện cuộc trò chuyện.** Mất cảm giác tức thì. Id tạm sinh ở client là điều kiện của giao diện lạc quan, cũng như id tin nhắn sinh ở client ([#39](/blogs/facebook-otid-client-snowflake)).
- **Id không có kiểu.** Một chuỗi số không cho biết đó là người hay nhóm, đã có ở server hay chưa. Phải mang thêm trường phụ đi khắp nơi.
- **BigInt cho khoá cặp.** Được trên trình duyệt mới; code này chạy trước khi BigInt phổ biến, và so chuỗi theo độ dài đủ đúng mà không cần chuyển kiểu.

## Edge case và cạm bẫy

- **Gói tin tới trước phản hồi gửi tin.** Sự kiện realtime về nhóm mới có thể đến trước phản hồi của request tạo nhóm. Khi đó fbid chưa có trong bảng và hành động được gắn `thread:<fbid>`, sinh ra một cuộc trò chuyện thứ hai. Bản gốc chấp nhận điều này ở đường thường; đường gửi tin dùng `forceSet` để từ đó trở đi mọi gói tin đều về id tạm. Gộp hai bản ghi đã tạo là việc của store.
- **Lần đầu thắng có thể giữ một liên kết sai.** Nếu một liên kết sai lọt vào trước, `link` thường không sửa được; chỉ `forceLink` sửa được.
- **Hàng chờ không có hạn.** Hỏi id server của `root:` mà lần gửi tin thất bại thì callback nằm trong hàng mãi. Bản viết lại có `pendingCount` để theo dõi; bản gốc dựa vào `reset` khi đổi tài khoản.
- **Chuỗi số có số 0 đứng đầu.** `compareNumericStrings` giả định không có; id Facebook thoả điều đó, id của hệ thống khác thì chưa chắc.
- **`isValid` khá lỏng.** `abc:` không hợp lệ nhưng `abc:x` thì hợp lệ dù kiểu `abc` không tồn tại; bản gốc có `isValidThreadID` kiểm thêm danh sách kiểu (`pending` và `group` sau cờ tính năng). Bản viết lại không có hàm đó.

## Dùng trong dự án

```ts
const ids = new ThreadIdMap({ fetchThread: (clientId) => api.loadThread(parseId(clientId).value) });

function createGroup(memberIds: string[], text: string) {
  const clientId = 'root:' + crypto.randomUUID().slice(0, 12);
  store.addThread({ id: clientId, members: memberIds, pending: true });
  api.send({ client_thread_id: clientId, members: memberIds, text });
  return clientId;
}

realtime.onPayload((raw) => {
  const p = normalizeIncoming(raw, ids);
  for (const a of p.actions) store.apply(a.thread_id, a);   // store chỉ thấy id client
});

function shareLink(clientId: string, onReady: (url: string) => void) {
  if (ids.canLinkExternally(clientId)) return onReady(urlFor(clientId));
  ids.whenServerId(clientId, (fbid) => onReady('/messages/t/' + fbid));
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it, vi } from 'vitest';
import { ThreadIdMap, normalizeIncoming, pairKey, parseId } from './threadIdMap';

describe('threadIdMap', () => {
  it('tách id có kiểu và từ chối id sai', () => {
    expect(parseId('thread:456')).toEqual({ type: 'thread', value: '456' });
    expect(() => parseId('456')).toThrow('bad_id_format');
  });
  it('khoá cặp giống nhau từ hai phía, kể cả số vượt Number', () => {
    const a = '100000000000000001', b = '99999999999999999';
    expect(pairKey('user:' + a, b)).toBe(pairKey('user:' + b, a));
    expect(pairKey('user:' + a, b)).toBe(b + 'u' + a);
    expect(pairKey('thread:5', a)).toBe('g5');
  });
  it('id root chờ phản hồi gửi tin, không đi hỏi server', () => {
    const fetchThread = vi.fn();
    const map = new ThreadIdMap({ fetchThread });
    const cb = vi.fn();
    map.whenServerId('root:abc', cb);
    expect(fetchThread).not.toHaveBeenCalled();
    expect(map.canLinkExternally('root:abc')).toBe(false);
    const p = normalizeIncoming({ actions: [{ action_type: 'send-message', thread_fbid: '456', client_thread_id: 'root:abc' }] }, map);
    expect(p.actions[0].thread_id).toBe('root:abc');
    expect(cb).toHaveBeenCalledWith('456');
    expect(map.canLinkExternally('root:abc')).toBe(true);
  });
  it('lần đầu thắng, forceLink ghi đè', () => {
    const map = new ThreadIdMap();
    expect(map.link('1', 'thread:1')).toBe(true);
    expect(map.link('1', 'root:x')).toBe(false);
    map.forceLink('1', 'root:x');
    expect(map.clientIdNow('1')).toBe('root:x');
  });
  it('hỏi id thread chưa có thì đi hỏi server', () => {
    const fetchThread = vi.fn();
    new ThreadIdMap({ fetchThread }).whenServerId('thread:9', () => {});
    expect(fetchThread).toHaveBeenCalledWith('thread:9');
  });
});
```
:::

## So với thư viện và chuẩn web

- **Relay `clientMutationId` và id tạm trong optimistic updater**: bản ghi tạm có id client, updater của phản hồi thay bằng id thật; khác ở chỗ Relay thay id trong store thay vì giữ bảng nối.
- **Apollo**: phản hồi lạc quan dùng id tạm, cache ghi đè bằng id thật khi phản hồi về; những chỗ đang giữ id tạm (như URL) phải tự xử lý.
- **TanStack Query `onMutate`/`onSuccess`**: thay bản ghi tạm trong cache; vấn đề "id nào là của ứng dụng" vẫn để bạn quyết.
- **URN/typed id** (`urn:li:member:123`, Global ID của Relay) cùng ý tưởng mang kiểu trong chuỗi id.
- Trong series: [#39 id tin nhắn sinh ở client](/blogs/facebook-otid-client-snowflake), [#38 đồng bộ Messenger theo seqId](/blogs/facebook-messenger-sync-seqid-gaps), [#42 danh sách cuộc trò chuyện theo khoảng](/blogs/facebook-threadlist-ranged-presence), [KeyedCallbackManager](/blogs/facebook-keyed-callback-manager).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- **#241 Id cuộc trò chuyện có kiểu và bảng nối id** (bài này)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




