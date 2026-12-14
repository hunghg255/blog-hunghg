/**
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
