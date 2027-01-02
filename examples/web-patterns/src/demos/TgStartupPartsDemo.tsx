import { useRef, useState } from 'react';
import { StartupReader, type PartStore } from '../lib/tgStartupParts';
import { sleep } from './shared';
import { Bars, num, useRun, type Bar } from './tgPerf';
import './TgStartupPartsDemo.css';

const PART = 128 * 1024;
const PARTS = 480; // file 60 MB
const SIZE = PARTS * PART;
const LATENCY = 90;

/** Những chỗ một trình phát phải đọc trước khi hiện khung hình đầu. Cái sau phụ thuộc cái trước nên không tải song song được. */
const LAYOUTS = {
  tail: { label: 'bảng mục lục ở cuối file', reads: [[0, 64], [SIZE - 300_000, 300_000], [48, 200_000]] },
  head: { label: 'bảng mục lục ở đầu file', reads: [[0, 64], [64, 300_000], [300_064, 200_000]] },
};
type Layout = keyof typeof LAYOUTS;

export default function TgStartupPartsDemo() {
  const [layout, setLayout] = useState<Layout>('tail');
  const [loaded, setLoaded] = useState<Map<number, 'net' | 'saved'>>(new Map());
  const [bars, setBars] = useState<Bar[]>([]);
  const saved = useRef(new Map<string, Map<number, Uint8Array>>());

  const store: PartStore = {
    get: async (key) => saved.current.get(key),
    set: async (key, parts) => void saved.current.set(key, parts),
  };
  const { busy, button } = useRun(async () => {
    const known = saved.current.get(layout);
    setLoaded(new Map(known && [...known.keys()].map((at) => [at / PART, 'saved'])));
    const reader = new StartupReader(
      layout,
      {
        size: SIZE,
        load: async (offset, length) => {
          await sleep(LATENCY);
          setLoaded((old) => new Map(old).set(offset / PART, 'net'));
          return new Uint8Array(length);
        },
      },
      store,
      PART,
    );
    const start = performance.now();
    for (const [offset, length] of LAYOUTS[layout].reads) await reader.read(offset, length);
    const took = performance.now() - start;
    await reader.started();
    setBars((old) => [...old, { label: `lần ${old.length + 1}: ${reader.requests} yêu cầu`, value: took, tone: reader.requests ? ('err' as const) : ('ok' as const) }].slice(-5));
  });

  return (
    <div className='page'>
      <h1>Lần thứ hai mở video</h1>
      <p className='hint'>File giả 60 MB, chia mẩu 128 KB, mỗi yêu cầu chờ {LATENCY} ms. Bấm mở hai lần liên tiếp.</p>
      <div className='toolbar'>
        <select
          aria-label='Bố cục file'
          value={layout}
          disabled={busy}
          onChange={(e) => {
            setLayout(e.target.value as Layout);
            setBars([]);
            setLoaded(new Map());
          }}
        >
          {Object.entries(LAYOUTS).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {button('Mở video')}
        <button
          disabled={busy}
          onClick={() => {
            saved.current.clear();
            setBars([]);
            setLoaded(new Map());
          }}
        >
          Xoá bản ghi
        </button>
      </div>
      <div className='tgsp' role='img' aria-label={`${loaded.size} trên ${PARTS} mẩu`}>
        {Array.from({ length: PARTS }, (_, i) => (
          <i key={i} className={loaded.get(i)} />
        ))}
      </div>
      <p className='hint'>
        {loaded.size} trên {PARTS} mẩu, {num((loaded.size * PART) / 1024)} KB
      </p>
      {!!bars.length && <Bars bars={bars} title='Từ lúc bấm tới khung hình đầu' />}
    </div>
  );
}
