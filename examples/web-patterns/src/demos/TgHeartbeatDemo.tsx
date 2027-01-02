import { useMemo, useState } from 'react';
import { Heartbeat } from '../lib/tgHeartbeat';
import { Stat } from './shared';
import { num } from './tgPerf';
import './TgHeartbeatDemo.css';

const SPAN = 120;
const CUT = 65;
interface Run {
  pings: { at: number; riding: boolean }[];
  detected: number | undefined;
  separate: number;
}

/** Chạy trên đồng hồ ảo: hai phút tính xong trong chớp mắt. */
function adaptive(rtt: number, online: boolean, traffic: number, cut: number): Run {
  const run: Run = { pings: [], detected: undefined, separate: 0 };
  const inbox: number[] = [];
  let now = 0;
  const sent = (riding: boolean) => {
    run.pings.push({ at: now, riding });
    if (!riding) run.separate++;
    if (now < cut) inbox.push(now + rtt);
  };
  const beat = new Heartbeat({ rtt, online, random: () => 0.5, sendPing: () => sent(false), onDead: () => (run.detected = now) }, 0);
  for (let step = 0; step <= SPAN * 20 && !beat.dead; step++) {
    now = step / 20;
    while (inbox.length && inbox[0] <= now) {
      inbox.shift();
      beat.pong(now);
    }
    if (traffic && step % (traffic * 20) === 0 && beat.piggyback(now)) sent(true);
    beat.tick(now);
  }
  return run;
}

/** Cách hay gặp: ping mỗi 30 giây, 10 giây không thấy trả lời thì đóng. */
function fixed(cut: number): Run {
  const pings = [0, 30, 60, 90, 120].map((at) => ({ at, riding: false }));
  const missed = pings.find(({ at }) => at >= cut);
  return { pings: missed ? pings.filter(({ at }) => at <= missed.at) : pings, detected: missed && missed.at + 10, separate: 0 };
}

function Track({ label, run, cut }: { label: string; run: Run; cut: number }) {
  const end = run.detected;
  return (
    <div className='tghb'>
      <span>{label}</span>
      <div className='tghb-line'>
        {cut < SPAN && <i className='cut' style={{ left: `${(cut / SPAN) * 100}%`, width: `${((Math.min(end ?? SPAN, SPAN) - cut) / SPAN) * 100}%` }} />}
        {run.pings.map(({ at, riding }, i) => (
          <i key={i} className={riding ? 'ride' : 'ping'} style={{ left: `${(at / SPAN) * 100}%` }} />
        ))}
      </div>
      <em>{cut >= SPAN ? 'còn sống' : end === undefined ? 'chưa biết' : `${num(end - cut, 1)} giây`}</em>
    </div>
  );
}

export default function TgHeartbeatDemo() {
  const [rtt, setRtt] = useState(0.1);
  const [online, setOnline] = useState(true);
  const [chatting, setChatting] = useState(true);
  const [broken, setBroken] = useState(true);
  const cut = broken ? CUT : Infinity;
  const mine = useMemo(() => adaptive(rtt, online, chatting ? 2 : 0, cut), [rtt, online, chatting, cut]);
  const other = useMemo(() => fixed(cut), [cut]);
  const beat = new Heartbeat({ rtt, online, random: () => 0.5, sendPing() {}, onDead() {} }, 0);
  return (
    <div className='page'>
      <h1>Bao lâu thì biết mạng đã đứt?</h1>
      <p className='hint'>Hai phút trên đồng hồ ảo, mạng đứt ở giây 65. Vùng đỏ là lúc ứng dụng vẫn tưởng mình còn kết nối.</p>
      <div className='toolbar'>
        <label>
          Độ trễ{' '}
          <input type='range' min={0.05} max={4} step={0.05} value={rtt} onChange={(e) => setRtt(Number(e.target.value))} /> {num(rtt * 1000)} ms
        </label>
        <label className='switch'>
          <input type='checkbox' checked={online} onChange={(e) => setOnline(e.target.checked)} /> đang mở app
        </label>
        <label className='switch'>
          <input type='checkbox' checked={chatting} onChange={(e) => setChatting(e.target.checked)} /> cứ 2 giây có một gói gửi đi
        </label>
        <label className='switch'>
          <input type='checkbox' checked={broken} onChange={(e) => setBroken(e.target.checked)} /> đứt mạng
        </label>
      </div>
      <div className='card'>
        <Track label='co giãn theo độ trễ' run={mine} cut={cut} />
        <Track label='cứng: 30 giây + 10 giây' run={other} cut={cut} />
        <p className='hint'>
          <i className='tghb-key ping' /> ping gửi riêng <i className='tghb-key ride' /> ping đi nhờ gói khác
        </p>
      </div>
      <div className='stats tghb-stats'>
        <Stat label='được đi nhờ sau' value={`${num(beat.mayPingAfter, 1)} giây`} />
        <Stat label='phải gửi riêng sau' value={`${num(beat.mustPingAfter, 1)} giây`} />
        <Stat label='coi là đứt sau' value={`${num(beat.deadAfter, 1)} giây`} />
        <Stat label='ping gửi riêng' value={mine.separate} />
      </div>
    </div>
  );
}
