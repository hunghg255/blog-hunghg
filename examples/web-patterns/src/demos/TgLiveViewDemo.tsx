import { useRef, useState } from 'react';
import { LiveView, Table, type Change, type Row } from '../lib/tgLiveView';
import { Stat } from './shared';
import { Bars, num, useRun, type Bar } from './tgPerf';
import './TgLiveViewDemo.css';

const TOTAL = 100_000;
const TAGS = { 1: 'khớp mọi tin', 20: 'khớp 1 trong 20 tin', 1000: 'khớp 1 trong 1.000 tin' };
type Ratio = keyof typeof TAGS;
const pick = (n: number) => Math.floor(Math.random() * n);

function setup(ratio: number) {
  const table = new Table<Row>();
  table.rows = Array.from({ length: TOTAL }, (_, i) => ({ id: i * 10, tag: pick(ratio) }));
  const view = new LiveView(table, (row) => row.tag === 0, 8);
  table.reads = 0;
  return { table, view, next: TOTAL * 10 };
}

export default function TgLiveViewDemo() {
  const [ratio, setRatio] = useState<Ratio>(20);
  const db = useRef<ReturnType<typeof setup>>(undefined);
  db.current ??= setup(ratio);
  const [, render] = useState(0);
  const [result, setResult] = useState<{ time: Bar[]; reads: Bar[] }>();

  const apply = (change: Change<Row>) => {
    const { table, view } = db.current!;
    view.replay(table.commit([change]));
    render((n) => n + 1);
  };

  const { busy, button } = useRun(async () => {
    const { table } = db.current!;
    const views = Array.from({ length: 10 }, (_, i) => new LiveView(table, (row) => row.tag === i % ratio, 50));
    const spent = [0, 0];
    const reads = [0, 0];
    for (let i = 0; i < 300; i++) {
      const changes = table.commit([pick(2) ? { type: 'put', row: { id: (db.current!.next += 10), tag: pick(ratio) } } : { type: 'remove', id: table.rows[table.rows.length - 1 - pick(500)].id }]);
      for (const [way, run] of [() => views.forEach((view) => view.replay(changes)), () => views.forEach((_, v) => table.fetch((row) => row.tag === v % ratio, Infinity, 50))].entries()) {
        table.reads = 0;
        const start = performance.now();
        run();
        spent[way] += performance.now() - start;
        reads[way] += table.reads;
      }
    }
    table.reads = 0;
    db.current!.view = new LiveView(table, (row) => row.tag === 0, 8);
    const labels = [{ label: 'phát lại thay đổi', tone: 'ok' }, { label: 'truy vấn lại', tone: 'err' }] as const;
    setResult({
      time: labels.map((bar, i) => ({ ...bar, value: spent[i] })),
      reads: labels.map((bar, i) => ({ ...bar, value: reads[i], text: `${num(reads[i])} dòng` })),
    });
  });

  const { table, view } = db.current;
  return (
    <div className='page'>
      <h1>Danh sách sống, không truy vấn lại</h1>
      <p className='hint'>Kho có 100.000 tin. Khung dưới là 8 tin mới nhất khớp bộ lọc. Bấm vào một tin để xoá nó.</p>
      <div className='toolbar'>
        <select
          aria-label='Bộ lọc'
          value={ratio}
          disabled={busy}
          onChange={(e) => {
            const next = Number(e.target.value) as Ratio;
            db.current = setup(next);
            setRatio(next);
            setResult(undefined);
          }}
        >
          {Object.entries(TAGS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <button onClick={() => apply({ type: 'put', row: { id: (db.current!.next += 10), tag: 0 } })}>Tin mới khớp lọc</button>
        <button onClick={() => apply({ type: 'put', row: { id: (db.current!.next += 10), tag: -1 } })}>Tin mới không khớp</button>
      </div>
      <div className='tglv'>
        {view.rows.map((row) => (
          <button key={row.id} onClick={() => apply({ type: 'remove', id: row.id })}>
            #{num(row.id / 10)}
          </button>
        ))}
      </div>
      <div className='stats'>
        <Stat label='dòng đã đọc từ kho từ lúc mở' value={num(table.reads)} />
      </div>
      <p className='hint'>Phép đo: 10 danh sách đang mở, 300 giao dịch.</p>
      <div className='toolbar'>{button()}</div>
      {result && <Bars bars={result.time} title='Thời gian' />}
      {result && <Bars bars={result.reads} title='Số dòng đọc từ kho' />}
    </div>
  );
}
