import { useRef, useState } from 'react';
import { PostFlowNotifier, UploadTracker, type CancelReason, type FlowLog } from '../lib/postFlow';
import { Log, Stat, useLog } from './shared';

type LeaveCb = (r: CancelReason) => void;

function makeWorld(legacy: boolean, sink: (l: FlowLog) => void) {
  const tracker = new UploadTracker();
  const leaveListeners = new Set<LeaveCb>();
  const notifier = new PostFlowNotifier({
    tracker,
    sink,
    legacyNoSecondFlow: legacy,
    onLeave: (cb) => {
      leaveListeners.add(cb);
      return () => leaveListeners.delete(cb);
    },
  });
  return { tracker, notifier, leaveListeners };
}

const fmtSummary = (s: FlowLog['summary']) =>
  `${s.total} video: ${s.successful} xong, ${s.started} đang tải, ${s.failed} lỗi, ${s.canceled} huỷ`;

export default function PostFlowDemo() {
  const { lines, add, clear } = useLog(40);
  const [legacy, setLegacy] = useState(false);
  const [, force] = useState(0);
  const [flows, setFlows] = useState(0);
  const nextId = useRef(1);
  const sink = (l: FlowLog) => {
    setFlows((n) => n + 1);
    const ms = l.elapsedMs == null ? '' : `, sau ${l.elapsedMs} ms`;
    add(`[luồng ${l.flowId}] ${l.event}${l.reason ? ` (${l.reason})` : ''}${ms} · ${fmtSummary(l.summary)}`, l.event === 'flow_finished' ? 'ok' : l.event === 'flow_started' ? undefined : 'warn');
  };
  const world = useRef<ReturnType<typeof makeWorld> | null>(null);
  if (!world.current) world.current = makeWorld(false, sink);
  const { tracker, notifier, leaveListeners } = world.current;
  const refresh = () => force((n) => n + 1);

  function reset(nextLegacy = legacy) {
    world.current = makeWorld(nextLegacy, sink);
    nextId.current = 1;
    setFlows(0);
    clear();
    refresh();
  }

  const ids = tracker.ids();
  const firstActive = ids.find((id) => tracker.status(id) !== 'canceled');
  const act = (label: string, fn: () => void, tone?: 'muted') => {
    fn();
    add(label, tone ?? 'muted');
    refresh();
  };

  return (
    <div className='page'>
      <p className='hint'>
        Thêm video, cho chúng tải, rồi bấm Đăng. Nhật ký chỉ có dòng <code>flow_*</code> khi bài có video chưa bị gỡ. Mỗi sự kiện của
        một luồng ghi tối đa một lần. Rời trang khi luồng còn dở thì ghi huỷ kèm lý do.
      </p>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() =>
            act('thêm video', () => {
              const id = `v${nextId.current++}`;
              tracker.register(id);
              tracker.mark(id, 'started');
            })
          }
        >
          Thêm video
        </button>
        <button className='btn' disabled={!firstActive} onClick={() => act(`${firstActive} tải xong`, () => tracker.mark(firstActive!, 'finished'))}>
          Tải xong video đầu
        </button>
        <button className='btn' disabled={!firstActive} onClick={() => act(`${firstActive} lỗi khi tải`, () => tracker.mark(firstActive!, 'failed'))}>
          Lỗi tải video
        </button>
        <button className='btn' disabled={!firstActive} onClick={() => act(`gỡ ${firstActive} khỏi bài`, () => tracker.remove(firstActive!))}>
          Gỡ video
        </button>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => act('bấm Đăng', () => notifier.postRequested())}>Bấm Đăng</button>
        <button className='btn' onClick={() => act('server báo đăng lỗi', () => notifier.postFailed())}>Đăng lỗi</button>
        <button className='btn' onClick={() => act('bài đã lên', () => notifier.postSucceeded())}>Đăng thành công</button>
        <button className='btn' onClick={() => act('người dùng huỷ', () => notifier.postCanceled())}>Huỷ đăng</button>
        <button className='btn' onClick={() => act(`rời trang (${leaveListeners.size} lắng nghe)`, () => [...leaveListeners].forEach((cb) => cb('leave')))}>
          Rời trang
        </button>
      </div>
      <div className='toolbar'>
        <button
          className={'btn' + (legacy ? ' active' : '')}
          onClick={() => {
            setLegacy(!legacy);
            reset(!legacy);
          }}
        >
          {legacy ? 'Đang giữ lỗi gốc' : 'Đã sửa lỗi gốc'}
        </button>
        <button className='btn' onClick={() => reset()}>Làm lại</button>
      </div>
      <div className='stats'>
        <Stat label='Video' value={ids.map((id) => `${id}:${tracker.status(id)}`).join(' ') || '-'} />
        <Stat label='Logger' value={notifier.active ? 'đang ghi' : 'rỗng'} />
        <Stat label='Dòng luồng đã ghi' value={flows} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
