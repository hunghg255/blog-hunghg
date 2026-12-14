/**
 * Bảng route sắp theo độ cụ thể: route cụ thể hơn được thử trước, nên không cần tự sắp thứ tự khai báo.
 *
 * - Mẫu đường dẫn kiểu `/groups/{groupID}/posts/{?tab}` được dịch sang regex: đoạn chữ thường được escape,
 *   `{tên}` thành nhóm bắt theo kiểu (`Int`, `Float`, `String`, `Path`), `{?tên}` là đoạn tuỳ chọn.
 * - Hai route được so trên chuỗi regex đã dịch, từng đoạn một (tách ở `/` ngoài ngoặc). Mỗi đoạn có hạng:
 *   0 là chữ thường, 1 là regex có `\d` (số), 2 là regex khác, 3 là `<<vanity>>` (tên trang tuỳ chọn). Hạng thấp
 *   hơn đứng trước; bằng hạng thì so chữ không phân biệt hoa thường, rồi có phân biệt; hết đoạn chung thì
 *   route ít đoạn hơn đứng trước.
 * - Route mới được chèn bằng tìm nhị phân. `match` trả route đầu tiên khớp.
 * - Bản gốc chỉ đổi dấu chấm escape đầu tiên trong đoạn (`\.`) thành chữ thường, nên đoạn có hai dấu chấm như
 *   `file.tar.gz` bị xếp như regex. Ở đây đổi hết (`legacyFirstDotOnly` giữ cách gốc).
 *
 * Ý tưởng từ compareRouteExpressions và RelayRouterLite của Facebook. Đây là bản viết lại.
 */

export type ParamType = 'Int' | 'Float' | 'String' | 'Path';

export const COMPONENT_VALUE: Record<ParamType, string> = {
  Float: '-?(?:\\.\\d+|\\d+(?:\\.\\d+)?)',
  Int: '-?\\d+',
  Path: '.+?',
  String: '[^/]+',
};

export interface RouteDef {
  name: string;
  path: string;
  params?: Record<string, ParamType>;
}

export interface CompiledRoute {
  def: RouteDef;
  regex: RegExp;
  source: string;
  captureNames: string[];
}

export interface CompareOptions {
  legacyFirstDotOnly?: boolean;
}

const escapeRegex = (s: string) => s.replace(/([.?*+^$[\]\\(){}|-])/g, '\\$1');

/** Tách chuỗi regex thành các đoạn, như bản gốc: bỏ `/` và `?` ngay sau, giữ nguyên nhóm ngoặc, bỏ phần đuôi. */
export function splitRouteRegex(src: string): string[] {
  const out: string[] = [];
  for (let i = 0, start = 0, depth = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    if (ch === '/') {
      if (depth) continue;
      if (i - start > 0) out.push(src.slice(start, i));
      if (src.charAt(i + 1) === '?') i++;
      start = i + 1;
    } else if (ch === '(') {
      if (depth++) continue;
      if (i - start > 0) out.push(src.slice(start, i));
      start = i;
    } else if (ch === ')') {
      if (--depth) continue;
      if (src.charAt(i + 1) === '?') i++;
      out.push(src.slice(start, i + 1));
      start = i + 1;
    }
  }
  return out;
}

export function segmentRank(seg: string, o: CompareOptions = {}): 0 | 1 | 2 | 3 {
  if (seg === '<<vanity>>') return 3;
  const s = o.legacyFirstDotOnly ? seg.replace(/\\\./, 'x') : seg.replace(/\\\./g, 'x');
  if (!/[.+*?[\](){}=!|:]/.test(s)) return 0;
  return s.includes('\\d') ? 1 : 2;
}

export function compareRouteExpressions(a: string, b: string, o: CompareOptions = {}): number {
  const x = splitRouteRegex(a);
  const y = splitRouteRegex(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i];
    const q = y[i];
    const byRank = segmentRank(p, o) - segmentRank(q, o);
    if (byRank) return byRank;
    const pl = p.toLowerCase();
    const ql = q.toLowerCase();
    if (pl !== ql) return pl < ql ? -1 : 1;
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length - y.length;
}

export function compileRoute(def: RouteDef): CompiledRoute {
  const { path } = def;
  if (path.charAt(0) !== '/') throw new Error(`${def.name}: path phải bắt đầu bằng /`);
  if (path !== '/' && path.endsWith('/')) throw new Error(`${def.name}: path không được kết thúc bằng /`);
  const captureNames: string[] = [];
  let source = '^/$';
  if (path !== '/') {
    const parts = path
      .slice(1)
      .split('/')
      .map((part) => {
        if (/^[^/{}]+$/.test(part)) return '/' + escapeRegex(part);
        const optional = part.charAt(1) === '?';
        const name = part.slice(optional ? 2 : 1, -1);
        const type = def.params?.[name];
        if (!type) throw new Error(`${def.name}: thiếu kiểu cho tham số ${name}`);
        captureNames.push(name);
        const group = '(' + COMPONENT_VALUE[type] + ')';
        return optional ? '(?:/' + group + ')?' : '/' + group;
      });
    source = '^' + parts.join('') + '/?$';
  }
  return { def, regex: new RegExp(source), source, captureNames };
}

export class RouteTable {
  private routes: CompiledRoute[] = [];
  private o: CompareOptions;

  constructor(o: CompareOptions = {}) {
    this.o = o;
  }

  add(def: RouteDef): CompiledRoute {
    const existing = this.routes.find((r) => r.def.name === def.name);
    if (existing) return existing;
    const c = compileRoute(def);
    let lo = 0;
    let hi = this.routes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (compareRouteExpressions(c.source, this.routes[mid].source, this.o) <= 0) hi = mid;
      else lo = mid + 1;
    }
    this.routes.splice(lo, 0, c);
    return c;
  }

  match(pathname: string): { route: RouteDef; params: Record<string, string | undefined> } | null {
    for (const r of this.routes) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      const params: Record<string, string | undefined> = {};
      r.captureNames.forEach((n, i) => (params[n] = m[i + 1]));
      return { route: r.def, params };
    }
    return null;
  }

  list(): string[] {
    return this.routes.map((r) => r.def.name);
  }
}
