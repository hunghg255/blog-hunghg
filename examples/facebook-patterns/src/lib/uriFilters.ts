/**
 * Viết lại ý tưởng của `URIAbstractBase.registerFilter` + `HostnameRewriter` (facebook.com): mọi địa chỉ
 * trang tạo ra bằng lớp URI đều đi qua một chuỗi bộ lọc NGAY LÚC đổi thành chuỗi. Nhờ vậy cùng một bản
 * JS chạy được trên tên miền khác (bản .onion cho Tor, bản Free Basics) mà không sửa chỗ nào dựng link.
 * - bộ lọc nhận một URI, trả URI (có thể là bản sao đã sửa); chạy theo thứ tự đăng ký;
 * - `HostnameRewriter` đăng ký ba bộ lọc: gom host chat (`*channel-proxy*`/`*edge-chat*`) về một tên;
 *   ép https cho host của mình; đổi đuôi tên miền gốc sang tên miền đang chạy (và CDN sang CDN tương ứng);
 * - kèm theo, biểu thức "đây có phải link của mình không" được dựng lại theo tên miền đang chạy, có hoặc
 *   không nhận tên miền con.
 * Khác bản gốc: tên miền là tham số (không cứng facebook.com); dùng URL chuẩn; bộ lọc nằm trong một
 * registry riêng thay vì biến cấp module dùng chung cho cả trang.
 */

export type UriFilter = (u: URL) => URL;

export const escapeRegExp = (s: string) => String(s).replace(/([.*+?^=!:${}()|[\]/\\])/g, '\\$1');

export class UriRegistry {
  private filters: UriFilter[] = [];
  register(f: UriFilter): () => void {
    this.filters.push(f);
    return () => {
      this.filters = this.filters.filter((x) => x !== f);
    };
  }
  /** Áp mọi bộ lọc rồi đổi thành chuỗi. URL gốc không bị sửa. */
  toString(input: string | URL, base?: string): string {
    let u = new URL(String(input), base);
    for (const f of this.filters) u = f(new URL(u.href));
    return u.href;
  }
  get size() {
    return this.filters.length;
  }
}

export interface RewriteConfig {
  /** tên miền gốc mà code dựng link, ví dụ "example.com" */
  canonical: string;
  /** tên miền đang chạy, ví dụ "examplecorewwwi.onion"; bằng canonical thì không đổi gì */
  current: string;
  /** đổi CDN khi chạy ở tên miền khác, ví dụ { from: 'examplecdn.net', to: 'cdnxyz.onion' } */
  cdn?: { from: string; to: string };
  /** host chat nhiều bản (channel-proxy-3.example.com) được gom về `${chatHost}.${canonical}` */
  chatHostPattern?: RegExp;
  chatHost?: string;
  /** isOwn nhận tên miền con của current */
  allowSubdomains?: boolean;
}

export function ownHostRegex(cfg: Pick<RewriteConfig, 'current' | 'allowSubdomains'>): RegExp {
  return new RegExp((cfg.allowSubdomains ? '(^|\\.)' : '^') + escapeRegExp(cfg.current) + '$', 'i');
}

/** Host của mình theo nghĩa rộng: tên miền đang chạy hoặc tên miền gốc, kèm tên miền con. */
function anyOwnRegex(cfg: RewriteConfig): RegExp {
  return new RegExp('(^|\\.)(' + escapeRegExp(cfg.current) + '|' + escapeRegExp(cfg.canonical) + ')$', 'i');
}

export function chatHostFilter(cfg: RewriteConfig): UriFilter {
  const re = cfg.chatHostPattern ?? new RegExp('^(.*(?:channel-proxy|edge-chat).*)\\.(' + escapeRegExp(cfg.canonical) + ')$', 'i');
  const target = cfg.chatHost ?? 'edge-chat';
  return (u) => {
    const m = re.exec(u.hostname);
    if (!m || m.length < 3) return u;
    u.hostname = target + '.' + m[2];
    return u;
  };
}

export function httpsFilter(cfg: RewriteConfig): UriFilter {
  const own = anyOwnRegex(cfg);
  return (u) => {
    if (own.test(u.hostname) && u.protocol === 'http:') u.protocol = 'https:';
    return u;
  };
}

export function domainFilter(cfg: RewriteConfig): UriFilter {
  const own = anyOwnRegex(cfg);
  const tail = new RegExp(escapeRegExp(cfg.canonical) + '$', 'i');
  const cdnTail = cfg.cdn ? new RegExp(escapeRegExp(cfg.cdn.from) + '$', 'i') : null;
  return (u) => {
    const host = u.hostname;
    if (own.test(host)) u.hostname = host.replace(tail, cfg.current);
    else if (cdnTail && cfg.cdn) u.hostname = host.replace(cdnTail, cfg.cdn.to);
    return u;
  };
}

/** Lắp đủ bộ như `registerFacebookFilters`: thứ tự chat → https → đổi tên miền. */
export function installHostnameRewriter(reg: UriRegistry, cfg: RewriteConfig) {
  const off = [reg.register(chatHostFilter(cfg)), reg.register(httpsFilter(cfg)), reg.register(domainFilter(cfg))];
  const own = ownHostRegex(cfg);
  return {
    isOwn: (url: string) => {
      try {
        return own.test(new URL(url).hostname);
      } catch {
        return false;
      }
    },
    uninstall: () => off.forEach((f) => f()),
  };
}

/** Bộ lọc của bản Free Basics: www.<gốc> → web.<gốc>. */
export function wwwToWebFilter(canonical: string): UriFilter {
  const re = new RegExp('^www\\.(|.*\\.)' + escapeRegExp(canonical) + '$');
  return (u) => {
    if (re.test(u.hostname)) u.hostname = u.hostname.replace(/^www\./, 'web.');
    return u;
  };
}
