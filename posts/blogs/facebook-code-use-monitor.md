---
title: 'Học từ Facebook #267: Theo dõi nơi còn gọi code cũ, ghi chuỗi component và hình dạng dữ liệu thay vì giá trị'
description: 'Muốn bỏ một API cũ, trước hết phải biết ai còn gọi nó. Facebook có một hàm nhỏ để làm việc đó: gọi ở trong nhánh code cũ, nó gửi tên sự kiện, chuỗi component đang render lên tới gốc, stack nếu cần, và dữ liệu đã được tóm thành hình dạng như {a=..., b=...}. Bài này đọc monitorCodeUse, cách nó phân loại dữ liệu, chỗ nó lấy chuỗi owner từ React, và viết lại có lấy mẫu, gộp trùng, có test.'
date: '2026-12-18T17:10'
series: facebook
seriesOrder: 267
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-code-use-monitor.png
tags: ['facebook', 'logging', 'deprecation', 'react', 'privacy']
---

Mọi codebase lớn đều có những API mà ai cũng muốn bỏ nhưng không ai dám xoá: một hàm nhận cả chuỗi lẫn object, một prop tương thích ngược, một nhánh `if (legacy)`. Câu hỏi luôn là "còn ai gọi nó không, và gọi từ đâu?". Tìm trong code không đủ, vì nhiều lời gọi đến từ dữ liệu: cùng một hàm, có trang truyền chuỗi, có trang truyền object.

Facebook trả lời bằng đo đạc. Trong nhánh cũ, họ gọi `monitorCodeUse('ten_su_kien', { ... })`. Hàm này gửi một bản ghi về bảng log nội bộ, kèm chuỗi component đang render. Sau vài ngày, bảng đó cho biết chính xác component nào còn dùng nhánh cũ, đủ để sửa từng chỗ rồi xoá nhánh. [#255](/blogs/facebook-error-sampling-weight) đã đọc cách lấy mẫu lỗi; bài này nói về một loại log khác, không phải lỗi mà là "đường đã đi qua".

> [!TIP]
> **Tóm tắt**
> - `monitor(event, data, { sampleRate, includeStack })`: tên sự kiện chỉ chữ thường, số, `_`, để luôn là hằng trong code.
> - Mỗi bản ghi kèm `owners`: tên các component từ chỗ đang render đi lên gốc, tối đa 1000 tầng.
> - Dữ liệu được phân loại: chuỗi giữ nguyên, số nguyên giữ nguyên, mảng thành từng phần tử tóm tắt, còn lại thành bản tóm tắt chỉ giữ hình dạng (`{year=..., email=...}`), không giữ giá trị.
> - Chuỗi được giữ nguyên, nên đừng truyền nội dung người dùng vào dưới dạng chuỗi.
> - Bản viết lại thêm cắt chuỗi dài, lấy mẫu phía client, gộp mỗi cặp (sự kiện, owners) thành một bản ghi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/code-use-monitor" title="Demo theo dõi nơi còn gọi code cũ" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/code-use-monitor" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/codeUseMonitor.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/codeUseMonitor.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một hàm cũ `formatLegacyDate` nhận chuỗi hoặc object. Bấm "Gọi từ Feed › Story › Time": một bản ghi `date_legacy_string_ctor` hiện ra với `owners` là `["StoryTimestamp","Story","Feed"]`, kèm stack và độ dài chuỗi. Bấm lại nút đó: "Lần gọi API cũ" tăng nhưng "Bản ghi đã gửi" đứng yên, vì "Gộp trùng: bật". Bấm "Gọi từ Composer › Schedule": owners khác nên có bản ghi mới. Bấm "Truyền object lạ": object `{ year, email }` thành `"{year=..., email=...}"`, địa chỉ email không ra khỏi trang. Tắt gộp trùng để thấy mỗi lần gọi một bản ghi, và bấm "Lấy mẫu: 1/1" để đổi sang 1/4: khoảng ba phần tư số lần gọi rơi vào "Bỏ do lấy mẫu".

## Facebook làm thế nào?

Hàm chính, rút gọn và đặt lại tên:

```js
// monitorCodeUse (rút gọn, tên đặt lại)
function ownerChain(node) {
  const out = [];
  while (node && out.length < 1000) {
    out.push(nameOf(node.type) || '');
    node = typeof node.tag === 'number'
      ? node.return                          // fiber
      : node._currentElement && node._currentElement._owner; // React cũ
  }
  return out;
}

function monitorCodeUse(event, data = {}, opts = {}) {
  invariant(event && !/[^a-z0-9_]/.test(event), 'bad event name');
  const log = new ScubaLogger('core_monitor', { sampleRate: opts.sampleRate });
  log.addNormal('event', event);
  log.addNormVector('owners', ownerChain(ReactCurrentOwner.current));
  log.addNormal('uri', location.href);
  log.addNormal('script_path', ScriptPath.get());
  if (opts.forceIncludeStackTrace) {
    try {
      const frames = normalizeError(new Error(event)).stackFrames;
      log.addNormVector('stacktrace', frames.map((f) => f.identifier || ''));
    } catch {}
  }
  forEachObject(data, (v, k) => {
    if (typeof v === 'string') log.addNormal(k, v);
    else if (typeof v === 'number' && (v | 0) === v) log.addInteger(k, v);
    else if (Array.isArray(v)) log.addNormVector(k, v.map(summarize));
    else log.addNormal(k, summarize(v));
  });
  log.post();
}
```

Hàm `summarize` chỉ giữ hình dạng: `null`, `undefined` thành chữ; chuỗi có nháy đơn; object thành `{k=..., }`; mảng tóm từng phần tử, mảng lồng thành `[...]`, mảng dài hơn 10 chỉ giữ 5 phần tử đầu kèm `, ...`.

Một nơi dùng nó là lớp ngày giờ nội bộ. Khi lớp này được dựng bằng đối số kiểu cũ, nó ghi `date_time_legacy_string_constructor` (dựng từ chuỗi) hoặc `date_time_legacy_valueof_constructor` với `{ className }` (dựng từ một object có `valueOf`), cả hai đều bật stack.

## Bên trong: ba lựa chọn làm cho log này dùng được

**Tên sự kiện là hằng.** Biểu thức `/[^a-z0-9_]/` chặn mọi ký tự khác, nên không thể viết `monitorCodeUse('dung_' + userId)`. Điều đó giữ số tên sự kiện nhỏ và cố định, dễ gom nhóm, và không có dữ liệu người dùng lọt vào tên.

**Chuỗi owner thay cho stack.** Stack JavaScript cho biết hàm nào gọi hàm nào, nhưng trong React hầu hết khung là của React (`renderWithHooks`, `beginWork`...), còn tên component thì bị nén mất ở bản build. `ReactCurrentOwner.current` là fiber của component đang render, và đi theo `return` lên trên cho ra chuỗi tên component, thứ người đọc log thực sự cần ("`StoryTimestamp` trong `Story` trong `Feed`"). Hàm hỗ trợ cả kiểu cây nội bộ của React cũ qua `_currentElement._owner`, phân biệt bằng việc `tag` có phải số không. Stack vẫn có khi cần, qua `forceIncludeStackTrace`.

**Phân loại theo kiểu.** Bảng log phân biệt cột chuỗi, cột số nguyên và cột vector. Chuỗi và số nguyên vào thẳng cột tương ứng; mảng vào cột vector; còn lại được tóm thành chuỗi. Bản tóm tắt chỉ có tên khoá, không có giá trị, nên truyền một object cấu hình lớn vào cũng không làm phình log và không làm lộ nội dung bên trong.

`sampleRate` được chuyển thẳng cho lớp ghi log. Tôi đoán đây là "giữ 1 trong N" như quy ước lấy mẫu phổ biến, nhưng phần quyết định nằm trong logger, không có trong module này.

## Viết lại

Bản viết lại nhận hàm gửi, hàm lấy owner, hàm lấy stack qua tham số, để chạy được ngoài Facebook và test được. Nó thêm ba thứ: cắt chuỗi dài (`maxString`), lấy mẫu ngay ở client, và `dedupe` để mỗi cặp (sự kiện, owners) chỉ gửi một lần trong phiên.

::: spoiler `src/lib/codeUseMonitor.ts`: ghi nơi còn gọi code cũ kèm chuỗi owner và hình dạng dữ liệu
```ts /**
 * Ghi lại nơi một đoạn code cũ (API sắp bỏ, nhánh tương thích) vẫn còn được gọi, mà không gửi dữ liệu thật.
 *
 * - `event` chỉ gồm chữ thường, số và `_`, để tên sự kiện luôn là hằng trong code chứ không ghép từ dữ liệu.
 * - Mỗi bản ghi kèm `owners`: chuỗi tên component từ nơi gọi lên gốc (bản gốc đi theo `fiber.return` của
 *   React, tối đa 1000 tầng), và có thể kèm stack.
 * - Dữ liệu đi kèm được phân loại: chuỗi giữ nguyên, số nguyên giữ nguyên, mảng thành từng phần tử tóm tắt,
 *   còn lại thành bản tóm tắt. `summarize` chỉ giữ hình dạng: object thành `{a=..., b=...}`, mảng lồng thành
 *   `[...]`, mảng dài hơn 10 chỉ giữ 5 phần tử đầu.
 * - Thêm so với bản gốc: cắt chuỗi dài (`maxString`), lấy mẫu phía client và ghi mỗi (sự kiện, owners) một lần
 *   (`dedupe`).
 *
 * Ý tưởng từ monitorCodeUse của Facebook. Đây là bản viết lại.
 */

export interface OwnerNode {
  type: unknown;
  return?: OwnerNode | null;
}

export interface CodeUseRecord {
  event: string;
  owners: string[];
  stack?: string[];
  normal: Record<string, string>;
  ints: Record<string, number>;
  vectors: Record<string, string[]>;
}

export interface MonitorDeps {
  send: (r: CodeUseRecord) => void;
  getOwner?: () => OwnerNode | null | undefined;
  getStack?: () => string[];
  random?: () => number;
  maxString?: number;
  dedupe?: boolean;
}

const nameOf = (t: unknown): string => {
  if (typeof t === 'string') return t;
  if (typeof t === 'function') return (t as { displayName?: string }).displayName || t.name || '';
  return '';
};

export function ownerChain(node: OwnerNode | null | undefined, max = 1000): string[] {
  const out: string[] = [];
  while (node && out.length < max) {
    out.push(nameOf(node.type));
    node = node.return;
  }
  return out;
}

const inner = (v: unknown): string => (Array.isArray(v) ? '[...]' : summarize(v));

export function summarize(v: unknown): string {
  if (v == null) return String(v);
  if (Array.isArray(v)) {
    if (v.length > 10) return '[' + v.slice(0, 5).map(inner).join(', ') + ', ...]';
    return '[' + v.map(inner).join(', ') + ']';
  }
  if (typeof v === 'string') return `'${v}'`;
  if (typeof v === 'object') return '{' + Object.keys(v).map((k) => k + '=...').join(', ') + '}';
  return String(v);
}

export function createCodeUseMonitor(deps: MonitorDeps) {
  const seen = new Set<string>();
  let sent = 0;
  let sampledOut = 0;
  const cut = (s: string) => (deps.maxString != null && s.length > deps.maxString ? s.slice(0, deps.maxString) + '…' : s);

  function monitor(event: string, data: Record<string, unknown> = {}, o: { sampleRate?: number; includeStack?: boolean } = {}) {
    if (!event || /[^a-z0-9_]/.test(event)) throw new Error(`Tên sự kiện không hợp lệ: ${event}`);
    const owners = ownerChain(deps.getOwner?.());
    if (deps.dedupe) {
      const key = event + '|' + owners.join('>');
      if (seen.has(key)) return false;
      seen.add(key);
    }
    if (o.sampleRate != null && o.sampleRate > 1 && (deps.random ?? Math.random)() * o.sampleRate >= 1) {
      sampledOut++;
      return false;
    }
    const r: CodeUseRecord = { event, owners, normal: {}, ints: {}, vectors: {} };
    if (o.includeStack && deps.getStack) {
      try {
        r.stack = deps.getStack();
      } catch {
        /* stack chỉ là phụ */
      }
    }
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'string') r.normal[k] = cut(v);
      else if (typeof v === 'number' && (v | 0) === v) r.ints[k] = v;
      else if (Array.isArray(v)) r.vectors[k] = v.map((x) => cut(summarize(x)));
      else r.normal[k] = cut(summarize(v));
    }
    deps.send(r);
    sent++;
    return true;
  }

  return {
    monitor,
    get sent() {
      return sent;
    },
    get sampledOut() {
      return sampledOut;
    },
  };
}
```
:::

## Đi qua code

**`ownerChain(node, max)`** đi theo `return` cho tới hết hoặc đủ `max` tầng. `nameOf` lấy `displayName` hoặc `name` của hàm, hoặc chính chuỗi nếu là thẻ HTML; không lấy được thì để chuỗi rỗng như bản gốc, để vị trí trong chuỗi vẫn đúng.

**`summarize(v)`** giống bản gốc từng nhánh. `inner` là phiên bản cho phần tử trong mảng: mảng lồng không đi sâu mà thành `[...]`.

**`monitor`** kiểm tên, lấy owners, rồi lần lượt: gộp trùng (khoá `event|owners`), lấy mẫu (`random() * sampleRate >= 1` thì bỏ, tức giữ khoảng 1 trong `sampleRate`), lấy stack trong `try` vì stack chỉ là phụ, phân loại dữ liệu, gửi. Hàm trả `true` khi đã gửi, `false` khi bị gộp hoặc bị bỏ do lấy mẫu.

## Tại sao không làm cách khác?

- **`console.warn` khi gọi API cũ.** Hữu ích lúc phát triển, nhưng không cho biết gì về người dùng thật, và không có trên bản build.
- **Tìm bằng công cụ tĩnh** (grep, codemod, kiểu TypeScript). Bắt được lời gọi trực tiếp, nhưng không bắt được nhánh phụ thuộc dữ liệu: cùng `new DateTime(x)`, có trang truyền số, có trang truyền chuỗi.
- **Ghi toàn bộ giá trị.** Dễ debug hơn, nhưng log trở thành nơi chứa dữ liệu người dùng, cần quản lý như dữ liệu người dùng. Ghi hình dạng là đủ để biết "loại đầu vào nào còn tồn tại".
- **Log lỗi có sẵn.** Lỗi có bảng riêng, có cảnh báo, có người trực. Đổ "đường đã đi qua" vào đó làm nhiễu. Một bảng `core_monitor` riêng tách hai việc.

## Edge case và cạm bẫy

- **Chuỗi được giữ nguyên.** Đây là chỗ dễ sai nhất: `monitor('x', { input: userText })` gửi nguyên văn nội dung người dùng. Chỉ truyền độ dài, tên lớp, cờ. Bản viết lại có `maxString` để giới hạn thiệt hại, nhưng không thay được việc chọn dữ liệu cẩn thận.
- **Chỉ có owner khi đang render.** `ReactCurrentOwner.current` chỉ có giá trị trong lúc React đang render component. Gọi từ trình xử lý sự kiện, `useEffect` hay `setTimeout` thì owners rỗng; khi đó nên bật stack. Theo tôi biết, ở bản build production của các bản React gần đây, giá trị này cũng không luôn được gán cho function component, nên đừng dựa hoàn toàn vào owners.
- **`fiber.return` đi qua cả thẻ HTML và component nội bộ.** Chuỗi sẽ có `div`, `Suspense`, các provider. Muốn gọn thì lọc khi phân tích, không lọc khi ghi.
- **Gộp trùng và lấy mẫu cùng bật.** Trong bản viết lại, khoá gộp được ghi nhận trước bước lấy mẫu, nên lần đầu bị bỏ do lấy mẫu thì các lần sau cùng khoá cũng không gửi trong phiên đó. Mỗi khoá có đúng một cơ hội. Nếu muốn khác, đổi thứ tự hai bước.
- **Số không nguyên.** `(v | 0) === v` loại số thực, số ngoài 32 bit và `NaN`. Chúng rơi xuống nhánh tóm tắt và thành chuỗi (`'3.5'`, `'NaN'`), vẫn ghi được nhưng ở cột chuỗi.
- **Tên sự kiện sai chỉ lộ ra khi chạy.** Bản gốc dùng `invariant`, bản viết lại ném lỗi. Một tên có chữ hoa trong nhánh hiếm gặp có thể ném lỗi ở production. Kiểm bằng lint nếu được.

## Dùng trong dự án

Đánh dấu một prop sắp bỏ trong thư viện component:

```tsx
import { createCodeUseMonitor } from './codeUseMonitor';

const usage = createCodeUseMonitor({
  send: (r) => navigator.sendBeacon('/log/code-use', JSON.stringify(r)),
  getStack: () => (new Error().stack ?? '').split('\n').slice(2, 8),
  maxString: 60,
  dedupe: true,
});

export function Button({ type, variant, ...rest }: ButtonProps) {
  if (type === 'primary') {
    // prop `type` cũ, thay bằng `variant`
    usage.monitor('button_legacy_type_prop', { hasVariant: variant != null ? 1 : 0 }, { sampleRate: 10, includeStack: true });
    variant ??= 'primary';
  }
  return <button className={variant} {...rest} />;
}
```

Vài ngày sau, gom theo `stack[0]` hoặc owners để có danh sách chỗ cần sửa.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it, vi } from 'vitest';
import { createCodeUseMonitor, ownerChain, summarize, type OwnerNode } from './codeUseMonitor';

const chain = (...names: string[]) => names.reduceRight<OwnerNode | null>((r, type) => ({ type, return: r }), null);

describe('summarize', () => {
  it('chỉ giữ hình dạng', () => {
    expect(summarize(null)).toBe('null');
    expect(summarize('a')).toBe("'a'");
    expect(summarize({ year: 1, email: 'x@y' })).toBe('{year=..., email=...}');
    expect(summarize([1, [2, 3], 'b'])).toBe("[1, [...], 'b']");
    expect(summarize(Array.from({ length: 12 }, (_, i) => i))).toBe('[0, 1, 2, 3, 4, ...]');
  });
});

describe('ownerChain', () => {
  it('đi lên gốc và dừng ở max', () => {
    function Story() {}
    expect(ownerChain({ type: 'span', return: { type: Story, return: null } })).toEqual(['span', 'Story']);
    expect(ownerChain(chain('a', 'b', 'c'), 2)).toEqual(['a', 'b']);
  });
});

describe('createCodeUseMonitor', () => {
  it('phân loại dữ liệu và kèm owners', () => {
    const send = vi.fn();
    const m = createCodeUseMonitor({ send, getOwner: () => chain('Time', 'Feed') });
    m.monitor('legacy_api', { s: 'abc', n: 3, f: 1.5, arr: ['x', { a: 1 }], o: { k: 1 } });
    const r = send.mock.calls[0][0];
    expect(r.owners).toEqual(['Time', 'Feed']);
    expect(r.normal).toEqual({ s: 'abc', f: '1.5', o: '{k=...}' });
    expect(r.ints).toEqual({ n: 3 });
    expect(r.vectors).toEqual({ arr: ["'x'", '{a=...}'] });
  });

  it('chặn tên sự kiện có ký tự lạ', () => {
    const m = createCodeUseMonitor({ send: () => {} });
    expect(() => m.monitor('Legacy-API')).toThrow();
  });

  it('gộp trùng theo sự kiện và owners', () => {
    let owner = chain('A');
    const send = vi.fn();
    const m = createCodeUseMonitor({ send, getOwner: () => owner, dedupe: true });
    expect(m.monitor('x')).toBe(true);
    expect(m.monitor('x')).toBe(false);
    owner = chain('B');
    expect(m.monitor('x')).toBe(true);
    expect(m.sent).toBe(2);
  });

  it('lấy mẫu giữ 1 trong N và cắt chuỗi dài', () => {
    const rolls = [0.1, 0.5, 0.9];
    const send = vi.fn();
    const m = createCodeUseMonitor({ send, random: () => rolls.shift()!, maxString: 3 });
    expect(m.monitor('x', { s: 'abcdef' }, { sampleRate: 4 })).toBe(true);
    expect(m.monitor('x', {}, { sampleRate: 4 })).toBe(false);
    expect(m.monitor('x', {}, { sampleRate: 4 })).toBe(false);
    expect(m.sampledOut).toBe(2);
    expect(send.mock.calls[0][0].normal.s).toBe('abc…');
  });

  it('stack lỗi không làm hỏng bản ghi', () => {
    const send = vi.fn();
    const m = createCodeUseMonitor({ send, getStack: () => { throw new Error('no'); } });
    m.monitor('x', {}, { includeStack: true });
    expect(send.mock.calls[0][0].stack).toBeUndefined();
  });
});
```
:::

## So với thư viện và chuẩn web

- **Reporting API và `Deprecation-Report`**: trình duyệt tự báo khi trang dùng tính năng web sắp bỏ, qua `ReportingObserver` hoặc header `Reporting-Endpoints`. Cùng ý tưởng, nhưng chỉ cho API của trình duyệt.
- **Chrome "use counters"**: theo tôi biết, Chrome đếm số trang dùng từng tính năng để quyết định có bỏ được không. Đây là bản cấp nền tảng của đúng việc này.
- **`util.deprecate` của Node.js** in cảnh báo một lần cho mỗi hàm, giống `dedupe`, nhưng chỉ in ra console.
- **React `componentStack`** trong `onRecoverableError`, `onCaughtError` và Error Boundary cho chuỗi component lúc có lỗi; owner chain ở đây là cùng loại thông tin, lấy lúc không có lỗi.
- Trong series: [#255 lấy mẫu lỗi có trọng số](/blogs/facebook-error-sampling-weight).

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
- **#267 Theo dõi nơi còn gọi code cũ** (bài này)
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




