import { useMemo, useState } from 'react';
import { flattenTrace, selectTraces, toTraceEvents, type Trace } from '../lib/traceFlatten';
import { Log, Stat, useLog } from './shared';

const NAV = 1_000; // ms, lúc điều hướng (tuyệt đối)

function makeDump(brokenPayload: boolean): Record<string, Trace> {
  return {
    page_load: {
      type: 'PageLoad',
      completed: 900,
      subSpans: { relay: [{ type: 'RelayQuery', start: 100, end: 420, data: { query: 'FeedQuery' } }] },
      markerPoints: { visually_complete: { type: 'VisualCompletion', timestamp: 880 } },
    },
    open_chat: {
      type: 'INTERACTION',
      completed: null,
      subSpans: {
        graph: [
          { type: 'GraphAPI', start: 2_050, end: 2_400 },
          { type: 'Unknown', start: 2_100, end: 2_200 },
        ],
      },
      reactRender: { ChatTab: [{ start: 2_420, end: 2_480, actualDuration: 41, baseDuration: 55, phase: 'mount' }] },
      requireDeferreds: { ChatComposer: { start: 2_010, end: 2_300 }, Stickers: { start: 2_050, end: null } },
      payloadTimings: {
        ...(brokenPayload ? { broken_payload: { payloadType: 'payload', start: 2_020, end: null, points: {} } } : {}),
        thread_payload: {
          payloadType: 'payload',
          start: 2_030,
          end: 2_350,
          points: { first_byte: 2_120, parsed: 2_330 },
          pkgStat: { messenger: { bytes: 18_400, modules: 12 } },
        },
      },
    },
    like_post: {
      type: 'INTERACTION',
      completed: 1_700,
      subSpans: { flux: [{ type: 'FluxAction', start: 1_510, end: 1_560 }] },
      hiddenTimings: [{ start: 1_600, end: 1_650 }],
    },
  };
}

export default function TraceFlattenDemo() {
  const { lines, add, clear } = useLog(30);
  const [mode, setMode] = useState<'time' | 'interaction'>('time');
  const [broken, setBroken] = useState(false);
  const startTime = NAV + 1_400; // bắt đầu ghi sau page_load

  const { ids, events, traceEvents } = useMemo(() => {
    const dump = makeDump(broken);
    const trigger = mode === 'interaction' ? { type: 'INTERACTION', interactionId: 'open_chat' } : { type: 'TIME' };
    const ids = selectTraces(dump, { startTime, trigger }, NAV);
    const events = ids.flatMap((id) => flattenTrace(dump[id], id, NAV));
    return { ids, events, traceEvents: toTraceEvents(events) };
  }, [mode, broken, startTime]);

  const spans = traceEvents.filter((e) => e.ph === 'X');
  const t0 = Math.min(...traceEvents.map((e) => e.ts));
  const t1 = Math.max(...traceEvents.map((e) => e.ts + (e.dur ?? 0)));
  const pct = (us: number) => ((us - t0) / Math.max(1, t1 - t0)) * 100;

  function download() {
    const blob = new Blob([JSON.stringify({ traceEvents }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'trace.json';
    a.click();
    URL.revokeObjectURL(a.href);
    add(`tải trace.json: ${traceEvents.length} sự kiện, mở bằng ui.perfetto.dev`, 'ok');
  }

  return (
    <div className='page'>
      <p className='hint'>
        Ba trace mẫu: tải trang (xong trước lúc bắt đầu ghi), mở khung chat (chưa xong) và thả tim (xong sau lúc ghi). Chọn cách ghi để
        xem trace nào được lấy, rồi xem các số đo được dàn phẳng thành khối trên một trục thời gian.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (mode === 'time' ? ' active' : '')} onClick={() => (setMode('time'), add('ghi theo thời gian', 'muted'))}>
          Ghi theo thời gian
        </button>
        <button
          className={'btn' + (mode === 'interaction' ? ' active' : '')}
          onClick={() => (setMode('interaction'), add('ghi do interaction mở khung chat kích hoạt', 'muted'))}
        >
          Ghi theo interaction
        </button>
        <button className={'btn' + (broken ? ' active' : '')} onClick={() => (setBroken(!broken), add(broken ? 'bỏ payload thiếu mốc' : 'thêm một payload thiếu mốc kết thúc', 'warn'))}>
          Payload thiếu mốc
        </button>
        <button className='btn primary' onClick={download}>Tải file JSON</button>
      </div>
      <div className='stats'>
        <Stat label='Trace được chọn' value={ids.join(', ')} />
        <Stat label='Sự kiện phẳng' value={events.length} />
        <Stat label='Khối' value={spans.length} />
        <Stat label='Mốc giữa' value={traceEvents.length - spans.length} />
      </div>
      <div className='card'>
        {traceEvents.map((e, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ width: 170, flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {e.pid} · {e.name}
            </span>
            <div style={{ position: 'relative', flex: 1, height: 12 }}>
              <div
                title={`${e.cat} ${e.dur != null ? (e.dur / 1000).toFixed(0) + ' ms' : ''}`}
                style={{
                  position: 'absolute',
                  left: `${pct(e.ts)}%`,
                  width: e.ph === 'X' ? `max(3px, ${pct(e.ts + (e.dur ?? 0)) - pct(e.ts)}%)` : '3px',
                  height: '100%',
                  borderRadius: 3,
                  background: e.ph === 'X' ? '#1877f2' : '#fcd34d',
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <pre className='card' style={{ maxHeight: 180, overflow: 'auto', fontSize: 11 }}>
        {JSON.stringify(traceEvents.slice(0, 3), null, 2)}
      </pre>
      <button className='btn' onClick={clear}>Xoá nhật ký</button>
      <Log lines={lines} />
    </div>
  );
}
