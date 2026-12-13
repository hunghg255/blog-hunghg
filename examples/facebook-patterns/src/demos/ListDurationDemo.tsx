import { useState } from 'react';
import { formatClock, formatDurationWords, formatList, formatListIntl, formatListParts, legacyFormatShort, type Conjunction, type Delimiter } from '../lib/listDuration';
import './ListDurationDemo.css';

export default function ListDurationDemo() {
  const [names, setNames] = useState(['Lan', 'Minh', 'Hoa']);
  const [draft, setDraft] = useState('');
  const [conj, setConj] = useState<Conjunction>('and');
  const [delim, setDelim] = useState<Delimiter>('comma');
  const [locale, setLocale] = useState<'vi' | 'en'>('vi');
  const [secs, setSecs] = useState(125.04);

  const parts = formatListParts(
    names.map((n) => <b key={n}>{n}</b>),
    { conjunction: conj, delimiter: delim, locale },
  );

  return (
    <div className='page ld-demo'>
      <h1>Danh sách và thời lượng</h1>
      <section className='card ld-box'>
        <h2>1. "Lan, Minh và Hoa"</h2>
        <div className='ld-chips'>
          {names.map((n) => (
            <button key={n} className='ld-chip' onClick={() => setNames(names.filter((x) => x !== n))} aria-label={`Bỏ ${n}`}>
              {n} ×
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = draft.trim();
              if (v && !names.includes(v)) setNames([...names, v]);
              setDraft('');
            }}
          >
            <input className='ld-input' value={draft} onChange={(e) => setDraft(e.target.value)} placeholder='Thêm tên, Enter' aria-label='Thêm tên' />
          </form>
        </div>
        <div className='toolbar'>
          <label>
            Nối{' '}
            <select value={conj} onChange={(e) => setConj(e.target.value as Conjunction)}>
              <option value='and'>và</option>
              <option value='or'>hoặc</option>
              <option value='none'>không có</option>
            </select>
          </label>
          <label>
            Dấu{' '}
            <select value={delim} onChange={(e) => setDelim(e.target.value as Delimiter)}>
              <option value='comma'>phẩy</option>
              <option value='semicolon'>chấm phẩy</option>
            </select>
          </label>
          <label>
            Ngôn ngữ{' '}
            <select value={locale} onChange={(e) => setLocale(e.target.value as 'vi' | 'en')}>
              <option value='vi'>vi</option>
              <option value='en'>en</option>
            </select>
          </label>
        </div>
        <dl className='ld-out'>
          <dt>formatList</dt>
          <dd>{formatList(names, { conjunction: conj, delimiter: delim, locale }) || '(rỗng)'}</dd>
          <dt>Mục là phần tử React</dt>
          <dd>{parts.length ? parts : '(rỗng)'}</dd>
          <dt>Intl.ListFormat</dt>
          <dd>{conj === 'none' ? 'không có kiểu "không chữ nối" (chỉ có unit)' : formatListIntl(names, locale, conj)}</dd>
        </dl>
      </section>
      <section className='card ld-box'>
        <h2>2. Thời lượng</h2>
        <div className='toolbar'>
          <input className='ld-input' type='number' step='0.01' value={secs} onChange={(e) => setSecs(e.target.valueAsNumber)} aria-label='Số giây' />
          {[65.5, 125.04, 3600, 3725, -5].map((v) => (
            <button key={v} className='btn' onClick={() => setSecs(v)}>
              {v}
            </button>
          ))}
        </div>
        <dl className='ld-out'>
          <dt>Nhãn video (bản sửa)</dt>
          <dd className='ld-mono'>{formatClock(secs)}</dd>
          <dt>Nhãn video (công thức gốc)</dt>
          <dd className='ld-mono'>{legacyFormatShort(secs)}</dd>
          <dt>Bằng chữ</dt>
          <dd>
            {formatDurationWords(secs, 'vi')} · {formatDurationWords(secs, 'en')}
          </dd>
          <dt>Làm tròn tới phút</dt>
          <dd>{formatDurationWords(secs, 'vi', { minuteGranularity: true })}</dd>
        </dl>
      </section>
    </div>
  );
}
