import { useMemo, useState } from 'react';
import { UriRegistry, chatHostFilter, domainFilter, httpsFilter, ownHostRegex, wwwToWebFilter, type RewriteConfig } from '../lib/uriFilters';
import { Stat } from './shared';

const SAMPLE = [
  'http://www.example.com/profile.php?id=4',
  'https://example.com/messages/t/lan',
  'https://3-channel-proxy-06-ash2.example.com/pull?seq=12',
  'https://0-edge-chat.example.com/chat',
  'https://scontent.xx.excdn.net/v/t1/photo.jpg',
  'https://m.example.com/home',
  'https://notexample.com/phishing',
  'https://developer.mozilla.org/',
].join('\n');

type Mode = 'canonical' | 'onion' | 'basics';

const ONION: RewriteConfig = { canonical: 'example.com', current: 'examplecorewwwi.onion', cdn: { from: 'excdn.net', to: 'excdn2dssr3jqnq.onion' } };

export default function UriFiltersDemo() {
  const [text, setText] = useState(SAMPLE);
  const [mode, setMode] = useState<Mode>('onion');
  const [on, setOn] = useState({ chat: true, https: true, domain: true });
  const [sub, setSub] = useState(true);

  const { reg, isOwn } = useMemo(() => {
    const r = new UriRegistry();
    const cfg: RewriteConfig = mode === 'onion' ? { ...ONION, allowSubdomains: sub } : { canonical: 'example.com', current: 'example.com', allowSubdomains: sub };
    if (mode === 'basics') r.register(wwwToWebFilter('example.com'));
    else {
      if (on.chat) r.register(chatHostFilter(cfg));
      if (on.https) r.register(httpsFilter(cfg));
      if (on.domain) r.register(domainFilter(cfg));
    }
    const own = ownHostRegex(cfg);
    return { reg: r, isOwn: (u: string) => own.test(new URL(u).hostname) };
  }, [mode, on, sub]);

  const rows = text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((src) => {
      try {
        const out = reg.toString(src);
        return { src, out, own: isOwn(out), changed: out !== new URL(src).href };
      } catch {
        return { src, out: 'không phải URL', own: false, changed: false };
      }
    });

  return (
    <div className='page'>
      <p className='hint'>
        Code của trang dựng link với tên miền gốc <code>example.com</code>. Bộ lọc chạy lúc link được đổi thành chuỗi, nên cùng một code cho ra link đúng với tên miền đang chạy. Tắt từng bộ lọc để
        xem thứ tự của chúng quan trọng ra sao.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='radio' checked={mode === 'canonical'} onChange={() => setMode('canonical')} /> Chạy ở example.com
        </label>
        <label className='switch'>
          <input type='radio' checked={mode === 'onion'} onChange={() => setMode('onion')} /> Chạy ở bản .onion
        </label>
        <label className='switch'>
          <input type='radio' checked={mode === 'basics'} onChange={() => setMode('basics')} /> Bản Free Basics (www → web)
        </label>
      </div>
      {mode !== 'basics' && (
        <div className='toolbar'>
          {(['chat', 'https', 'domain'] as const).map((k, i) => (
            <label key={k} className='switch'>
              <input type='checkbox' checked={on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} /> {i + 1}. {k === 'chat' ? 'gom host chat' : k === 'https' ? 'ép https' : 'đổi tên miền và CDN'}
            </label>
          ))}
          <label className='switch'>
            <input type='checkbox' checked={sub} onChange={(e) => setSub(e.target.checked)} /> "Của mình" gồm cả tên miền con
          </label>
        </div>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
      <div className='stats'>
        <Stat label='Bộ lọc đang bật' value={reg.size} />
        <Stat label='Link bị đổi' value={rows.filter((r) => r.changed).length} />
        <Stat label='Link "của mình"' value={rows.filter((r) => r.own).length} />
      </div>
      <div className='log'>
        {rows.map((r, i) => (
          <div key={i} className={r.changed ? 'ok' : 'muted'}>
            {r.src} → {r.out} {r.own ? '· của mình' : ''}
          </div>
        ))}
      </div>
    </div>
  );
}
