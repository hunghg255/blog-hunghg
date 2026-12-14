import { useState, type ReactElement } from 'react';
import { substituteTokens, type PhonologicalRule } from '../lib/substituteTokens';
import { Stat } from './shared';

const VALUES: Record<string, string | null | undefined | ReactElement> = {
  Lan: 'Lan',
  'Yahoo!': 'Yahoo!',
  'Cty (HN).': 'Cty (HN).',
  'phần tử <b>': <b key='b'>Minh Anh</b>,
  null: null,
  thiếu: undefined,
};
const TEMPLATES = {
  'Mẫu tiếng Việt': 'Bạn đã gửi lời mời tới {name}.',
  'Mẫu tiếng Anh': 'You got a {name}!',
};
// Luật ví dụ tự đặt: "a" thành "an" trước nguyên âm
const RULES: PhonologicalRule[] = [[/\ba(\s+)(?=[aeiouAEIOU])/g, 'an$1']];

export default function SubstituteTokensDemo() {
  const [template, setTemplate] = useState(TEMPLATES['Mẫu tiếng Việt']);
  const [pick, setPick] = useState('Yahoo!');
  const [rules, setRules] = useState(false);
  const [mode, setMode] = useState<'keep' | 'legacy'>('keep');
  const args: Record<string, string | null | ReactElement> = {};
  if (pick !== 'thiếu') args.name = VALUES[pick] as string | null | ReactElement;
  const out = substituteTokens<ReactElement>(template, args, { rules: rules ? RULES : [], missing: mode });
  const parts = Array.isArray(out) ? out : [out];
  return (
    <div className='page'>
      <p className='hint'>Chuỗi dịch có token {'{name}'}. Đổi giá trị để xem dấu câu của mẫu được giữ hay bỏ, và khi nào kết quả là một mảng.</p>
      <div className='toolbar'>
        {Object.entries(TEMPLATES).map(([k, v]) => (
          <button key={k} className={'btn' + (template === v ? ' active' : '')} onClick={() => setTemplate(v)}>
            {k}
          </button>
        ))}
        <button className={'btn' + (rules ? ' active' : '')} onClick={() => setRules(!rules)}>
          Luật a → an
        </button>
        <button className={'btn' + (mode === 'legacy' ? ' active' : '')} onClick={() => setMode(mode === 'keep' ? 'legacy' : 'keep')}>
          {mode === 'legacy' ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='toolbar'>
        {Object.keys(VALUES).map((k) => (
          <button key={k} className={'btn' + (pick === k ? ' active' : '')} onClick={() => setPick(k)}>
            {k}
          </button>
        ))}
      </div>
      <input className='card' style={{ width: '100%' }} value={template} onChange={(e) => setTemplate(e.target.value)} aria-label='Mẫu' />
      <div className='card' style={{ fontSize: 20, marginTop: 8 }}>
        {parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <span key={i}>{p}</span>))}
      </div>
      <div className='stats'>
        <Stat label='Kiểu kết quả' value={Array.isArray(out) ? 'mảng' : 'chuỗi'} />
        <Stat label='Số phần' value={parts.length} />
        <Stat label='Chuỗi thô' value={parts.map((p) => (typeof p === 'string' ? JSON.stringify(p) : '<phần tử>')).join(' + ')} />
      </div>
    </div>
  );
}
