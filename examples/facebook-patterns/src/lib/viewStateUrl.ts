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
