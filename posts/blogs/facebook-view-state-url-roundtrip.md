---
title: 'Học từ Facebook #185: Cả màn hình Messenger trong một URL, ghi ra và đọc lại không lệch'
description: 'MessengerURISerializer biến trạng thái màn hình Messenger (cột trái đang xem gì, thư mục nào, cuộc trò chuyện nào, từ khoá, bộ lọc) thành URL và ngược lại. Đường dẫn ghép theo lớp, tham số lạ được giữ nguyên, dữ liệu đọc vào bị nghi ngờ từng trường. Bài này đọc hai hàm serialize và deserialize, chỉ ra hai chỗ chúng không gặp nhau, và viết lại với một hàm chuẩn hoá chung để parse(serialize(s)) luôn bằng normalize(s), kiểm bằng 500 trạng thái ngẫu nhiên.'
date: '2026-12-14T07:30'
series: facebook
seriesOrder: 185
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-view-state-url-roundtrip.png
tags: ['facebook', 'routing', 'url', 'messenger', 'testing']
---

Một ứng dụng chat trên web có nhiều trạng thái màn hình hơn ta tưởng: cột trái đang hiện tin gần đây hay danh bạ hay kết quả tìm kiếm, đang ở hộp thư chính hay tin nhắn chờ hay lưu trữ, cột phải đang mở cuộc trò chuyện nào hay đang soạn tin mới, bộ lọc "chưa đọc" có bật không, từ khoá là gì. Người dùng mong rằng sao chép URL gửi cho chính mình, bấm Back, hay mở lại tab đều đưa họ về đúng chỗ đó.

Messenger trên web làm việc này bằng một cặp hàm trong `MessengerURISerializer` (`198.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)): `serialize(state) → URI` và `deserialize(URI) → state`. Hai hàm viết tay, đối xứng nhau, mỗi hàm gần trăm dòng. Bài này đọc chúng, chỉ ra hai chỗ đối xứng bị gãy, và viết lại với một nguyên tắc: một hàm chuẩn hoá chạy ở cả hai chiều, và một test sinh trạng thái ngẫu nhiên để kiểm tra vòng ghi rồi đọc.

> [!TIP]
> **Tóm tắt**
> - Đường dẫn ghép theo lớp: cột trái (`/people`, `/search`…), rồi thư mục (`/requests`, `/archived`, `/folders/<key>`), rồi cột phải (`/t/<thread>`, `/new`, `/gallery`).
> - Các tham số có nghĩa (`filter`, `q`/`qa`, `threadIDs`, `mid`) được tách ra; **mọi tham số khác giữ nguyên** trong `extraQueryParams` và được ghi lại khi serialize.
> - Đọc vào thì nghi ngờ: bộ lọc không hỗ trợ thành "all", `threadIDs` là JSON được `try/catch` rồi lọc từng id hợp lệ, URL không thuộc Messenger trả về một trạng thái "không phải Messenger".
> - Hai hàm đi qua `MessengerStateProcessor.preprocess` (khi ghi) và `postprocess` (khi đọc) để chuẩn hoá.
> - Chỗ lệch: khi đọc, khoá thư mục chỉ được nhận nếu theo sau là `/t/...`; tìm tin nhắn chỉ đọc ra đúng kiểu khi đường dẫn có `/search`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/view-state-url" title="Demo view-state-url" loading="lazy" style="height: 860px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/view-state-url" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/viewStateUrl.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/viewStateUrl.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm các nút ở ba hàng (cột trái, thư mục và bộ lọc, cột phải) để thay đổi trạng thái của một giao diện Messenger giả. URL bên dưới cập nhật theo, và chỉ số "Đọc lại" cho biết đọc URL đó ra có đúng trạng thái đã chuẩn hoá hay không. Để ý tham số `ref=bookmark` đi theo qua mọi thay đổi. Ô cuối cho bạn gõ URL bất kỳ: mặc định là một URL có bộ lọc lạ, `threadIDs` lẫn số và chuỗi, và một tham số `utm`; kết quả đọc cho thấy từng trường được làm sạch ra sao.

## Facebook làm thế nào?

### Ghi: path theo lớp

`serialize` bắt đầu từ URL gốc, chuẩn hoá trạng thái, rồi đặt path theo từng lớp. Có hai hàm phụ: `setPath` đặt lại path (và thêm tiền tố `FACEBOOK_PREFIX` khi chạy trên facebook.com; tôi đoán là `/messages`), `appendPath` nối thêm vào path hiện tại.

```js
// (rút gọn)
function serialize(state) {
  var uri = new URI(WWWBase.uri);
  state = MessengerStateProcessor.preprocess(state);
  switch (state.masterView) {
    case MASTER.PEOPLE:  setPath(uri, PEOPLE_PATH); break;
    case MASTER.SEARCH:  setPath(uri, SEARCH_PATH); break;
    case MASTER.PAYMENT: setPath(uri, PAYMENT_PATH); break;
    // ... các chế độ "xem tất cả" chỉ có path khi bật cờ cho bản Workplace
  }
  switch (state.folder) {
    case MessagingTag.PENDING:  setPath(uri, MESSAGE_REQUESTS_PATH); break;
    case MessagingTag.ACTION_ARCHIVED: setPath(uri, ARCHIVED_PATH); break;
    case MessagingTag.MARKETPLACE_FOLDER: setPath(uri, FOLDERS_PATH + "/" + state.folderKey); break;
  }
  if (state.detailView === DETAIL.COMPOSE) appendPath(uri, COMPOSE_SUBPATH);
  else if (state.threadKey) appendPath(uri, THREAD_PREFIX + state.threadKey);
  // ...
}
```

Lưu ý cột trái và thư mục đều dùng `setPath` (đặt lại), không phải nối: trạng thái "tìm kiếm trong thư mục lưu trữ" sẽ ra path của thư mục lưu trữ, mất phần tìm kiếm. Tôi đoán `preprocess` loại sẵn những tổ hợp như vậy; module đó không có trong bản dump nên không kiểm được. Các hằng `PEOPLE_PATH`, `THREAD_PREFIX`… cũng nằm trong một module không có trong bản dump, nên bài này không ghi giá trị thật của chúng.

### Ghi: query

```js
// (rút gọn)
state.extraQueryParams && uri.addQueryData(state.extraQueryParams);
MercuryFilters.isSupportedFilter(state.filter) && uri.addQueryData({ filter: state.filter });
if (state.query != null) {
  if (searchRefactor)
    state.masterView === MASTER.SEARCH ? uri.addQueryData("q", state.query)
      : state.masterView === MASTER.SEARCH_MESSAGES && uri.addQueryData("qa", state.query);
  else uri.addQueryData({ [state.masterView === MASTER.SEARCH ? "qa" : "q"]: state.query });
}
state.threadIDs && uri.addQueryData({ threadIDs: JSON.stringify(state.threadIDs) });
state.mid && uri.addQueryData({ mid: state.mid });
```

`extraQueryParams` được ghi **trước**, nên nếu nó có khoá trùng với khoá có nghĩa thì khoá có nghĩa thắng. Danh sách id cuộc trò chuyện được ghi dưới dạng JSON trong một tham số, đơn giản và đủ dùng cho một vài id.

### Đọc: tách khoá có nghĩa, giữ phần còn lại

```js
// (rút gọn)
function deserialize(uri) {
  var path = uri.getPath();
  if (onFacebookDotCom && !new RegExp("^" + FACEBOOK_PREFIX + "(/|$)").test(path)) return getNonMessengerState();
  path = path.replace(FACEBOOK_PREFIX, "");
  var { filter, mid, q, qa, sa, t, threadIDs, ...extra } = uri.getQueryData();
  var state = {};
  state.query = qa || q;
  if (threadIDs) try { var ids = JSON.parse(threadIDs); } catch (e) {}
  state.threadIDs = ids ? ids.filter(MercuryIDs.isValidThreadID) : null;
  // path: so khớp tiền tố cho cột trái, rồi cho thư mục
  state.masterView = path.match("^" + PEOPLE_PATH) ? MASTER.PEOPLE
    : path.match("^" + SEARCH_PATH) ? (searchRefactor ? pickSearchView(qa, sa, t) : MASTER.SEARCH)
    : MASTER.RECENT;
  state.folder = path.match("^" + MESSAGE_REQUESTS_PATH) ? MessagingTag.PENDING : /* ... */ MessagingTag.INBOX;
  // cột phải
  var thread = path.match(THREAD_PREFIX + "([^/]+)/?$");
  if (thread) { state.threadKey = decodeURIComponent(thread[1]); state.detailView = DETAIL.THREAD; }
  var folderKey = path.match(FOLDERS_PATH + "/([^/]+)" + THREAD_PREFIX + "([^/]+)/?$");
  folderKey && (state.folderKey = decodeURIComponent(folderKey[1]));
  state.filter = MercuryFilters.isSupportedFilter(filter) ? filter : MercuryFilters.all;
  state.mid = mid;
  state.extraQueryParams = extra;
  return MessengerStateProcessor.postprocess(state);
}
```

Phép tách `{ filter, mid, q, ...extra }` (trong bản gốc là `objectWithoutPropertiesLoose` do Babel sinh) là chi tiết đáng học nhất: mọi tham số mà Messenger không hiểu (`ref` từ một email, `utm_source` từ quảng cáo, tham số của một công cụ đo) đi qua nguyên vẹn. Ứng dụng nào tự dựng URL từ state thường làm rơi chúng ở lần `pushState` đầu tiên.

### Hai chỗ không gặp nhau

**Khoá thư mục.** Khi ghi, thư mục Marketplace có khoá ra `FOLDERS_PATH/<key>`, có hay không có cuộc trò chuyện phía sau. Khi đọc, regex lấy khoá đòi phải có `THREAD_PREFIX` phía sau. Vậy nên trạng thái "đang ở thư mục X, chưa mở cuộc trò chuyện nào" ghi ra URL được, nhưng đọc lại thì thư mục đúng mà khoá mất. Đây là điều đọc được từ regex; trong giao diện thật có thể thư mục luôn mở kèm một cuộc trò chuyện nên không ai thấy.

**Tìm trong tin nhắn.** Với cờ tìm kiếm mới, `SEARCH_MESSAGES` ghi `qa` nhưng chỉ đặt path `SEARCH_PATH` khi bật cờ Workplace. Khi đọc, `qa` chỉ được hiểu là "tìm trong tin nhắn" nếu path khớp `SEARCH_PATH`. Không bật cờ Workplace thì vòng ghi rồi đọc biến "tìm trong tin nhắn" thành "tin gần đây" có từ khoá.

Cả hai đều cùng một gốc: hai hàm được viết và sửa riêng, không có gì buộc chúng phải là nghịch đảo của nhau.

## Bên trong: bất biến round-trip

Với một cặp `serialize`/`deserialize`, tính chất mong muốn là:

```text
deserialize(serialize(s)) = s       với mọi s hợp lệ
```

Thực tế không phải mọi `s` đều có biểu diễn riêng. "Cột trái là danh bạ, có từ khoá" thì từ khoá không có chỗ trong URL. Nên tính chất đúng là với một hàm chuẩn hoá `normalize`:

```text
deserialize(serialize(s)) = normalize(s)
normalize(normalize(s))   = normalize(s)
serialize(s)              = serialize(normalize(s))
```

`normalize` gom mọi quy tắc "tổ hợp này vô nghĩa, bỏ đi" vào một chỗ. Messenger có `preprocess` và `postprocess`, nhưng là hai hàm khác nhau ở hai chiều. Khi chúng là **cùng một hàm** và được gọi ở cả hai đầu, tính chất trên có thể kiểm bằng một test sinh trạng thái ngẫu nhiên (property-based testing): sinh vài trăm trạng thái, ghi rồi đọc, so với `normalize`. Hai chỗ lệch ở trên sẽ bị test như vậy bắt ngay ở lần chạy đầu.

## Viết lại

::: spoiler `src/lib/viewStateUrl.ts`: trạng thái, chuẩn hoá, ghi, đọc, lọc dữ liệu xấu

```ts
/**
 * Viết lại ý tưởng của `MessengerURISerializer` (messenger.com / facebook.com/messages):
 * - toàn bộ trạng thái màn hình (cột trái, thư mục, cột phải, từ khoá, bộ lọc) ghi vào URL và đọc lại được;
 * - đường dẫn ghép theo lớp: cột trái → thư mục → cuộc trò chuyện; mỗi lớp một đoạn path;
 * - tham số lạ trên URL được giữ nguyên qua lại (không làm mất ?ref=... của người khác);
 * - đọc vào thì nghi ngờ mọi thứ: bộ lọc lạ về "all", danh sách id hỏng thì bỏ, id không hợp lệ thì lọc ra;
 * - một hàm chuẩn hoá chạy cả khi ghi lẫn khi đọc, để parse(serialize(s)) bằng đúng normalize(s).
 * Khác bản gốc: mã hoá threadKey khi ghi (bản gốc chỉ giải mã khi đọc), và thư mục có khoá
 * nhưng chưa mở cuộc trò chuyện vẫn đọc lại được khoá (regex đọc của bản gốc đòi có đoạn /t/ phía sau).
 */

export type Master = 'recent' | 'people' | 'search' | 'search-messages';
export type Folder = 'inbox' | 'requests' | 'archived' | 'folder';
export type Detail = 'none' | 'thread' | 'compose' | 'gallery';
export type Filter = 'all' | 'unread' | 'groups';

export interface ViewState {
  master: Master;
  folder: Folder;
  folderKey: string | null;
  detail: Detail;
  threadKey: string | null;
  query: string | null;
  filter: Filter;
  threadIDs: string[] | null;
  mid: string | null;
  extra: Record<string, string>;
}

export const BASE = '/messages';
const MASTER_PATH: Partial<Record<Master, string>> = { people: '/people', search: '/search', 'search-messages': '/search' };
const FOLDER_PATH: Partial<Record<Folder, string>> = { requests: '/requests', archived: '/archived', folder: '/folders' };
const FILTERS: readonly Filter[] = ['all', 'unread', 'groups'];
const RESERVED = new Set(['filter', 'mid', 'q', 'qa', 'threadIDs']);
const ID = /^[0-9]{1,20}$/;

export function isValidThreadId(id: unknown): id is string {
  return typeof id === 'string' && ID.test(id);
}

export function emptyState(): ViewState {
  return {
    master: 'recent',
    folder: 'inbox',
    folderKey: null,
    detail: 'none',
    threadKey: null,
    query: null,
    filter: 'all',
    threadIDs: null,
    mid: null,
    extra: {},
  };
}

/** Bỏ những tổ hợp không có nghĩa, để hai chiều gặp nhau ở cùng một dạng. */
export function normalize(s: ViewState): ViewState {
  const n: ViewState = { ...s, extra: { ...s.extra } };
  for (const k of RESERVED) delete n.extra[k];
  if (n.folder !== 'folder') n.folderKey = null;
  if (n.folder === 'folder' && !n.folderKey) n.folder = 'inbox';
  if (n.detail === 'thread' && !n.threadKey) n.detail = 'none';
  if (n.detail !== 'thread') n.threadKey = null;
  if (n.master !== 'search' && n.master !== 'search-messages') n.query = null;
  if (n.query === '') n.query = null;
  // không có từ khoá thì URL không phân biệt được hai kiểu tìm kiếm
  if (n.master === 'search-messages' && n.query == null) n.master = 'search';
  if (!FILTERS.includes(n.filter)) n.filter = 'all';
  if (n.threadIDs) n.threadIDs = n.threadIDs.filter(isValidThreadId);
  if (n.threadIDs && n.threadIDs.length === 0) n.threadIDs = null;
  return n;
}

export function serialize(input: ViewState): string {
  const s = normalize(input);
  let path = BASE + (MASTER_PATH[s.master] ?? '');
  path += FOLDER_PATH[s.folder] ?? '';
  if (s.folder === 'folder' && s.folderKey) path += '/' + encodeURIComponent(s.folderKey);
  if (s.detail === 'compose') path += '/new';
  else if (s.detail === 'gallery') path += '/gallery';
  else if (s.detail === 'thread' && s.threadKey) path += '/t/' + encodeURIComponent(s.threadKey);
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(s.extra)) q.append(k, v);
  if (s.filter !== 'all') q.set('filter', s.filter);
  if (s.query != null) q.set(s.master === 'search-messages' ? 'qa' : 'q', s.query);
  if (s.threadIDs && s.threadIDs.length) q.set('threadIDs', JSON.stringify(s.threadIDs));
  if (s.mid) q.set('mid', s.mid);
  const qs = q.toString();
  return qs ? `${path}?${qs}` : path;
}

export type Parsed = { ok: true; state: ViewState } | { ok: false; reason: 'not-messenger' };

export function deserialize(url: string): Parsed {
  const u = new URL(url, 'https://example.invalid');
  if (u.pathname !== BASE && !u.pathname.startsWith(BASE + '/')) return { ok: false, reason: 'not-messenger' };
  let rest = u.pathname.slice(BASE.length);
  const s = emptyState();
  const p = u.searchParams;

  const take = (prefix: string) => {
    if (rest === prefix || rest.startsWith(prefix + '/')) {
      rest = rest.slice(prefix.length);
      return true;
    }
    return false;
  };

  if (take('/people')) s.master = 'people';
  else if (take('/search')) s.master = p.has('qa') ? 'search-messages' : 'search';

  if (take('/requests')) s.folder = 'requests';
  else if (take('/archived')) s.folder = 'archived';
  else if (take('/folders')) {
    const m = /^\/([^/]+)/.exec(rest);
    if (m) {
      s.folder = 'folder';
      s.folderKey = safeDecode(m[1]!);
      rest = rest.slice(m[0].length);
    }
  }

  if (take('/new')) s.detail = 'compose';
  else if (take('/gallery')) s.detail = 'gallery';
  else {
    const m = /^\/t\/([^/]+)\/?$/.exec(rest);
    if (m) {
      s.detail = 'thread';
      s.threadKey = safeDecode(m[1]!);
    }
  }

  s.query = p.get('qa') ?? p.get('q');
  const f = p.get('filter');
  s.filter = FILTERS.includes(f as Filter) ? (f as Filter) : 'all';
  s.mid = p.get('mid');
  const raw = p.get('threadIDs');
  if (raw) {
    try {
      const v: unknown = JSON.parse(raw);
      s.threadIDs = Array.isArray(v) ? v.filter(isValidThreadId) : null;
    } catch {
      s.threadIDs = null;
    }
  }
  for (const [k, v] of p) if (!RESERVED.has(k)) s.extra[k] = v;
  return { ok: true, state: normalize(s) };
}

function safeDecode(x: string): string | null {
  try {
    return decodeURIComponent(x);
  } catch {
    return null;
  }
}
```

:::

## Đi qua code

- `ViewState` liệt kê đủ trường, dùng `null` thay cho "không có" để so sánh bằng `deepEqual` không bị lệch giữa `undefined` và thiếu khoá.
- `normalize` là nơi duy nhất chứa quy tắc: thư mục không phải `folder` thì không có khoá; `folder` không có khoá thì thành hộp thư chính; cột phải không phải `thread` thì không có `threadKey`; không ở chế độ tìm thì không có từ khoá; `search-messages` không có từ khoá thì thành `search` (vì URL không phân biệt được); danh sách id rỗng thành `null`; khoá có nghĩa bị xoá khỏi `extra`.
- `serialize` gọi `normalize` trước, rồi nối path theo lớp bằng phép cộng chuỗi (không có `setPath` đặt lại), nên tìm kiếm trong thư mục lưu trữ vẫn giữ cả hai.
- `encodeURIComponent` cho `folderKey` và `threadKey` khi ghi. Bản gốc chỉ `decodeURIComponent` khi đọc; ghi không mã hoá thì một khoá chứa `/` hay `?` sẽ làm hỏng path.
- `extra` được `append` trước, rồi các khoá có nghĩa được `set` (ghi đè), cùng thứ tự với bản gốc.
- `deserialize` dùng `take(prefix)` để ăn từng lớp của path; mỗi lớp chỉ khớp ở đầu phần còn lại và phải theo sau bởi `/` hoặc hết chuỗi, nên `/peoplex` không bị hiểu là `/people`.
- Khoá thư mục được đọc bất kể có `/t/` phía sau hay không. Đây là chỗ sửa thứ nhất. Chỗ sửa thứ hai: `/search` kèm `qa` luôn là `search-messages`, và `serialize` luôn đặt `/search` cho cả hai chế độ tìm.
- `safeDecode` bắt `URIError` (ví dụ `%E0%A4%A` bị cắt dở) thay vì để cả trang lỗi.
- `deserialize` trả `{ ok: false }` cho URL không thuộc Messenger, thay cho đối tượng "không phải Messenger" của bản gốc.

## Tại sao không làm cách khác?

**Lưu state vào `history.state`, URL chỉ để trang trí.** Back/Forward chạy đúng, nhưng sao chép URL hoặc mở lại tab sẽ mất state. Với ứng dụng mà người dùng hay chia sẻ đường dẫn (mở một cuộc trò chuyện từ thông báo), URL phải là nguồn sự thật.

**JSON hoặc base64 toàn bộ state vào một tham số.** Đơn giản và luôn đối xứng. Nhưng URL xấu, không đọc được, không đổi được bằng tay, và mỗi lần thêm trường thì URL cũ có thể hỏng. Path có nghĩa (`/t/1002`) còn giúp phía máy chủ render sẵn đúng trang.

**Dùng router có khai báo route (React Router, TanStack Router).** Router khai báo route cho bạn cả hai chiều từ một định nghĩa duy nhất, nên tự đối xứng. Trạng thái của Messenger có nhiều chiều độc lập (cột trái × thư mục × cột phải × bộ lọc), khai báo thành route phẳng sẽ ra tích Descartes; tách thành các lớp path như ở đây hoặc dùng search params có schema là hợp hơn. [#172](/blogs/facebook-typed-route-builder) bàn về route builder có kiểu.

**Bỏ tham số lạ cho URL sạch.** Làm hỏng mọi hệ thống bên ngoài dựa vào tham số (đo lường chiến dịch, liên kết từ email có token theo dõi). Giữ nguyên chi phí bằng không.

## Edge case và cạm bẫy

- **Tham số lặp.** `?ref=a&ref=b` hợp lệ trong URL. Bản viết lại giữ giá trị cuối trong `extra` (vì `extra` là `Record`); nếu cần giữ cả hai, đổi `extra` thành danh sách cặp.
- **Thứ tự tham số.** Hai URL khác thứ tự tham số là cùng một trạng thái. Đừng so sánh URL dạng chuỗi để biết trạng thái có đổi không; so sánh state đã chuẩn hoá.
- **Trạng thái tạm.** Từ khoá đang gõ dở, cuộn tới đâu, ô soạn tin có gì: không nên vào URL, hoặc chỉ dùng `replaceState` (không tạo mục lịch sử mới mỗi phím).
- **Id do người dùng gõ.** `threadIDs` đến từ URL tức là từ bất kỳ ai gửi link. Bản gốc lọc bằng `isValidThreadID`; bản viết lại chỉ nhận chuỗi số. Đừng bao giờ đưa giá trị từ URL vào HTML hay vào câu truy vấn mà không kiểm tra.
- **Thay đổi định dạng URL.** URL cũ đã nằm trong bookmark và email. Khi đổi path, `deserialize` phải hiểu cả dạng cũ; một test với các URL cũ cố định giữ cho điều này không bị phá.
- **Độ dài URL.** `threadIDs` dài có thể vượt giới hạn thực tế (vài nghìn ký tự với một số máy chủ và proxy). Giới hạn số id, hoặc lưu danh sách ở chỗ khác và chỉ đưa id của danh sách vào URL.

## Dùng trong dự án

```ts
import { deserialize, emptyState, normalize, serialize, type ViewState } from './viewStateUrl';

let current: ViewState = (() => {
  const r = deserialize(location.pathname + location.search);
  return r.ok ? r.state : emptyState();
})();

/** Đổi trạng thái: tạo mục lịch sử khi đổi "nơi", thay mục hiện tại khi chỉ đổi chi tiết. */
export function navigate(patch: Partial<ViewState>, opts: { replace?: boolean } = {}) {
  const next = normalize({ ...current, ...patch });
  const url = serialize(next);
  if (url === serialize(current)) return;
  const place = (s: ViewState) => `${s.master}|${s.folder}|${s.detail}|${s.threadKey}`;
  const replace = opts.replace ?? place(next) === place(current);
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  current = next;
  render(current);
}

window.addEventListener('popstate', () => {
  const r = deserialize(location.pathname + location.search);
  current = r.ok ? r.state : emptyState();
  render(current);
});

// gõ từ khoá: thay URL, không tạo mục lịch sử mỗi phím
searchInput.addEventListener('input', () => navigate({ master: 'search', query: searchInput.value }, { replace: true }));
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { deserialize, emptyState, normalize, serialize, type ViewState } from './viewStateUrl';

const masters = ['recent', 'people', 'search', 'search-messages'] as const;
const folders = ['inbox', 'requests', 'archived', 'folder'] as const;
const details = ['none', 'thread', 'compose', 'gallery'] as const;
const filters = ['all', 'unread', 'groups'] as const;

function randomState(rnd: (n: number) => number): ViewState {
  return {
    master: masters[rnd(4)]!,
    folder: folders[rnd(4)]!,
    folderKey: rnd(2) ? `k ${rnd(9)}/?` : null,
    detail: details[rnd(4)]!,
    threadKey: rnd(2) ? String(rnd(1000)) : null,
    query: rnd(2) ? `phở ${rnd(9)}` : null,
    filter: filters[rnd(3)]!,
    threadIDs: rnd(2) ? ['12', 'x'] : null,
    mid: rnd(2) ? `m${rnd(9)}` : null,
    extra: rnd(2) ? { ref: `r${rnd(5)}` } : {},
  };
}

describe('viewStateUrl', () => {
  it('ghi rồi đọc ra đúng normalize(s), với 500 trạng thái ngẫu nhiên', () => {
    let seed = 42;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
    for (let i = 0; i < 500; i++) {
      const s = randomState(rnd);
      const r = deserialize(serialize(s));
      expect(r.ok && r.state).toEqual(normalize(s));
    }
  });

  it('normalize lặp lại không đổi gì', () => {
    const s = { ...emptyState(), master: 'people' as const, query: 'x', detail: 'thread' as const };
    expect(normalize(normalize(s))).toEqual(normalize(s));
  });

  it('giữ khoá thư mục khi chưa mở cuộc trò chuyện', () => {
    const s = { ...emptyState(), folder: 'folder' as const, folderKey: 'chợ' };
    expect(serialize(s)).toBe('/messages/folders/ch%E1%BB%A3');
    expect(deserialize(serialize(s))).toEqual({ ok: true, state: normalize(s) });
  });

  it('làm sạch dữ liệu xấu', () => {
    const r = deserialize('/messages/t/5?filter=evil&threadIDs=%5Bnot&ref=x');
    expect(r.ok && r.state).toMatchObject({ threadKey: '5', filter: 'all', threadIDs: null, extra: { ref: 'x' } });
    expect(deserialize('/messages/t/%E0%A4%A')).toMatchObject({ ok: true, state: { detail: 'none' } });
    expect(deserialize('/home').ok).toBe(false);
  });
});
```

:::

## So với thư viện và chuẩn web

- **`URLSearchParams` và `URL`**: phần phân tích cú pháp chuẩn của trình duyệt, đã xử lý mã hoá phần trăm và dấu `+`. Bản viết lại dùng cả hai, bản gốc dùng lớp `URI` riêng của Facebook.
- **Navigation API** (`navigation.navigate`, sự kiện `navigate`): thay thế hiện đại cho `pushState` + `popstate`, cho phép chặn mọi điều hướng (kể cả bấm link) ở một chỗ.
- **TanStack Router** có search params có schema (kiểm bằng Zod hoặc Valibot), tự lọc giá trị xấu và tự đối xứng; **nuqs** làm việc tương tự cho Next.js.
- **fast-check**: thư viện property-based testing cho JS, sinh dữ liệu ngẫu nhiên và tự thu nhỏ ví dụ hỏng; test round-trip ở trên là một property test viết tay.
- Trong series: [#172 Route builder có kiểu](/blogs/facebook-typed-route-builder), [#20 Router SPA tải lại an toàn](/blogs/facebook-spa-router-resilient-loading), [#155 Phân tích URI an toàn](/blogs/facebook-safe-uri-parsing), [#74 Serializer query kiểu PHP](/blogs/facebook-php-query-serializer), [#77 Lọc Referrer và LinkShim](/blogs/facebook-referrer-linkshim-url-scrub).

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
- **#185 Trạng thái giao diện ghi vào URL và đọc ngược** (bài này)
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
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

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




