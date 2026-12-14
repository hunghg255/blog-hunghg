import { useRef, useState } from 'react';
import { ErrorRateFilter, ErrorReporter, fingerprint, type ErrorPayload } from '../lib/errorSampler';
import { Log, Stat, useLog } from './shared';

const KINDS = [
  { label: 'Lỗi đọc thuộc tính', name: 'TypeError', msg: "Cannot read properties of undefined (reading 'id')", frame: 'Feed.js:120' },
  { label: 'Lỗi mạng', name: 'NetworkError', msg: 'Request 504 timed out', frame: 'fetch.js:33' },
  { label: 'Lỗi hiếm', name: 'RangeError', msg: 'Invalid array length', frame: 'chart.js:9' },
];

export default function ErrorSamplerDemo() {
  const { lines, add, clear } = useLog(40);
  const clock = useRef(0);
  const sent = useRef<ErrorPayload[]>([]);
  const [, force] = useState(0);
  const make = () => {
    const filter = new ErrorRateFilter({ now: () => clock.current });
    return { filter, rep: new ErrorReporter(filter, (p) => sent.current.push(p)) };
  };
  const sys = useRef(make());
  const real = useRef(0);

  function fire(k: number, times: number) {
    const kind = KINDS[k];
    for (let i = 0; i < times; i++) {
      real.current++;
      clock.current += 250;
      const ok = sys.current.rep.post({
        hash: fingerprint(kind.name, kind.msg, kind.frame),
        name: kind.name,
        messageFormat: kind.msg,
        messageParams: [],
      });
      if (ok) {
        const p = sent.current[sent.current.length - 1];
        add(`gửi ${kind.name} #${p.pagePosition}, trọng số ${p.clientWeight}, tổ tiên ${p.ancestors.length}`, p.clientWeight > 1 ? 'warn' : 'ok');
      } else if (times === 1) add(`bỏ ${kind.name}: đã gửi đủ 6 lần trong một phút`, 'muted');
    }
    if (times > 1) add(`${kind.label}: ${times} lần trong ${(times * 0.25).toFixed(0)} giây`, 'muted');
    force((n) => n + 1);
  }

  const weight = sent.current.reduce((a, p) => a + p.clientWeight, 0);
  const pending = sys.current.filter.pending().reduce((a, p) => a + p.dropped, 0);
  return (
    <div className='page'>
      <p className='hint'>
        Mỗi lỗi chỉ được gửi 6 lần trong một phút. Bắn 50 lỗi giống nhau, chờ một phút rồi bắn thêm một lần: bản gửi đó mang trọng số bằng số
        lần đã bỏ cộng một, nên tổng trọng số khớp số lỗi thật.
      </p>
      <div className='toolbar'>
        {KINDS.map((k, i) => (
          <button key={k.label} className='btn' onClick={() => fire(i, 1)}>
            {k.label}
          </button>
        ))}
        <button className='btn primary' onClick={() => fire(0, 50)}>Bắn 50 lỗi giống nhau</button>
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            clock.current += 61_000;
            add('đồng hồ ảo tiến 61 giây', 'muted');
            force((n) => n + 1);
          }}
        >
          Chờ một phút
        </button>
        <button
          className='btn'
          onClick={() => {
            clock.current += 11 * 60_000;
            fire(2, 1);
            add(`sau 11 phút: còn ${sys.current.filter.size} dấu vân tay trong bộ nhớ`, 'muted');
          }}
        >
          Chờ 11 phút
        </button>
        <button
          className='btn'
          onClick={() => {
            sent.current = [];
            real.current = 0;
            clock.current = 0;
            sys.current = make();
            clear();
            force((n) => n + 1);
          }}
        >
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lỗi thật' value={real.current} />
        <Stat label='Bản đã gửi' value={sent.current.length} />
        <Stat label='Tổng trọng số' value={weight} />
        <Stat label='Đang treo (chưa gửi)' value={pending} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
