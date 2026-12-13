/**
 * Đọc URL "nghi ngờ trước": tách theo regex của RFC 3986, rồi từ chối những dạng
 * mà trình duyệt hiểu khác với người đọc: scheme lạ (javascript:), userinfo
 * (a@b), host có ký tự trông giống "/" "?" "#", dấu "\" khi không có host,
 * và "//" bị chèn tab hay xuống dòng ở giữa.
 * Ý tưởng từ URIAbstractBase, URIRFC3986 và URISchemes của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export interface UriParts {
  scheme: string | null;
  authority: string | null;
  userinfo: string | null;
  host: string | null;
  port: number | null;
  path: string;
  query: string | null;
  fragment: string | null;
  /** Có scheme mà không có "//host", như mailto:x hay tel:123. */
  isGeneric: boolean;
}

/** Regex tách URL theo phụ lục B của RFC 3986, thêm nhánh cho IPv6 trong ngoặc vuông và không cho "\" vào authority. */
const RFC3986 = /^([^:/?#]+:)?(\/\/([^\\/?#@]*@)?(\[[A-Fa-f0-9:.]+\]|[^\\/?#:]*)(:[0-9]*)?)?([^?#]*)(\?[^#]*)?(#.*)?/;

export function parseRfc3986(input: string): UriParts | null {
  if (input.trim() === '') return null;
  const m = RFC3986.exec(input);
  if (!m) return null;
  const scheme = m[1] ? m[1].slice(0, -1) : null;
  const authority = m[2] ? m[2].slice(2) : null;
  const portText = m[5] ? m[5].slice(1) : '';
  return {
    scheme,
    authority,
    userinfo: m[3] ? m[3].slice(0, -1) : null,
    host: m[2] ? m[4] : null,
    port: portText ? parseInt(portText, 10) : null,
    path: m[6] ?? '',
    query: m[7] ? m[7].slice(1) : null,
    fragment: m[8] ? m[8].slice(1) : null,
    isGeneric: authority === null && !!scheme,
  };
}

/** Danh sách scheme được phép, ngắn hơn nhiều so với của Facebook (họ có cả fb-messenger, itms-apps...). Không có javascript, vbscript. */
export const DEFAULT_SCHEMES = ['http', 'https', 'mailto', 'tel', 'sms', 'blob', 'data', 'wss'] as const;

export function isAllowedScheme(scheme: string | null, allowed: readonly string[] = DEFAULT_SCHEMES): boolean {
  return scheme == null || scheme === '' || allowed.includes(scheme.toLowerCase());
}

/**
 * Ký tự không được có trong host: ký tự điều khiển, dấu câu ASCII trừ "-" "." ":" "[" "]" "_",
 * các mã "không phải ký tự" của Unicode, và những ký tự trông như "/" "?" "#"
 * (＃ ／ ？ ﹖ ﹟ ⁇ ⁈). Trình duyệt chuẩn hoá tên miền theo IDNA, nên "／" có thể thành "/".
 * Cùng tập ký tự với regex của Facebook.
 */
export const UNSAFE_HOST = /[\x00-\x2c\x2f\x3b-\x40\x5c\x5e\x60\x7b-\x7f﷐-﷯￰-￿⁇⁈﹖﹟＃／？]/;

/**
 * Không có scheme mà chuỗi lại trông như có: "[^/]*:" trước dấu "/" đầu tiên,
 * hoặc hai dấu "/" bị chèn ký tự điều khiển ("/\t/evil.com"). Trình duyệt bỏ tab
 * và xuống dòng khỏi URL, nên chuỗi đó thành "//evil.com".
 */
const LOOKS_PROTOCOL_RELATIVE = /^(?:[^/]*:|[\x00-\x1f]*\/[\x00-\x1f]*\/)/;

export type Reason =
  | 'empty'
  | 'scheme'
  | 'host-chars'
  | 'query'
  | 'userinfo'
  | 'backslash'
  | 'protocol-relative'
  | 'path-without-slash';

export const REASON_TEXT: Record<Reason, string> = {
  empty: 'chuỗi rỗng',
  scheme: 'scheme không nằm trong danh sách cho phép',
  'host-chars': 'host có ký tự không an toàn',
  query: 'query không giải mã được',
  userinfo: 'có userinfo (phần trước @)',
  backslash: 'không có host mà path có dấu \\',
  'protocol-relative': 'trông như URL bắt đầu bằng // hoặc có scheme bị che',
  'path-without-slash': 'có host mà path không bắt đầu bằng /',
};

/** Đọc query kiểu a=1&b=2, ném lỗi nếu có %xx hỏng (như bộ đọc query của Facebook). */
export function parseQuery(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!query) return out;
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = decodeURIComponent((eq < 0 ? pair : pair.slice(0, eq)).replace(/\+/g, ' '));
    out[key] = eq < 0 ? '' : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
  }
  return out;
}

export type CheckResult = { ok: true; uri: UriParts; query: Record<string, string> } | { ok: false; reason: Reason };

/**
 * Kiểm tra theo đúng thứ tự của URIAbstractBase.parse ở chế độ không ném lỗi.
 * Trả về lý do đầu tiên khiến chuỗi bị từ chối.
 */
export function checkUri(raw: string, schemes: readonly string[] = DEFAULT_SCHEMES): CheckResult {
  const input = raw.trim();
  if (input === '') return { ok: false, reason: 'empty' };
  const uri = parseRfc3986(input) ?? { scheme: null, authority: null, userinfo: null, host: null, port: null, path: '', query: null, fragment: null, isGeneric: false };
  if (!isAllowedScheme(uri.scheme, schemes)) return { ok: false, reason: 'scheme' };
  if (UNSAFE_HOST.test(uri.host ?? '')) return { ok: false, reason: 'host-chars' };
  let query: Record<string, string>;
  try {
    query = parseQuery(uri.query ?? '');
  } catch {
    return { ok: false, reason: 'query' };
  }
  if (uri.userinfo !== null) return { ok: false, reason: 'userinfo' };
  if (!uri.host && uri.path.includes('\\')) return { ok: false, reason: 'backslash' };
  if (!uri.scheme && LOOKS_PROTOCOL_RELATIVE.test(input)) return { ok: false, reason: 'protocol-relative' };
  if (uri.host && uri.path && !uri.path.startsWith('/')) return { ok: false, reason: 'path-without-slash' };
  return { ok: true, uri, query };
}

export function tryParseUri(raw: string, schemes?: readonly string[]): UriParts | null {
  const r = checkUri(raw, schemes);
  return r.ok ? r.uri : null;
}

/**
 * Dùng cho ?next=... sau khi đăng nhập: chỉ nhận đường dẫn tương đối bắt đầu bằng "/"
 * (không phải "//"), hoặc URL http(s) có host nằm trong danh sách.
 */
export function isSafeRedirect(raw: string, allowedHosts: readonly string[]): boolean {
  const r = checkUri(raw, ['http', 'https']);
  if (!r.ok) return false;
  const { uri } = r;
  if (!uri.scheme && uri.authority === null) return uri.path.startsWith('/') || uri.path === '';
  const host = (uri.host ?? '').toLowerCase();
  return allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
}
