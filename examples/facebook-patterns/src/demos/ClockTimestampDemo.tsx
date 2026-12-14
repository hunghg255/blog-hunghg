import { useState } from 'react';
import { normalizeMinutes, toSeconds, validate } from '../lib/clockTimestamp';
import { Log, Stat, useLog } from './shared';

const SAMPLES = ['1:5', '01:02:03', '1.30', '75:00', '1:2:3:4', '5::', '45'];

export default function ClockTimestampDemo() {
  const { lines, add, clear } = useLog(30);
  const [legacy, setLegacy] = useState(false);
  const [value, setValue] = useState('5:00');
  const [rejected, setRejected] = useState(0);
  const o = { legacy };

  // Như ô gốc: mỗi lần gõ chỉ nhận giá trị nếu validate(..., true), tức cho phép phần cuối đang gõ dở.
  const type = (next: string) => {
    if (validate(next, true, o)) setValue(next);
    else {
      setRejected((n) => n + 1);
      add(`chặn phím: "${next}" không hợp lệ khi đang gõ`, 'warn');
    }
  };
  const blur = (raw = value) => {
    try {
      const n = normalizeMinutes(raw, o);
      const secs = n === '' ? 0 : toSeconds(n, o);
      const shown = n === '0:00' ? '' : n;
      setValue(shown);
      add(`rời ô: "${raw}" → "${shown}" = ${secs} giây gửi lên API`, secs === 0 && raw !== '' ? 'warn' : 'ok');
    } catch (e) {
      add(`rời ô: "${raw}" → ${(e as Error).message}`, 'err');
    }
  };
  const tryPaste = (s: string) => {
    add(`dán "${s}": khi gõ ${validate(s, true, o) ? 'nhận' : 'chặn'}`, 'muted');
    blur(s);
  };
  const secs = (() => {
    try {
      return value === '' ? 0 : toSeconds(normalizeMinutes(value, o), o);
    } catch {
      return '—';
    }
  })();
  return (
    <div className='page'>
      <p className='hint'>
        Luật bản quyền video: chặn khi đoạn trùng dài hơn số phút trong ô. Ô kiểm từng phím, và khi rời ô thì chuẩn hoá: số lẻ là phút ("5" thành "5:00").
      </p>
      <div className='card'>
        <label>
          Đoạn trùng dài hơn{' '}
          <input value={value} onChange={(e) => type(e.target.value)} onBlur={() => blur()} style={{ width: 90 }} aria-label='Thời lượng trùng' /> phút
        </label>
      </div>
      <div className='toolbar'>
        {SAMPLES.map((s) => (
          <button key={s} className='btn' onClick={() => tryPaste(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button
          className={'btn' + (legacy ? ' active' : '')}
          onClick={() => {
            setLegacy((v) => !v);
            clear();
            setRejected(0);
          }}
        >
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Giá trị' value={value || '(trống)'} />
        <Stat label='Giây' value={secs} />
        <Stat label='Phím bị chặn' value={rejected} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
