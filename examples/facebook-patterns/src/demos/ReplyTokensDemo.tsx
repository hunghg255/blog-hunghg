import { useMemo, useState } from 'react';
import { fillTokens, parseTokens, type TokenValues } from '../lib/replyTokens';
import { Stat } from './shared';

const TEMPLATES = [
  '{{ten_khach}} ơi, đơn {{ma_don}} đã gửi đi hôm nay.',
  'Chào {{ten_khach}}, phí giao là {{phi}}. Cảm ơn {{ten_khach}}!',
  'Mã {{ma_don}} của {{constructor}} chưa có {{ghi_chu}}',
];

const VALUE_SETS: Array<{ label: string; values: TokenValues }> = [
  { label: 'Giá trị bình thường', values: { ten_khach: { value: 'Chị Lan' }, ma_don: { value: 'DH-2048' }, phi: { value: '15.000đ' } } },
  { label: 'Giá có ký hiệu $', values: { ten_khach: { value: 'Anh Minh' }, ma_don: { value: 'DH-7' }, phi: { value: '$$5 (USD) $&' } } },
  { label: 'Tên khách chứa {{ma_don}}', values: { ten_khach: { value: 'Shop {{ma_don}}' }, ma_don: { value: 'DH-9' }, phi: { value: '0đ' } } },
];

export default function ReplyTokensDemo() {
  const [tpl, setTpl] = useState(0);
  const [set, setSet] = useState(0);
  const [legacy, setLegacy] = useState(false);

  const parsed = useMemo(() => parseTokens(TEMPLATES[tpl], { legacy }), [tpl, legacy]);
  const filled = useMemo(() => fillTokens(TEMPLATES[tpl], VALUE_SETS[set].values, { legacy }), [tpl, set, legacy]);

  // Vẽ text của trình soạn thảo: mỗi ô là một khối không sửa từng chữ.
  const pieces: Array<{ text: string; token: boolean }> = [];
  let pos = 0;
  for (const r of parsed.ranges) {
    if (r.offset > pos) pieces.push({ text: parsed.text.slice(pos, r.offset), token: false });
    pieces.push({ text: parsed.text.slice(r.offset, r.offset + r.length), token: true });
    pos = r.offset + r.length;
  }
  if (pos < parsed.text.length) pieces.push({ text: parsed.text.slice(pos), token: false });

  return (
    <div className='page'>
      <p className='hint'>
        Nhân viên chăm sóc khách chọn một câu trả lời mẫu. Trong ô soạn thảo, mỗi ô {'{{tên}}'} là một khối liền; lúc gửi, ô được thay bằng giá trị của khách
        đang chat.
      </p>
      <div className='toolbar'>
        {TEMPLATES.map((_, i) => (
          <button key={i} className={'btn' + (tpl === i ? ' active' : '')} onClick={() => setTpl(i)}>
            Mẫu {i + 1}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {VALUE_SETS.map((v, i) => (
          <button key={v.label} className={'btn' + (set === i ? ' active' : '')} onClick={() => setSet(i)}>
            {v.label}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='card'>
        <div className='muted'>Trong ô soạn thảo (dấu · là khoảng trắng thêm vào):</div>
        <div style={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
          {pieces.map((p, i) =>
            p.token ? (
              <span key={i} style={{ background: '#1877f233', borderRadius: 4, padding: '0 2px' }}>
                {p.text}
              </span>
            ) : (
              <span key={i}>{p.text.replace(/^ | $/g, '·')}</span>
            ),
          )}
        </div>
      </div>
      <div className='card'>
        <div className='muted'>Tin gửi đi:</div>
        <div style={{ whiteSpace: 'pre-wrap' }}>{filled.text}</div>
      </div>
      <div className='stats'>
        <Stat label='Số ô' value={parsed.ranges.length} />
        <Stat label='Ô thiếu giá trị' value={legacy ? 'không báo' : filled.missing.join(', ') || 'không'} />
      </div>
    </div>
  );
}
