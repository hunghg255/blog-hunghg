import { useState } from 'react';
import { defineRoute, RouteError } from '../lib/routeBuilder';

const groupPosts = defineRoute('/groups/{id}/posts/{?tab}/{?page}/', {
  id: { type: 'int', required: true },
  tab: { type: 'enum', values: ['top', 'new'] },
  page: { type: 'int' },
  q: { type: 'string' },
  debug: { type: 'exists' },
  ids: { type: 'intList' },
});

const photoJson = defineRoute('/photos/{id}.json', { id: { type: 'string', defaultValue: 'latest' }, size: { type: 'enum', values: ['s', 'm', 'l'] } });

export default function RouteBuilderDemo() {
  const [id, setId] = useState('42');
  const [tab, setTab] = useState('');
  const [page, setPage] = useState('');
  const [q, setQ] = useState('');
  const [debug, setDebug] = useState(false);
  const [ids, setIds] = useState('');
  const [photo, setPhoto] = useState('');

  let url = '';
  let error = '';
  try {
    const b = groupPosts();
    if (id !== '') b.set('id', Number(id));
    if (tab) b.set('tab', tab as 'top' | 'new');
    if (page !== '') b.set('page', Number(page));
    if (q) b.set('q', q);
    b.set('debug', debug);
    if (ids) b.set('ids', ids.split(',').map((x) => Number(x.trim())));
    url = b.toString();
  } catch (e) {
    error = e instanceof RouteError ? e.message : String(e);
  }
  const photoUrl = photoJson()
    .set('id', photo || undefined)
    .toString();

  return (
    <div className='page'>
      <p className='hint'>
        Mẫu <code>/groups/{'{id}'}/posts/{'{?tab}'}/{'{?page}'}/</code> với bảng kiểu: id là số nguyên bắt buộc, tab chỉ nhận top hoặc new. Thử bỏ trống
        tab nhưng điền page, hoặc gõ id là 1.5.
      </p>
      <div className='toolbar'>
        <label>
          id <input value={id} onChange={(e) => setId(e.target.value)} size={6} />
        </label>
        <label>
          tab{' '}
          <select value={tab} onChange={(e) => setTab(e.target.value)}>
            <option value=''>(không)</option>
            <option>top</option>
            <option>new</option>
          </select>
        </label>
        <label>
          page <input value={page} onChange={(e) => setPage(e.target.value)} size={4} />
        </label>
        <label>
          q <input value={q} onChange={(e) => setQ(e.target.value)} size={10} />
        </label>
        <label>
          ids <input value={ids} onChange={(e) => setIds(e.target.value)} size={8} placeholder='1,2,3' />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={debug} onChange={(e) => setDebug(e.target.checked)} />
          debug (kiểu exists)
        </label>
      </div>
      <div className='card'>
        {error ? (
          <span className='badge err'>{error}</span>
        ) : (
          <code style={{ wordBreak: 'break-all' }}>{url}</code>
        )}
      </div>
      <p className='hint'>
        Đoạn có chữ trước và sau: <code>/photos/{'{id}'}.json</code>, id mặc định là latest.
      </p>
      <div className='toolbar'>
        <label>
          id ảnh <input value={photo} onChange={(e) => setPhoto(e.target.value)} placeholder='latest' size={12} />
        </label>
        <code>{photoUrl}</code>
      </div>
    </div>
  );
}
