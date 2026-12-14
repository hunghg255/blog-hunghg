import { useState } from 'react';
import { createEmitter } from '../lib/emitterReentry';
import { Log, Stat, useLog } from './shared';

type Tone = 'ok' | 'warn' | 'err' | 'muted';

export default function EmitterReentryDemo() {
  const [legacy, setLegacy] = useState(false);
  const [slots, setSlots] = useState<number | string>('–');
  const [calls, setCalls] = useState<number | string>('–');
  const { lines, add, clear } = useLog(40);
  const mode = legacy ? 'gốc' : 'mới';

  const make = (errors: string[]) =>
    createEmitter({ legacy, onError: (e) => errors.push(e instanceof Error ? e.message : String(e)) });

  const finish = (title: string, text: string, tone: Tone, errors: string[] = []) => {
    add(`[${mode}] ${title}: ${text}`, tone);
    for (const e of errors) add(`  lỗi: ${e}`, 'err');
  };

  const removeAllWhileEmitting = () => {
    const errors: string[] = [];
    const chat = make(errors);
    const got: string[] = [];
    chat.addListener('message', () => {
      got.push('Thanh tiêu đề');
      chat.removeAllListeners('message'); // đóng cửa sổ chat
    });
    chat.addListener('message', () => got.push('Âm báo'));
    chat.addListener('message', () => got.push('Chấm đỏ'));
    const n = chat.emit('message');
    setCalls(n);
    finish('Đóng chat ngay khi có tin', `chạy ${got.join(', ')}`, n === 1 ? 'ok' : 'warn', errors);
  };

  const nestedThenRemove = () => {
    const errors: string[] = [];
    const bus = make(errors);
    bus.addListener('typing', () => {});
    bus.addListener('message', () => {
      bus.emit('typing'); // phát lồng một sự kiện khác
      bus.removeCurrentListener(); // chỉ muốn nghe một lần
    });
    bus.emit('message');
    const left = bus.listeners('message').length;
    setCalls(left);
    finish('Phát lồng rồi tự gỡ', left === 0 ? 'đã tự gỡ' : 'vẫn còn listener', left === 0 ? 'ok' : 'warn', errors);
  };

  const staleRemove = () => {
    const bus = make([]);
    const oldSub = bus.addListener('presence', () => {});
    bus.removeAllListeners('presence'); // chuyển trang
    bus.addListener('presence', () => {}); // trang mới đăng ký
    oldSub.remove(); // dọn dẹp muộn của trang cũ
    const left = bus.listeners('presence').length;
    setCalls(left);
    finish('Đăng ký cũ gỡ muộn', left === 1 ? 'listener của trang mới còn nguyên' : 'gỡ nhầm listener của trang mới', left === 1 ? 'ok' : 'warn');
  };

  const churn = () => {
    const bus = make([]);
    for (let i = 0; i < 1000; i++) bus.addListener('scroll', () => {}).remove();
    bus.addListener('scroll', () => {});
    const n = bus.slotCount('scroll');
    setSlots(n);
    finish('Thêm rồi gỡ 1000 lần', `mảng giữ ${n} ô cho 1 listener`, n === 1 ? 'ok' : 'warn');
  };

  return (
    <div className='page'>
      <p className='hint'>
        Một bộ phát sự kiện nhỏ cho khung chat. Mỗi nút chạy một tình huống trên bộ phát mới. Bật lỗi gốc để so với cách
        cũ.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={removeAllWhileEmitting}>
          Đóng chat ngay khi có tin
        </button>
        <button className='btn' onClick={nestedThenRemove}>
          Phát lồng rồi tự gỡ
        </button>
        <button className='btn' onClick={staleRemove}>
          Đăng ký cũ gỡ muộn
        </button>
        <button className='btn' onClick={churn}>
          Thêm rồi gỡ 1000 lần
        </button>
      </div>
      <div className='toolbar'>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng bản gốc' : 'Bật lỗi gốc'}
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Kết quả lần chạy cuối' value={calls} />
        <Stat label='Ô trong mảng listener' value={slots} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
