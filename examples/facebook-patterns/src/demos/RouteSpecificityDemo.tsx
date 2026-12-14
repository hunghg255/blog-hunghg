import { useMemo, useState } from 'react';
import { RouteTable, compileRoute, type RouteDef } from '../lib/routeSpecificity';
import { Stat } from './shared';

const ROUTES: RouteDef[] = [
  { name: 'trang cá nhân', path: '/{vanity}', params: { vanity: 'String' } },
  { name: 'tệp theo tên', path: '/files/{name}', params: { name: 'String' } },
  { name: 'nhóm theo slug', path: '/groups/{slug}', params: { slug: 'String' } },
  { name: 'nhóm theo id', path: '/groups/{id}', params: { id: 'Int' } },
  { name: 'bảng tin nhóm', path: '/groups/feed' },
  { name: 'tệp lưu trữ', path: '/files/archive.tar.gz' },
  { name: 'danh sách nhóm', path: '/groups' },
  { name: 'trang chủ', path: '/' },
];
const PATHS = ['/groups/123', '/groups/feed', '/groups/hoi-meo', '/zuck', '/files/archive.tar.gz', '/'];

export default function RouteSpecificityDemo() {
  const [legacy, setLegacy] = useState(false);
  const [path, setPath] = useState('/groups/123');
  const table = useMemo(() => {
    const t = new RouteTable({ legacyFirstDotOnly: legacy });
    ROUTES.forEach((r) => t.add(r));
    return t;
  }, [legacy]);
  const naive = ROUTES.map(compileRoute).find((r) => r.regex.test(path));
  const hit = table.match(path);
  return (
    <div className='page'>
      <p className='hint'>Route được khai báo theo thứ tự lộn xộn. Bảng tự sắp: đoạn chữ cố định trước, tham số số trước tham số chữ, ngắn trước dài.</p>
      <div className='toolbar'>
        {PATHS.map((p) => (
          <button key={p} className={'btn' + (p === path ? ' active' : '')} onClick={() => setPath(p)}>
            {p}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <input className='card' style={{ width: '100%', fontFamily: 'monospace' }} value={path} onChange={(e) => setPath(e.target.value)} aria-label='Đường dẫn' />
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
        <ol className='card' style={{ flex: '1 1 260px', margin: 0, fontSize: 13 }}>
          {table.list().map((name) => {
            const def = ROUTES.find((r) => r.name === name)!;
            return (
              <li key={name} style={{ fontWeight: hit?.route.name === name ? 700 : 400 }}>
                {def.path} <span className='muted'>({name})</span>
              </li>
            );
          })}
        </ol>
        <ol className='card' style={{ flex: '1 1 260px', margin: 0, fontSize: 13 }}>
          {ROUTES.map((r) => (
            <li key={r.name} style={{ fontWeight: naive?.def.name === r.name ? 700 : 400 }}>
              {r.path} <span className='muted'>(thứ tự khai báo)</span>
            </li>
          ))}
        </ol>
      </div>
      <div className='stats'>
        <Stat label='Khớp theo độ cụ thể' value={hit ? hit.route.name : 'không khớp'} />
        <Stat label='Tham số' value={hit ? JSON.stringify(hit.params) : '–'} />
        <Stat label='Khớp theo thứ tự khai báo' value={naive ? naive.def.name : 'không khớp'} />
      </div>
    </div>
  );
}
