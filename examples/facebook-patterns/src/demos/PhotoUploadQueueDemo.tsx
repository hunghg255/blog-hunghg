import { useMemo, useRef, useState } from 'react';
import { createUploadQueue, fitWithin, type UploadEvent, type UploadFile } from '../lib/photoUploadQueue';
import { Log, Stat, sleep, useLog } from './shared';
import './PhotoUploadQueueDemo.css';

type Stage = 'chờ' | 'thu nhỏ' | 'đang gửi' | 'chờ thử lại' | 'xong' | 'lỗi' | 'đã huỷ' | 'huỷ, đã xoá trên máy chủ';

interface Row {
  file: UploadFile;
  stage: Stage;
  loaded: number;
  total: number;
  note: string;
}

let fileSeq = 0;
function makeFiles(n: number): UploadFile[] {
  return Array.from({ length: n }, () => {
    const i = ++fileSeq;
    const png = i % 4 === 0;
    return {
      id: 'f' + i,
      name: `IMG_${1000 + i}.${png ? 'png' : 'jpg'}`,
      type: png ? 'image/png' : 'image/jpeg',
      size: png ? 900_000 : 3_000_000 + ((i * 917_000) % 3_000_000),
      lastModified: Date.now() - i * 60_000,
    };
  });
}

const mb = (n: number) => (n / 1_000_000).toFixed(1) + ' MB';

export default function PhotoUploadQueueDemo() {
  const { lines, add } = useLog(40);
  const [parallel, setParallel] = useState(2);
  const [retries, setRetries] = useState(2);
  const [failRate, setFailRate] = useState(20);
  const [abortInFlight, setAbortInFlight] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [server, setServer] = useState<string[]>([]);
  const [orphans, setOrphans] = useState(0);
  const [peak, setPeak] = useState(0);
  const busy = useRef(0);
  const failRef = useRef(failRate);
  failRef.current = failRate;
  const serverRef = useRef(new Map<string, string>());

  const patch = (id: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.file.id === id ? { ...r, ...p } : r)));

  const onEvent = (e: UploadEvent) => {
    switch (e.type) {
      case 'start':
        patch(e.id, { stage: 'đang gửi', note: e.retry ? `lần thử ${e.retry + 1}` : '' });
        break;
      case 'prepare-start':
        patch(e.id, { stage: 'thu nhỏ' });
        break;
      case 'prepare-done':
        patch(e.id, { total: e.preparedSize, note: e.skipped ? 'gửi bản gốc' : `${mb(e.originalSize)} → ${mb(e.preparedSize)}` });
        break;
      case 'progress':
        patch(e.id, { loaded: e.loaded });
        break;
      case 'retry':
        patch(e.id, { stage: 'chờ thử lại', note: `lỗi ${e.error}, chen lên đầu hàng sau ${e.delayMs} ms` });
        add(`${e.id}: lỗi ${e.error}, thử lại lần ${e.retry} sau ${e.delayMs} ms`, 'warn');
        break;
      case 'failed':
        patch(e.id, { stage: 'lỗi', note: e.error });
        add(`${e.id}: hết lượt thử`, 'err');
        break;
      case 'done':
        patch(e.id, { stage: 'xong', note: `${e.serverId}${e.retriesNeeded ? `, sau ${e.retriesNeeded} lần thử lại` : ''}` });
        break;
      case 'canceled':
        patch(e.id, { stage: 'đã huỷ' });
        break;
      case 'canceled-but-uploaded':
        // ảnh đã lên dù người dùng huỷ: xoá ngay trên máy chủ
        serverRef.current.delete(e.serverId);
        setServer([...serverRef.current.keys()]);
        patch(e.id, { stage: 'huỷ, đã xoá trên máy chủ', note: e.serverId });
        add(`${e.id}: huỷ muộn, máy chủ đã lưu ${e.serverId}, đã gọi xoá`, 'ok');
        break;
    }
  };
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const queue = useMemo(
    () =>
      createUploadQueue({
        maxParallel: parallel,
        maxRetries: retries,
        retryBaseMs: 400,
        abortInFlight,
        onEvent: (e) => onEventRef.current(e),
        prepare: async (f) => {
          busy.current++;
          setPeak((p) => Math.max(p, busy.current));
          await sleep(500);
          busy.current--;
          // ảnh gốc giả định 4032×3024, co vào khung 2048×2048 như bản gốc
          const d = fitWithin(4032, 3024, 2048, 2048);
          const ratio = (d.width * d.height) / (4032 * 3024);
          return { file: { ...f, size: Math.round(f.size * ratio) }, width: 4032, height: 3024 };
        },
        send: async (f, _p, signal, onProgress) => {
          busy.current++;
          setPeak((p) => Math.max(p, busy.current));
          try {
            const steps = Math.max(4, Math.round(f.size / 150_000));
            for (let i = 1; i <= steps; i++) {
              await sleep(90);
              if (signal.aborted) throw new Error('đã cắt');
              onProgress(Math.round((f.size * i) / steps));
            }
            if (Math.random() * 100 < failRef.current) throw new Error('500');
            // byte cuối đã tới: máy chủ lưu ảnh, rồi mới trả lời
            const serverId = 'photo_' + f.id;
            serverRef.current.set(serverId, f.name);
            setServer([...serverRef.current.keys()]);
            await sleep(700);
            if (signal.aborted) {
              // trình duyệt bỏ phản hồi: ảnh nằm trên máy chủ mà không ai biết
              setOrphans((n) => n + 1);
              add(`${f.id}: bị cắt sau khi máy chủ đã lưu ${serverId}, ảnh mồ côi`, 'err');
              throw new Error('đã cắt');
            }
            return { serverId };
          } finally {
            busy.current--;
          }
        },
      }),
    [parallel, retries, abortInFlight, add],
  );

  const addFiles = () => {
    const fs = makeFiles(6);
    setRows((rs) => [...rs, ...fs.map((file) => ({ file, stage: 'chờ' as Stage, loaded: 0, total: file.size, note: '' }))]);
    fs.forEach((f) => queue.enqueue(f));
  };

  const counts = queue.counts();
  return (
    <div className='page puq-demo'>
      <p className='hint'>
        Thêm ảnh rồi xem hàng đợi: JPEG được thu nhỏ ngay trong lượt của nó, ảnh lỗi chen lên đầu hàng khi thử lại. Bấm Huỷ lúc ảnh
        đang ở bước "máy chủ xử lý" (thanh đã đầy) để thấy khác biệt giữa cắt request và để nó chạy nốt.
      </p>
      <div className='toolbar'>
        <label>
          Song song{' '}
          <select value={parallel} onChange={(e) => setParallel(+e.target.value)} disabled={counts.tracked > 0}>
            {[1, 2, 3].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Thử lại tối đa{' '}
          <select value={retries} onChange={(e) => setRetries(+e.target.value)} disabled={counts.tracked > 0}>
            {[0, 2].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Máy chủ lỗi{' '}
          <select value={failRate} onChange={(e) => setFailRate(+e.target.value)}>
            {[0, 20, 50].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={abortInFlight} onChange={(e) => setAbortInFlight(e.target.checked)} disabled={counts.tracked > 0} />
          Huỷ là cắt request ngay
        </label>
        <button className='btn primary' onClick={addFiles}>
          Thêm 6 ảnh
        </button>
        <button className='btn' onClick={() => queue.cancelAll()} disabled={counts.tracked === 0}>
          Huỷ hết
        </button>
      </div>
      <div className='puq-list'>
        {rows.map((r) => (
          <div key={r.file.id} className={`puq-row s-${r.stage.replace(/[^a-zà-ỹ]/gi, '')}`}>
            <span className='puq-name'>{r.file.name}</span>
            <span className='puq-bar'>
              <span style={{ width: `${Math.min(100, (r.loaded / r.total) * 100)}%` }} />
            </span>
            <span className='puq-stage'>{r.loaded >= r.total && r.stage === 'đang gửi' ? 'máy chủ xử lý' : r.stage}</span>
            <span className='puq-note'>{r.note}</span>
            {['chờ', 'thu nhỏ', 'đang gửi', 'chờ thử lại'].includes(r.stage) && (
              <button className='btn' onClick={() => queue.cancel(r.file.id)}>
                Huỷ
              </button>
            )}
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='chờ / đang chạy' value={`${counts.waiting} / ${counts.running}`} />
        <Stat label='việc nặng cùng lúc, cao nhất' value={peak} />
        <Stat label='ảnh trên máy chủ' value={server.length} />
        <Stat label='ảnh mồ côi' value={orphans} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
