import { useState } from 'react';
import { SelfTimeCounters } from '../lib/selfTimeCounters';
import { Log, Stat, useLog } from './shared';

type Op = { kind: 'start'; counter: string; at: number } | { kind: 'stop'; counter: string; at: number };

const SCENARIOS: { label: string; note: string; ops: Op[] }[] = [
  {
    label: 'Lồng nhau đúng cách',
    note: 'render chạy 0–10 và 30–35, layout chạy 10–30 bên trong. Thời gian riêng: render 15, layout 20.',
    ops: [
      { kind: 'start', counter: 'render', at: 0 },
      { kind: 'start', counter: 'layout', at: 10 },
      { kind: 'stop', counter: 'layout', at: 30 },
      { kind: 'stop', counter: 'render', at: 35 },
    ],
  },
  {
    label: 'Ba tầng',
    note: 'handler bọc render, render bọc layout. Cộng các thời gian riêng luôn bằng tổng thời gian ngoài cùng.',
    ops: [
      { kind: 'start', counter: 'handler', at: 0 },
      { kind: 'start', counter: 'render', at: 4 },
      { kind: 'start', counter: 'layout', at: 9 },
      { kind: 'stop', counter: 'layout', at: 21 },
      { kind: 'stop', counter: 'render', at: 26 },
      { kind: 'stop', counter: 'handler', at: 30 },
    ],
  },
  {
    label: 'Dừng cha khi con còn mở',
    note: 'parse quên dừng. Khi handler dừng, thời gian của parse dồn vào handler, parse không được gì và lần dừng sau trả 0.',
    ops: [
      { kind: 'start', counter: 'handler', at: 0 },
      { kind: 'start', counter: 'parse', at: 5 },
      { kind: 'stop', counter: 'handler', at: 37 },
      { kind: 'stop', counter: 'parse', at: 40 },
    ],
  },
];

export default function SelfTimeDemo() {
  const [which, setWhich] = useState(0);
  const [step, setStep] = useState(0);
  const [state, setState] = useState(() => fresh());
  const { lines, add, clear } = useLog(12);

  function fresh() {
    const clock = { t: 0 };
    const c = new SelfTimeCounters({ now: () => clock.t, onError: () => {} });
    return { clock, c, tokens: new Map<string, number>(), totals: {} as Record<string, number>, open: [] as string[] };
  }

  const ops = SCENARIOS[which].ops;
  const choose = (i: number) => {
    setWhich(i);
    setStep(0);
    setState(fresh());
    clear();
  };
  const next = () => {
    if (step >= ops.length) return;
    const op = ops[step];
    const s = state;
    s.clock.t = op.at;
    if (op.kind === 'start') {
      s.tokens.set(op.counter, s.c.start(op.counter));
      add(`t=${op.at}: bắt đầu ${op.counter}`, 'muted');
    } else {
      const v = s.c.stop(s.tokens.get(op.counter)!);
      add(`t=${op.at}: dừng ${op.counter} → thời gian riêng ${v}`, v === 0 ? 'warn' : 'ok');
    }
    setState({ ...s, totals: s.c.totals(), open: s.c.open() });
    setStep(step + 1);
  };
  const runAll = () => {
    const s = fresh();
    clear();
    for (const op of ops) {
      s.clock.t = op.at;
      if (op.kind === 'start') s.tokens.set(op.counter, s.c.start(op.counter));
      else add(`t=${op.at}: dừng ${op.counter} → ${s.c.stop(s.tokens.get(op.counter)!)}`, 'ok');
    }
    setState({ ...s, totals: s.c.totals(), open: s.c.open() });
    setStep(ops.length);
  };

  const sum = Object.values(state.totals).reduce((a, b) => a + b, 0);
  const span = step > 0 ? ops[step - 1].at - ops[0].at : 0;

  return (
    <div className='page'>
      <p className='hint'>Đồng hồ ở đây là giả, mỗi bước nhảy tới mốc thời gian ghi trong log. Bấm "Bước tiếp" để xem bộ đếm cha tạm dừng khi con bắt đầu và chạy tiếp khi con dừng.</p>
      <div className='toolbar'>
        {SCENARIOS.map((s, i) => (
          <button key={s.label} className={i === which ? 'btn primary' : 'btn'} onClick={() => choose(i)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className='muted'>{SCENARIOS[which].note}</p>
      <div className='toolbar'>
        <button className='btn' onClick={next} disabled={step >= ops.length}>
          Bước tiếp ({step}/{ops.length})
        </button>
        <button className='btn' onClick={runAll}>
          Chạy hết
        </button>
      </div>
      <div className='stats'>
        <Stat label='Đang mở' value={state.open.join(' > ') || 'không'} />
        <Stat label='Tổng thời gian riêng' value={sum} />
        <Stat label='Từ mốc đầu tới giờ' value={span} />
      </div>
      <div className='card'>
        {Object.keys(state.totals).length === 0 ? (
          <span className='muted'>Chưa có bộ đếm nào dừng.</span>
        ) : (
          Object.entries(state.totals).map(([k, v]) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0' }}>
              <span style={{ width: 70 }}>{k}</span>
              <div style={{ height: 14, width: v * 8, background: 'rgba(66,133,244,.6)', borderRadius: 3 }} />
              <span>{v}</span>
            </div>
          ))
        )}
      </div>
      <Log lines={lines} />
    </div>
  );
}
