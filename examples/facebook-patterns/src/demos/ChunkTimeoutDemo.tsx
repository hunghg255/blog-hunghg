import { useRef, useState } from 'react';
import { ChunkUploader, backoffMs, chunkTimeout } from '../lib/chunkTimeout';
import { Log, Stat, useLog } from './shared';

const MB = 1024 * 1024;
const NETS = [
  { label: 'Mạng nhanh', speed: 2000 },
  { label: 'Mạng 3G', speed: 40 },
  { label: 'Mạng rất chậm', speed: 6 },
];

const make = () => new ChunkUploader({ fileSize: 24 * MB, chunk: 4 * MB, minChunk: 256 * 1024 });
const fmtMB = (b: number) => `${(b / MB).toFixed(2)} MB`;
const fmtS = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export default function ChunkTimeoutDemo() {
  const { lines, add, clear } = useLog(40);
  const [, force] = useState(0);
  const [net, setNet] = useState(0);
  const up = useRef(make());
  const u = up.current;

  function send(times: number) {
    for (let i = 0; i < times; i++) {
      const r = u.step(NETS[net].speed);
      if (r.kind === 'done') break;
      const range = `${fmtMB(r.start)}–${fmtMB(r.end)}`;
      if (r.kind === 'sent')
        add(`gửi ${range} mất ${fmtS(r.tookMs)} (timeout ${fmtS(r.timeoutMs)}), tốc độ đo ${r.speed} B/ms`, 'ok');
      else if (r.kind === 'timeout')
        add(`timeout ${range} sau ${fmtS(r.timeoutMs)}, chia đôi còn ${fmtMB(u.end - u.start)}`, 'warn');
      else add(`hết lượt thử ở ${range}: báo lỗi mất mạng (tạm thời)`, 'err');
      if (u.finished) add('tải lên xong', 'ok');
    }
    force((n) => n + 1);
  }

  const nextTimeout = chunkTimeout(u.end - u.start, u.speed, 200);
  return (
    <div className='page'>
      <p className='hint'>
        File 24 MB, mỗi phần 4 MB. Timeout tính từ tốc độ của phần trước (×2, không dưới 30 giây). Đổi sang mạng chậm giữa chừng để
        thấy phần bị timeout, cắt đôi rồi gửi lại từ cùng offset.
      </p>
      <div className='toolbar'>
        {NETS.map((n, i) => (
          <button key={n.label} className={'btn' + (i === net ? ' active' : '')} onClick={() => setNet(i)}>
            {n.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => send(1)}>Gửi một phần</button>
        <button className='btn' onClick={() => send(20)}>Gửi tới hết</button>
        <button
          className='btn'
          onClick={() => {
            u.online();
            add('có mạng lại: xoá bộ đếm đường truyền và timeout', 'muted');
            force((n) => n + 1);
          }}
        >
          Có mạng lại
        </button>
        <button
          className='btn'
          onClick={() => {
            up.current = make();
            clear();
            force((n) => n + 1);
          }}
        >
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Đã gửi' value={`${Math.round(u.progress * 100)}%`} />
        <Stat label='Phần kế' value={u.finished ? '-' : `${fmtMB(u.start)}–${fmtMB(u.end)}`} />
        <Stat label='Timeout kế' value={u.finished ? '-' : fmtS(nextTimeout)} />
        <Stat label='Bộ đếm (đường truyền/server/timeout)' value={`${u.counters.transport}/${u.counters.server}/${u.counters.timeout}`} />
        <Stat label='Đồng hồ ảo' value={fmtS(u.clock)} />
      </div>
      <div className='card muted'>
        Chờ giữa hai lượt thử với base 2: {[1, 2, 3, 4, 5].map((n) => fmtS(backoffMs(2, n, true))).join(', ')} (resumable, trần 8 giây) so
        với {[1, 2, 3, 4, 5].map((n) => fmtS(backoffMs(2, n, false))).join(', ')}.
      </div>
      <Log lines={lines} />
    </div>
  );
}
