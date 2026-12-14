import { useRef, useState } from 'react';
import {
  type Attachment,
  type ComposerState,
  type Draft,
  legacyRestore,
  legacySave,
  needsUpload,
  restoreDraft,
  toDraft,
} from '../lib/composerDraft';
import { Log, Stat, useLog } from './shared';

const HOUR = 3600_000;
const file = (name: string, size: number) => ({ name, size, lastModified: 1_700_000_000_000 });

function startState(): ComposerState {
  return {
    text: 'Cuối tuần ở Đà Lạt',
    activeArea: 'MEDIA',
    attachments: [
      { id: 'a1', fileType: 'PHOTO', state: 'DONE', file: file('ho-xuan-huong.jpg', 820_000), serverId: 'srv-1' },
      { id: 'a2', fileType: 'PHOTO', state: 'UPLOADING', file: file('cho-dem.jpg', 1_400_000), progress: 0.6, uploadSession: 'up-2' },
      { id: 'a3', fileType: 'VIDEO', state: 'QUEUED', file: file('thac-datanla.mp4', 38_000_000) },
      { id: 'a4', fileType: 'GIF', state: 'UPLOADING', file: file('meo-ngu.gif', 450_000), progress: 0.3, uploadSession: 'up-4' },
      { id: 'a5', fileType: 'FILE', state: 'FAILED', file: file('lich-trinh.pdf', 90_000) },
    ],
  };
}

function setup() {
  const s = startState();
  return {
    now: 0,
    open: true,
    legacy: s,
    fresh: s,
    legacySaved: null as ComposerState | null,
    draft: null as Draft | null,
    notes: [] as string[],
  };
}

const show = (s: ComposerState) =>
  s.attachments.map((a) => `${a.file.name} [${a.fileType}, ${a.state}${a.progress !== undefined ? ` ${Math.round(a.progress * 100)}%` : ''}, id ${a.id ?? 'mất'}]`).join('; ');

export default function ComposerDraftDemo() {
  const { lines, add, clear } = useLog();
  const env = useRef(setup());
  const [, setTick] = useState(0);
  const e = env.current;

  function report(label: string) {
    add(label, 'muted');
    add(`Bản gốc: ${show(e.legacy)}`, 'warn');
    add(`Bản mới: ${show(e.fresh)}`, 'ok');
    for (const n of e.notes) add(n, 'ok');
    e.notes = [];
    setTick((t) => t + 1);
  }

  function close() {
    if (!e.open) return add('Ô soạn đang đóng sẵn', 'muted');
    e.legacySaved = legacySave(e.legacy);
    e.draft = toDraft(e.fresh, e.now);
    e.open = false;
    add('Đóng ô soạn: hai bản cùng lưu nháp vào bộ nhớ', 'muted');
    setTick((t) => t + 1);
  }

  function reopen(label: string, incoming?: Attachment[]) {
    if (e.open) close();
    e.legacy = legacyRestore(e.legacySaved, incoming);
    const r = restoreDraft(e.draft, incoming ?? [], { now: e.now, doneTtlMs: HOUR });
    e.fresh = r.state;
    if (r.duplicates.length) e.notes.push(`Bản mới bỏ tệp trùng: ${r.duplicates.join(', ')}`);
    if (r.expired.length) e.notes.push(`Bản mới đưa tệp đã tải quá 1 giờ về tải lại: ${r.expired.join(', ')}`);
    e.notes.push(`Bản mới sẽ tải lại: ${needsUpload(e.fresh).join(', ') || '(không)'}`);
    e.open = true;
    report(label);
  }

  return (
    <div className='page'>
      <p className='hint'>
        Ô soạn bài có 5 tệp ở các trạng thái khác nhau. Đóng rồi mở lại: tệp đang tải hoặc đang chờ phải tải lại từ đầu. Bản gốc dựng lại các tệp
        đó chỉ với tên, kiểu và trạng thái, nên mất id, và GIF bị đổi thành FILE. Bản mới giữ id và kiểu tệp, bỏ tệp kéo vào trùng, và tải lại tệp
        đã xong khi nháp nằm quá 1 giờ.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={close}>
          Đóng ô soạn
        </button>
        <button className='btn' onClick={() => reopen('Mở lại ô soạn')}>
          Mở lại
        </button>
        <button
          className='btn'
          onClick={() => reopen('Mở lại bằng cách kéo lại cho-dem.jpg vào', [{ id: 'a6', fileType: 'PHOTO', state: 'NEW', file: file('cho-dem.jpg', 1_400_000) }])}
        >
          Kéo lại ảnh chợ đêm vào
        </button>
        <button
          className='btn'
          onClick={() => {
            e.now += 2 * HOUR;
            reopen('Đợi 2 giờ rồi mở lại');
          }}
        >
          Đợi 2 giờ rồi mở lại
        </button>
        <button
          className='btn'
          onClick={() => {
            env.current = setup();
            clear();
            setTick((t) => t + 1);
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Ô soạn' value={e.open ? 'đang mở' : 'đã đóng, còn nháp'} />
        <Stat label='Số tệp (gốc / mới)' value={`${e.legacy.attachments.length} / ${e.fresh.attachments.length}`} />
        <Stat label='Tệp mất id (gốc / mới)' value={`${e.legacy.attachments.filter((a) => !a.id).length} / ${e.fresh.attachments.filter((a) => !a.id).length}`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
