/**
 * Từ hai ảnh chụp liên tiếp của một connection (danh sách bình luận Relay trả về) suy ra các sự kiện:
 * bình luận nào vừa được tạo, vừa bị xoá, id tạm nào vừa có id server, bình luận nào vừa bị ẩn hay
 * hiện lại.
 *
 * - `fromEdges`: bỏ cạnh null, node null, id không phải chuỗi (ghi cảnh báo), và lọc id trùng.
 * - Bình luận "đang chờ" là bình luận viết ở máy này, tới qua kênh realtime, hoặc đang mang một thao
 *   tác lạc quan. Danh sách dài ra mà số bình luận đang chờ tăng thì phần tăng là bình luận mới.
 * - Danh sách ngắn đi (và không phải đang tải lại cả connection) thì các id có ở ảnh trước mà mất ở
 *   ảnh sau là bình luận bị xoá.
 * - Id tạm có tiền tố `client:`. Ảnh sau có bình luận id server mang `client_id` trùng một id tạm
 *   của ảnh trước thì đó là cặp tạm → thật.
 * - Ẩn: `spam_display_mode` có giá trị và khác `'none'`.
 *
 * Ý tưởng từ UFI2CommentsProviderState của Facebook (hàm getDerivedStateFromProps cho danh sách bình
 * luận). Đây là bản viết lại, kiểu dữ liệu được rút gọn.
 */

export interface CommentNode {
  id: string;
  client_id?: string | null;
  is_locally_composed?: boolean;
  is_created_from_subscription?: boolean;
  optimistic_error?: unknown;
  optimistic_action?: unknown;
  spam_display_mode?: string | null;
  body?: string;
}

export type Edge = { node?: Partial<CommentNode> | null } | null | undefined;

export interface Snapshot {
  ids: string[];
  byId: Record<string, CommentNode>;
  clientIds: string[];
  hiddenIds: string[];
  newlyCreatedIds: string[];
  removedIds: string[];
  updatedToServer: { clientId: string; serverId: string }[];
  newlyHiddenIds: string[];
  newlyUnhiddenIds: string[];
  isRefetching: boolean;
}

export function isPending(c: CommentNode | undefined) {
  return (
    c != null &&
    (c.is_locally_composed === true ||
      c.is_created_from_subscription === true ||
      c.optimistic_error != null ||
      c.optimistic_action != null)
  );
}

export function isHidden(c: CommentNode | undefined) {
  return !!c && c.spam_display_mode != null && c.spam_display_mode !== 'none';
}

export const isClientId = (id: string) => id.startsWith('client:');

export function fromEdges(edges: Edge[] | null | undefined, warn: (msg: string) => void = () => {}) {
  const byId: Record<string, CommentNode> = {};
  const raw: string[] = [];
  for (const e of edges ?? []) {
    if (!e) {
      warn('cạnh null');
      continue;
    }
    const n = e.node;
    if (!n) {
      warn('node null');
      continue;
    }
    if (typeof n.id !== 'string') {
      warn('id không phải chuỗi');
      continue;
    }
    byId[n.id] = { ...n, id: n.id } as CommentNode;
    raw.push(n.id);
  }
  if (raw.length === Object.keys(byId).length) return { ids: raw, byId };
  warn('id trùng');
  const seen = new Set<string>();
  return { ids: raw.filter((id) => (seen.has(id) ? false : (seen.add(id), true))), byId };
}

export function initialSnapshot(edges: Edge[] | null | undefined, warn?: (msg: string) => void): Snapshot {
  const { ids, byId } = fromEdges(edges, warn);
  return {
    ids,
    byId,
    clientIds: ids.filter(isClientId),
    hiddenIds: ids.filter((id) => isHidden(byId[id])),
    newlyCreatedIds: [],
    removedIds: [],
    updatedToServer: [],
    newlyHiddenIds: [],
    newlyUnhiddenIds: [],
    isRefetching: false,
  };
}

/** Bình luận mới: số bình luận "đang chờ" tăng. Cả hai danh sách đều tra trong ảnh sau. */
export function newlyCreated(nextById: Record<string, CommentNode>, prevIds: string[], nextIds: string[]) {
  if (nextIds.length <= prevIds.length) return [];
  if (!nextById[nextIds[0]]) return [];
  const prevPending = prevIds.filter((id) => isPending(nextById[id]));
  const nextPending = nextIds.filter((id) => isPending(nextById[id]));
  if (nextPending.length - prevPending.length <= 0) return [];
  if (prevPending.length === 0) return nextPending;
  const old = new Set(prevPending);
  return nextPending.filter((id) => !old.has(id));
}

export function removed(prevById: Record<string, CommentNode>, nextById: Record<string, CommentNode>) {
  const prevKeys = Object.keys(prevById);
  if (Object.keys(nextById).length >= prevKeys.length) return [];
  return prevKeys.filter((id) => !(id in nextById));
}

export function updatedToServer(nextIds: string[], prevClientIds: string[], nextById: Record<string, CommentNode>) {
  const out: { clientId: string; serverId: string }[] = [];
  for (const serverId of nextIds) {
    if (isClientId(serverId)) continue;
    const clientId = nextById[serverId]?.client_id;
    if (clientId != null && prevClientIds.includes(clientId)) out.push({ clientId, serverId });
  }
  return out;
}

export function nextSnapshot(
  prev: Snapshot,
  edges: Edge[] | null | undefined,
  opts: { isRefetching?: boolean; warn?: (msg: string) => void } = {},
): Snapshot {
  const { ids, byId } = fromEdges(edges, opts.warn);
  const isRefetching = !!opts.isRefetching;
  const grew = ids.length > prev.ids.length;
  const shrank = prev.ids.length > ids.length;
  return {
    ids,
    byId,
    clientIds: ids.filter(isClientId),
    hiddenIds: ids.filter((id) => isHidden(byId[id])),
    newlyCreatedIds: grew ? newlyCreated(byId, prev.ids, ids) : [],
    removedIds: shrank && !isRefetching ? removed(prev.byId, byId) : [],
    updatedToServer: updatedToServer(ids, prev.clientIds, byId),
    newlyHiddenIds: ids.filter((id) => prev.byId[id] != null && !isHidden(prev.byId[id]) && isHidden(byId[id])),
    newlyUnhiddenIds: ids.filter((id) => prev.byId[id] != null && isHidden(prev.byId[id]) && !isHidden(byId[id])),
    isRefetching,
  };
}
