import { useEffect, useRef, useState } from 'react';
import { createBufferingMachine, DEFAULT_CONFIG, type MediaEventType, type MediaSnapshot } from '../lib/bufferingDetector';
import { Log, Stat, useLog } from './shared';
import './BufferingDetectorDemo.css';

const DURATION = 120;
const TICK = 0.1;

type Network = 'nhanh' | 'chập chờn' | 'chậm' | 'mất mạng';
const RATE: Record<Network, (t: number) => number> = {
  nhanh: () => 3,
  'chập chờn': (t) => (Math.floor(t / 0.8) % 2 ? 0.15 : 1.9),
  chậm: () => 0.8,
  'mất mạng': () => 0,
};

export default function BufferingDetectorDemo() {
  const [network, setNetwork] = useState<Network>('chập chờn');
  const [overflow, setOverflow] = useState(DEFAULT_CONFIG.inPlayOverflow);
  const [trustWaiting, setTrustWaiting] = useState(false);
  const [userPaused, setUserPaused] = useState(true);
  const [, force] = useState(0);
  const { lines, add, clear } = useLog(40);
  const sim = useRef({ t: 0, currentTime: 0, bufferedEnd: 0, nativeWaiting: false, nativeToggles: 0, detectorToggles: 0 });
  const cfgRef = useRef({ ...DEFAULT_CONFIG });
  cfgRef.current = { ...DEFAULT_CONFIG, inPlayOverflow: overflow, bufferWhenWaiting: trustWaiting };
  const snap = (): MediaSnapshot => {
    const s = sim.current;
    return { paused: userPaused, ended: s.currentTime >= DURATION, currentTime: s.currentTime, buffered: s.bufferedEnd > 0 ? [[0, s.bufferedEnd]] : [] };
  };
  const machineRef = useRef<ReturnType<typeof createBufferingMachine> | null>(null);
  if (!machineRef.current) machineRef.current = createBufferingMachine(snap(), () => DURATION, cfgRef.current);
  const pausedRef = useRef(userPaused);
  pausedRef.current = userPaused;
  const netRef = useRef(network);
  netRef.current = network;

  function feed(ev: MediaEventType) {
    const m = machineRef.current!;
    const before = m.state.kind === 'buffering';
    const sig = m.handle(ev, snap());
    if (sig?.type === 'enter') add(`vào buffering (${sig.reason === 'in_play' ? 'kẹt giữa chừng' : 'lúc bắt đầu / bỏ tạm dừng'})`, 'warn');
    if (sig?.type === 'leave') add('ra khỏi buffering', 'ok');
    if (before !== (m.state.kind === 'buffering')) sim.current.detectorToggles++;
  }

  useEffect(() => {
    // cấu hình đổi: dựng máy mới từ trạng thái hiện tại
    machineRef.current = createBufferingMachine(snap(), () => DURATION, cfgRef.current);
    force((x) => x + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overflow, trustWaiting]);

  useEffect(() => {
    const id = setInterval(() => {
      const s = sim.current;
      s.t += TICK;
      s.bufferedEnd = Math.min(DURATION, s.bufferedEnd + RATE[netRef.current](s.t) * TICK);
      let ev: MediaEventType = 'progress';
      if (!pausedRef.current) {
        if (s.nativeWaiting && s.bufferedEnd - s.currentTime >= 0.05) {
          s.nativeWaiting = false;
          s.nativeToggles++;
          ev = 'playing';
        }
        if (!s.nativeWaiting) {
          s.currentTime = Math.min(s.bufferedEnd, s.currentTime + TICK);
          ev = ev === 'playing' ? ev : 'timeupdate';
          if (s.bufferedEnd - s.currentTime <= 1e-9 && s.currentTime < DURATION) {
            s.nativeWaiting = true;
            s.nativeToggles++;
            ev = 'waiting';
          }
        }
      }
      feed(ev);
      force((x) => x + 1);
    }, TICK * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function togglePlay() {
    const next = !userPaused;
    setUserPaused(next);
    pausedRef.current = next;
    feed(next ? 'pause' : 'play');
    add(next ? 'người dùng bấm tạm dừng' : 'người dùng bấm phát', 'muted');
  }

  function reset() {
    sim.current = { t: 0, currentTime: 0, bufferedEnd: 0, nativeWaiting: false, nativeToggles: 0, detectorToggles: 0 };
    setUserPaused(true);
    pausedRef.current = true;
    machineRef.current = createBufferingMachine({ paused: true, ended: false, currentTime: 0, buffered: [] }, () => DURATION, cfgRef.current);
    clear();
  }

  const s = sim.current;
  const state = machineRef.current!.state;
  const ahead = Math.max(0, s.bufferedEnd - s.currentTime);
  const nativeSpinner = !userPaused && s.nativeWaiting;
  const detectorSpinner = state.kind === 'buffering';

  return (
    <div className='page bd-demo'>
      <h1>Phát hiện video đang buffer</h1>
      <p className='hint'>
        Trình duyệt bắn <code>waiting</code> khi hết dữ liệu và <code>playing</code> khi có lại vài khung, nên spinner dựa vào hai sự kiện đó nhấp nháy liên tục trên mạng chập chờn. Máy trạng thái đo buffer phía trước: kẹt giữa chừng thì phải tích hơn {overflow} giây mới coi là hết kẹt.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={togglePlay}>
          {userPaused ? 'Phát' : 'Tạm dừng'}
        </button>
        <label>
          Mạng{' '}
          <select value={network} onChange={(e) => setNetwork(e.target.value as Network)}>
            {(Object.keys(RATE) as Network[]).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Ngưỡng thoát kẹt{' '}
          <select value={overflow} onChange={(e) => setOverflow(+e.target.value)}>
            {[0.1, 0.5, 1, 3].map((v) => (
              <option key={v} value={v}>
                {v} giây
              </option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={trustWaiting} onChange={(e) => setTrustWaiting(e.target.checked)} /> tin sự kiện waiting
        </label>
        <button className='btn' onClick={reset}>
          Làm lại
        </button>
      </div>
      <div className='bd-bar' aria-label='Thanh buffer'>
        <div className='bd-buffered' style={{ width: `${(s.bufferedEnd / DURATION) * 100}%` }} />
        <div className='bd-played' style={{ width: `${(s.currentTime / DURATION) * 100}%` }} />
      </div>
      <div className='split'>
        <div className='bd-players'>
          <div className={`card bd-player${nativeSpinner ? ' bd-spin' : ''}`}>
            <b>Spinner theo waiting/playing</b>
            <span>{userPaused ? 'tạm dừng' : nativeSpinner ? 'đang chờ' : 'đang phát'}</span>
            <span className='muted'>bật/tắt {s.nativeToggles} lần</span>
          </div>
          <div className={`card bd-player${detectorSpinner ? ' bd-spin' : ''}`}>
            <b>Spinner theo máy trạng thái</b>
            <span>
              {state.kind === 'paused' ? 'tạm dừng' : state.kind === 'playing' ? 'đang phát' : `buffering (${state.from === 'playing' ? 'kẹt giữa chừng' : 'bắt đầu'})`}
            </span>
            <span className='muted'>bật/tắt {s.detectorToggles} lần</span>
          </div>
          <div className='stats'>
            <Stat label='giây đã phát' value={s.currentTime.toFixed(1)} />
            <Stat label='buffer phía trước' value={`${ahead.toFixed(2)} s`} />
          </div>
        </div>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
      <p className='hint'>Để ý cái giá: trên mạng chậm hơn tốc độ phát, video vẫn nhích từng chút trong khi spinner của máy trạng thái đứng yên. Đó là lựa chọn có chủ ý: một lần kẹt dài dễ chịu hơn hai mươi lần nhấp nháy.</p>
    </div>
  );
}
