import { useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { memoWhileClosed, useFrozenProps } from '../lib/tgFrozenProps';
import { Bars, breathe, num, useRun, type Bar } from './tgPerf';
import './TgFrozenPropsDemo.css';

const PEOPLE = [
  { name: 'Lan', note: 'Đang đi Đà Lạt, tuần sau về.' },
  { name: 'Minh', note: 'Gửi lại file thiết kế giúp mình nhé.' },
  { name: 'Hoa', note: 'Sinh nhật 20 tháng 3.' },
];
interface DialogProps {
  isOpen: boolean;
  person?: (typeof PEOPLE)[number];
  slow?: boolean;
}

function View({ isOpen, person, slow }: DialogProps) {
  return (
    <div className='tgfp' data-open={isOpen} data-slow={slow} aria-hidden={!isOpen}>
      <b>{person?.name ?? 'Không có dữ liệu'}</b>
      <p>{person?.note ?? '…'}</p>
    </div>
  );
}
function FrozenView(props: DialogProps) {
  return <View {...useFrozenProps(props, !props.isOpen)} isOpen={props.isOpen} />;
}

/** Hộp thoại nặng đang đóng, cha của nó render liên tục. */
interface HeavyProps {
  isOpen: boolean;
  tick: number;
  renders: RefObject<number>;
}
function Heavy({ tick, renders }: HeavyProps) {
  renders.current++;
  return (
    <ul hidden>
      {Array.from({ length: 500 }, (_, i) => (
        <li key={i}>
          Thành viên {i}, {tick}
        </li>
      ))}
    </ul>
  );
}
const SkippedHeavy = memoWhileClosed(Heavy);

export default function TgFrozenPropsDemo() {
  const [person, setPerson] = useState<(typeof PEOPLE)[number]>();
  const [slow, setSlow] = useState(true);
  const [tick, setTick] = useState(0);
  const [variant, setVariant] = useState<'none' | 'plain' | 'skip'>('none');
  const [result, setResult] = useState<{ time: Bar[]; renders: Bar[] }>();
  const renders = useRef(0);

  const { button } = useRun(async () => {
    const time: Bar[] = [];
    const count: Bar[] = [];
    for (const [key, label, tone] of [['plain', 'render như thường', 'err'], ['skip', 'bỏ qua khi đóng', 'ok']] as const) {
      flushSync(() => setVariant(key));
      await breathe();
      renders.current = 0;
      const start = performance.now();
      for (let i = 0; i < 200; i++) flushSync(() => setTick((n) => n + 1));
      time.push({ label, tone, value: performance.now() - start });
      count.push({ label, tone, value: renders.current, text: `${num(renders.current)} lần` });
    }
    setVariant('none');
    setResult({ time, renders: count });
  });

  return (
    <div className='page'>
      <h1>Đóng hộp thoại mà chữ không biến mất trước</h1>
      <p className='hint'>Nút Đóng xoá luôn người đang chọn, như hầu hết code ngoài kia. Nhìn nội dung trong lúc hai hộp mờ dần.</p>
      <div className='toolbar'>
        {PEOPLE.map((p) => (
          <button key={p.name} onClick={() => setPerson(p)}>
            Mở {p.name}
          </button>
        ))}
        <button className='primary' onClick={() => setPerson(undefined)} disabled={!person}>
          Đóng
        </button>
        <label className='switch'>
          <input type='checkbox' checked={slow} onChange={(e) => setSlow(e.target.checked)} /> đóng chậm
        </label>
      </div>
      <div className='tgfp-pair'>
        <section>
          <small>props thường</small>
          <View isOpen={!!person} person={person} slow={slow} />
        </section>
        <section>
          <small>props đóng băng</small>
          <FrozenView isOpen={!!person} person={person} slow={slow} />
        </section>
      </div>
      <p className='hint'>Phép đo: hộp thoại 500 dòng đang đóng, cha render 200 lần.</p>
      <div className='toolbar'>{button()}</div>
      {variant === 'plain' && <Heavy isOpen={false} tick={tick} renders={renders} />}
      {variant === 'skip' && <SkippedHeavy isOpen={false} tick={tick} renders={renders} />}
      {result && <Bars bars={result.time} title='Thời gian' />}
      {result && <Bars bars={result.renders} title='Số lần render hộp thoại' />}
    </div>
  );
}
