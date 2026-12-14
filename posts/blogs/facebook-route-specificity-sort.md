---
title: 'Học từ Facebook #269: Bảng route tự sắp theo độ cụ thể, so từng đoạn của regex đã dịch'
description: 'Router "khớp route đầu tiên" luôn có một luật ngầm: khai báo route cụ thể trước route chung. Quên một lần là /groups/feed rơi vào /groups/{id}. Router nhẹ của Relay bên trong Facebook bỏ luật đó: mỗi route được dịch sang regex, và bảng route giữ thứ tự theo một hàm so sánh xếp đoạn chữ cố định trước tham số số, tham số số trước tham số chữ. Bài này đọc compareRouteExpressions, RelayRouterLite, một lỗi nhỏ với dấu chấm, và viết lại có test.'
date: '2026-12-18T17:30'
series: facebook
seriesOrder: 269
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-route-specificity-sort.png
tags: ['facebook', 'router', 'regex', 'relay', 'sorting']
---

Đây là bảng route của một ứng dụng nhóm, viết theo thứ tự nghĩ ra:

```ts
'/groups/{slug}'     // nhóm theo tên
'/groups/{id}'       // nhóm theo id số
'/groups/feed'       // bảng tin chung của các nhóm
```

Với router "thử lần lượt, lấy route đầu tiên khớp", cả `/groups/123` lẫn `/groups/feed` đều rơi vào route đầu, vì `{slug}` khớp mọi thứ. Muốn đúng, phải tự sắp: `/groups/feed` trước, rồi `{id}`, rồi `{slug}`. Khi bảng có vài trăm route nằm rải rác trong nhiều file, luật "tự sắp cho đúng" không giữ nổi.

Router nhẹ của Relay trong Facebook (`RelayRouterLite`) giải quyết bằng một hàm so sánh. Mỗi route được dịch sang regex; bảng route luôn được giữ sắp theo hàm đó; và hàm đó xếp route cụ thể hơn lên trước. Thứ tự khai báo không còn quan trọng. [#251](/blogs/facebook-typed-route-parse) và [#172](/blogs/facebook-typed-route-builder) đã đọc cách Facebook định nghĩa route có kiểu tham số; bài này đọc cách bảng route chọn route nào khi nhiều route cùng khớp.

> [!TIP]
> **Tóm tắt**
> - Mẫu `/groups/{id}` với `id: Int` được dịch thành `^/groups/(-?\d+)/?$`. Đoạn chữ được escape; `{?tab}` thành đoạn tuỳ chọn.
> - Hai route được so trên chuỗi regex đã dịch, từng đoạn một. Hạng của đoạn: 0 là chữ cố định, 1 là regex có `\d`, 2 là regex khác, 3 là chỗ giữ `<<vanity>>`. Hạng nhỏ đứng trước.
> - Cùng hạng thì so chữ không phân biệt hoa thường, rồi có phân biệt. Hết đoạn chung thì route ít đoạn hơn đứng trước.
> - Route mới được chèn bằng tìm nhị phân, nên bảng luôn đã sắp; tìm route là duyệt từ đầu tới route khớp đầu tiên.
> - Lỗi nhỏ: chỉ dấu chấm escape đầu tiên được coi là chữ, nên `archive.tar.gz` bị xếp như một regex.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/route-specificity" title="Demo bảng route theo độ cụ thể" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/route-specificity" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/routeSpecificity.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/routeSpecificity.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Tám route được khai báo theo thứ tự lộn xộn, `/{vanity}` đứng đầu. Cột trái là bảng đã sắp, cột phải là thứ tự khai báo; route khớp được in đậm ở cả hai. Bấm `/groups/123`: bảng sắp chọn "nhóm theo id", còn ô "Khớp theo thứ tự khai báo" cho thấy thứ tự khai báo chọn "nhóm theo slug", vì `{slug}` được khai báo trước và khớp mọi thứ. `/groups/feed` cũng vậy. Bấm `/groups/feed`, `/groups/hoi-meo`, `/zuck`, `/`: bảng sắp luôn chọn route cụ thể nhất. Bấm `/files/archive.tar.gz`: bảng sắp chọn "tệp lưu trữ". Bấm "Bật lỗi gốc": "tệp lưu trữ" tụt xuống dưới `/files/{name}` và đường dẫn đó rơi vào "tệp theo tên". Ô nhập cho phép gõ đường dẫn bất kỳ; "Tham số" hiện giá trị bắt được.

## Facebook làm thế nào?

Hàm so sánh, rút gọn và đặt lại tên:

```js
// compareRouteExpressions (rút gọn, tên đặt lại)
function compare(a, b) {
  const x = split(a), y = split(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const byRank = rank(x[i]) - rank(y[i]);
    if (byRank) return byRank;
    const p = x[i].toLowerCase(), q = y[i].toLowerCase();
    if (p !== q) return p < q ? -1 : 1;
    if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

function rank(seg) {
  if (seg === '<<vanity>>') return 3;
  seg = seg.replace(/\\\./, 'x');            // chỉ dấu chấm đầu tiên
  if (/[.+*?\[\](){}=!|:]/.test(seg)) return seg.includes('\\d') ? 1 : 2;
  return 0;
}
// split: tách ở "/" nằm ngoài ngoặc, bỏ "?" ngay sau "/" hoặc ")", mỗi nhóm "(...)" là một đoạn
```

Bảng route dùng nó khi thêm route, và để tìm:

```js
// RelayRouterLite (rút gọn, tên đặt lại)
const routes = [];
function addRoute(R) {
  if (compiled.has(R)) return;
  validate(R);                         // path bắt đầu bằng "/", không kết thúc bằng "/"
  const i = binaryInsertIndex(R, 0, routes.length);   // so bằng compare(<=0 thì sang trái)
  if (routes[i] !== R) routes.splice(i, 0, R);
}
function getRoute(uri) {
  if (uri.getDomain() && uri.getDomain() !== location.hostname) return null;
  for (const R of routes) {
    const params = match(compile(R), uri);   // regex trên path, gộp thêm query
    if (params) return new R(params, uri);
  }
  return null;
}
```

Phần dịch path: mỗi đoạn khớp `/^[^\/{}]+$/` là chữ, được escape; đoạn còn lại là `{tên}` hoặc `{?tên}`, tra kiểu trong định nghĩa tham số để lấy regex (`Int` là `-?\d+`, `String` là `[^/]+`, `Path` là `.+?`, `Float` cho số thực). Kết quả có `/?$` ở cuối để chấp nhận dấu gạch chéo thừa.

## Bên trong: vì sao so trên regex mà không so trên mẫu

Hàm so sánh nhận chuỗi regex, không nhận mẫu `/groups/{id}`. Lý do: regex đã mang đủ thông tin về **kiểu** của tham số. `{id}` và `{slug}` trông giống nhau ở mẫu, nhưng sau khi dịch thì một bên là `(-?\d+)`, một bên là `([^/]+)`. Hạng 1 dành cho đoạn có `\d`: tham số số hẹp hơn tham số chữ, nên được thử trước.

Thứ hạng gói gọn một trực giác về độ cụ thể:

1. **Chữ cố định** (`feed`) khớp đúng một giá trị.
2. **Số** (`(-?\d+)`) khớp một tập con của chuỗi.
3. **Regex khác** (`([^/]+)`, `(.+?)`) khớp gần như mọi thứ.
4. **Vanity** (`<<vanity>>`) là chỗ giữ đặc biệt, luôn xếp cuối. Tôi đoán đây là đoạn tên trang tuỳ chọn kiểu `facebook.com/zuck`, thứ phải thua mọi route khác; tôi không thấy nơi sinh ra chuỗi này trong phần codebase đã đọc.

So từng đoạn từ trái sang giữ đúng cấu trúc cây: `/groups/feed` và `/{vanity}` khác nhau ngay đoạn đầu (`groups` hạng 0, `([^/]+)` hạng 2), nên mọi route bắt đầu bằng `/groups` đứng trước `/{vanity}`.

Khi hai đoạn cùng hạng, so chữ chỉ để có thứ tự ổn định (cùng một tập route luôn ra cùng một bảng), không mang nghĩa "cụ thể hơn". Cuối cùng, route ngắn hơn đứng trước khi phần chung giống nhau: `/groups` trước `/groups/feed`. Vì regex có `/?$` ở cuối, hai route này không bao giờ cùng khớp một đường dẫn, nên thứ tự đó không ảnh hưởng kết quả.

Mỗi lần thêm route là một lần tìm nhị phân trên mảng đã sắp, rồi `splice`. Tìm route vẫn tuyến tính, nhưng bảng đã sắp nên route khớp đầu tiên chính là route cụ thể nhất.

### Lỗi dấu chấm

`rank` đổi `\.` thành `x` để một đoạn chữ có dấu chấm (sau khi escape thành `\.`) không bị coi là regex. Nhưng `replace` không có cờ `g`, nên chỉ dấu chấm đầu tiên được đổi. `archive\.tar\.gz` thành `archivextar\.gz`, vẫn còn `.`, nên bị xếp hạng 2, ngang `([^/]+)`, rồi thua khi so chữ vì `(` nhỏ hơn `a`. Kết quả: `/files/archive.tar.gz` rơi vào `/files/{name}`. Bản viết lại dùng cờ `g`.

## Viết lại

Bản viết lại giữ nguyên phần tách đoạn, xếp hạng, so sánh và dịch path, gói vào một `RouteTable` có `add`, `match`, `list`, và có lựa chọn giữ lỗi dấu chấm để so sánh.

::: spoiler `src/lib/routeSpecificity.ts`: dịch mẫu route sang regex, sắp bảng route theo độ cụ thể
```ts /**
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
```
:::

## Đi qua code

**`splitRouteRegex`** đếm độ sâu ngoặc. `/` ngoài ngoặc kết thúc một đoạn; `(` ở độ sâu 0 mở một đoạn mới; `)` về độ sâu 0 đóng đoạn, nuốt cả `?` theo sau. Phần đuôi sau dấu phân cách cuối (`$`) bị bỏ. Ví dụ `^/groups/(-?\d+)/?$` thành `['^', 'groups', '(-?\d+)']`.

**`segmentRank`** xem đoạn có ký tự regex đặc biệt nào không (sau khi đổi `\.` thành chữ). Không có là chữ cố định. Có thì xem có `\d` không.

**`compareRouteExpressions`** đúng như bản gốc.

**`compileRoute`** kiểm path, dịch từng đoạn, ghi tên tham số theo thứ tự nhóm bắt. Tham số thiếu kiểu thì ném lỗi rõ ràng (bản gốc dùng `nullthrows` trên cả bảng định nghĩa).

**`RouteTable.add`** bỏ qua route trùng tên, tìm nhị phân với `<= 0` sang trái như bản gốc, rồi chèn. **`match`** trả route khớp đầu tiên và tham số bắt được.

## Tại sao không làm cách khác?

- **Bắt người viết tự sắp.** Cách của Express, và của nhiều router cũ. Chạy được với bảng nhỏ trong một file; dễ sai khi route đến từ nhiều module.
- **Cây tiền tố (radix tree).** Cách của find-my-way (Fastify), httprouter, và router của Hono. Chữ cố định luôn thắng tham số theo cấu trúc cây, tìm route nhanh hơn duyệt mảng. Nhưng khó phân biệt "tham số số" với "tham số chữ" ở cùng vị trí; nhiều thư viện cấm hai tham số khác tên ở cùng chỗ.
- **Điểm số cho mỗi route** (cách React Router từ v6): cộng điểm cho từng đoạn chữ, trừ cho đoạn động, sắp theo tổng. Gần với ý tưởng ở đây, nhưng không biết kiểu tham số.
- **So trên mẫu thay vì regex.** Phải tự hiểu cú pháp mẫu và bảng kiểu. So trên regex đã dịch dùng lại đúng thứ router dùng để khớp.

## Edge case và cạm bẫy

- **Regex có `\d` không chắc là số.** Hạng 1 chỉ kiểm chuỗi `\d` có trong đoạn. `Float` cũng có `\d` nên cùng hạng với `Int`. Một kiểu tuỳ chỉnh như `[a-z\d]+` cũng được hạng 1 dù rộng hơn `-?\d+`.
- **Hai route cùng hạng, cùng khớp.** `/x/{a}` kiểu `Int` và `/x/{b}` kiểu `Float` đều khớp `/x/12`. Thứ tự lúc đó do so chữ quyết định, không do ý nghĩa. Tránh khai báo những cặp như vậy.
- **Tham số tuỳ chọn.** `/a/{?tab}` thành `^/a(?:/([^/]+))?/?$`, tách ra `['^', 'a', '(?:/([^/]+))?']`. Đoạn tuỳ chọn có hạng 2, nên `/a/settings` (chữ) vẫn đứng trước.
- **`Path` ở giữa.** `(.+?)` khớp cả `/`. `/docs/{rest}/edit` với `rest: Path` khớp `/docs/a/b/edit`, nhưng nếu đứng trước một route cụ thể hơn ở đoạn sau thì nuốt luôn. Hàm so sánh không biết đoạn nào nuốt được nhiều đoạn.
- **Route trùng.** Bản gốc nhận diện trùng bằng chính lớp route; bản viết lại theo tên. Hai tên khác nhau cùng path vẫn được thêm cả hai, và route đứng sau không bao giờ khớp.
- **Tên miền khác.** `getRoute` của bản gốc trả `null` nếu URI có tên miền khác `location.hostname`, để liên kết sang trang khác không bị router trong trang bắt nhầm. Bản viết lại chỉ nhận `pathname`; tự kiểm origin trước khi gọi.

## Dùng trong dự án

Route đến từ nhiều module, mỗi module tự đăng ký, không ai cần biết thứ tự:

```ts
import { RouteTable } from './routeSpecificity';

export const routes = new RouteTable();

// groups/routes.ts
routes.add({ name: 'group', path: '/groups/{id}', params: { id: 'Int' } });
routes.add({ name: 'groupBySlug', path: '/groups/{slug}', params: { slug: 'String' } });
// feed/routes.ts, nạp sau, vẫn được xếp đúng chỗ
routes.add({ name: 'groupsFeed', path: '/groups/feed' });

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (!a || a.origin !== location.origin) return;
  const hit = routes.match(a.pathname);
  if (!hit) return;
  e.preventDefault();
  navigate(hit.route.name, hit.params);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { RouteTable, compareRouteExpressions, compileRoute, segmentRank, splitRouteRegex } from './routeSpecificity';

const ROUTES = [
  { name: 'profile', path: '/{vanity}', params: { vanity: 'String' as const } },
  { name: 'fileByName', path: '/files/{name}', params: { name: 'String' as const } },
  { name: 'slug', path: '/groups/{slug}', params: { slug: 'String' as const } },
  { name: 'id', path: '/groups/{id}', params: { id: 'Int' as const } },
  { name: 'feed', path: '/groups/feed' },
  { name: 'archive', path: '/files/archive.tar.gz' },
  { name: 'groups', path: '/groups' },
  { name: 'home', path: '/' },
];
const table = (legacy = false) => {
  const t = new RouteTable({ legacyFirstDotOnly: legacy });
  ROUTES.forEach((r) => t.add(r));
  return t;
};

describe('compileRoute và splitRouteRegex', () => {
  it('dịch mẫu sang regex và tách đoạn', () => {
    const c = compileRoute(ROUTES[3]);
    expect(c.source).toBe('^/groups/(-?\\d+)/?$');
    expect(splitRouteRegex(c.source)).toEqual(['^', 'groups', '(-?\\d+)']);
    expect(compileRoute({ name: 'x', path: '/a/{?tab}', params: { tab: 'String' } }).source).toBe('^/a(?:/([^/]+))?/?$');
  });

  it('chặn path sai dạng', () => {
    expect(() => compileRoute({ name: 'x', path: 'groups' })).toThrow();
    expect(() => compileRoute({ name: 'x', path: '/groups/' })).toThrow();
    expect(() => compileRoute({ name: 'x', path: '/g/{id}' })).toThrow();
  });
});

describe('xếp hạng', () => {
  it('chữ, số, regex khác, vanity', () => {
    expect(segmentRank('feed')).toBe(0);
    expect(segmentRank('(-?\\d+)')).toBe(1);
    expect(segmentRank('([^/]+)')).toBe(2);
    expect(segmentRank('<<vanity>>')).toBe(3);
    expect(segmentRank('a\\.b\\.c')).toBe(0);
    expect(segmentRank('a\\.b\\.c', { legacyFirstDotOnly: true })).toBe(2);
  });

  it('route ngắn hơn đứng trước khi phần chung giống nhau', () => {
    expect(compareRouteExpressions('^/groups/?$', '^/groups/feed/?$')).toBeLessThan(0);
  });
});

describe('RouteTable', () => {
  it('sắp theo độ cụ thể, không theo thứ tự khai báo', () => {
    expect(table().list()).toEqual(['home', 'archive', 'fileByName', 'groups', 'feed', 'id', 'slug', 'profile']);
  });

  it('chọn route cụ thể nhất', () => {
    const t = table();
    expect(t.match('/groups/123')).toEqual({ route: ROUTES[3], params: { id: '123' } });
    expect(t.match('/groups/feed')?.route.name).toBe('feed');
    expect(t.match('/groups/hoi-meo')?.params).toEqual({ slug: 'hoi-meo' });
    expect(t.match('/zuck')?.route.name).toBe('profile');
    expect(t.match('/groups/')?.route.name).toBe('groups');
    expect(t.match('/a/b/c')).toBeNull();
  });

  it('lỗi dấu chấm của bản gốc làm tệp lưu trữ rơi vào route theo tên', () => {
    expect(table().match('/files/archive.tar.gz')?.route.name).toBe('archive');
    expect(table(true).match('/files/archive.tar.gz')?.route.name).toBe('fileByName');
  });
});
```
:::

## So với thư viện và chuẩn web

- **URLPattern** (chuẩn web, đã có trong Chromium và các bản Node gần đây theo tôi biết) cho cú pháp mẫu `/groups/:id(\\d+)` chung cho trình duyệt và server, nhưng không tự sắp nhiều mẫu; việc chọn mẫu nào thắng vẫn là của bạn.
- **React Router** (v6 trở đi) tự xếp route theo điểm độ cụ thể khi khớp, không phụ thuộc thứ tự khai báo.
- **find-my-way** (Fastify), **httprouter** (Go) dùng cây tiền tố: chữ cố định thắng tham số theo cấu trúc.
- **Express** khớp theo thứ tự khai báo; tự sắp là việc của bạn.
- Trong series: [#251 parse route có kiểu](/blogs/facebook-typed-route-parse), [#172 dựng URL từ route có kiểu](/blogs/facebook-typed-route-builder), [#53 cache và prefetch theo route](/blogs/facebook-route-cache-prefetch).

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
- **#269 Bảng route sắp theo độ cụ thể** (bài này)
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




