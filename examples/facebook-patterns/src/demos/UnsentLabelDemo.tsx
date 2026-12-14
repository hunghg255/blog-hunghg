import { useMemo, useState } from 'react';
import { unsentLabel, type LabelContext, type RemovedMessage } from '../lib/unsentLabel';
import { Stat } from './shared';

const PEOPLE = new Map([
  ['lan', { id: 'lan', shortName: 'Lan', name: 'Trần Thị Lan' }],
  ['minh', { id: 'minh', shortName: '   ', name: 'Lê Minh' }],
  ['admin', { id: 'admin', shortName: 'Hoa' }],
]);

type Case = { label: string; msg: RemovedMessage };

const CASES: Case[] = [
  { label: 'Lan tự thu hồi', msg: { threadId: 't1', author: 'lan' } },
  { label: 'Bạn tự thu hồi', msg: { threadId: 't1', author: 'me' } },
  { label: 'Minh thu hồi (tên ngắn chỉ có dấu cách)', msg: { threadId: 't1', author: 'minh', unsender: { id: 'minh', name: 'Lê Minh' } } },
  { label: 'Quản trị viên gỡ tin của Lan', msg: { threadId: 't1', author: 'lan', unsender: { id: 'admin', shortName: 'Hoa' } } },
  { label: 'Người lạ đã rời nhóm', msg: { threadId: 't1', author: 'x9', unsender: { id: 'x9', name: 'Phạm Quang' } } },
];

export default function UnsentLabelDemo() {
  const [nickname, setNickname] = useState(true);
  const [wording, setWording] = useState<'unsend' | 'remove'>('unsend');
  const [legacy, setLegacy] = useState(false);

  const ctx: LabelContext = useMemo(
    () => ({
      viewerId: 'me',
      people: PEOPLE,
      nicknames: new Map(nickname ? [['t1', { lan: 'Bé Na' }]] : []),
      wording,
    }),
    [nickname, wording],
  );

  const rows = CASES.map((c) => ({
    ...c,
    thread: unsentLabel(c.msg, ctx, { legacy, surface: 'thread' }),
    snippet: unsentLabel(c.msg, ctx, { legacy, surface: 'snippet' }),
  }));
  const mismatch = rows.filter((r) => r.thread.text !== r.snippet.text).length;

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi tin bị thu hồi hiện hai chỗ: trong khung chat và ở dòng xem trước của danh sách cuộc trò chuyện. Lan có biệt
        danh "Bé Na" trong cuộc trò chuyện này. Bật lỗi gốc để xem hai chỗ nói khác nhau.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (nickname ? ' active' : '')} onClick={() => setNickname(!nickname)}>
          {nickname ? 'Có biệt danh Bé Na' : 'Không có biệt danh'}
        </button>
        <button className={'btn' + (wording === 'unsend' ? ' active' : '')} onClick={() => setWording('unsend')}>
          Chữ "thu hồi"
        </button>
        <button className={'btn' + (wording === 'remove' ? ' active' : '')} onClick={() => setWording('remove')}>
          Chữ "gỡ"
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='log'>
        {rows.map((r) => (
          <div key={r.label}>
            <b>{r.label}</b>
            <div>khung chat: “{r.thread.text}” <span className='muted'>({r.thread.source})</span></div>
            <div className={r.thread.text === r.snippet.text ? undefined : 'warn'}>
              xem trước: “{r.snippet.text}” <span className='muted'>({r.snippet.source})</span>
            </div>
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Hai chỗ nói khác nhau' value={mismatch} />
      </div>
    </div>
  );
}
