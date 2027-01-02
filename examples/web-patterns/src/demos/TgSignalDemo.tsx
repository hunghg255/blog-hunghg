import { memo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useDerived, useSignal, useSignalEffect, type Signal } from '../lib/tgSignal';
import { Bars, breathe, num, useRun, type Bar } from './tgPerf';
import './TgSignalDemo.css';

const COMMENTS = Array.from({ length: 400 }, (_, i) => `Bình luận số ${i + 1}: đoạn này hay quá`);
const FRAMES = 300; // năm giây ở 60 khung mỗi giây
const clock = (time: number) => `0:${String(Math.trunc(time)).padStart(2, '0')}`;
const width = (time: number) => `${(time / 5) * 100}%`;

interface PlayerProps {
  control: RefObject<((time: number) => void) | undefined>;
  renders: RefObject<number>;
}

function Comments() {
  return (
    <ul>
      {COMMENTS.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}
const MemoComments = memo(Comments);

function StatePlayer({ control, renders, cached }: PlayerProps & { cached: boolean }) {
  const [time, setTime] = useState(0);
  control.current = setTime;
  renders.current++;
  return (
    <div className='card tgsg'>
      <div className='tgsg-bar'>
        <i style={{ width: width(time) }} />
      </div>
      <b>{clock(time)}</b>
      {cached ? <MemoComments /> : <Comments />}
    </div>
  );
}

function Clock({ time }: { time: Signal<number> }) {
  // đọc 300 lần, render 5 lần
  return <b>{clock(useDerived(time, Math.trunc))}</b>;
}

function SignalPlayer({ control, renders }: PlayerProps) {
  const [time, setTime] = useSignal(0);
  const bar = useRef<HTMLElement>(null);
  useSignalEffect(time, () => {
    bar.current!.style.width = width(time());
  });
  control.current = setTime;
  renders.current++;
  return (
    <div className='card tgsg'>
      <div className='tgsg-bar'>
        <i ref={bar} />
      </div>
      <Clock time={time} />
      <Comments />
    </div>
  );
}

const MODES = { state: 'useState', memo: 'useState, danh sách bọc memo', signal: 'signal' };
type Mode = keyof typeof MODES;

export default function TgSignalDemo() {
  const [mode, setMode] = useState<Mode>('state');
  const [result, setResult] = useState<Bar[]>();
  const [count, setCount] = useState<Record<string, number>>({});
  const control = useRef<(time: number) => void>(undefined);
  const renders = useRef(0);

  const { busy, button } = useRun(async () => {
    const bars: Bar[] = [];
    const counts: Record<string, number> = {};
    for (const key of Object.keys(MODES) as Mode[]) {
      flushSync(() => setMode(key));
      await breathe();
      renders.current = 0;
      const start = performance.now();
      for (let frame = 1; frame <= FRAMES; frame++) flushSync(() => control.current!(frame / 60));
      bars.push({ label: MODES[key], value: performance.now() - start, tone: key === 'signal' ? 'ok' : key === 'state' ? 'err' : undefined });
      counts[MODES[key]] = renders.current;
    }
    setResult(bars);
    setCount(counts);
  });

  const props = { control, renders };
  return (
    <div className='page'>
      <h1>Thanh tua chạy 60 lần mỗi giây</h1>
      <p className='hint'>Trình phát và 400 bình luận nằm chung một component. Phép đo đẩy 300 lần đổi thời gian, mỗi lần bắt React làm xong ngay.</p>
      <div className='toolbar'>
        <select aria-label='Cách làm' value={mode} disabled={busy} onChange={(e) => setMode(e.target.value as Mode)}>
          {Object.entries(MODES).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {button('Đo cả ba')}
      </div>
      {result && <Bars bars={result} title='300 lần cập nhật' />}
      {result && <Bars bars={result.map(({ label, tone }) => ({ label, tone, value: count[label], text: `${num(count[label])} lần` }))} title='Số lần render component cha' />}
      {mode === 'signal' ? <SignalPlayer {...props} /> : <StatePlayer key={mode} {...props} cached={mode === 'memo'} />}
    </div>
  );
}
