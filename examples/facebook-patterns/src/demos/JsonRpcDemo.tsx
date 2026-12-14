import { useRef, useState } from 'react';
import { JsonRpcPeer } from '../lib/jsonRpc';
import { Log, Stat, useLog } from './shared';

type Pair = { parent: JsonRpcPeer; child: JsonRpcPeer };

export default function JsonRpcDemo() {
  const { lines, add, clear } = useLog(40);
  const [legacy, setLegacy] = useState(false);
  const [stats, setStats] = useState({ sent: 0, pending: 0, extra: 0 });
  const pair = useRef<Pair | null>(null);

  const sync = () => {
    const p = pair.current;
    if (p) setStats((s) => ({ ...s, pending: p.parent.pending(), extra: p.child.extraReplies }));
  };

  const build = (l: boolean): Pair => {
    // Kênh giả: mỗi tin đi qua "postMessage" ở lượt sau, như giữa trang và iframe.
    const post = (from: string, to: () => JsonRpcPeer) => (msg: string) => {
      setStats((s) => ({ ...s, sent: s.sent + 1 }));
      add(`${from} gửi ${msg}`, msg.includes('"error"') ? 'err' : msg.includes('"method"') ? 'muted' : 'ok');
      setTimeout(() => {
        to().read(msg);
        sync();
      }, 120);
    };
    const onWarn = (who: string) => (w: string) => add(`${who} cảnh báo: ${w}`, 'warn');
    const parent: JsonRpcPeer = new JsonRpcPeer(post('Trang', () => child), { onWarn: onWarn('Trang'), legacyMultipleReplies: l });
    const child: JsonRpcPeer = new JsonRpcPeer(post('Iframe', () => parent), { onWarn: onWarn('Iframe'), legacyMultipleReplies: l });
    child.local.getTitle = () => 'Thanh toán đơn #2048';
    child.local.validateCoupon = (code, resolve) => {
      // trả lời sau 300 ms, như khi phải hỏi server
      setTimeout(() => (resolve as (v: unknown) => void)(code === 'TET2027' ? { ok: true, off: 10 } : { ok: false }), 300);
      return undefined;
    };
    child.local.getTotal = (resolve) => {
      // vừa gọi resolve vừa return: bản gốc trả lời hai lần cho cùng một id
      (resolve as (v: unknown) => void)(250000);
      return 250000;
    };
    child.local.crash = () => {
      throw new Error('thiếu giỏ hàng');
    };
    parent.local.resize = (h) => add(`Trang nhận thông báo resize, cao ${String(h)}px`, 'muted');
    ['getTitle', 'validateCoupon', 'getTotal', 'crash', 'openCart'].forEach((m) => parent.stub(m));
    child.stub('resize');
    return { parent, child };
  };
  const get = () => (pair.current ??= build(legacy));

  const reply = (label: string) => (r: { result?: unknown; error?: { message: string } }) => {
    add(`Trang nhận trả lời ${label}: ${r.error ? 'lỗi ' + r.error.message : JSON.stringify(r.result)}`, r.error ? 'err' : 'ok');
    sync();
  };
  const call = (label: string, f: (p: Pair) => void) => () => {
    f(get());
    add(`(đã gọi ${label})`, 'muted');
    sync();
  };
  const reset = (l: boolean) => {
    pair.current = null;
    setLegacy(l);
    setStats({ sent: 0, pending: 0, extra: 0 });
    clear();
  };

  return (
    <div className='page'>
      <p className='hint'>
        Trang và một iframe thanh toán nói chuyện bằng JSON-RPC qua một kênh chuỗi. Cả hai đầu dùng cùng một lớp: mỗi bên vừa gọi được hàm bên kia vừa cho bên
        kia gọi hàm của mình.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={call('getTitle', (p) => p.parent.remote.getTitle(reply('getTitle')))}>
          Hỏi tiêu đề
        </button>
        <button className='btn' onClick={call('validateCoupon', (p) => p.parent.remote.validateCoupon('TET2027', reply('validateCoupon')))}>
          Kiểm mã giảm giá (trả lời sau)
        </button>
        <button className='btn' onClick={call('getTotal', (p) => p.parent.remote.getTotal(reply('getTotal')))}>
          Hỏi tổng tiền
        </button>
        <button className='btn' onClick={call('crash', (p) => p.parent.remote.crash(reply('crash')))}>
          Gọi hàm ném lỗi
        </button>
        <button className='btn' onClick={call('openCart', (p) => p.parent.remote.openCart(reply('openCart')))}>
          Gọi hàm không có
        </button>
        <button className='btn' onClick={call('resize', (p) => p.child.remote.resize(640))}>
          Iframe báo resize (không chờ)
        </button>
      </div>
      <div className='toolbar'>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => reset(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Tin đã gửi' value={stats.sent} />
        <Stat label='Đang chờ trả lời' value={stats.pending} />
        <Stat label='Trả lời thừa' value={stats.extra} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
