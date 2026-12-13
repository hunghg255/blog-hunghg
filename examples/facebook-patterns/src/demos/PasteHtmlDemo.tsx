import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { convertBody, preprocessHtml, htmlToBody, type Block, type Entity, type InlineStyle, type MiniNode } from '../lib/pasteHtml';
import './PasteHtmlDemo.css';

const SAMPLES: Record<string, string> = {
  'Google Docs': `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b"><p dir="ltr"><span style="font-weight:700;">Họp nhóm</span><span style="font-weight:400;"> lúc 9 giờ, mang theo </span><span style="font-style:italic;">bản nháp</span><span style="font-weight:400;">.</span></p><p dir="ltr"><span style="font-family:'Courier New',monospace;">npm run build</span></p></b>`,
  'Trang web có mã độc': `<p>Bấm <a href="javascript:alert(document.cookie)">vào đây</a> hoặc <a href="https://example.com/doc" title="Tài liệu">đọc tài liệu</a>.</p><img src="x-khong-ton-tai.png" onerror="window.__pasteProbe=(window.__pasteProbe||0)+1"><script>window.__pasteProbe=(window.__pasteProbe||0)+100</script><p>Ảnh: <img src="https://example.com/meo.png" alt="con mèo"></p>`,
  'Danh sách lồng': `<ul><li>Việc nhà<ul><li>Rửa bát</li><li>Đổ rác</li></ul></li><li><p>Đi chợ</p></li></ul><ol><li>Một</li><li>Hai</li></ol>`,
  'Khối code và khoảng trắng': `<h2>Cài đặt</h2><pre>  npm i
  npm run dev</pre><p>Chữ    có    nhiều    dấu cách&nbsp;&nbsp;và<br>xuống dòng.</p>`,
};

const STYLE_TAG: Record<InlineStyle, string> = { BOLD: 'b', ITALIC: 'i', UNDERLINE: 'u', STRIKETHROUGH: 's', CODE: 'code', HIGHLIGHT: 'mark' };
const BLOCK_TAG: Partial<Record<Block['type'], string>> = {
  'header-one': 'h1',
  'header-two': 'h2',
  'header-three': 'h3',
  'header-four': 'h4',
  'header-five': 'h5',
  'header-six': 'h6',
  blockquote: 'blockquote',
  'code-block': 'pre',
};

/** Vẽ lại một khối từ text + các dải kiểu chữ, như editor sẽ làm. */
function renderBlock(b: Block, entities: Entity[], i: number): ReactNode {
  const cuts = new Set([0, b.text.length]);
  for (const r of [...b.styles, ...b.entities]) {
    cuts.add(r.offset);
    cuts.add(r.offset + r.length);
  }
  const points = [...cuts].sort((x, y) => x - y);
  const parts: ReactNode[] = [];
  for (let k = 0; k < points.length - 1; k++) {
    const [a, z] = [points[k], points[k + 1]];
    let node: ReactNode = b.text.slice(a, z);
    for (const s of b.styles) if (s.offset <= a && z <= s.offset + s.length) node = wrap(STYLE_TAG[s.style], node);
    const ent = b.entities.find((e) => e.offset <= a && z <= e.offset + e.length);
    if (ent) {
      const e = entities[ent.key];
      node =
        e.type === 'LINK' ? (
          <a href={e.url} target='_blank' rel='noopener noreferrer' title={e.url}>
            {node}
          </a>
        ) : (
          <span className='ph-img' title={`${e.src}${e.alt ? ` (${e.alt})` : ''}`}>
            {node}
          </span>
        );
    }
    parts.push(<span key={k}>{node}</span>);
  }
  const Tag = (BLOCK_TAG[b.type] ?? (b.type.endsWith('list-item') ? 'li' : 'p')) as 'p';
  const cls = b.type.endsWith('list-item') ? `ph-li ${b.type === 'ordered-list-item' ? 'ol' : 'ul'} d${b.depth}` : undefined;
  return (
    <Tag key={i} className={cls}>
      {parts}
    </Tag>
  );
}

function wrap(tag: string, child: ReactNode): ReactNode {
  const T = tag as 'b';
  return <T>{child}</T>;
}

export default function PasteHtmlDemo() {
  const [html, setHtml] = useState(SAMPLES['Google Docs']);
  const [collapse, setCollapse] = useState(true);
  const [probe, setProbe] = useState(0);

  const result = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const body = htmlToBody(html);
    return body ? convertBody(body as unknown as MiniNode, { collapseSpaces: collapse }) : null;
  }, [html, collapse]);

  const w = typeof window !== 'undefined' ? (window as unknown as { __pasteProbe?: number }) : null;
  useEffect(() => {
    const t = setTimeout(() => setProbe(w?.__pasteProbe ?? 0), 300);
    return () => clearTimeout(t);
  }, [html, w]);

  function onPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const h = e.clipboardData.getData('text/html');
    const t = e.clipboardData.getData('text/plain');
    setHtml(h || t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/\n/g, '<br>'));
  }

  /**
   * So sánh: parse bằng một div của document thật (ảnh tải ngay, onerror chạy).
   * Luôn dùng mẫu có sẵn, không dùng HTML người đọc tự dán vào.
   */
  function unsafeParse() {
    const div = document.createElement('div');
    div.innerHTML = preprocessHtml(SAMPLES['Trang web có mã độc']);
    setTimeout(() => setProbe(w?.__pasteProbe ?? 0), 800);
  }

  return (
    <div className='page ph-demo'>
      <h1>Dán HTML vào editor: đổi thành khối, giữ kiểu chữ, bỏ phần nguy hiểm</h1>
      <p className='hint'>Dán từ Google Docs, Word hay một trang web vào khung dưới, hoặc chọn một mẫu. HTML thô hiện ở bên trái và sửa được.</p>
      <div className='toolbar'>
        {Object.keys(SAMPLES).map((k) => (
          <button key={k} className='btn' onClick={() => setHtml(SAMPLES[k])}>
            {k}
          </button>
        ))}
        <label className='switch'>
          <input type='checkbox' checked={collapse} onChange={(e) => setCollapse(e.target.checked)} /> gộp dấu cách
        </label>
      </div>
      <div className='ph-paste' contentEditable suppressContentEditableWarning onPaste={onPaste} role='textbox' aria-label='Dán vào đây'>
        Dán vào đây (Ctrl+V)
      </div>
      <div className='ph-cols'>
        <textarea className='ph-html' value={html} onChange={(e) => setHtml(e.target.value)} spellCheck={false} aria-label='HTML thô' />
        <div className='ph-out'>{result ? result.blocks.map((b, i) => renderBlock(b, result.entities, i)) : null}</div>
      </div>
      {result && (
        <table className='ph-table'>
          <thead>
            <tr>
              <th>Loại khối</th>
              <th>Text</th>
              <th>Kiểu chữ</th>
              <th>Entity</th>
            </tr>
          </thead>
          <tbody>
            {result.blocks.map((b, i) => (
              <tr key={i}>
                <td>
                  {b.type}
                  {b.depth ? ` (sâu ${b.depth})` : ''}
                </td>
                <td>
                  <code>{JSON.stringify(b.text)}</code>
                </td>
                <td>{b.styles.map((s) => `${s.style} ${s.offset}+${s.length}`).join(', ')}</td>
                <td>{b.entities.map((e) => `${result.entities[e.key].type} ${e.offset}+${e.length}`).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className='card ph-probe'>
        <b>window.__pasteProbe = {probe}</b>
        <span>
          Mẫu "Trang web có mã độc" có một ảnh với onerror và một thẻ script, cả hai chỉ tăng biến đếm này. Parse trong document trơ thì số không đổi.
        </span>
        <button className='btn' onClick={unsafeParse}>
          Parse mẫu đó bằng div của trang
        </button>
      </div>
    </div>
  );
}
