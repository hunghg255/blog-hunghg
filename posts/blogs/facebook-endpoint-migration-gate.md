---
title: 'Học từ Facebook #252: Cổng chuyển dần sang endpoint mới, quyết định theo tham số của từng yêu cầu'
description: 'Khi Facebook chuyển việc đăng bài từ endpoint cũ sang GraphQL, một cờ bật tắt không đủ: endpoint mới chưa hiểu hết mọi tham số mà khung soạn bài có thể gửi. ComposerPublisher hỏi "đi đường mới được không" cho từng yêu cầu, dựa vào chính các tham số khác rỗng của nó, người đăng, đối tượng xem và cổng theo loại bài, rồi đếm lý do mỗi lần từ chối. Bài này đọc danh sách chặn và danh sách cho phép, một lỗi so id với chính nó, và viết lại có test.'
date: '2026-12-17T15:40'
series: facebook
seriesOrder: 252
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-endpoint-migration-gate.png
tags: ['facebook', 'migration', 'feature-flags', 'graphql', 'architecture']
---

Thay một endpoint đang chạy bằng endpoint mới là việc ai cũng phải làm vài lần. Cách thường thấy là một cờ bật tắt: bật cho 1% người dùng, theo dõi lỗi, tăng dần. Cách này giả định endpoint mới làm được mọi thứ endpoint cũ làm. Với khung soạn bài của Facebook, giả định đó sai. Một bài đăng có thể mang hàng chục loại tham số: gắn thẻ bạn, cảm xúc, giá bán, cấu hình quảng cáo, ngày đăng lùi. Endpoint GraphQL mới được làm từng tính năng một. Bật cờ cho một người dùng mà bài của họ có giá bán, trong khi đường mới chưa hiểu giá bán, là mất dữ liệu.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `ComposerPublisher` là lớp gửi bài từ khung soạn. Trước khi gửi, nó gọi một trong các hàm `getShouldUseGraphQLForStatus`, `getShouldUseGraphQLForMedia`, `getShouldUseGraphQLForShareDialog`, `getShouldUseGraphQLForEdit`. Mỗi hàm xét tham số của chính yêu cầu đó, rồi mới tới cờ.

> [!TIP]
> **Tóm tắt**
> - Quyết định theo từng yêu cầu. Tham số khác rỗng mà đường mới chưa hiểu thì đi đường cũ; tham số rỗng không tính.
> - Hai cách viết phép thử. Danh sách chặn: có tham số khác rỗng nào trong danh sách "chỉ đường cũ làm được" thì đi đường cũ (dùng cho đăng và sửa bài). Danh sách cho phép: mọi tham số khác rỗng phải nằm trong danh sách đã hỗ trợ hoặc được phép bỏ qua (dùng cho hộp thoại chia sẻ).
> - Sau tham số là các điều kiện khác: người đăng có phải tài khoản đang đăng nhập, sửa bài có token của bài không, đối tượng xem có phải "chỉ mình tôi", cổng theo loại bài.
> - Mỗi lần quyết định tăng bộ đếm: `should_use` theo loại, `should_not_use` kèm lý do như `share_missing_features`, `edit_missing_story_token`.
> - Lỗi: hộp thoại chia sẻ gọi `_getIsDirectedPost(actorId, actorId)`, so một id với chính nó, nên mọi bài chia sẻ bị coi là "không gửi lên tường ai".

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/endpoint-gate" title="Demo cổng chuyển sang endpoint mới" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/endpoint-gate" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/endpointGate.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/endpointGate.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Hàng nút đầu bật tắt tham số của bài: "Gắn thẻ bạn", "Giá bán", "Cảm xúc", "Liên kết", "Token của bài". Hàng thứ hai gửi các loại yêu cầu. Lúc đầu, "Đăng trạng thái" đi đường mới; "Đăng lên Trang" đi đường cũ vì Trang này chưa qua cổng; "Sửa bài" đi đường cũ vì thiếu token. Bật "Cảm xúc": "Chia sẻ cho mình" bị giữ ở đường cũ (danh sách cho phép không có tham số này), trong khi "Đăng trạng thái" vẫn đi đường mới (danh sách chặn không nhắc tới nó). Bật "Giá bán" thì cả ba loại đều về đường cũ, kèm tên tham số. Cổng chia sẻ cho bài "không gửi ai" đang tắt, nên "Chia sẻ cho mình" dừng ở cổng còn "Chia sẻ lên tường bạn" đi qua. Bấm "Đã sửa lỗi gốc" để chuyển sang "Đang giữ lỗi gốc": "Chia sẻ lên tường bạn" giờ cũng dừng ở cổng. Ô "Bộ đếm nhiều nhất" cho thấy lý do nào giữ nhiều yêu cầu ở đường cũ nhất.

## Facebook làm thế nào?

Ba hàm nhỏ kiểm từng tham số:

```js
// ComposerPublisher (rút gọn)
_getContainsWhitelistedParameter(params, key) {      // tham số chỉ đường cũ làm được
  return WhitelistParameters.params.create.includes(key) && !isEmpty(params[key]);
}
_getShouldUseGraphQL(params) {                        // danh sách chặn
  for (const key in params) if (this._getContainsWhitelistedParameter(params, key)) return false;
  return true;
}
_getIsSupportedParameterForShareDialog(params, key) {
  return Object.values(SupportedParameters).includes('share_dialog_' + key)
      || UnusedParameters.params.share.includes(key)
      || isEmpty(params[key]);
}
_getShouldUseGraphQLForShareDialog(params) {          // danh sách cho phép
  for (const key in params) if (!this._getIsSupportedParameterForShareDialog(params, key)) return false;
  return true;
}
```

Hộp thoại chia sẻ đi qua một chuỗi điều kiện, mỗi điều kiện có lý do riêng:

```js
getShouldUseGraphQLForShareDialog(a) {
  ODS.bump(2966, 'webgraphml_should_use', 'share');
  if (!this._getShouldUseGraphQLForShareDialog(a)) return no('share_missing_features');
  if (CurrentUser.getAccountID() !== a.actorId)    return no('share_different_actor');
  if (a.shareType === '34' || a.shareType === '77') return false;   // không đếm
  if (a.audienceType !== 'self') return no('share_unsupported_audience_type_' + (a.audienceType || 'unset'));
  const directed = this._getIsDirectedPost(a.actorId, a.actorId);
  if ((directed && !directedGK()) || (!directed && !gkx('678300')))
    return no('share_' + (directed ? 'directed' : 'undirected') + '_failing_gating');
  return true;
}
_getIsDirectedPost(actor, target) { return actor !== target; }
_getDirectedShareDialogPostGK() { return true; }
```

Sửa bài cần token của bài trước tiên, và ghi thêm cảnh báo kèm nơi gọi:

```js
getShouldUseGraphQLForEdit(actorId, params) {
  ODS.bump(2966, 'webgraphml_should_use', 'edit');
  if (!params.story_token) {
    ODS.bump(2966, 'webgraphml_should_not_use', 'edit_missing_story_token');
    FBLogger('WebGraphML').warn('Missing story token from %s. Context: %s',
                                params.xc_edit_callsite, params.xc_entstory_context);
    return false;
  }
  if (!this._getShouldUseGraphQLForEdit(params)) return no('edit_missing_features');
  if (CurrentUser.getAccountID() !== actorId)     return no('edit_different_actor');
  return true;
}
```

Đăng trạng thái phức tạp hơn. Có tham số chặn vẫn được đi đường mới nếu đó là tham số của tính năng nhắm đối tượng hoặc quảng cáo bài viết đã có cổng riêng. Người đăng khác tài khoản (đăng với tư cách Trang) thì: nhờ quản trị viên đăng thì được; bài gửi lên tường người khác thì không; bài có ảnh xem trước đã bị sửa hoặc nhiều hơn một ảnh lấy từ link thì không; còn lại thì được. Bài lên Trang của người khác đi qua cổng "bài của khách trên Trang".

## Bên trong: chặn hay cho phép

**Danh sách chặn** liệt kê những gì đường mới chưa làm được. Thêm tham số mới vào khung soạn mà quên cập nhật danh sách thì tham số đó lặng lẽ đi sang đường mới; nếu đường mới không hiểu nó, dữ liệu mất mà không ai biết. Đổi lại, danh sách ngắn và chuyển nhanh: hầu hết yêu cầu đi đường mới ngay.

**Danh sách cho phép** liệt kê những gì đường mới đã làm được. Tham số mới, chưa ai khai báo, mặc định giữ yêu cầu ở đường cũ. An toàn hơn, chậm hơn, và mọi tham số rác hay tham số theo dõi đều phải được khai là "bỏ qua được".

Hộp thoại chia sẻ dùng danh sách cho phép; đăng và sửa bài dùng danh sách chặn. Tôi đoán lý do là hộp thoại chia sẻ được nhúng ở nhiều nơi (chia sẻ link từ trang ngoài, từ Messenger, từ ứng dụng) với tham số khó lường hơn khung soạn chính. Cũng có thể là thứ tự lịch sử: trong bundle có cả `_getIsSupportedParameter` và `_getIsSupportedParameterForEdit` theo kiểu cho phép cho đăng và sửa bài, nhưng tôi không thấy chỗ nào gọi chúng. Có vẻ hai loại này từng dùng danh sách cho phép rồi chuyển sang danh sách chặn khi đường mới đã đủ đầy.

Tên gọi gây nhầm: `ReactComposerWebWhitelistParameters` thật ra là danh sách tham số giữ yêu cầu ở đường cũ. Có tham số trong "whitelist" thì không dùng GraphQL. Tên đúng hơn là "legacy-only". Bản viết lại gọi nó là `legacyOnly`.

**Tiền tố theo loại.** Danh sách hỗ trợ là một bảng chung, tên có tiền tố: `share_dialog_message`, `edit_message`. Cùng một tham số `message` có thể đã được hỗ trợ cho chia sẻ mà chưa cho sửa bài. Tiền tố cho một bảng duy nhất mà vẫn tách được theo loại.

**Bộ đếm là bản đồ chuyển đổi.** `BanzaiODS.bumpEntityKey(2966, ...)` tăng một bộ đếm trên hệ thống số liệu nội bộ (ODS). Mỗi lý do từ chối là một khoá. Đội làm GraphQL nhìn bảng khoá biết làm tính năng nào tiếp thì chuyển được nhiều yêu cầu nhất. Một số nhánh trả `false` mà không đếm: đăng trạng thái bị chặn vì tham số, chia sẻ với `shareType` 34 hay 77. Những yêu cầu đó không hiện trên bảng, nên bảng đánh giá thấp phần còn ở đường cũ.

**Lỗi so id với chính nó.** `_getIsDirectedPost(a.actorId, a.actorId)` luôn ra `false`. Ở hàm đăng trạng thái, lời gọi đúng là `_getIsDirectedPost(actorId, c.xhpc_targetid)`, nên tham số thứ hai ở hộp thoại chia sẻ lẽ ra là id của tường đích. Hệ quả: mọi bài chia sẻ đi theo nhánh "không gửi ai" và phải qua cổng `gkx('678300')`. Cổng cho bài gửi lên tường người khác (`_getDirectedShareDialogPostGK`, luôn `true`) không bao giờ được xét. Bài chia sẻ lên tường bạn bè bị giữ ở đường cũ khi cổng kia tắt, dù đội làm đã mở hoàn toàn cho loại bài này. Bộ đếm cũng ghi sai lý do: `share_undirected_failing_gating` cho cả bài có hướng. Tôi suy luận đây là lỗi chép tay; không có tên trường đích trong tham số của hàm này để khẳng định trường nào đúng.

## Viết lại

::: spoiler `src/lib/endpointGate.ts`: danh sách chặn, danh sách cho phép, chuỗi lý do và bộ đếm
```ts /**
 * Chuyển dần việc đăng bài từ endpoint cũ sang endpoint mới mà không làm rơi tham số nào.
 *
 * - Mỗi yêu cầu được hỏi "đi đường mới được không?" trước khi gửi. Câu trả lời dựa vào chính các tham
 *   số của yêu cầu, không chỉ vào cờ bật tắt: tham số có giá trị mà đường mới chưa hiểu thì đi đường cũ.
 * - Có hai cách viết phép thử. Danh sách chặn (`legacyOnly`): có tham số nào trong danh sách mà khác
 *   rỗng thì đi đường cũ. Danh sách cho phép (`supported` + `ignorable`): mọi tham số khác rỗng đều phải
 *   được hỗ trợ hoặc được phép bỏ qua. Bản gốc dùng danh sách chặn cho tạo và sửa bài, danh sách cho phép
 *   cho hộp thoại chia sẻ.
 * - Tham số rỗng (undefined, null, chuỗi rỗng, mảng rỗng, object rỗng) không tính: form gửi kèm hàng
 *   chục trường trống mà không cần chặn.
 * - Sau phép thử tham số còn các điều kiện khác: người đăng phải là tài khoản đang đăng nhập, sửa bài
 *   phải có token của bài, đối tượng xem phải nằm trong tập đã hỗ trợ, và cổng bật tắt theo loại.
 * - Mỗi lần quyết định tăng một bộ đếm: "dùng" theo loại và "không dùng" kèm lý do. Nhìn bộ đếm biết
 *   còn tham số nào giữ chân nhiều yêu cầu ở đường cũ nhất.
 *
 * Ý tưởng từ ComposerPublisher của Facebook. Đây là bản viết lại. Ở bản gốc, hàm kiểm "bài gửi lên
 * tường người khác" của hộp thoại chia sẻ được gọi với cùng một id ở cả hai vế, nên luôn ra "không";
 * nhánh cổng cho bài gửi người khác không bao giờ được xét.
 */

export type Params = Record<string, unknown>;

export function isEmptyValue(v: unknown): boolean {
  if (v == null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false; // false và 0 là giá trị thật
}

/** Tham số khác rỗng nằm trong danh sách chặn. */
export function blockedBy(params: Params, legacyOnly: readonly string[]): string[] {
  return Object.keys(params).filter((k) => legacyOnly.includes(k) && !isEmptyValue(params[k]));
}

/** Tham số khác rỗng không được hỗ trợ và cũng không được phép bỏ qua. */
export function notAllowed(
  params: Params,
  supported: readonly string[],
  ignorable: readonly string[],
  prefix = '',
): string[] {
  return Object.keys(params).filter(
    (k) => !supported.includes(prefix + k) && !ignorable.includes(k) && !isEmptyValue(params[k]),
  );
}

export interface Decision {
  useNew: boolean;
  reason: string | null;
  /** Tham số giữ yêu cầu ở đường cũ, nếu lý do là tham số. */
  params?: string[];
}

export interface GateConfig {
  /** Tên tham số đường mới hiểu, có tiền tố theo loại (`share_dialog_`, `edit_`) như bản gốc. */
  supported: readonly string[];
  ignorable: { create: readonly string[]; share: readonly string[]; edit: readonly string[] };
  legacyOnly: { create: readonly string[]; edit: readonly string[] };
  currentAccount: string;
  gates?: { share?: boolean; pageVisitor?: (pageId: string) => boolean };
  /** Mô phỏng lỗi gốc ở hộp thoại chia sẻ (so id với chính nó). */
  legacyDirectedBug?: boolean;
}

export class EndpointGate {
  readonly counters = new Map<string, number>();
  private readonly c: GateConfig;

  constructor(c: GateConfig) {
    this.c = c;
  }

  private bump(key: string): void {
    this.counters.set(key, (this.counters.get(key) ?? 0) + 1);
  }

  private no(kind: string, reason: string, params?: string[]): Decision {
    this.bump(`not_use:${kind}_${reason}`);
    return { useNew: false, reason: `${kind}_${reason}`, params };
  }

  /** Đăng trạng thái: danh sách chặn rồi tới cổng theo đích. */
  decideCreate(params: Params, actorId: string, target: { type: 'user' | 'page'; id: string }): Decision {
    this.bump('use:create');
    const blocked = blockedBy(params, this.c.legacyOnly.create);
    if (blocked.length) return this.no('create', 'legacy_param', blocked);
    if (actorId !== this.c.currentAccount) return this.no('create', 'different_actor');
    if (target.type === 'page' && !(this.c.gates?.pageVisitor?.(target.id) ?? false))
      return this.no('create', 'failing_gating_page_visitor_post');
    return { useNew: true, reason: null };
  }

  /** Hộp thoại chia sẻ: danh sách cho phép, rồi người đăng, đối tượng xem, cổng. */
  decideShare(params: Params, actorId: string, targetId: string, audience: string | null): Decision {
    this.bump('use:share');
    const bad = notAllowed(params, this.c.supported, this.c.ignorable.share, 'share_dialog_');
    if (bad.length) return this.no('share', 'missing_features', bad);
    if (actorId !== this.c.currentAccount) return this.no('share', 'different_actor');
    if (audience !== 'self') return this.no('share', `unsupported_audience_type_${audience ?? 'unset'}`);
    const directed = this.c.legacyDirectedBug ? actorId !== actorId : actorId !== targetId;
    const gateOk = directed ? true : (this.c.gates?.share ?? false);
    if (!gateOk) return this.no('share', `${directed ? 'directed' : 'undirected'}_failing_gating`);
    return { useNew: true, reason: null };
  }

  /** Sửa bài: cần token của bài, danh sách chặn riêng cho sửa. */
  decideEdit(params: Params, actorId: string): Decision {
    this.bump('use:edit');
    if (!params.story_token) return this.no('edit', 'missing_story_token');
    const blocked = blockedBy(params, this.c.legacyOnly.edit);
    if (blocked.length) return this.no('edit', 'missing_features', blocked);
    if (actorId !== this.c.currentAccount) return this.no('edit', 'different_actor');
    return { useNew: true, reason: null };
  }
}
```
:::

## Đi qua code

`isEmptyValue` quyết định thế nào là rỗng: `undefined`, `null`, chuỗi rỗng, mảng rỗng, object rỗng. `false` và `0` là giá trị thật, vì "không cho bình luận" hay "giá 0" là thông tin. `isEmpty` của Facebook trả `true` cho `0` và `false` (với giá trị không phải object nó trả `!a`), và ném lỗi khi gặp `Map` hay `Set`. Bản viết lại cố ý khác ở điểm này để không bỏ lọt `0` và `false`.

`blockedBy` và `notAllowed` trả danh sách tham số gây ra quyết định, không chỉ `true`/`false`. Biết tham số nào giữ yêu cầu lại có ích cho log và cho người sửa lỗi. Cả hai duyệt `Object.keys`, không duyệt `for...in` như bản gốc, để thuộc tính kế thừa không lọt vào phép thử.

`EndpointGate` giữ cấu hình và một `Map` bộ đếm. Ba hàm `decideCreate`, `decideShare`, `decideEdit` đều tăng `use:<loại>` trước, rồi đi qua chuỗi điều kiện; mỗi điều kiện hỏng gọi `no(loại, lý do, tham số)`, hàm này vừa tăng bộ đếm vừa trả `Decision`. Thứ tự điều kiện giữ như bản gốc.

`decideCreate` giản lược nhánh "người đăng khác tài khoản" thành một lần từ chối; bản gốc có bốn trường hợp con như đã kể. `decideShare` có cờ `legacyDirectedBug` để so với lỗi gốc. Cổng là hàm do nơi gọi truyền vào, nên test đặt được từng tổ hợp.

## Tại sao không làm cách khác?

**Một cờ theo người dùng.** Đơn giản nhưng không biết gì về nội dung yêu cầu. Muốn an toàn thì chỉ bật cho người dùng chưa bao giờ dùng tính năng chưa hỗ trợ, và không ai biết trước điều đó.

**Gửi cả hai rồi so (shadow traffic).** Gửi bản sao yêu cầu sang đường mới ở chế độ chạy thử để so kết quả là cách tốt để kiểm đường mới đúng chưa. Với thao tác ghi như đăng bài, chạy thử cần đường mới có chế độ "không ghi thật", và vẫn phải có cổng như ở đây khi chuyển thật.

**Để server tự chọn.** Một endpoint duy nhất, server nhìn tham số rồi gọi đường cũ hay mới bên trong. Gọn cho client, nhưng khi đó client không gửi được dạng dữ liệu mới (mutation GraphQL có kiểu) cho đường mới. Cổng ở client cho phép hai đường có hai dạng yêu cầu khác nhau.

**Đường mới tự từ chối tham số lạ.** Đường mới trả lỗi khi gặp tham số chưa hiểu, client thử lại bằng đường cũ. An toàn nhưng tốn một vòng gửi cho mỗi lần từ chối, và với thao tác ghi thì phải chắc lần gửi đầu không ghi một nửa.

## Edge case và cạm bẫy

- **Tham số mặc định không rỗng.** Form gửi `privacy: 'friends'` mặc định cho mọi bài. Nếu tham số đó nằm trong danh sách chặn, mọi bài bị chặn. Phải phân biệt "người dùng chọn" với "giá trị mặc định".
- **Tham số lồng nhau.** `isEmptyValue` chỉ nhìn tầng ngoài: `{ config: { enabled: false } }` không rỗng. Danh sách chặn cấp tên tham số không thấy được trường con mà đường mới chưa hiểu.
- **Bộ đếm không bao giờ giảm về 0.** Khi một lý do biến mất khỏi bảng, có thể vì tính năng đã được hỗ trợ, hoặc vì nhánh đó bị đổi và không đếm nữa. Đọc bảng cần biết lịch sử mã.
- **Kết quả phải nhất quán trong một phiên soạn.** Gửi bài qua đường mới rồi sửa bài qua đường cũ có thể vướng chỗ hai đường lưu dữ liệu khác nhau. Token của bài ở nhánh sửa là cách bản gốc đảm bảo bài được tạo bằng đường mới.
- **Lỗi id kiểu này khó thấy bằng test.** Test chỉ với bài "không gửi ai" thì đi qua. Cần ít nhất một test cho mỗi nhánh của mỗi điều kiện; bản phác dưới có test riêng cho bài lên tường bạn.

## Dùng trong dự án

Mẫu này hợp cho mọi đợt thay hệ thống phía sau mà không thể chuyển một lần: đổi REST sang GraphQL, đổi cổng thanh toán, đổi dịch vụ tìm kiếm.

1. Viết một hàm quyết định cho mỗi loại yêu cầu, nhận chính yêu cầu.
2. Chọn danh sách chặn khi đường mới gần đủ, danh sách cho phép khi đường mới mới bắt đầu.
3. Trả lý do và tham số, đếm mọi nhánh từ chối, kể cả nhánh tưởng hiếm.
4. Viết test cho từng điều kiện, cả nhánh đúng và nhánh sai.

```ts
const gate = new EndpointGate({
  supported: ['message', 'share_dialog_message', 'share_dialog_link', 'edit_message'],
  ignorable: { create: ['tracking'], share: ['tracking'], edit: ['tracking', 'story_token'] },
  legacyOnly: { create: ['sell_price', 'boost'], edit: ['sell_price'] },
  currentAccount: session.userId,
  gates: { share: flags.has('share_graphql'), pageVisitor: (id) => flags.has(`page:${id}`) },
});
const d = gate.decideCreate(form, session.userId, { type: 'user', id: session.userId });
metrics.increment(d.useNew ? 'post.new' : `post.legacy.${d.reason}`);
await (d.useNew ? graphqlCreatePost(form) : legacyCreatePost(form));
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, test } from 'vitest';
import { EndpointGate, blockedBy, isEmptyValue, notAllowed, type GateConfig } from './endpointGate';

const cfg = (bug = false): GateConfig => ({
  supported: ['message', 'share_dialog_message', 'edit_message'],
  ignorable: { create: [], share: ['session'], edit: ['story_token'] },
  legacyOnly: { create: ['sell_price'], edit: ['sell_price'] },
  currentAccount: 'me',
  gates: { share: false },
  legacyDirectedBug: bug,
});

describe('endpointGate', () => {
  test('giá trị rỗng không tính, false và 0 thì tính', () => {
    expect([undefined, null, '', [], {}].every(isEmptyValue)).toBe(true);
    expect(isEmptyValue(false) || isEmptyValue(0)).toBe(false);
  });

  test('danh sách chặn bỏ lọt tham số lạ, danh sách cho phép thì không', () => {
    const p = { message: 'hi', feeling: 'vui', sell_price: '' };
    expect(blockedBy(p, ['sell_price'])).toEqual([]);
    expect(notAllowed(p, ['message'], [])).toEqual(['feeling']);
  });

  test('đăng bài có giá bán thì đi đường cũ, kèm tên tham số', () => {
    const g = new EndpointGate(cfg());
    const d = g.decideCreate({ message: 'hi', sell_price: '10' }, 'me', { type: 'user', id: 'me' });
    expect(d).toEqual({ useNew: false, reason: 'create_legacy_param', params: ['sell_price'] });
    expect(g.counters.get('not_use:create_legacy_param')).toBe(1);
  });

  test('chia sẻ: tham số chưa hỗ trợ, đối tượng xem, cổng theo hướng', () => {
    const g = new EndpointGate(cfg());
    expect(g.decideShare({ message: 'hi', feeling: 'x' }, 'me', 'me', 'self').reason).toBe('share_missing_features');
    expect(g.decideShare({ message: 'hi' }, 'me', 'me', 'friends').reason).toBe('share_unsupported_audience_type_friends');
    expect(g.decideShare({ message: 'hi' }, 'me', 'me', 'self').reason).toBe('share_undirected_failing_gating');
    expect(g.decideShare({ message: 'hi' }, 'me', 'friend', 'self').useNew).toBe(true);
  });

  test('lỗi gốc: bài lên tường người khác bị coi là không gửi ai', () => {
    const g = new EndpointGate(cfg(true));
    expect(g.decideShare({ message: 'hi' }, 'me', 'friend', 'self').reason).toBe('share_undirected_failing_gating');
  });

  test('sửa bài cần token và đúng người', () => {
    const g = new EndpointGate(cfg());
    expect(g.decideEdit({ message: 'a' }, 'me').reason).toBe('edit_missing_story_token');
    expect(g.decideEdit({ message: 'a', story_token: 't' }, 'other').reason).toBe('edit_different_actor');
    expect(g.decideEdit({ message: 'a', story_token: 't' }, 'me').useNew).toBe(true);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Strangler fig pattern** (Martin Fowler) mô tả đúng việc này ở cấp hệ thống: hệ mới lớn dần quanh hệ cũ, từng phần một, cho tới khi hệ cũ không còn việc.
- **LaunchDarkly, Unleash, OpenFeature** cung cấp cờ có luật nhắm theo thuộc tính người dùng. Đưa thuộc tính của chính yêu cầu vào luật thì làm được một phần, nhưng danh sách tham số được hỗ trợ vẫn nên nằm trong mã, cạnh code gửi yêu cầu.
- **Scientist** (GitHub) chạy cả đường cũ và mới, so kết quả, trả kết quả đường cũ: cách kiểm đường mới trước khi mở cổng.
- **GraphQL schema** tự từ chối trường lạ ở tầng kiểu, nên client phải biết trước đường mới hiểu gì; cổng như ở đây là chỗ giữ hiểu biết đó.
- Trong series: [#237 chuỗi cổng cho thông báo tin nhắn](/blogs/facebook-message-notification-gate), [#239 chính sách thử lại Graph API](/blogs/facebook-graph-api-retry-policy), [#167 tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit).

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
- **#252 Cổng chuyển dần sang endpoint mới** (bài này)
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




