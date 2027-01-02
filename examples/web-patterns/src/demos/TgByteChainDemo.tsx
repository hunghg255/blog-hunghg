import { useState } from 'react';
import { ConcatSplitter, FrameSplitter } from '../lib/tgByteChain';
import { Bars, breathe, mb, timed, useRun, type Bar } from './tgPerf';

const CHUNK = 16 * 1024;
const SHAPES = {
  small: { label: '4.000 gói, mỗi gói 2 KB', sizes: Array<number>(4000).fill(2000) },
  medium: { label: '4 gói, mỗi gói 2 MB', sizes: Array<number>(4).fill(2e6) },
  large: { label: '1 gói 12 MB', sizes: [12e6] },
};
type Shape = keyof typeof SHAPES;

function makeChunks(sizes: number[]) {
  const stream = new Uint8Array(sizes.reduce((sum, size) => sum + size + 4, 0));
  let at = 0;
  for (const size of sizes) {
    new DataView(stream.buffer).setUint32(at, size);
    at += size + 4;
  }
  return Array.from({ length: Math.ceil(stream.length / CHUNK) }, (_, i) => stream.slice(i * CHUNK, (i + 1) * CHUNK));
}

export default function TgByteChainDemo() {
  const [shape, setShape] = useState<Shape>('large');
  const [result, setResult] = useState<{ time: Bar[]; copied: Bar[] }>();
  const { busy, button } = useRun(async () => {
    const chunks = makeChunks(SHAPES[shape].sizes);
    const expected = SHAPES[shape].sizes.length;
    const run = async (make: () => { push(chunk: Uint8Array): Iterable<Uint8Array> }, copied: (splitter: never) => number) => {
      await breathe();
      let splitter = make();
      const time = timed(() => {
        splitter = make();
        let count = 0;
        for (const chunk of chunks) for (const body of splitter.push(chunk)) if (body.length) count++;
        if (count !== expected) throw new Error(`thiếu gói: ${count}/${expected}`);
      }, 3);
      return { time, copied: copied(splitter as never) };
    };
    const concat = await run(() => new ConcatSplitter(), (s: ConcatSplitter) => s.copied);
    const chain = await run(() => new FrameSplitter(), (s: FrameSplitter) => s.input.copied);
    setResult({
      time: [
        { label: 'ghép mảng mỗi lần', value: concat.time, tone: 'err' },
        { label: 'chuỗi mẩu', value: chain.time, tone: 'ok' },
      ],
      copied: [
        { label: 'ghép mảng mỗi lần', value: concat.copied, text: mb(concat.copied), tone: 'err' },
        { label: 'chuỗi mẩu', value: chain.copied, text: mb(chain.copied), tone: 'ok' },
      ],
    });
  });

  return (
    <div className='page'>
      <h1>Ráp gói từ những mẩu 16 KB</h1>
      <p className='hint'>Dữ liệu tới từng mẩu như từ một ReadableStream. Hai cách ráp ra cùng các gói, khác ở số byte phải chép.</p>
      <div className='toolbar'>
        <select aria-label='Kích thước gói' value={shape} onChange={(e) => setShape(e.target.value as Shape)} disabled={busy}>
          {Object.entries(SHAPES).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {button()}
      </div>
      {result && <Bars bars={result.time} title='Thời gian' />}
      {result && <Bars bars={result.copied} title='Số byte đã chép' />}
    </div>
  );
}
