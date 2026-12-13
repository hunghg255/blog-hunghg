import { useRef, useState } from 'react';
import { XdArbiter, createStub, type ArbiterStub, type WindowLike } from '../lib/xdArbiter';
import { Log, Stat, useLog } from './shared';

type Add = (text: string, tone?: 'ok' | 'warn' | 'err' | 'muted') => void;

function makeFrame(name: string, add: Add, broken = false): WindowLike {
  const parent: WindowLike = { postMessage: (d, o) => add(`→ khung cha của ${name} nhận ${JSON.stringify(d)} (origin ${o})`, 'muted') };
  return {
    parent,
    postMessage(d, o) {
      if (broken) throw new Error(`${name} đã chuyển sang trang khác`);
      add(`→ ${name} nhận thẳng ${JSON.stringify(d)} (origin ${o})`, 'muted');
    },
  };
}

export default function XdArbiterDemo() {
  const { lines, add } = useLog();
  const [keepAll, setKeepAll] = useState(false);
  const [phase, setPhase] = useState<'stub' | 'real'>('stub');
  const [, force] = useState(0);
  const stub = useRef<ArbiterStub>(createStub('tab', false));
  const real = useRef<XdArbiter | null>(null);
  const frames = useRef({ app: makeFrame('app.example', add), proxy: makeFrame('proxy.example', add, false) });

  const target = (): ArbiterStub | XdArbiter => real.current ?? stub.current;

  const reset = (keep: boolean) => {
    stub.current = createStub('tab', keep);
    real.current = null;
    setPhase('stub');
    add(`làm lại: bản giả ${keep ? 'giữ đủ origin thật và khung gửi' : 'như bản gốc (bỏ origin thật, bỏ khung gửi)'}`, 'muted');
  };

  const registerHonest = () => {
    const name = target().register(frames.current.app, 'app', 'https://app.example', 'https://app.example');
    add(`app.example đăng ký là "${name}", khai đúng origin`, real.current ? 'ok' : 'warn');
    if (!real.current) add('module thật chưa tải: lời gọi được cất vào _p', 'muted');
    force((n) => n + 1);
  };
  const registerLying = () => {
    const name = target().register(frames.current.proxy, undefined, 'https://partner.example', 'https://proxy.example');
    add(`proxy.example đăng ký "${name}" nhưng khai origin partner.example`, 'warn');
    force((n) => n + 1);
  };
  const rpc = () => {
    target().handleMessage('FB_RPC:{"method":"resize","h":480}', 'https://app.example', frames.current.app);
    add(real.current ? 'tin RPC vào hàng đợi' : 'tin RPC cất vào _m', 'muted');
    force((n) => n + 1);
  };
  const event = () => {
    target().handleMessage(JSON.stringify({ method: 'share', params: '{"url":"/p/1"}' }), 'https://app.example');
    force((n) => n + 1);
  };
  const load = () => {
    const a = new XdArbiter('tab');
    a.on('Connect.Unsafe.share', (p) => add(`sự kiện Connect.Unsafe.share: ${JSON.stringify(p)}`, 'ok'));
    const n = a.adopt(stub.current);
    real.current = a;
    setPhase('real');
    add(`module thật tải xong, phát lại ${n} lời gọi đã cất`, 'ok');
    a.log.forEach((l) => add(l, 'muted'));
    force((k) => k + 1);
  };
  const startRpc = () => {
    const a = real.current;
    if (!a) return add('chưa có module thật', 'warn');
    a.setRpcHandler((item) => {
      add(`xử lý RPC ${item.payload} từ ${item.origin}`, 'ok');
      a.send(`FB_RPC:ack`, item.source ?? frames.current.app, item.origin);
    });
    force((n) => n + 1);
  };
  const sendTo = (origin: string) => {
    const a = real.current;
    if (!a) return add('chưa có module thật', 'warn');
    const frame = origin === 'https://app.example' ? frames.current.app : frames.current.proxy;
    const ok = a.send({ method: 'ping' }, frame, origin);
    if (!ok) add(a.log[a.log.length - 1], 'err');
  };

  const a = real.current;
  return (
    <div className='page'>
      <p className='hint'>
        Cầu postMessage giữa trang chính và các khung khác tên miền. Trước khi module thật tải, một bản giả rất nhỏ chỉ cất lời gọi. Đăng ký và gửi tin vài lần, rồi bấm "Tải module
        thật". Với bản giả như bản gốc, đăng ký đã cất mất origin thật nên không bao giờ được gửi thẳng. Tin RPC nằm chờ cho tới khi có hàm xử lý.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={registerHonest}>
          app đăng ký (khai đúng)
        </button>
        <button className='btn' onClick={registerLying}>
          proxy đăng ký (khai sai)
        </button>
        <button className='btn' onClick={rpc}>
          Gửi tin RPC
        </button>
        <button className='btn' onClick={event}>
          Gửi tin JSON
        </button>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={load} disabled={phase === 'real'}>
          Tải module thật
        </button>
        <button className='btn' onClick={startRpc}>
          Gắn hàm xử lý RPC
        </button>
        <button className='btn' onClick={() => sendTo('https://app.example')}>
          Gửi tới app.example
        </button>
        <button className='btn' onClick={() => sendTo('https://partner.example')}>
          Gửi tới partner.example
        </button>
        <label className='switch'>
          <input
            type='checkbox'
            checked={keepAll}
            onChange={(e) => {
              setKeepAll(e.target.checked);
              reset(e.target.checked);
            }}
          />{' '}
          Bản giả giữ đủ thông tin
        </label>
      </div>
      <div className='stats'>
        <Stat label='Giai đoạn' value={phase === 'stub' ? 'bản giả' : 'module thật'} />
        <Stat label='Đăng ký đã cất' value={stub.current._p.length} />
        <Stat label='Tin đã cất' value={stub.current._m.length} />
        <Stat label='RPC đang chờ' value={a ? a.rpc.size : '—'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
