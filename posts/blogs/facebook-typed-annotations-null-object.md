---
title: 'Học từ Facebook #184: Annotation có kiểu cho phép đo, và bản rỗng dùng chung để code gọi không cần if'
description: 'TimingAnnotations là cái túi gắn thông tin phụ vào một phép đo hiệu năng của Facebook: chuỗi thì ghi đè, tập thì không trùng, vector thì giữ thứ tự, Map chỉ được tạo khi cần, và hook "trước khi gửi" chạy đúng một lần lúc đóng gói. Bên cạnh nó là một bản rỗng cùng giao diện, dùng chung một instance: phép đo không được lấy mẫu hay đã kết thúc thì trả bản rỗng, và mọi chỗ gọi cứ việc gọi. Bài này đọc nó, chỉ ra chỗ combine làm mất vector, và viết lại.'
date: '2026-12-14T07:20'
series: facebook
seriesOrder: 184
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-typed-annotations-null-object.png
tags: ['facebook', 'performance', 'logging', 'design-patterns', 'typescript']
---

Một phép đo hiệu năng hiếm khi chỉ là một con số. "Tải bảng tin mất 1,2 giây" chỉ có ích khi kèm theo: trên route nào, người dùng đang ở nhóm thử nghiệm nào, đã chạy qua những bước nào, tải bao nhiêu bài. Những thông tin đó được gắn vào từ khắp nơi trong code, từ component tới tầng mạng, bởi những người không biết (và không nên phải biết) phép đo hiện tại có đang được ghi lại hay không.

`TimingAnnotations` trong `22.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) giải quyết hai việc đó. Nó là một cái túi có kiểu: mỗi loại annotation có cách gộp riêng. Và nó có một **bản rỗng** cùng giao diện, theo mẫu Null Object: khi phép đo không được lấy mẫu, đã kết thúc, hoặc không tồn tại, nơi gọi nhận về bản rỗng và cứ thế gọi, không cần một dòng `if` nào. Bài này đọc module đó và cách `TimeSliceInteraction`, `ResourceTimingsStore` dùng nó, rồi viết lại có thêm loại số đếm.

> [!TIP]
> **Tóm tắt**
> - Ba loại annotation: **chuỗi** (`addStringAnnotation`, ghi đè), **tập** (`addSetAnnotation`/`addSetElement`, không trùng), **vector** (`addVectorAnnotation` ghi đè cả mảng, `addVectorElement` nối thêm, giữ thứ tự và cho trùng).
> - Mỗi loại một `Map`, chỉ được tạo ở lần ghi đầu tiên. Phép đo không có annotation không tốn object nào.
> - `registerOnBeforeSend(fn)`: hook chạy lúc `prepareToSend()`, đúng một lần, rồi danh sách hook bị xoá.
> - Bản rỗng có cùng các phương thức ghi, mỗi phương thức chỉ `return this`. Nơi tạo phép đo giữ **một instance rỗng dùng chung** và trả nó khi phép đo không hoạt động.
> - `combine(a, b)` gộp chuỗi và tập (a thắng khi trùng), nhưng **không gộp vector**: vector của b bị mất.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/timing-annotations" title="Demo timing-annotations" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/timing-annotations" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/annotations.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/annotations.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo mở một phép đo theo tỉ lệ lấy mẫu bạn chọn. "Chạy một bước" gọi cùng một hàm ghi annotation (route, nhóm thử nghiệm, bước, số bài) trong cả hai trường hợp. Ô "Map đã tạo" cho thấy bản thật chỉ cấp phát khi có annotation đầu tiên. Thêm vài hook rồi "Đóng gói và gửi": hook thêm trường `memory` vào gói, và lần đóng gói sau không chạy lại hook đó. Kéo tỉ lệ về 0% để thấy bản rỗng: mọi nút vẫn bấm được, gói gửi đi là `null`. Cuối cùng gộp hai gói để xem quy tắc "gói mới thắng".

## Facebook làm thế nào?

### Bản thật: ba Map được tạo lười

```js
// (rút gọn)
function TimingAnnotations() {
  this.sets = null;
  this.strings = null;
  this.vectors = null;
  this.hooks = [];
}
addStringAnnotation(key, value) {
  this.strings = this.strings || new Map();
  this.strings.set(key, value);
  return this;
}
addSetElement(key, value) {
  var m = this.sets || new Map(), s = m.get(key) || new Set();
  s.add(value);
  m.set(key, s);
  this.sets = m;
  return this;
}
addVectorElement(key, value) {
  var m = (this.vectors = this.vectors || new Map()), arr = m.get(key) || [];
  arr.push(value);
  m.set(key, arr);
  return this;
}
```

Mỗi phương thức trả `this` để gọi nối chuỗi. Ba kiểu gộp khác nhau có lý do: route là một giá trị (ghi đè là đúng), danh sách nhóm thử nghiệm là một tập (gắn hai lần vẫn là một), còn các bước đã chạy là một chuỗi sự kiện (thứ tự và số lần đều có nghĩa).

### Đóng gói

```js
// (rút gọn)
prepareToSend() {
  var self = this;
  this.hooks.forEach(fn => fn(self));
  this.hooks = [];
  var setProps = {};
  if (this.sets) for (var [k, s] of this.sets) setProps[k] = Array.from(s.values());
  var stringProps = {};
  if (this.strings) for (var [k, v] of this.strings) stringProps[k] = v;
  var vectorProps = {};
  if (this.vectors) for (var [k, v] of this.vectors) vectorProps[k] = v;
  return { setProps, stringProps, vectorProps };
}
```

Hook chạy **trước** khi đọc các Map, nên hook có thể thêm annotation vào chính gói sắp gửi. Đây là chỗ để gắn những thông tin chỉ có ý nghĩa ở cuối phép đo (bộ nhớ đã dùng, số request đang treo) mà không phải bắt mọi nơi kết thúc phép đo nhớ làm việc đó.

Trong bản gốc, vòng lặp qua `Map` được Babel biên dịch thành đoạn dài với `Symbol.iterator`; ý nghĩa thì đơn giản như trên.

### Bản rỗng

```js
// (rút gọn)
function EmptyTimingAnnotations() {}
EmptyTimingAnnotations.prototype.addStringAnnotation = function () { return this; };
EmptyTimingAnnotations.prototype.addSetAnnotation    = function () { return this; };
EmptyTimingAnnotations.prototype.addSetElement       = function () { return this; };
EmptyTimingAnnotations.prototype.addVectorAnnotation = function () { return this; };
EmptyTimingAnnotations.prototype.addVectorElement    = function () { return this; };
EmptyTimingAnnotations.prototype.registerOnBeforeSend = function () { return this; };
```

Module xuất bản thật làm mặc định và gắn bản rỗng vào thuộc tính `EmptyTimingAnnotations` (cùng với hai tên khác cho trace: `EmptyTraceTimingAnnotations` trỏ tới cùng lớp rỗng, `TraceTimingAnnotations` trỏ tới bản thật).

Bản rỗng **không có** `prepareToSend`. Nơi dùng chỉ gọi `prepareToSend` trên bản thật mình tự tạo; bản rỗng chỉ được trao cho người ghi, không bao giờ được đóng gói.

### Nơi dùng: một instance rỗng cho cả module

`TimeSliceInteraction` (phép đo một tương tác, xem [#179](/blogs/facebook-timeslice-async-context)) tạo sẵn một instance rỗng ở đầu module:

```js
// (rút gọn)
var EMPTY = new TimingAnnotations.EmptyTimingAnnotations();

inform(name, extra) {
  if (!this.isEnabledAndNotDone()) return EMPTY;
  var ann = new TimingAnnotations();
  this.points.push({ ts: now(), name, annotations: ann, guardStack, ...extra });
  return ann;
}
```

Nơi gọi viết `interaction.inform("first_paint").addStringAnnotation("route", r)`, và dòng đó an toàn dù tương tác đã kết thúc, chưa bao giờ được lấy mẫu, hay bị tắt. `ResourceTimingsStore.annotate(type, uri)` cũng vậy: không tìm thấy bản ghi tài nguyên thì trả instance rỗng dùng chung.

Dùng chung một instance là an toàn vì bản rỗng không có state. Không có allocation nào cho trường hợp phổ biến nhất (phần lớn tương tác không được lấy mẫu).

### combine

```js
// (rút gọn)
TimingAnnotations.combine = function (a, b) {
  if (a != null && b != null) {
    a.stringProps = { ...b.stringProps, ...a.stringProps };
    a.setProps = { ...b.setProps, ...a.setProps };
    return a;
  }
  return a != null ? a : b;
};
```

Ba điểm đáng để ý. Thứ nhất, `combine` làm việc trên **gói đã đóng** (kết quả `prepareToSend`), không phải trên instance. Thứ hai, nó **sửa `a`** rồi trả về `a`. Thứ ba, `vectorProps` không được đụng tới: kết quả giữ vector của `a`, vector của `b` mất. Với tập, phép spread cũng không hợp nhất mà ghi đè: khoá `experiments` có ở cả hai thì kết quả là mảng của `a`, không phải hợp của hai mảng.

## Bên trong: Null Object và chi phí của việc "có thể không đo"

Cách thay thế cho bản rỗng là để mọi nơi gọi tự kiểm tra:

```ts
const ann = interaction.inform('first_paint');
if (ann) ann.addStringAnnotation('route', r);
```

Có ba vấn đề. Mỗi chỗ gọi thêm một nhánh, nhân lên hàng trăm chỗ. Người viết chỗ gọi phải biết phép đo có thể vắng mặt, và quên một lần là một `TypeError` chỉ xảy ra khi phép đo không được lấy mẫu, tức là khó tái hiện trong lúc phát triển (nơi thường bật lấy mẫu 100%). Và TypeScript buộc bạn viết `?.` khắp nơi, làm nhiễu code nghiệp vụ.

Null Object chuyển quyết định "có ghi hay không" về đúng một chỗ: nơi tạo. Chỗ gọi luôn nhận một object có đủ phương thức. Cái giá là bạn không biết từ chỗ gọi rằng annotation có thực sự được ghi hay không, và đôi khi điều đó quan trọng (ví dụ nếu tính annotation tốn kém). Bản viết lại thêm `enabled` để chỗ gọi kiểm tra khi thật sự cần:

```ts
if (ann.enabled) ann.addString('tree', JSON.stringify(bigTree));
```

Cấp phát lười theo cùng tinh thần: phép đo không có annotation loại nào thì không tạo Map loại đó. Với hàng nghìn điểm đo trong một phiên, ba Map rỗng mỗi điểm là đáng kể.

## Viết lại

::: spoiler `src/lib/annotations.ts`: bốn loại annotation, Map lười, hook chạy một lần, bản rỗng, combine có vector

```ts
/**
 * Viết lại ý tưởng của `TimingAnnotations` (facebook.com, gắn thông tin phụ vào một phép đo):
 * - ba loại annotation có kiểu riêng: chuỗi (ghi đè), tập (không trùng), vector (giữ thứ tự, cho trùng);
 * - Map chỉ được tạo khi có annotation đầu tiên;
 * - hook "trước khi gửi" chạy đúng một lần, ngay lúc đóng gói;
 * - có bản rỗng cùng giao diện: mọi phương thức trả về chính nó và không làm gì,
 *   nên chỗ gọi không cần `if (sampled)` khi phép đo không được lấy mẫu;
 * - `combine(a, b)`: gộp hai gói, giá trị của a thắng.
 * Khác bản gốc: `combine` gộp cả vector (bản gốc chỉ gộp chuỗi và tập, vector của b bị mất)
 * và có thêm số (đếm cộng dồn).
 */

export interface AnnotationPayload {
  string: Record<string, string>;
  set: Record<string, string[]>;
  vector: Record<string, string[]>;
  int: Record<string, number>;
}

export interface Annotations {
  readonly enabled: boolean;
  addString(key: string, value: string): this;
  addToSet(key: string, ...values: string[]): this;
  addToVector(key: string, ...values: string[]): this;
  increment(key: string, by?: number): this;
  onBeforeSend(fn: (a: Annotations) => void): this;
  /** Chạy các hook rồi đóng gói. Bản rỗng trả về null. */
  prepareToSend(): AnnotationPayload | null;
}

export class NoopAnnotations implements Annotations {
  readonly enabled = false;
  addString(): this {
    return this;
  }
  addToSet(): this {
    return this;
  }
  addToVector(): this {
    return this;
  }
  increment(): this {
    return this;
  }
  onBeforeSend(): this {
    return this;
  }
  prepareToSend(): null {
    return null;
  }
}

export class TraceAnnotations implements Annotations {
  readonly enabled = true;
  private strings: Map<string, string> | null = null;
  private sets: Map<string, Set<string>> | null = null;
  private vectors: Map<string, string[]> | null = null;
  private ints: Map<string, number> | null = null;
  private hooks: ((a: Annotations) => void)[] = [];

  addString(key: string, value: string): this {
    (this.strings ??= new Map()).set(key, value);
    return this;
  }
  addToSet(key: string, ...values: string[]): this {
    const m = (this.sets ??= new Map());
    let s = m.get(key);
    if (!s) m.set(key, (s = new Set()));
    for (const v of values) s.add(v);
    return this;
  }
  addToVector(key: string, ...values: string[]): this {
    const m = (this.vectors ??= new Map());
    let arr = m.get(key);
    if (!arr) m.set(key, (arr = []));
    arr.push(...values);
    return this;
  }
  increment(key: string, by = 1): this {
    const m = (this.ints ??= new Map());
    m.set(key, (m.get(key) ?? 0) + by);
    return this;
  }
  onBeforeSend(fn: (a: Annotations) => void): this {
    this.hooks.push(fn);
    return this;
  }
  /** Map nào đã được tạo (để demo thấy cấp phát lười). */
  allocated(): string[] {
    const r: string[] = [];
    if (this.strings) r.push('string');
    if (this.sets) r.push('set');
    if (this.vectors) r.push('vector');
    if (this.ints) r.push('int');
    return r;
  }
  prepareToSend(): AnnotationPayload {
    // lấy danh sách hook ra trước: hook thêm hook mới thì hook mới không chạy lần này
    const hooks = this.hooks;
    this.hooks = [];
    for (const h of hooks) h(this);
    return {
      string: Object.fromEntries(this.strings ?? []),
      set: Object.fromEntries([...(this.sets ?? [])].map(([k, s]) => [k, [...s]])),
      vector: Object.fromEntries([...(this.vectors ?? [])].map(([k, v]) => [k, [...v]])),
      int: Object.fromEntries(this.ints ?? []),
    };
  }
}

/** Phép đo có được lấy mẫu thì dùng bản thật, không thì bản rỗng. */
export function createAnnotations(sampled: boolean): Annotations {
  return sampled ? new TraceAnnotations() : new NoopAnnotations();
}

/** Gộp hai gói đã đóng: a thắng khi trùng khoá chuỗi, tập hợp nhất, vector nối a sau b, số cộng. */
export function combine(a: AnnotationPayload | null, b: AnnotationPayload | null): AnnotationPayload | null {
  if (!a) return b;
  if (!b) return a;
  const set: Record<string, string[]> = { ...b.set };
  for (const [k, v] of Object.entries(a.set)) set[k] = [...new Set([...(set[k] ?? []), ...v])];
  const vector: Record<string, string[]> = { ...b.vector };
  for (const [k, v] of Object.entries(a.vector)) vector[k] = [...(vector[k] ?? []), ...v];
  const int: Record<string, number> = { ...b.int };
  for (const [k, v] of Object.entries(a.int)) int[k] = (int[k] ?? 0) + v;
  return { string: { ...b.string, ...a.string }, set, vector, int };
}
```

:::

## Đi qua code

- `Annotations` là giao diện chung; `NoopAnnotations` và `TraceAnnotations` cùng hiện thực nó. `enabled` cho biết đang cầm bản nào.
- Bản rỗng có `prepareToSend()` trả `null`. Bản gốc không có phương thức này; thêm vào để hai bản thay được cho nhau hoàn toàn, và `combine` đã sẵn sàng nhận `null`.
- `addToSet(key, ...values)` và `addToVector(key, ...values)` gộp hai cặp phương thức của bản gốc (một phần tử và cả mảng). `addVectorAnnotation` của bản gốc **ghi đè** mảng; nếu bạn cần ghi đè, xoá rồi thêm.
- `increment` là loại thứ tư, không có trong bản gốc: đếm cộng dồn (số bài đã tải, số lần thử lại), và `combine` cộng chúng.
- `prepareToSend` lấy danh sách hook ra rồi mới chạy. Hook đăng ký hook mới thì hook mới chờ lần đóng gói sau. Bản gốc gọi `forEach` trên mảng đang có rồi gán mảng rỗng, nên hook thêm trong lúc chạy cũng bị bỏ qua (không chạy và bị xoá); kết quả gần giống, chỉ khác hook mới có còn hay không.
- Gói trả về là bản sao (`[...s]`, `[...v]`). Bản gốc trả thẳng mảng vector trong Map, nên sửa gói sau khi gửi sẽ sửa cả instance.
- `combine` không sửa tham số, hợp nhất tập, nối vector (b trước, a sau, như thứ tự thời gian nếu a là gói mới hơn), cộng số.

## Tại sao không làm cách khác?

**Một object `Record<string, unknown>` cho mọi annotation.** Đơn giản, nhưng không có cách gộp rõ ràng khi hai nơi cùng ghi một khoá. Kiểu hoá theo loại buộc người ghi chọn ý nghĩa ngay lúc ghi.

**Trả `undefined` khi không đo, dùng `?.` ở chỗ gọi.** Hợp lệ, nhưng chuyển gánh nặng về hàng trăm chỗ gọi và dễ quên. Xem phần trên.

**Proxy bắt mọi lời gọi.** Một `new Proxy({}, { get: () => () => proxy })` cũng là một Null Object, không cần liệt kê phương thức. Nhưng mất kiểm tra kiểu và chậm hơn lời gọi phương thức thường; một lớp vài dòng là đủ.

**Tính annotation lúc đóng gói thay vì hook.** Có thể, nếu nơi đóng gói biết mọi thứ cần gắn. Hook cho phép module khác (không biết lúc nào phép đo kết thúc) đăng ký "khi nào gửi thì gắn thêm cái này".

## Edge case và cạm bẫy

- **Annotation đắt tiền.** Bản rỗng bỏ qua lời gọi nhưng không bỏ qua việc tính tham số: `ann.addString('state', JSON.stringify(store))` vẫn chạy `JSON.stringify`. Kiểm tra `enabled` hoặc truyền giá trị đã có sẵn.
- **Gắn sau khi đã gửi.** Ghi vào bản thật sau `prepareToSend` không lỗi nhưng không đi đâu cả, trừ khi đóng gói lần nữa. Bản gốc đối phó bằng cách trả bản rỗng sau khi phép đo kết thúc (`isEnabledAndNotDone`).
- **Dữ liệu cá nhân trong annotation.** Annotation chuỗi rất dễ thành chỗ chứa URL đầy đủ, từ khoá tìm kiếm, tên người. Nên có danh sách khoá cho phép, hoặc kiểm tra ở `prepareToSend`.
- **Kích thước gói.** Vector không có giới hạn; một vòng lặp gọi `addToVector` mỗi khung hình sẽ tạo gói hàng chục nghìn phần tử. Đặt giới hạn số phần tử hoặc dùng `increment`.
- **`combine` sửa tham số (bản gốc).** Gói `a` sau khi gộp đã khác; nếu `a` còn được dùng ở chỗ khác (ví dụ đã đưa vào hàng đợi gửi), nó đổi theo.
- **Trùng tên giữa các loại.** `route` vừa là chuỗi vừa là tập là hợp lệ về mặt kỹ thuật (hai Map khác nhau) nhưng khó đọc ở phía phân tích. Đặt quy ước đặt tên theo loại.

## Dùng trong dự án

```ts
import { combine, createAnnotations, type Annotations } from './annotations';

const SAMPLE_RATE = 0.05;

class Interaction {
  readonly annotations: Annotations;
  private start = performance.now();
  constructor(public name: string) {
    this.annotations = createAnnotations(Math.random() < SAMPLE_RATE);
    this.annotations.onBeforeSend((a) => a.addString('visibility', document.visibilityState));
  }
  end() {
    const payload = this.annotations.prepareToSend();
    if (!payload) return; // không được lấy mẫu
    navigator.sendBeacon('/perf', JSON.stringify({ name: this.name, duration: performance.now() - this.start, ...payload }));
  }
}

// Chỗ gọi không biết và không cần biết có đang đo hay không
function renderFeed(i: Interaction, stories: Story[]) {
  i.annotations.addString('route', location.pathname).addToSet('experiments', ...activeExperiments()).increment('stories', stories.length);
  for (const s of stories) i.annotations.addToVector('kinds', s.kind);
}

// Gộp số liệu của một phép đo con vào phép đo cha
const parentPayload = combine(child.annotations.prepareToSend(), parent.annotations.prepareToSend());
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { NoopAnnotations, TraceAnnotations, combine, createAnnotations } from './annotations';

describe('annotations', () => {
  it('bản rỗng nhận mọi lời gọi và đóng gói ra null', () => {
    const a = createAnnotations(false);
    expect(a).toBeInstanceOf(NoopAnnotations);
    expect(a.addString('a', 'b').addToSet('s', 'x').increment('n').prepareToSend()).toBeNull();
  });

  it('mỗi loại có cách gộp riêng', () => {
    const a = new TraceAnnotations();
    a.addString('route', '/a').addString('route', '/b');
    a.addToSet('tags', 'x', 'y', 'x');
    a.addToVector('steps', 'load', 'load');
    a.increment('n').increment('n', 4);
    expect(a.prepareToSend()).toEqual({
      string: { route: '/b' },
      set: { tags: ['x', 'y'] },
      vector: { steps: ['load', 'load'] },
      int: { n: 5 },
    });
  });

  it('chỉ tạo Map khi cần', () => {
    const a = new TraceAnnotations();
    expect(a.allocated()).toEqual([]);
    a.addString('k', 'v');
    expect(a.allocated()).toEqual(['string']);
  });

  it('hook chạy đúng một lần, trước khi đóng gói', () => {
    const a = new TraceAnnotations();
    let calls = 0;
    a.onBeforeSend((x) => {
      calls++;
      x.addString('late', 'yes');
    });
    expect(a.prepareToSend().string.late).toBe('yes');
    a.prepareToSend();
    expect(calls).toBe(1);
  });

  it('combine: a thắng chuỗi, hợp tập, nối vector, cộng số', () => {
    const a = { string: { k: 'a' }, set: { s: ['x'] }, vector: { v: ['2'] }, int: { n: 1 } };
    const b = { string: { k: 'b', o: '1' }, set: { s: ['y'] }, vector: { v: ['1'] }, int: { n: 2 } };
    expect(combine(a, b)).toEqual({ string: { k: 'a', o: '1' }, set: { s: ['y', 'x'] }, vector: { v: ['1', '2'] }, int: { n: 3 } });
    expect(combine(null, b)).toBe(b);
  });
});
```

:::

## So với thư viện và chuẩn web

- **OpenTelemetry**: span có attributes (giá trị đơn, ghi đè) và events (danh sách có thời gian, gần với vector). `NonRecordingSpan` của OTel chính là một Null Object: tracer trả nó khi không lấy mẫu, mọi lời gọi `setAttribute` đều không làm gì.
- **`performance.mark(name, { detail })`** (User Timing Level 3): gắn một object tuỳ ý vào một mốc thời gian, không có quy tắc gộp.
- **Sentry**: `tags` (chuỗi, có chỉ mục để tìm), `contexts` (object), `breadcrumbs` (danh sách có thứ tự, giới hạn số lượng): ba loại với ba mục đích, cùng ý tưởng phân loại.
- **Mẫu Null Object** (Bobby Woolf, *Pattern Languages of Program Design 3*): thay kiểm tra null bằng một object có hành vi "không làm gì".
- Trong series: [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context), [#177 Ghép Resource Timing với request](/blogs/facebook-resource-timing-match), [#26 Ring buffer biết trace nào mất log](/blogs/facebook-trace-ring-buffer), [#7 Gom log rồi gửi một lần](/blogs/facebook-batch-logger), [#66 Lấy mẫu bằng PRNG có seed](/blogs/facebook-seeded-prng-sampling).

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
- **#184 Ghi chú đo lường có kiểu và đối tượng rỗng** (bài này)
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




