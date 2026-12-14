import { useState } from 'react';
import { LEGACY_RULES, MAX_SCAN, STRICT_RULES, detectMarkdown, type Detection } from '../lib/markdownDetect';
import './MarkdownDetectDemo.css';

const SAMPLES = [
  'Hôm nay trời lạnh quá',
  'Nhiệt độ sáng nay:\n-5 độ ở Sa Pa',
  'Gọi mình nhé\n+84 912 345 678',
  'Danh sách:\n- trứng\n- sữa',
  'Chạy `npm i` trước nha',
  'Giá $5,$10 tuỳ size',
  '## Ghi chú\nnội dung',
  '#throwback mùa hè năm ấy',
  'Xem [tài liệu](https://example.com)',
  'Đây là **quan trọng**',
  '__init__ của python',
  '1. Mở app\n2. Đăng nhập',
];

function Verdict({ d }: { d: Detection }) {
  return d.probable ? (
    <span className='md-yes' title={d.match}>
      markdown: {d.rule}
    </span>
  ) : (
    <span className='md-no'>chữ thường</span>
  );
}

export default function MarkdownDetectDemo() {
  const [text, setText] = useState('Kế hoạch tuần này:\n- xong bài blog\n- review **PR #28**');
  const [asked, setAsked] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const legacy = detectMarkdown(text, LEGACY_RULES);
  const strict = detectMarkdown(text, STRICT_RULES);

  function post() {
    if (!asked && legacy.probable) {
      setAsked(true);
      setBanner('Có vẻ bạn đang viết markdown. Bật định dạng cho bài này?');
      return;
    }
    setBanner(`Đã đăng${legacy.probable ? ' với formatting_style = MARKDOWN' : ''}.`);
  }

  return (
    <div className='page md-demo'>
      <h1>Đoán xem có phải markdown</h1>
      <p className='hint'>Chỉ xét {MAX_SCAN} ký tự đầu, thử các regex rẻ theo thứ tự, gặp cái khớp đầu tiên thì dừng. Bản gốc hỏi người dùng đúng một lần trước khi đăng bài.</p>
      <textarea className='md-input' rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      <div className='toolbar'>
        <button className='btn primary' onClick={post}>
          Đăng
        </button>
        <span>
          Bộ luật gốc: <Verdict d={legacy} />
        </span>
        <span>
          Bộ luật chặt: <Verdict d={strict} />
        </span>
      </div>
      {banner && (
        <div className='md-banner'>
          {banner}{' '}
          <button className='btn' onClick={() => setBanner(null)}>
            Đóng
          </button>
        </div>
      )}
      <table className='md-table'>
        <thead>
          <tr>
            <th>Câu mẫu (bấm để thử)</th>
            <th>Bộ luật gốc</th>
            <th>Bộ luật chặt</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLES.map((s) => (
            <tr key={s} onClick={() => setText(s)}>
              <td>
                <code>{s.replace(/\n/g, ' ⏎ ')}</code>
              </td>
              <td>
                <Verdict d={detectMarkdown(s, LEGACY_RULES)} />
              </td>
              <td>
                <Verdict d={detectMarkdown(s, STRICT_RULES)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
