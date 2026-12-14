import { useState, type DragEvent } from 'react';
import {
  collectDroppedFiles,
  dragKind,
  fakeItem,
  legacyDragKind,
  legacyGetRecursiveFiles,
  takeEntries,
  type DragKind,
  type DropResult,
  type FakeNode,
  type FileLike,
  type ItemLike,
} from '../lib/folderDrop';
import { Log, Stat, useLog } from './shared';

const photos = (n: number, prefix = 'IMG_') =>
  Array.from({ length: n }, (_, i) => ({ name: `${prefix}${String(i + 1).padStart(3, '0')}.jpg`, type: 'image/jpeg', size: 2_000_000 }));

const SCENARIOS: Array<{ label: string; tree: FakeNode; filesOnly?: boolean }> = [
  {
    label: 'Thư mục 135 tệp (130 ảnh trong một thư mục con)',
    tree: {
      name: 'Kỳ nghỉ',
      children: [
        { name: '.DS_Store' },
        { name: 'Ngày 1', children: photos(130) },
        { name: 'Ngày 2', children: [...photos(3), { name: 'video.mov', type: 'video/quicktime' }] },
        { name: 'ghi chú.txt', type: 'text/plain' },
      ],
    },
  },
  {
    label: 'Có một tệp bị xoá giữa chừng',
    tree: { name: 'Album', children: [...photos(4), { name: 'IMG_005.jpg', type: 'image/jpeg', broken: true }] },
  },
  {
    label: 'Thư mục báo lỗi ở lô thứ hai',
    tree: { name: 'Ổ mạng', failAfterFirstBatch: true, children: photos(150, 'scan_') },
  },
  {
    label: 'Trình duyệt chỉ có files, không có items',
    tree: { name: 'IMG_001.jpg', type: 'image/jpeg' },
    filesOnly: true,
  },
];

const KIND_LABEL: Record<DragKind, string> = {
  link: 'liên kết',
  photo: 'một ảnh',
  photos: 'nhiều ảnh',
  files: 'tệp (không chỉ ảnh)',
  text: 'chữ',
  unknown: 'không rõ',
};

const HANG_MS = 1500;

export default function FolderDropDemo() {
  const { lines, add, clear } = useLog();
  const [scenario, setScenario] = useState(0);
  const [skipJunk, setSkipJunk] = useState(true);
  const [result, setResult] = useState<DropResult | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  function report(r: DropResult, who: string) {
    setResult(r);
    add(`${who}: ${r.files.length} tệp, ${r.directories} thư mục, bỏ qua ${r.skipped.length}`, r.problems.length ? 'warn' : 'ok');
    for (const f of r.files.slice(0, 3)) add(`  ${f.path}`, 'muted');
    for (const p of r.problems) add(`  lỗi ở ${p.path}: ${p.reason}`, 'warn');
  }

  async function dropNew() {
    const s = SCENARIOS[scenario];
    const items: ItemLike[] = [fakeItem(s.tree)];
    if (s.filesOnly) {
      const file = items[0].getAsFile()!;
      report(await collectDroppedFiles([{ entry: null, file }], { skipJunk }), 'Bản mới');
      return;
    }
    report(await collectDroppedFiles(takeEntries(items), { skipJunk }), 'Bản mới');
  }

  async function dropLegacy() {
    const s = SCENARIOS[scenario];
    setResult(null);
    let promise: Promise<FileLike[]> | undefined;
    try {
      promise = s.filesOnly
        ? legacyGetRecursiveFiles({ files: [fakeItem(s.tree).getAsFile()!] })
        : legacyGetRecursiveFiles({ items: [fakeItem(s.tree)] }, () => add('Bản gốc: gặp một thư mục', 'muted'));
    } catch (e) {
      add(`Bản gốc ném lỗi: ${(e as Error).constructor.name}: ${(e as Error).message}`, 'err');
      return;
    }
    const timeout = new Promise<'hang'>((r) => setTimeout(() => r('hang'), HANG_MS));
    const out = await Promise.race([promise!, timeout]);
    if (out === 'hang') {
      add(`Bản gốc: sau ${HANG_MS / 1000} giây vẫn chưa xong, Promise treo và không có lỗi nào`, 'err');
      return;
    }
    const files = out as FileLike[];
    const junk = files.filter((f) => f.name.startsWith('.')).length;
    add(`Bản gốc: ${files.length} tệp, không có đường dẫn, ${junk} tệp rác lẫn vào`, 'warn');
    add(`  ví dụ: ${files.slice(0, 3).map((f) => f.name).join(', ')}`, 'muted');
    const dup = files.filter((f) => f.name === files[0]?.name).length;
    if (dup > 1) add(`  "${files[0].name}" xuất hiện ${dup} lần, không biết tệp nào ở thư mục nào`, 'warn');
  }

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    const dt = e.dataTransfer;
    const items = Array.from(dt.items);
    const visible = items.map((i) => i.getAsFile()).filter((f): f is File => !!f);
    const legacy = legacyDragKind(Array.from(dt.types), visible, items.length);
    const fresh = dragKind(items, Array.from(dt.types));
    setHover(`Đang kéo vào. Bản gốc đoán: ${KIND_LABEL[legacy]} · bản mới: ${KIND_LABEL[fresh]}`);
  }

  async function onDrop(e: DragEvent) {
    e.preventDefault();
    setHover(null);
    const roots = takeEntries(e.dataTransfer.items as unknown as ArrayLike<ItemLike>); // phải lấy ngay, trước mọi await
    report(await collectDroppedFiles(roots, { skipJunk }), 'Thả thật');
  }

  return (
    <div className='page'>
      <p className='hint'>
        Chọn một cây thư mục giả rồi "thả" bằng hai cách. Hoặc kéo một thư mục thật trên máy vào khung nét đứt (tệp không rời khỏi trình
        duyệt).
      </p>
      <div className='toolbar'>
        {SCENARIOS.map((s, i) => (
          <button key={s.label} className={'btn' + (i === scenario ? ' active' : '')} onClick={() => setScenario(i)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={dropLegacy}>
          Thả (bản gốc)
        </button>
        <button className='btn' onClick={dropNew}>
          Thả (bản mới)
        </button>
        <label>
          <input type='checkbox' checked={skipJunk} onChange={(e) => setSkipJunk(e.target.checked)} /> Bỏ tệp rác
        </label>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div
        onDragEnter={onDragEnter}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => setHover(null)}
        onDrop={onDrop}
        style={{ border: '2px dashed #8888', borderRadius: 8, padding: 16, textAlign: 'center', margin: '8px 0' }}
      >
        {hover ?? 'Kéo thư mục, tệp, đoạn chữ hay liên kết vào đây'}
      </div>
      <div className='stats'>
        <Stat label='Tệp nhận được' value={result ? result.files.length : '–'} />
        <Stat label='Thư mục' value={result ? result.directories : '–'} />
        <Stat label='Lỗi báo ra' value={result ? result.problems.length : '–'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
