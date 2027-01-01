import { useEffect, useRef, useState } from 'react';
import { TamperedError, openChunk, seal, type Ticket } from '../lib/tgCdnFile';
import { Log, Stat, sleep, useLog } from './shared';
import './TgCdnFileDemo.css';

const SIZE = 192;
const CHUNK = 16 * 1024;
type State = 'empty' | 'loading' | 'ok' | 'bad';

/** Ảnh gốc: điểm ảnh thô, để thấy từng đoạn hiện ra ở đâu. */
function paintOriginal() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const ring = Math.sin(Math.hypot(x - 96, y - 96) / 7) * 40;
      data.set([60 + x + ring, 130 + ring, 250 - y, 255], (y * SIZE + x) * 4);
    }
  return data;
}

const show = (canvas: HTMLCanvasElement | null, bytes: Uint8Array) => {
  const image = new ImageData(SIZE, SIZE);
  image.data.set(bytes);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = bytes[i - 3] || bytes[i - 2] || bytes[i - 1] ? 255 : 0;
  canvas?.getContext('2d')?.putImageData(image, 0, 0);
};

export default function TgCdnFileDemo() {
  const cdnCanvas = useRef<HTMLCanvasElement>(null);
  const userCanvas = useRef<HTMLCanvasElement>(null);
  const store = useRef<{ cdn: Uint8Array<ArrayBuffer>; ticket: Ticket; output: Uint8Array }>(undefined);
  const [states, setStates] = useState<State[]>([]);
  const [busy, setBusy] = useState(false);
  const { lines, add, clear } = useLog(10);

  const reset = async () => {
    const { sealed, ticket } = await seal(paintOriginal(), CHUNK);
    store.current = { cdn: sealed, ticket, output: new Uint8Array(SIZE * SIZE * 4) };
    show(cdnCanvas.current, sealed);
    show(userCanvas.current, store.current.output);
    setStates(ticket.hashes.map(() => 'empty'));
  };
  useEffect(() => void reset(), []);

  const download = async () => {
    const s = store.current;
    if (!s) return;
    setBusy(true);
    clear();
    const order = s.ticket.hashes.map((_, i) => i).sort(() => Math.random() - 0.5);
    const mark = (index: number, state: State) => setStates((prev) => prev.map((old, i) => (i === index ? state : old)));
    for (const index of order) {
      mark(index, 'loading');
      await sleep(140);
      try {
        const plain = await openChunk(s.ticket, index, async (start, end) => s.cdn.slice(start, end));
        s.output.set(plain, index * CHUNK);
        show(userCanvas.current, s.output);
        mark(index, 'ok');
        add(`đoạn ${index}: giải mã, mã băm khớp`, 'ok');
      } catch (error) {
        if (!(error instanceof TamperedError)) throw error;
        mark(index, 'bad');
        add(`${error.message}: bỏ, không đưa cho trình giải ảnh`, 'err');
      }
    }
    setBusy(false);
  };

  const tamper = () => {
    const s = store.current;
    if (!s) return;
    const index = Math.floor(Math.random() * s.ticket.hashes.length);
    for (let i = 0; i < 400; i++) s.cdn[index * CHUNK + i] ^= 255;
    show(cdnCanvas.current, s.cdn);
    add(`kẻ xấu trên CDN sửa 400 byte trong đoạn ${index}`, 'warn');
  };

  return (
    <div className='page'>
      <h1>File nằm trên máy chủ không đáng tin</h1>
      <p className='hint'>Bên trái là đúng những byte CDN đang giữ. Bên phải là thứ máy bạn dựng lại được, từng đoạn 16 KB theo thứ tự ngẫu nhiên.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => void download()} disabled={busy}>
          Tải từ CDN
        </button>
        <button onClick={tamper} disabled={busy}>
          CDN sửa trộm một đoạn
        </button>
        <button onClick={() => void reset().then(clear)} disabled={busy}>
          Làm lại
        </button>
      </div>
      <div className='tgcf-pair'>
        <figure>
          <canvas ref={cdnCanvas} width={SIZE} height={SIZE} />
          <figcaption className='muted'>CDN thấy</figcaption>
        </figure>
        <figure>
          <canvas ref={userCanvas} width={SIZE} height={SIZE} />
          <figcaption className='muted'>Bạn thấy</figcaption>
        </figure>
        <div>
          <div className='tgcf-chunks'>
            {states.map((state, i) => (
              <i key={i} className={state} />
            ))}
          </div>
          <Stat label='đoạn đã kiểm' value={`${states.filter((s) => s === 'ok').length}/${states.length}`} />
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
