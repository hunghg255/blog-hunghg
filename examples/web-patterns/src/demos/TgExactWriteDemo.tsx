import { useState } from 'react';
import { encodeExact, GrowingWriter, type Sink } from '../lib/tgExactWrite';
import { Bars, breathe, mb, timed, useRun, type Bar } from './tgPerf';

const WORDS = 'chào bạn hôm nay mình đi uống cà phê nhé the quick brown fox'.split(' ');
const SHAPES = {
  single: { label: '5.000 tin ngắn, mỗi tin một gói', packets: 5000, rows: 1, words: 12 },
  batch: { label: '1 gói, 20.000 tin ngắn', packets: 1, rows: 20000, words: 20 },
  long: { label: '1 gói, 200 tin rất dài', packets: 1, rows: 200, words: 2000 },
};
type Shape = keyof typeof SHAPES;

const makeRows = (count: number, words: number) =>
  Array.from({ length: count }, (_, id) => ({ id, date: 1.79e9 + id, text: Array.from({ length: words }, (_, i) => WORDS[(id * 7 + i) % WORDS.length]).join(' ') }));

export default function TgExactWriteDemo() {
  const [shape, setShape] = useState<Shape>('single');
  const [result, setResult] = useState<{ time: Bar[]; memory: Bar[] }>();
  const { busy, button } = useRun(async () => {
    const { packets, rows: count, words } = SHAPES[shape];
    const rows = makeRows(count, words);
    const store = (sink: Sink) => {
      sink.u32(rows.length);
      for (const row of rows) {
        sink.u32(row.id);
        sink.f64(row.date);
        sink.text(row.text);
      }
    };
    const repeat = (run: () => number) => {
      let bytes = 0;
      for (let i = 0; i < packets; i++) bytes += run();
      return bytes;
    };
    const exact = () => repeat(() => encodeExact(store).length);
    const growing = () =>
      repeat(() => {
        const writer = new GrowingWriter();
        store(writer);
        writer.finish();
        return writer.allocated;
      });
    const time = [
      { label: 'đo trước, ghi sau', value: timed(exact), tone: 'ok' as const },
      { label: 'tự nới gấp đôi', value: timed(growing) },
    ];
    await breathe();
    const memory = [exact(), growing()].map((value, i) => ({ ...time[i], value, text: mb(value) }));
    setResult({ time, memory });
  });

  return (
    <div className='page'>
      <h1>Biết độ dài trước khi xin vùng nhớ</h1>
      <p className='hint'>Hai cách cho ra đúng cùng các byte. Cách này không phải lúc nào cũng nhanh hơn: thử cả ba cỡ.</p>
      <div className='toolbar'>
        <select aria-label='Dữ liệu' value={shape} disabled={busy} onChange={(e) => setShape(e.target.value as Shape)}>
          {Object.entries(SHAPES).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {button()}
      </div>
      {result && <Bars bars={result.time} title='Thời gian' />}
      {result && <Bars bars={result.memory} title='Vùng nhớ đã xin' />}
    </div>
  );
}
