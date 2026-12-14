/**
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
