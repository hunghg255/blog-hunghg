import { useMemo, useRef, useState } from 'react';
import { applyMention, atSignStrategy, capitalizedNameStrategy, chatStrategies, createResolver, feedStrategies, tokenMatch } from '../lib/mentionStrategies';
import { Stat } from './shared';
import './MentionStrategiesDemo.css';

type Source = 'everyone' | 'friends' | 'participants';

const FRIENDS = ['Mark Zuckerberg', 'Hưng Nguyễn', 'Đức Trần', 'Ánh Lê', 'Bảo Phạm', 'Anna Smith'];
const EVERYONE = [...FRIENDS, 'Marketing Việt Nam (trang)', 'Hội React Hà Nội (nhóm)', 'Meetup Đà Nẵng (sự kiện)', 'Markdown Lovers (nhóm)'];
const PARTICIPANTS = ['Hưng Nguyễn', 'Đức Trần', 'Anna Smith'];

const LABEL: Record<Source, string> = {
  everyone: 'mọi người, trang, nhóm, sự kiện',
  friends: 'chỉ bạn bè',
  participants: 'người trong cuộc trò chuyện',
};

const SAMPLES = ['hôm nay đi cà phê với Mark', 'cảm ơn @hưng nhé', 'cảm ơn ＠An', 'gặp Đức ở quán', 'gặp Ánh ở quán', 'mail tôi ở a@b.com', 'trend #Mark', 'hỏi Bo đi', 'chào @'];

export default function MentionStrategiesDemo() {
  const [mode, setMode] = useState<'feed' | 'chat'>('feed');
  const [unicode, setUnicode] = useState(false);
  const [text, setText] = useState('hôm nay đi cà phê với Mark');
  const [caret, setCaret] = useState(text.length);
  const ta = useRef<HTMLTextAreaElement>(null);

  const resolver = useMemo(
    () => createResolver<Source>(mode === 'feed' ? feedStrategies<Source>('everyone', 'friends', unicode) : chatStrategies<Source>('participants')),
    [mode, unicode],
  );
  const before = text.slice(0, caret);
  const res = resolver.resolve(before);
  const pool = res.source === 'everyone' ? EVERYONE : res.source === 'friends' ? FRIENDS : res.source === 'participants' ? PARTICIPANTS : [];
  const query = res.match?.matchingString.trim() ?? '';
  const suggestions = pool.filter((n) => tokenMatch(n, query)).slice(0, 6);

  function sync() {
    const el = ta.current;
    if (el) setCaret(el.selectionStart);
  }

  function pick(name: string) {
    if (!res.match) return;
    const head = applyMention(before, res.match, name);
    const next = head + text.slice(caret);
    setText(next);
    setCaret(head.length);
    requestAnimationFrame(() => {
      ta.current?.focus();
      ta.current?.setSelectionRange(head.length, head.length);
    });
  }

  return (
    <div className='page ms-demo'>
      <h1>Mention không cần @</h1>
      <p className='hint'>
        Ô soạn bài trên feed mở gợi ý khi bạn gõ @ (tìm trong mọi người, trang, nhóm), và cả khi bạn chỉ gõ một tên viết hoa đủ 3 ký tự (chỉ tìm trong bạn bè). Ô chat chỉ dùng @, và mở danh sách ngay khi vừa gõ @.
      </p>
      <div className='toolbar'>
        <button className={mode === 'feed' ? 'primary' : ''} onClick={() => setMode('feed')}>
          Ô soạn bài (feed)
        </button>
        <button className={mode === 'chat' ? 'primary' : ''} onClick={() => setMode('chat')}>
          Ô chat
        </button>
        <label>
          <input type='checkbox' checked={unicode} onChange={(e) => setUnicode(e.target.checked)} disabled={mode === 'chat'} /> Tên viết hoa kiểu Unicode (Đ, Á…), bản sửa
        </label>
      </div>
      <div className='ms-composer'>
        <textarea
          ref={ta}
          value={text}
          rows={3}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart);
          }}
          onSelect={sync}
          onKeyUp={sync}
          onClick={sync}
        />
        {res.match && (
          <div className='ms-popup'>
            <div className='ms-popup-head'>
              {res.strategy} · tìm “{query || '…'}” trong {LABEL[res.source!]}
            </div>
            {suggestions.length ? (
              suggestions.map((n) => (
                <button key={n} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(n)}>
                  {n}
                </button>
              ))
            ) : (
              <div className='ms-empty'>Không có ai khớp</div>
            )}
          </div>
        )}
      </div>
      <div className='stats'>
        <Stat label='chiến lược khớp' value={res.strategy ?? 'không'} />
        <Stat label='đoạn sẽ bị thay' value={res.match ? `“${res.match.replaceableString}”` : '—'} />
        <Stat label='mục trong bộ nhớ đệm' value={resolver.memoSize()} />
      </div>
      <p className='hint'>Bộ nhớ đệm nhớ kết quả theo toàn bộ chuỗi trước con trỏ và không bao giờ xoá: mỗi lần gõ thêm một ký tự là một mục mới.</p>
      <h2>Thử nhanh</h2>
      <table className='ms-table'>
        <thead>
          <tr>
            <th>Chữ trước con trỏ</th>
            <th>@ (feed, ≥1)</th>
            <th>Tên viết hoa, A-Z (gốc)</th>
            <th>Tên viết hoa, Unicode</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLES.map((s) => {
            const at = atSignStrategy(1).find(s);
            const ascii = capitalizedNameStrategy(3).find(s);
            const uni = capitalizedNameStrategy(3, true).find(s);
            return (
              <tr key={s} onClick={() => { setText(s); setCaret(s.length); }}>
                <td>
                  <code>{s}</code>
                </td>
                <td>{at ? `“${at.matchingString}”` : '—'}</td>
                <td className={!ascii && uni ? 'ms-miss' : undefined}>{ascii ? `“${ascii.matchingString}”` : '—'}</td>
                <td>{uni ? `“${uni.matchingString}”` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className='hint'>Ô đỏ: tên tiếng Việt bắt đầu bằng Đ, Á… không mở gợi ý ở bản gốc vì regex chỉ nhận A-Z. Bấm một dòng để đưa vào ô soạn.</p>
    </div>
  );
}
