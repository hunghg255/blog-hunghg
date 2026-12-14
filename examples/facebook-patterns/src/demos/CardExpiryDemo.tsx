import { useState } from 'react';
import { formatExpiry, isExpiryValid, isTaxId } from '../lib/cardExpiry';
import { Log, Stat, useLog } from './shared';

// Giả sử hôm nay là 14/12/2026.
const TODAY = new Date(2026, 11, 14);

const TYPING: { label: string; keys: string[] }[] = [
  { label: 'Gõ 4', keys: ['4'] },
  { label: 'Gõ 1 rồi 3', keys: ['1', '3'] },
  { label: 'Gõ 0 rồi 0', keys: ['0', '0'] },
  { label: 'Dán 04/2027', keys: ['04/2027'] },
  { label: 'Dán 4/27', keys: ['4/27'] },
];

const TAX_IDS = ['GODE561231GR8', 'ABC 900101 XYZ', 'ABC|900101\\XYZ', 'ABC901301XYZ'];

export default function CardExpiryDemo() {
  const [legacy, setLegacy] = useState(false);
  const [value, setValue] = useState('');
  const { lines, add, clear } = useLog(30);

  const apply = (raw: string, deleting: boolean) => formatExpiry(raw, { legacy, deleting });

  const type = (keys: string[], label: string) => {
    let v = '';
    for (const k of keys) v = apply(v + k, false);
    setValue(v);
    add(`${label}: "${v}"`, 'muted');
  };

  const backspace = () => {
    // Xoá một ký tự cuối, giống phím Backspace với con trỏ ở cuối ô.
    const before = value;
    const after = apply(before.slice(0, -1), true);
    setValue(after);
    const stuck = after === before;
    add(`Backspace: "${before}" → "${after}"${stuck ? ' (không xoá được)' : ''}`, stuck ? 'warn' : 'ok');
  };

  const valid = (s: string) => (s ? (isExpiryValid(s, TODAY, { legacy }) ? 'còn hạn' : 'không nhận') : '–');

  return (
    <div className='page'>
      <p className='hint'>
        Ô hạn dùng thẻ MM/YY, định dạng lại sau mỗi lần gõ. Hôm nay giả sử là 14/12/2026. Gõ vào ô, bấm các mẫu, hoặc
        bấm Backspace khi ô đang là "04/".
      </p>
      <div className='toolbar'>
        <input
          className='btn'
          aria-label='Hạn dùng'
          placeholder='MM/YY'
          value={value}
          onChange={(e) => {
            const inputType = (e.nativeEvent as InputEvent).inputType ?? '';
            setValue(apply(e.target.value, inputType.startsWith('delete')));
          }}
        />
        <button className='btn' onClick={backspace}>
          Backspace
        </button>
        <button className='btn' onClick={() => type(['4'], 'Gõ 4')}>
          Đặt về 04/
        </button>
      </div>
      <div className='toolbar'>
        {TYPING.map((t) => (
          <button key={t.label} className='btn' onClick={() => type(t.keys, t.label)}>
            {t.label}
          </button>
        ))}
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
        <Stat label='Trong ô' value={value || '–'} />
        <Stat label='Kiểm hạn dùng' value={valid(value)} />
        <Stat label='12/26 · 04/2027 · 12/99' value={['12/26', '04/2027', '12/99'].map(valid).join(' · ')} />
      </div>
      <div className='log'>
        {TAX_IDS.map((t) => (
          <div key={t} className={isTaxId(t, { legacy: true }) !== isTaxId(t) ? 'warn' : undefined}>
            Mã số thuế {t}: {isTaxId(t, { legacy }) ? 'nhận' : 'không nhận'}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
