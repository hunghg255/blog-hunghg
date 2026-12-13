import { useEffect, useRef, useState } from 'react';
import { back, behindLive, forward, goLive, goStart, initialLive, pause, play, replay, scrub, tick, type LiveState, type Step } from '../lib/liveRewind';
import { Log, Stat, useLog } from './shared';

const WINDOW = 60; // cửa sổ tua 60 giây

function fmt(sec: number) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function LiveRewindDemo() {
  const [state, setState] = useState<LiveState>(() => initialLive(WINDOW));
  const [running, setRunning] = useState(true);
  const [tolerance, setTolerance] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const { lines, add } = useLog(12);
  const ref = useRef(state);
  ref.current = state;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setState((s) => tick(s, 1, WINDOW)), 1000);
    return () => clearInterval(id);
  }, [running]);

  const opts = { tolerance: tolerance ? 2 : 0 };
  const apply = (step: Step) => {
    setState(step.state);
    add(`${step.event}: đầu phát ${fmt(step.state.playhead)}, ${step.state.rewind ? 'đang xem lại' : 'trực tiếp'}${step.logged ? '' : ' (bản gốc không ghi log)'}`, step.state.rewind ? 'warn' : 'ok');
  };

  const span = Math.max(1, state.end - state.start);
  const pos = ((drag ?? state.playhead - state.start) / span) * 100;

  return (
    <div className='page'>
      <p className='hint'>
        Buổi phát trực tiếp chạy theo thời gian thực, cửa sổ tua dài {WINDOW} giây và trượt theo. Thử lùi 10 giây rồi tới 10 giây hai lần, hoặc kéo thanh tới sát mép phải: bản gốc chỉ
        coi là "trực tiếp" khi điểm đích bằng đúng mép trực tiếp. Bật dung sai để coi trong vòng 2 giây là trực tiếp.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => apply(back(ref.current))}>
          −10s
        </button>
        <button className='btn' onClick={() => apply(forward(ref.current, opts))}>
          +10s
        </button>
        <button className='btn primary' onClick={() => apply(goLive(ref.current))}>
          Trực tiếp
        </button>
        <button className='btn' onClick={() => apply(goStart(ref.current))}>
          Về đầu
        </button>
        <button className='btn' onClick={() => apply(ref.current.playing ? pause(ref.current) : play(ref.current))}>
          {state.playing ? 'Dừng' : 'Phát'}
        </button>
        <button className='btn' onClick={() => apply(replay(ref.current))}>
          Xem lại
        </button>
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={tolerance} onChange={(e) => setTolerance(e.target.checked)} /> Dung sai 2 giây
        </label>
        <label className='switch'>
          <input type='checkbox' checked={running} onChange={(e) => setRunning(e.target.checked)} /> Thời gian chạy
        </label>
      </div>
      <div className='card'>
        <div style={{ position: 'relative', height: 14, background: 'rgba(127,127,127,.25)', borderRadius: 7 }}>
          <div style={{ position: 'absolute', left: 0, width: `${pos}%`, top: 0, bottom: 0, background: state.rewind ? '#f29900' : '#e53935', borderRadius: 7 }} />
        </div>
        <input
          type='range'
          min={0}
          max={span}
          step={0.1}
          value={drag ?? state.playhead - state.start}
          onChange={(e) => setDrag(Number(e.target.value))}
          onPointerUp={() => drag != null && (apply(scrub(ref.current, drag, opts)), setDrag(null))}
          onKeyUp={() => drag != null && (apply(scrub(ref.current, drag, opts)), setDrag(null))}
          style={{ width: '100%' }}
        />
        <div className='muted' style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
          <span>{fmt(state.start)}</span>
          <span>{fmt(state.end)} (mép trực tiếp)</span>
        </div>
      </div>
      <div className='stats'>
        <Stat label='Đầu phát' value={fmt(state.playhead)} />
        <Stat label='Chậm hơn trực tiếp' value={`${behindLive(state).toFixed(1)}s`} />
        <Stat label='Trạng thái' value={state.rewind ? 'đang xem lại' : 'TRỰC TIẾP'} />
        <Stat label='Phát' value={state.playing ? 'có' : 'dừng'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
