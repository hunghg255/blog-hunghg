import { useMemo, useState } from 'react';
import { findHashtags, hashtagBeforeCaret, legacyFindHashtags, normalizeTag } from '../lib/hashtags';
import './HashtagDemo.css';

const PRESETS: { label: string; text: string }[] = [
  { label: 'Tiếng Việt', text: 'Cuối tuần đi #ĐàLạt với #team_FE, nhớ tag #đàlạt nhé. #2024 thì không phải tag, #2024vn thì phải.' },
  { label: 'Không phải tag', text: 'a#b, mã HTML &#39;, đường dẫn /trang/#muc và C# đều không được bắt.' },
  { label: 'Chữ Hán ngoài BMP', text: '#𠀀字 đứng đầu và #字𠀀 đứng cuối. Ký tự U+F8FF: #\uF8FF' },
  { label: 'Đa ngôn ngữ', text: '＃全角 #한국어 #русский #كتاب #हिन्दी' },
];

export default function HashtagDemo() {
  const [text, setText] = useState(PRESETS[0].text);
  const [caret, setCaret] = useState(PRESETS[0].text.length);
  const matches = useMemo(() => findHashtags(text), [text]);
  const legacy = useMemo(() => legacyFindHashtags(text), [text]);
  const typing = hashtagBeforeCaret(text.slice(0, caret));

  const parts: { s: string; tag: boolean }[] = [];
  let cur = 0;
  for (const m of matches) {
    if (m.start > cur) parts.push({ s: text.slice(cur, m.start), tag: false });
    parts.push({ s: m.text, tag: true });
    cur = m.end;
  }
  if (cur < text.length) parts.push({ s: text.slice(cur), tag: false });

  const groups = new Map<string, string[]>();
  for (const m of matches) {
    const k = normalizeTag(m.tag);
    groups.set(k, [...(groups.get(k) ?? []), m.text]);
  }

  return (
    <div className='page ht-demo'>
      <h1>Hashtag nhiều ngôn ngữ</h1>
      <div className='toolbar'>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            className='btn'
            onClick={() => {
              setText(p.text);
              setCaret(p.text.length);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <textarea
        className='ht-input'
        value={text}
        rows={3}
        aria-label='Văn bản'
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
      />
      <p className='ht-preview card'>
        {parts.map((p, i) =>
          p.tag ? (
            <mark key={i} className='ht-tag'>
              {p.s}
            </mark>
          ) : (
            <span key={i}>{p.s}</span>
          ),
        )}
      </p>
      <p className='hint'>
        Gợi ý theo con trỏ: {typing ? <b>đang gõ tag "{typing}"</b> : 'không có tag dở ngay trước con trỏ'}
      </p>
      <div className='ht-grid'>
        <section className='card ht-box'>
          <h2>Bản viết lại (\p&#123;L&#125; với cờ u)</h2>
          <table className='ht-table'>
            <thead>
              <tr>
                <th>Tag</th>
                <th>UTF-16</th>
                <th>Code point</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m.start}>
                  <td>{m.text}</td>
                  <td>
                    {m.start}–{m.end}
                  </td>
                  <td>
                    {m.cpStart}–{m.cpEnd}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className='hint'>
            Gộp theo NFC + chữ thường:{' '}
            {[...groups.entries()].map(([k, v]) => (
              <span key={k} className='ht-group'>
                {k} ×{v.length}
              </span>
            ))}
          </p>
        </section>
        <section className='card ht-box'>
          <h2>Dải ký tự của bản gốc</h2>
          <p className='hint'>Chỉ tái hiện phần Latin, Hangul và chữ Hán, gồm cả lỗi fromCharCode.</p>
          <div className='ht-legacy'>
            {legacy.length === 0 ? <span className='muted'>không bắt được tag nào</span> : legacy.map((t, i) => <span key={i} className='ht-group'>{t}</span>)}
          </div>
        </section>
      </div>
    </div>
  );
}
