---
title: 'Học từ Facebook #247: Dàn phẳng interaction trace thành luồng sự kiện cho profiler'
description: 'Mỗi tương tác trên Facebook (mở khung chat, bấm thích) được đo thành một interaction trace: một túi số đo gồm span con, lần render React, payload tải về, module được tải. Khi bộ ghi trace Loom kết thúc một phiên ghi, InteractionTracingLoomProvider chọn những trace liên quan và đổi từng loại số đo thành các sự kiện START, END, POINT trên cùng một trục thời gian. Bài này đọc cách chọn trace, cách mỗi loại số đo được đổi, một lỗi thoát vòng lặp sớm, và viết thêm bước xuất sang định dạng Trace Event để mở bằng Perfetto.'
date: '2026-12-17T14:50'
series: facebook
seriesOrder: 247
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-interaction-trace-flatten.png
tags: ['facebook', 'performance', 'tracing', 'profiling', 'devtools']
---

Một lần bấm "mở khung chat" trên Facebook kéo theo rất nhiều việc: tải module của ô soạn tin, gọi GraphQL lấy tin nhắn, dàn xếp payload, render vài component React. Mỗi hệ thống tự đo phần của mình và ghi vào interaction trace của lượt bấm đó. Nhưng khi kỹ sư mở trace trong công cụ xem, họ cần một trục thời gian duy nhất, nơi các khối của mọi hệ thống nằm cạnh nhau.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), Loom là bộ ghi trace hiệu năng ([#107](/blogs/facebook-snappy-log-compression) có nói về phần tuần tự hoá và nén của nó). Loom gom sự kiện từ nhiều "provider". `InteractionTracingLoomProvider` là provider đổi dữ liệu của `InteractionTracingMetrics` (kho các interaction trace) thành sự kiện của Loom, ngay trước khi phiên ghi kết thúc.

> [!TIP]
> **Tóm tắt**
> - Thời gian trong trace là tương đối so với lúc điều hướng. Sự kiện ghi vào bộ đệm Loom là tuyệt đối: `navigationStart + t`.
> - Phiên ghi do một interaction kích hoạt thì chỉ lấy trace của interaction đó. Còn lại lấy mọi trace chưa hoàn tất hoặc hoàn tất sau lúc phiên ghi bắt đầu.
> - Mỗi khối là một cặp `INTERACTION_TRACE_START` và `INTERACTION_TRACE_END` mang `traceId`, `blockName`, `blockType`, `execUnitName`; dữ liệu đi kèm nằm ở sự kiện END. Mốc giữa là `INTERACTION_TRACE_POINT`.
> - Span con chỉ lấy vài loại đã biết. Mốc đánh dấu thành khối dài 0. Payload có thêm mốc giữa, thống kê theo package được dàn thành khoá `pkg_key`. Mục chưa có mốc kết thúc bị bỏ qua.
> - Lỗi: gặp một payload thiếu mốc, bản gốc `return` khỏi cả vòng lặp, các payload sau đó không được ghi.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/trace-flatten" title="Demo dàn phẳng interaction trace" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/trace-flatten" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/traceFlatten.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/traceFlatten.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có ba trace mẫu: tải trang (hoàn tất trước lúc bắt đầu ghi), mở khung chat (chưa hoàn tất) và thả tim (hoàn tất sau lúc bắt đầu ghi). Ở chế độ "Ghi theo thời gian", ô "Trace được chọn" có hai trace sau. Bấm "Ghi theo interaction" thì chỉ còn trace mở khung chat. Mỗi dòng bên dưới là một sự kiện trên trục thời gian chung: thanh xanh là khối, chấm vàng là mốc giữa. Bấm "Payload thiếu mốc" để thêm một payload chưa có mốc kết thúc: bản viết lại chỉ bỏ payload đó. "Tải file JSON" xuất `trace.json` theo định dạng Trace Event, mở được bằng ui.perfetto.dev hay `chrome://tracing`.

## Facebook làm thế nào?

Chọn trace khi phiên ghi sắp kết thúc, rồi gọi từng bộ đổi:

```js
// InteractionTracingLoomProvider.loomTraceWillEnd (rút gọn)
const navStart = performanceNavigationStart();
loomTraceWillEnd() {
  const dump = InteractionTracingMetrics.dump();
  const ids = [];
  if (session.triggerInfo.type === 'INTERACTION' && session.triggerInfo.interaction_id != null)
    ids.push(session.triggerInfo.interaction_id);
  else for (const id in dump) {
    const done = dump[id].completed != null ? navStart + dump[id].completed : null;
    if (done == null || done > session.startTime) ids.push(id);
  }
  ids.forEach((id) => {
    const t = dump[id];
    this.subSpans(t, id, t.qplEvent); this.markerPoints(t, id, t.qplEvent);
    this.requireDeferreds(t, id); this.bootloads(t, id); this.reactRender(t, id);
    this.payloadResources(t, id); this.imagePreloader(t, id); this.payloadTimings(t, id);
    this.ranges('hidden', t, id, t.hiddenTimings); this.ranges('offline', t, id, t.offlineTimings);
    this.factories(t);
  });
}
addEvent(e, t) { session.buffer.addEvent(e, navStart + t); }
```

Span con, chỉ lấy vài loại:

```js
// InteractionTracingLoomProvider, span con (rút gọn)
for (const unit in trace.subSpans) trace.subSpans[unit].forEach((s, i) => {
  if (!['AppTiming', 'CometHeroTiming', 'RelayQuery', 'HeroTracing', 'GraphAPI', 'FluxAction', 'DOMEventTiming'].includes(s.type)) return;
  if (s.type === 'CometHeroTiming' && !matchesPolicy(s.data, trace.metadata.tracePolicy, qplEvent)) return;
  const block = { blockName: unit + '_' + i, blockType: s.type, execUnitName: unit, traceId: id, traceType: trace.type };
  this.addEvent({ type: 'INTERACTION_TRACE_START', ...block }, s.start);
  this.addEvent({ type: 'INTERACTION_TRACE_END', blockAnnotations: s.data, ...block }, s.end);
});
```

Payload, chỗ có lỗi thoát sớm:

```js
// InteractionTracingLoomProvider, payload (rút gọn)
for (const name in trace.payloadTimings) {
  const p = trace.payloadTimings[name];
  if (p.start == null || p.end == null) return;   // thoát cả hàm, bỏ luôn các payload sau
  const block = { blockName: name, blockType: p.payloadType, execUnitName: name, traceId: id, traceType: trace.type };
  this.addEvent({ type: 'INTERACTION_TRACE_START', ...block }, p.start);
  for (const pt of Object.keys(p.points))
    this.addEvent({ type: 'INTERACTION_TRACE_POINT', blockName: name, execUnitName: name, pointName: pt, pointAnnotations: {}, traceId: id }, p.points[pt]);
  const ann = { ...p.data };
  for (const pkg in p.pkgStat) for (const k in p.pkgStat[pkg]) ann[pkg + '_' + k] = p.pkgStat[pkg][k];
  this.addEvent({ type: 'INTERACTION_TRACE_END', blockAnnotations: ann, ...block }, p.end);
}
```

Trong mã đã biên dịch, thân vòng lặp nằm trong một hàm trả `{v: undefined}` và vòng ngoài `return g.v` khi nhận được object, nên đây đúng là `return` ra khỏi hàm, không phải `continue`.

Mốc đánh dấu và module chờ tải:

```js
// InteractionTracingLoomProvider (rút gọn)
for (const name in trace.markerPoints) {
  const m = trace.markerPoints[name];
  if (!['AppTiming', 'CometHeroTiming', 'RelayQuery', 'VisualCompletion', 'ServerTimings', 'NavigationTiming'].includes(m.type)) continue;
  // ... START và END cùng mốc m.timestamp
}
for (const name in trace.requireDeferreds) {
  const d = trace.requireDeferreds[name];
  if (d.end == null) continue;   // ở đây là continue
  // ... khối 'RequireDeferreds'
}
```

## Bên trong: một trục thời gian cho nhiều nguồn

**Trace là túi số đo, Loom cần một luồng.** `InteractionTracingMetrics` lưu mỗi trace theo cấu trúc tiện cho bên ghi: `subSpans` theo đơn vị thực thi, `payloadTimings` theo tên payload, `markerPoints` theo tên mốc. Bộ xem trace lại cần một dãy sự kiện có mốc thời gian, mỗi sự kiện tự mô tả nó thuộc trace nào, khối nào, luồng nào. Provider là lớp chuyển đổi giữa hai hình dạng đó.

**`execUnitName` là "luồng".** Mỗi khối mang tên đơn vị thực thi; bộ xem dựa vào đó để xếp các khối thành hàng. Span con dùng tên nhóm (ví dụ `relay`), còn payload, module, mốc đánh dấu dùng chính tên của chúng, nên mỗi thứ có hàng riêng.

**Tương đối vào, tuyệt đối ra.** Trace ghi mốc tương đối so với lúc điều hướng cho gọn và để so giữa các lần tải trang. Bộ đệm của Loom chứa sự kiện từ nhiều provider khác (QPL, Resource Timing, hàng đợi scheduler), nên cần một gốc chung; cộng `navigationStart` là đủ.

**Chọn trace theo cách phiên ghi bắt đầu.** Một phiên ghi do chính interaction kích hoạt chỉ quan tâm tới interaction đó. Phiên ghi bắt đầu theo cách khác (theo thời gian, theo kịch bản) thì lấy những trace có phần nằm trong phiên: chưa hoàn tất, hoặc hoàn tất sau lúc phiên bắt đầu. Trace hoàn tất trước đó không liên quan.

**Mốc là khối dài 0.** Thay vì thêm một loại sự kiện "mốc" cho bộ xem, mốc đánh dấu (như `VisualCompletion`) được ghi thành khối có START và END trùng nhau. Còn mốc giữa của payload (byte đầu, xong phân tích) là `POINT` thật, gắn vào khối payload.

**Dàn phẳng thống kê.** `pkgStat` là bảng hai tầng (package → chỉ số). Chú thích của sự kiện là một tầng, nên khoá được nối thành `messenger_bytes`, `messenger_modules`.

## Viết lại

::: spoiler `src/lib/traceFlatten.ts`: chọn trace, dàn phẳng số đo, xuất Trace Event
```ts /**
 * Biến các interaction trace (mỗi trace là một túi số đo: span con, lần render React, payload tải
 * về, module bootload...) thành một luồng sự kiện phẳng START/END/POINT trên cùng một trục thời gian,
 * rồi đổi sang định dạng Trace Event để mở bằng Perfetto hay `chrome://tracing`.
 *
 * - Thời gian trong trace là tương đối so với lúc điều hướng; sự kiện ra là tuyệt đối
 *   (`navigationStart + t`) để trộn được với dữ liệu của profiler khác.
 * - Chọn trace nào: phiên ghi do một interaction kích hoạt thì chỉ lấy đúng trace đó; còn lại lấy mọi
 *   trace chưa xong hoặc xong sau lúc bắt đầu ghi.
 * - Mỗi loại số đo có cách đổi riêng: span con chỉ lấy vài loại đã biết; mốc đánh dấu thành khối dài
 *   0; payload có thêm các mốc giữa (POINT) và thống kê theo package dàn phẳng thành `pkg_key`; mục
 *   chưa có mốc kết thúc thì bỏ qua.
 * - `toTraceEvents` ghép START/END thành sự kiện `ph: 'X'` (có `dur`), vì các khối trong cùng một
 *   luồng có thể chồng nhau mà không lồng nhau, điều cặp `B`/`E` không biểu diễn được.
 *
 * Ý tưởng từ InteractionTracingLoomProvider của Facebook. Đây là bản viết lại với kiểu dữ liệu rút
 * gọn. Bản gốc thoát khỏi cả vòng lặp payload khi gặp một payload thiếu mốc; ở đây chỉ bỏ qua payload
 * đó.
 */

export interface Span {
  type: string;
  start: number;
  end: number;
  data?: Record<string, unknown>;
}

export interface PayloadTiming {
  payloadType: string;
  start?: number | null;
  end?: number | null;
  points: Record<string, number>;
  data?: Record<string, unknown>;
  pkgStat?: Record<string, Record<string, number>>;
}

export interface Trace {
  type: string;
  /** Mốc hoàn tất, tương đối so với lúc điều hướng; chưa xong thì không có. */
  completed?: number | null;
  subSpans?: Record<string, Span[]>;
  markerPoints?: Record<string, { type: string; timestamp: number; data?: Record<string, unknown> }>;
  reactRender?: Record<string, { start: number; end: number; actualDuration: number; baseDuration: number; phase: string }[]>;
  payloadTimings?: Record<string, PayloadTiming>;
  bootloads?: Record<string, { start: number; end: number; allResourcesDownloaded?: boolean }>;
  requireDeferreds?: Record<string, { start: number; end?: number | null; alreadyRequired?: boolean }>;
  hiddenTimings?: { start: number; end: number }[];
  offlineTimings?: { start: number; end: number }[];
}

export type FlatEvent =
  | { kind: 'START' | 'END'; ts: number; traceId: string; traceType: string; blockName: string; blockType: string; execUnit: string; annotations?: Record<string, unknown> }
  | { kind: 'POINT'; ts: number; traceId: string; blockName: string; execUnit: string; pointName: string };

export const SPAN_TYPES = new Set(['AppTiming', 'RelayQuery', 'GraphAPI', 'FluxAction', 'DOMEventTiming']);
export const MARKER_TYPES = new Set(['AppTiming', 'RelayQuery', 'VisualCompletion', 'ServerTimings', 'NavigationTiming']);

export function selectTraces(
  dump: Record<string, Trace>,
  session: { startTime: number; trigger: { type: string; interactionId?: string | null } },
  navigationStart: number,
): string[] {
  if (session.trigger.type === 'INTERACTION' && session.trigger.interactionId != null) return [session.trigger.interactionId];
  return Object.keys(dump).filter((id) => {
    const c = dump[id].completed;
    return c == null || navigationStart + c > session.startTime;
  });
}

export function flattenTrace(trace: Trace, traceId: string, navigationStart: number): FlatEvent[] {
  const out: FlatEvent[] = [];
  const block = (blockName: string, blockType: string, execUnit: string, start: number, end: number, annotations: Record<string, unknown> = {}) => {
    const base = { traceId, traceType: trace.type, blockName, blockType, execUnit };
    out.push({ kind: 'START', ts: navigationStart + start, ...base });
    out.push({ kind: 'END', ts: navigationStart + end, ...base, annotations });
  };
  const point = (blockName: string, execUnit: string, pointName: string, t: number) =>
    out.push({ kind: 'POINT', ts: navigationStart + t, traceId, blockName, execUnit, pointName });

  for (const [unit, spans] of Object.entries(trace.subSpans ?? {}))
    spans.forEach((s, i) => {
      if (SPAN_TYPES.has(s.type)) block(`${unit}_${i}`, s.type, unit, s.start, s.end, s.data);
    });
  for (const [name, m] of Object.entries(trace.markerPoints ?? {}))
    if (MARKER_TYPES.has(m.type)) block(name, m.type, name, m.timestamp, m.timestamp, m.data);
  for (const [name, d] of Object.entries(trace.requireDeferreds ?? {}))
    if (d.end != null) block(name, 'RequireDeferreds', name, d.start, d.end, { alreadyRequired: !!d.alreadyRequired });
  for (const [name, b] of Object.entries(trace.bootloads ?? {}))
    block(name, 'Bootloads', name, b.start, b.end, { allResourcesDownloaded: b.allResourcesDownloaded });
  for (const [unit, renders] of Object.entries(trace.reactRender ?? {}))
    renders.forEach((r, i) =>
      block(`${unit}_${i}`, 'ReactRender', unit, r.start, r.end, { actualDuration: r.actualDuration, baseDuration: r.baseDuration, phase: r.phase }),
    );
  for (const [name, p] of Object.entries(trace.payloadTimings ?? {})) {
    if (p.start == null || p.end == null) continue; // bản gốc: return, bỏ luôn các payload sau
    const base = { traceId, traceType: trace.type, blockName: name, blockType: p.payloadType, execUnit: name };
    out.push({ kind: 'START', ts: navigationStart + p.start, ...base });
    for (const [pt, t] of Object.entries(p.points)) point(name, name, pt, t);
    const annotations: Record<string, unknown> = { ...p.data };
    for (const [pkg, stats] of Object.entries(p.pkgStat ?? {})) for (const [k, v] of Object.entries(stats)) annotations[`${pkg}_${k}`] = v;
    out.push({ kind: 'END', ts: navigationStart + p.end, ...base, annotations });
  }
  (trace.hiddenTimings ?? []).forEach((h, i) => block(`hidden_${i}`, 'hidden', `hidden_${i}`, h.start, h.end));
  (trace.offlineTimings ?? []).forEach((h, i) => block(`offline_${i}`, 'offline', `offline_${i}`, h.start, h.end));
  return out;
}

export interface TraceEvent {
  name: string;
  cat: string;
  ph: 'X' | 'i';
  ts: number;
  dur?: number;
  pid: string;
  tid: string;
  args?: Record<string, unknown>;
  s?: 't';
}

/** Đổi sang Trace Event Format (ts, dur tính bằng micro giây). */
export function toTraceEvents(events: FlatEvent[]): TraceEvent[] {
  const open = new Map<string, number>();
  const out: TraceEvent[] = [];
  for (const e of events) {
    const key = `${e.traceId}|${e.execUnit}|${e.blockName}`;
    if (e.kind === 'START') open.set(key, e.ts);
    else if (e.kind === 'END') {
      const start = open.get(key);
      if (start == null) continue;
      open.delete(key);
      out.push({ name: e.blockName, cat: e.blockType, ph: 'X', ts: start * 1000, dur: (e.ts - start) * 1000, pid: e.traceId, tid: e.execUnit, args: e.annotations });
    } else if (e.kind === 'POINT') out.push({ name: `${e.blockName}:${e.pointName}`, cat: 'point', ph: 'i', s: 't', ts: e.ts * 1000, pid: e.traceId, tid: e.execUnit });
  }
  return out.sort((a, b) => a.ts - b.ts);
}
```
:::

## Đi qua code

- `selectTraces` giữ nguyên hai nhánh chọn trace của `loomTraceWillEnd`.
- `flattenTrace` gom các bộ đổi vào một hàm trả mảng `FlatEvent` thay vì ghi vào bộ đệm. Hai hàm nhỏ `block` và `point` tạo cặp START, END và sự kiện POINT với mốc đã cộng `navigationStart`.
- `SPAN_TYPES` và `MARKER_TYPES` bỏ `CometHeroTiming` và `HeroTracing`: hai loại này cần lọc theo `tracePolicy` và sự kiện QPL, bài không đi sâu vào phần đó.
- Payload thiếu mốc được bỏ qua bằng `continue`, khác bản gốc (xem phần cạm bẫy).
- Bản viết lại bỏ `payloadResources`, `imagePreloaderTimings` và `factoryTimings` cho gọn; chúng theo cùng một khuôn.
- `toTraceEvents` là phần tôi thêm: ghép START, END thành sự kiện `ph: 'X'` có `dur`, đổi POINT thành `ph: 'i'`, đổi mili giây sang micro giây. `pid` là trace, `tid` là đơn vị thực thi.

## Tại sao không làm cách khác?

- **Ghi sự kiện vào Loom ngay lúc đo.** Mỗi hệ thống (Relay, bootloader, React profiler) sẽ phải biết về Loom và về phiên ghi. Để chúng ghi vào kho trace của riêng mình rồi đổi một lần khi phiên kết thúc giữ cho chỗ đo đơn giản, và chỉ tốn công đổi khi thật sự có phiên ghi.
- **Gửi nguyên cấu trúc trace.** Bộ xem phải hiểu từng loại số đo. Luồng sự kiện chung cho phép thêm loại số đo mới chỉ bằng một bộ đổi.
- **Cặp `B`/`E` của Trace Event thay cho `X`.** `B`/`E` trên cùng `tid` phải lồng nhau như ngăn xếp. Payload, module, render có thể chồng lên nhau mà không lồng, nên `X` với `dur` an toàn hơn. Bản gốc dùng START, END riêng vì định dạng của Loom tự ghép theo khối.
- **Lọc theo thời gian cho cả phiên do interaction kích hoạt.** Sẽ kéo theo các trace chạy song song không liên quan, làm nhiễu đúng lúc kỹ sư muốn nhìn một tương tác.

## Edge case và cạm bẫy

- **Thoát vòng lặp sớm.** Một payload chưa có `end` (vẫn đang tải khi phiên kết thúc) làm mọi payload xếp sau nó theo thứ tự khoá của object biến mất khỏi trace. Lỗi kiểu này khó thấy: trace vẫn trông hợp lệ, chỉ thiếu khối.
- **`requireDeferreds` thì bỏ đúng.** Cùng tình huống "chưa có mốc kết thúc", phần module chờ tải dùng `continue`. Hai bộ đổi viết hai kiểu khác nhau cho cùng một trường hợp.
- **Khối chưa đóng.** Trace chưa hoàn tất vẫn được chọn, nhưng span con của nó có thể chưa có `end`; bản gốc vẫn ghi END với mốc `undefined` cho span con. Bản viết lại giả định span con luôn có `end`.
- **Đơn vị.** Trace Event dùng micro giây, còn trace ghi mili giây. Quên nhân 1000 thì mọi khối ngắn đi một nghìn lần mà file vẫn mở được bình thường.
- **`navigationStart` của trang đã mở lâu.** `performance.timing.navigationStart` là mốc epoch tính bằng mili giây nguyên; theo tôi biết `performance.timeOrigin` mới hơn có độ chính xác cao hơn và hai giá trị có thể lệch nhẹ. Dùng cùng một gốc cho mọi provider.
- **Chọn trace khi interaction không có trong kho.** Nhánh interaction đẩy thẳng id vào danh sách mà không kiểm tra nó có trong `dump` hay không; nếu không có, bộ đổi đầu tiên sẽ lỗi khi đọc thuộc tính của `undefined`.

## Dùng trong dự án

```ts
const traces: Record<string, Trace> = {};
export function startTrace(id: string, type: string) {
  traces[id] = { type, completed: null, subSpans: {}, payloadTimings: {} };
}
export function span(id: string, unit: string, type: string, start: number, end: number, data?: object) {
  (traces[id].subSpans![unit] ??= []).push({ type, start, end, data: data as Record<string, unknown> });
}

// Khi người dùng bấm "Gửi trace cho dev" hoặc khi phiên ghi kết thúc:
export function exportTraces(session: { startTime: number; trigger: { type: string; interactionId?: string } }) {
  const nav = performance.timeOrigin;
  const ids = selectTraces(traces, session, nav);
  const events = toTraceEvents(ids.flatMap((id) => flattenTrace(traces[id], id, nav)));
  return new Blob([JSON.stringify({ traceEvents: events })], { type: 'application/json' });
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { flattenTrace, selectTraces, toTraceEvents, type Trace } from './traceFlatten';

const t: Trace = {
  type: 'INTERACTION',
  subSpans: { relay: [{ type: 'RelayQuery', start: 10, end: 30 }, { type: 'Other', start: 0, end: 1 }] },
  markerPoints: { vc: { type: 'VisualCompletion', timestamp: 50 } },
  requireDeferreds: { A: { start: 5, end: null } },
  payloadTimings: {
    broken: { payloadType: 'payload', start: 1, end: null, points: {} },
    ok: { payloadType: 'payload', start: 12, end: 40, points: { first_byte: 20 }, pkgStat: { m: { bytes: 9 } } },
  },
};

describe('traceFlatten', () => {
  it('chọn trace theo cách phiên ghi bắt đầu', () => {
    const dump = { a: { type: 'x', completed: 10 }, b: { type: 'x', completed: null }, c: { type: 'x', completed: 500 } };
    expect(selectTraces(dump, { startTime: 1100, trigger: { type: 'TIME' } }, 1000)).toEqual(['b', 'c']);
    expect(selectTraces(dump, { startTime: 0, trigger: { type: 'INTERACTION', interactionId: 'a' } }, 1000)).toEqual(['a']);
  });
  it('dàn phẳng: lọc loại span, mốc dài 0, bỏ mục thiếu mốc, payload sau vẫn còn', () => {
    const ev = flattenTrace(t, 'i1', 1000);
    expect(ev.filter((e) => e.kind === 'START').map((e) => (e as { blockName: string }).blockName)).toEqual(['relay_0', 'vc', 'ok']);
    const end = ev.find((e) => e.kind === 'END' && e.blockName === 'ok') as { annotations?: Record<string, unknown> };
    expect(end.annotations).toEqual({ m_bytes: 9 });
    expect(ev.find((e) => e.kind === 'POINT')?.ts).toBe(1020);
  });
  it('xuất Trace Event bằng micro giây', () => {
    const out = toTraceEvents(flattenTrace(t, 'i1', 1000));
    const relay = out.find((e) => e.name === 'relay_0')!;
    expect(relay).toMatchObject({ ph: 'X', ts: 1_010_000, dur: 20_000, pid: 'i1', tid: 'relay' });
    expect(out.find((e) => e.name === 'vc')!.dur).toBe(0);
    expect(out.some((e) => e.ph === 'i')).toBe(true);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Trace Event Format** (định dạng JSON của `chrome://tracing`, đọc được bằng Perfetto) có `ph: 'X'` cho khối đủ, `B`/`E` cho cặp lồng nhau và `i` cho mốc tức thời.
- **User Timing API** (`performance.mark`, `performance.measure`) ghi khối và mốc vào timeline của DevTools; nó không có khái niệm "trace của một tương tác" gom nhiều nguồn.
- **OpenTelemetry Web** gom span theo trace với `traceId`, `spanId`, thuộc tính; exporter đổi chúng sang định dạng của từng backend, cùng vai trò với provider ở đây.
- **React Profiler API** cho `actualDuration`, `baseDuration`, `phase` mỗi lần commit, chính là các chú thích bản gốc gắn vào khối `reactRender`.
- Trong series: [#107 nén log và trace Loom](/blogs/facebook-snappy-log-compression), [#26 ring buffer biết trace nào mất log](/blogs/facebook-trace-ring-buffer), [#166 đo thao tác theo kịch bản](/blogs/facebook-perf-scenario-triggers), [#223 Resource Timing thành cây đoạn](/blogs/facebook-resource-timing-segment-tree), [#229 thời gian tự thân](/blogs/facebook-profiling-self-time-counters).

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
- **#247 Dàn phẳng interaction trace cho profiler** (bài này)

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




