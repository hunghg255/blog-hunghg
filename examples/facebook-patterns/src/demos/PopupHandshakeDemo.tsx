import { useRef, useState } from 'react';
import { ChildLink, ParentLink, type IncomingEvent, type Signal, type WindowLike, type WindowMessage } from '../lib/popupHandshake';
import { Log, Stat, useLog } from './shared';

const ORIGIN = 'https://chat.example.com';
const EVIL = 'https://evil.example.net';
const PEER = '1001';

let seq = 0;
const newNonce = () => Math.random().toString(16).slice(2, 8) + (seq++).toString(16);

interface World {
  parent: ParentLink;
  child: ChildLink | null;
  childWin: WindowLike;
  parentWin: WindowLike;
  lastReady: WindowMessage | null;
  expire: (() => void) | null;
  signalId: number;
}

export default function PopupHandshakeDemo() {
  const { lines, add, clear } = useLog(40);
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const world = useRef<World | null>(null);

  function makeWorld(): World {
    const w = {} as World;
    w.parent = new ParentLink({
      origin: ORIGIN,
      newNonce,
      setTimeout: (fn) => {
        w.expire = fn;
        return 1;
      },
      clearTimeout: () => {
        w.expire = null;
      },
    });
    w.child = null;
    w.lastReady = null;
    w.expire = null;
    w.signalId = 0;
    // Cửa sổ con nhận tin do tab chính gửi.
    w.childWin = {
      postMessage: (data) => {
        if (!w.child) return;
        const r = w.child.onWindowMessage({ origin: ORIGIN, data, source: w.parentWin });
        const what = data.type === 'START_CALL' ? `bắt đầu gọi, offer: ${data.offer ? 'có' : 'không'}` : `tín hiệu #${data.message?.id}`;
        add(`cửa sổ gọi nhận ${what}: ${r === 'ignored' ? 'bỏ qua' : 'nhận'}`, r === 'ignored' ? 'warn' : 'ok');
      },
    };
    // Tab chính nhận tin do cửa sổ con gửi.
    w.parentWin = {
      postMessage: (data) => {
        if (data.type === 'READY') w.lastReady = data;
        const r = w.parent.onWindowMessage({ origin: ORIGIN, data, source: w.childWin });
        add(`tab chính nhận ${data.type}: ${r === 'ready' ? 'bắt tay xong, đổi nonce' : 'bỏ qua'}`, r === 'ready' ? 'ok' : 'warn');
      },
    };
    w.parent.setHandler(() => {});
    return w;
  }
  if (!world.current) world.current = makeWorld();
  const w = world.current;

  function signal(kind: 'offer' | 'ice') {
    const id = ++w.signalId;
    const msg: Signal = { id, from: Number(PEER), msg_type: kind === 'offer' ? 'offer' : 'ice_candidate' };
    w.parent.onSignal(msg);
    add(`tín hiệu #${id} (${kind}) tới tab chính${w.parent.child ? ', chuyển ngay sang cửa sổ gọi' : ', xếp hàng chờ'}`);
    rerender();
  }

  function openPopup() {
    const nonce = w.parent.nonceForChild();
    w.child = new ChildLink({ origin: ORIGIN, newNonce });
    add(`mở cửa sổ gọi với nonce ${nonce} trên URL`, 'muted');
    w.child.connect(w.parentWin, nonce, PEER);
    rerender();
  }

  function replayReady() {
    if (!w.lastReady) return add('chưa có tin READY nào để phát lại', 'muted');
    add('phát lại đúng tin READY cũ (nonce đã dùng)', 'muted');
    w.parentWin.postMessage(w.lastReady, ORIGIN);
  }

  function evil() {
    if (!w.child) return add('chưa mở cửa sổ gọi', 'muted');
    const ev: IncomingEvent = {
      origin: EVIL,
      data: { type: 'MESSAGE', nonce: w.child.own, message: { id: 'x', from: '666' } },
      source: null,
    };
    const r = w.child.onWindowMessage(ev);
    add(`trang lạ (${EVIL}) gửi tin, kể cả đoán đúng nonce: ${r === 'ignored' ? 'bỏ qua' : 'nhận'}`, r === 'ignored' ? 'ok' : 'err');
  }

  function wrongNonce() {
    if (!w.child) return add('chưa mở cửa sổ gọi', 'muted');
    const r = w.child.onWindowMessage({ origin: ORIGIN, data: { type: 'MESSAGE', nonce: 'doan-bua', message: { id: 'y', from: PEER } } });
    add(`tin cùng origin nhưng sai nonce: ${r === 'ignored' ? 'bỏ qua' : 'nhận'}`, r === 'ignored' ? 'ok' : 'err');
  }

  function expire() {
    if (!w.expire) return add('không có cửa sổ gọi nào đang được giữ', 'muted');
    w.expire();
    w.expire = null;
    add('hết 45 giây: tab chính quên cửa sổ gọi, tín hiệu mới lại vào hàng chờ', 'warn');
    rerender();
  }

  function reset() {
    world.current = makeWorld();
    clear();
    rerender();
  }

  return (
    <div className='page'>
      <p className='hint'>Tab chính nhận tín hiệu cuộc gọi qua kênh realtime, mở cửa sổ gọi và bắt tay bằng hai nonce. Tin chỉ được nhận khi đúng origin và đúng nonce của bên nhận.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => signal('offer')}>Tín hiệu offer tới</button>
        <button className='btn' onClick={() => signal('ice')}>Tín hiệu ICE tới</button>
        <button className='btn primary' onClick={openPopup}>Mở cửa sổ gọi</button>
        <button className='btn' onClick={replayReady}>Phát lại READY cũ</button>
        <button className='btn' onClick={evil}>Trang lạ gửi tin</button>
        <button className='btn' onClick={wrongNonce}>Gửi sai nonce</button>
        <button className='btn' onClick={expire}>Đợi 45 giây</button>
        <button className='btn' onClick={reset}>Làm lại</button>
      </div>
      <div className='stats'>
        <Stat label='Hàng chờ' value={w.parent.queue.size(PEER)} />
        <Stat label='Cửa sổ gọi' value={w.parent.child ? 'đang giữ' : 'không'} />
        <Stat label='Tin cửa sổ đã nhận' value={w.child?.received.length ?? 0} />
        <Stat label='Nonce tab chính' value={w.parent.own ?? '-'} />
      </div>
      <button className='btn' onClick={clear}>Xoá nhật ký</button>
      <Log lines={lines} />
    </div>
  );
}
