import { useMemo, useState, type ClipboardEvent } from 'react';
import { decidePaste, decidePasteLikeDraft, readFilesText, type ClipboardSnapshot, type PasteDecision, type PasteEditor } from '../lib/pasteRoute';

const KEY = 'ed42';

const file = (name: string, type: string, body: string) => ({ name, type, text: async () => body });

const PRESETS: { label: string; snap: ClipboardSnapshot }[] = [
  {
    label: 'Chữ thường từ Notepad',
    snap: { types: ['text/plain'], data: { 'text/plain': 'dòng một\r\ndòng hai' }, files: [] },
  },
  {
    label: 'HTML từ một trang web',
    snap: {
      types: ['text/plain', 'text/html'],
      data: { 'text/plain': 'Tiêu đề in đậm', 'text/html': '<p><b>Tiêu đề</b> in đậm</p>' },
      files: [],
    },
  },
  {
    label: 'Sao chép từ chính trình soạn thảo này',
    snap: {
      types: ['text/plain', 'text/html'],
      data: { 'text/plain': 'khối A\nkhối B', 'text/html': `<div data-editor="${KEY}">khối A</div><div data-editor="${KEY}">khối B</div>` },
      files: [],
    },
  },
  {
    label: 'RTF + chữ thường (không có file)',
    snap: { types: ['text/plain', 'text/rtf'], data: { 'text/plain': 'chữ mới sao chép', 'text/rtf': '{\\rtf1 chữ mới sao chép}' }, files: [] },
  },
  {
    label: 'RTF + chữ thường + một file .rtf',
    snap: {
      types: ['text/plain', 'text/rtf', 'Files'],
      data: { 'text/plain': 'chữ mới sao chép', 'text/rtf': '{\\rtf1 chữ mới sao chép}' },
      files: [file('ghi-chu.rtf', 'text/rtf', '{\\rtf1 ghi chú}')],
    },
  },
  {
    label: 'Kéo hai file từ Finder',
    snap: {
      types: ['Files'],
      data: {},
      files: [file('a.txt', 'text/plain', 'trong file'), file('Ghi chú.textClipping', '', ''), file('anh.png', 'image/png', '')],
    },
  },
];

function describe(d: PasteDecision): string {
  switch (d.route) {
    case 'files-by-app':
      return 'ứng dụng tự xử lý file';
    case 'files-text':
      return `đọc chữ trong ${d.files.length} file`;
    case 'by-app':
      return 'ứng dụng tự xử lý chữ';
    case 'internal':
      return `dán clipboard nội bộ (${d.why}): ${d.blocks.join(' | ')}`;
    case 'html':
      return `chuyển HTML thành khối: ${d.html.slice(0, 50)}`;
    case 'text':
      return `dán ${d.blocks.length} dòng chữ: ${d.blocks.join(' | ')}${d.clearedInternal ? ' (xoá clipboard nội bộ)' : ''}`;
    case 'nothing':
      return 'không dán gì';
  }
}

export default function PasteRouteDemo() {
  const [snap, setSnap] = useState<ClipboardSnapshot>(PRESETS[4].snap);
  const [label, setLabel] = useState(PRESETS[4].label);
  const [hasInternal, setHasInternal] = useState(true);
  const [strip, setStrip] = useState(false);
  const [filesText, setFilesText] = useState('');

  const editor: PasteEditor = useMemo(
    () => ({ key: KEY, internal: hasInternal ? ['khối CŨ đã sao chép lúc trước'] : null, stripPastedStyles: strip }),
    [hasInternal, strip],
  );
  const draft = decidePasteLikeDraft(snap, editor);
  const fixed = decidePaste(snap, editor);
  const same = JSON.stringify(draft) === JSON.stringify(fixed);

  const pick = (i: number) => {
    setSnap(PRESETS[i].snap);
    setLabel(PRESETS[i].label);
    setFilesText('');
  };
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dt = e.clipboardData;
    const data: Record<string, string> = {};
    for (const t of Array.from(dt.types)) if (t !== 'Files') data[t] = dt.getData(t);
    const files = Array.from(dt.files).map((f) => ({ name: f.name, type: f.type, text: () => f.text() }));
    setSnap({ types: Array.from(dt.types), data, files });
    setLabel('Bạn vừa dán');
    setFilesText('');
  };
  const readFiles = async () => {
    const text = await readFilesText(snap.files);
    setFilesText(JSON.stringify(text));
  };

  return (
    <div className='page'>
      <p className='hint'>
        Chọn một kiểu clipboard có sẵn, hoặc dán thật vào ô bên dưới. Hai cột cho thấy đường đi của bản giống Draft.js và bản đã sửa. Kiểu "RTF + chữ thường + một file .rtf" là chỗ hai bản
        khác nhau: bản gốc dán lại khối cũ trong clipboard nội bộ.
      </p>
      <div className='toolbar'>
        {PRESETS.map((p, i) => (
          <button key={p.label} className={label === p.label ? 'btn primary' : 'btn'} onClick={() => pick(i)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={hasInternal} onChange={(e) => setHasInternal(e.target.checked)} /> Có clipboard nội bộ
        </label>
        <label className='switch'>
          <input type='checkbox' checked={strip} onChange={(e) => setStrip(e.target.checked)} /> stripPastedStyles
        </label>
      </div>
      <div
        className='card'
        contentEditable
        suppressContentEditableWarning
        onPaste={onPaste}
        style={{ minHeight: 48, outline: '1px dashed rgba(127,127,127,.5)' }}
      >
        Dán vào đây (Ctrl/Cmd + V)
      </div>
      <div className='card'>
        <strong>{label}</strong>
        <div className='muted'>
          types: {snap.types.join(', ') || '(trống)'} · file: {snap.files.map((f) => `${f.name} [${f.type || 'không có type'}]`).join(', ') || 'không'}
        </div>
      </div>
      <div className='split'>
        <div className='card'>
          <strong>Giống Draft.js</strong>
          <p className={same ? 'ok' : 'warn'}>{describe(draft)}</p>
        </div>
        <div className='card'>
          <strong>Bản sửa</strong>
          <p className='ok'>{describe(fixed)}</p>
        </div>
      </div>
      {snap.files.length > 0 && (
        <div className='toolbar'>
          <button className='btn' onClick={readFiles}>
            Đọc chữ trong file như Draft.js
          </button>
          {filesText && <code>{filesText}</code>}
        </div>
      )}
    </div>
  );
}
