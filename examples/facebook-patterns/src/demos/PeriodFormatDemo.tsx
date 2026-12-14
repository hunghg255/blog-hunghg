import { useMemo, useState } from 'react';
import { DEFAULT_FORMAT, EN_WORDS, VI_WORDS, formatPHP, pickFormat, toDate, type PeriodFormats, type PeriodName } from '../lib/periodFormat';

const FIELDS: PeriodName[] = ['today', 'yesterday', 'thisWeek', 'thisYear', 'older', 'future'];
const SAMPLES: Array<[string, number]> = [
  ['5 phút trước', -5 * 60],
  ['3 giờ trước', -3 * 3600],
  ['20 giờ trước', -20 * 3600],
  ['2 ngày trước', -2 * 86400],
  ['5 ngày trước', -5 * 86400],
  ['40 ngày trước', -40 * 86400],
  ['14 tháng trước', -425 * 86400],
  ['3 ngày nữa', 3 * 86400],
];

export default function PeriodFormatDemo() {
  const [lang, setLang] = useState<'vi' | 'en'>('vi');
  const [weekStart, setWeekStart] = useState(1);
  const [formats, setFormats] = useState<Record<PeriodName, string>>({
    today: 'H:i',
    withinDay: '',
    yesterday: '\\H\\ô\\m \\q\\u\\a H:i',
    thisWeek: 'l H:i',
    withinWeek: '',
    thisMonth: '',
    withinMonth: '',
    thisYear: 'j F',
    withinYear: '',
    older: 'j F, Y',
    future: 'l j/n H:i',
    allOtherTimes: '',
  });
  const [msInput, setMsInput] = useState(true);
  const now = useMemo(() => new Date(), []);
  const words = lang === 'vi' ? VI_WORDS : EN_WORDS;
  const table: PeriodFormats = Object.fromEntries(Object.entries(formats).filter(([, v]) => v));

  const msDemo = msInput ? Date.now() : Math.floor(Date.now() / 1000);
  const msRes = toDate(msDemo);

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi khoảng thời gian có một định dạng riêng, viết bằng ký hiệu kiểu PHP (<code>j</code> ngày, <code>F</code> tên tháng, <code>l</code> thứ,{' '}
        <code>H:i</code> giờ phút, <code>\</code> thoát ký tự). Khoảng đầu tiên vừa có định dạng vừa chứa ngày sẽ thắng; bỏ trống ô để tắt khoảng đó.
      </p>
      <div className='toolbar'>
        <label>
          Ngôn ngữ{' '}
          <select value={lang} onChange={(e) => setLang(e.target.value as 'vi' | 'en')}>
            <option value='vi'>Tiếng Việt</option>
            <option value='en'>English</option>
          </select>
        </label>
        <label>
          Tuần bắt đầu{' '}
          <select value={weekStart} onChange={(e) => setWeekStart(+e.target.value)}>
            <option value={1}>Thứ hai</option>
            <option value={0}>Chủ nhật</option>
          </select>
        </label>
      </div>
      <div className='grid'>
        {FIELDS.map((f) => (
          <label key={f} className='card' style={{ display: 'grid', gap: 4 }}>
            <span className='muted'>{f}</span>
            <input value={formats[f]} onChange={(e) => setFormats((x) => ({ ...x, [f]: e.target.value }))} />
          </label>
        ))}
      </div>
      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse', marginTop: 10 }}>
        <thead>
          <tr>
            {['mốc', 'khoảng khớp', 'định dạng', 'kết quả'].map((h) => (
              <th key={h} style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', padding: 4 }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SAMPLES.map(([label, off]) => {
            const d = new Date(now.getTime() + off * 1000);
            const { format, period } = pickFormat(d, table, now, weekStart);
            return (
              <tr key={label}>
                <td style={{ padding: 4 }}>{label}</td>
                <td style={{ padding: 4 }}>{period ?? <span className='muted'>mặc định</span>}</td>
                <td style={{ padding: 4, fontFamily: 'ui-monospace, monospace' }}>{format === DEFAULT_FORMAT && !period ? DEFAULT_FORMAT : format}</td>
                <td style={{ padding: 4 }}>
                  <b>{formatPHP(d, format, words)}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className='toolbar' style={{ marginTop: 10 }}>
        <label className='switch'>
          <input type='checkbox' checked={msInput} onChange={(e) => setMsInput(e.target.checked)} />
          Truyền nhầm mili giây vào chỗ cần giây
        </label>
        <code>{msDemo}</code>
        <span className={`badge ${msRes.warning ? 'warn' : 'ok'}`}>{msRes.warning ? 'cảnh báo: trông như mili giây' : 'hợp lệ'}</span>
        <span className='muted'>năm {msRes.date.getFullYear()}</span>
      </div>
    </div>
  );
}
