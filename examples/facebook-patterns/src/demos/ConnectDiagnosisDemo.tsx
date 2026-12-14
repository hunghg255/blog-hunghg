import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ConnectDiagnosis } from '../lib/connectDiagnosis';
import { Log, Stat, useLog } from './shared';

const TIMEOUT = 3000;

export default function ConnectDiagnosisDemo() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [provider, setProvider] = useState(true);
  const providerRef = useRef(provider);
  providerRef.current = provider;
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const { lines, add } = useLog(40);
  const timers = useRef<number[]>([]);

  const diag = useMemo(
    () =>
      new ConnectDiagnosis({
        timeoutMs: TIMEOUT,
        hasProvider: () => providerRef.current,
        count: (name) => {
          setCounts((c) => ({ ...c, [name]: (c[name] ?? 0) + 1 }));
          add(`Đếm: ${name}`, name.startsWith('session_before') || name.startsWith('no_') ? 'err' : undefined);
        },
        setTimer: (fn, ms) =>
          setTimeout(() => {
            fn();
            bump();
          }, ms),
      }),
    [add],
  );

  useEffect(() => {
    const list = timers.current;
    return () => {
      diag.stop();
      list.forEach(clearTimeout);
    };
  }, [diag]);

  const step = (label: string, fn: () => void) => {
    fn();
    add(label, 'muted');
    bump();
  };
  const connect = () => step('Kết nối xong, hẹn giờ ' + TIMEOUT / 1000 + ' giây', () => diag.onConnected());
  const subscribe = () => step('Đăng ký topic /t_ms', () => diag.onSubscribe('/t_ms'));
  const session = () => step('Gửi /messenger_sync_create_queue', () => diag.onPublish('/messenger_sync_create_queue'));
  const lost = () => step('Mất kết nối: huỷ hẹn giờ', () => diag.onConnectionLost());

  const play = (steps: (() => void)[]) => {
    timers.current.forEach(clearTimeout);
    timers.current = steps.map((s, i) => window.setTimeout(s, i * 300));
  };

  return (
    <div className='page'>
      <p className='hint'>
        Sau mỗi lần kết nối, máy khách phải đăng ký topic nhận tin rồi mới gửi yêu cầu tạo phiên. Bộ theo dõi không sửa gì, chỉ hẹn giờ ({TIMEOUT / 1000} giây trong demo, 8 giây ở bản
        gốc) rồi đếm xem máy khách hỏng ở bước nào. Thử các kịch bản bên dưới.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => play([connect, subscribe, session])}>
          Đúng thứ tự
        </button>
        <button className='btn' onClick={() => play([connect, session, subscribe])}>
          Gửi phiên trước khi đăng ký
        </button>
        <button className='btn' onClick={() => play([connect, session])}>
          Quên đăng ký topic
        </button>
        <button className='btn' onClick={() => play([connect, subscribe])}>
          Đăng ký nhưng không gửi phiên
        </button>
        <button className='btn' onClick={() => play([connect, lost])}>
          Kết nối rồi mất
        </button>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={connect}>
          Kết nối
        </button>
        <button className='btn' onClick={subscribe}>
          Đăng ký /t_ms
        </button>
        <button className='btn' onClick={session}>
          Gửi yêu cầu phiên
        </button>
        <button className='btn' onClick={lost}>
          Mất kết nối
        </button>
        <label className='switch'>
          <input type='checkbox' checked={provider} onChange={(e) => setProvider(e.target.checked)} /> Có nơi cung cấp dữ liệu
        </label>
        <button className='btn' onClick={() => setCounts({})}>
          Xoá bộ đếm
        </button>
      </div>
      <div className='stats'>
        <Stat label='Đang hẹn giờ' value={diag.pending ? 'có' : 'không'} />
        <Stat label='Tổng lỗi đã đếm' value={Object.values(counts).reduce((a, b) => a + b, 0)} />
      </div>
      <div className='grid'>
        {Object.entries(counts).map(([k, v]) => (
          <div key={k} className='card'>
            <b>{v}</b> <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{k}</span>
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
