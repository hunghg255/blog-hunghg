import { useEffect, useRef, useState } from 'react';
import { chooseLoadingKind, publish, releasePost, type FeedEntry, type MediaDraft, type UrlFactory } from '../lib/optimisticPost';
import { Log, Stat, sleep, useLog } from './shared';
import './OptimisticPostDemo.css';

const KIND_LABEL: Record<string, string> = {
  preview: 'xem trước',
  progress: 'thanh tiến trình',
  loader: 'vòng quay',
  animate: 'hiện bằng hiệu ứng',
};

function photoBlob(hue: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><rect width="160" height="100" fill="hsl(${hue} 70% 55%)"/><circle cx="120" cy="30" r="14" fill="#fff8"/><path d="M0 100 L55 45 L95 85 L120 65 L160 100Z" fill="#0004"/></svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

export default function OptimisticPostDemo() {
  const { lines, add } = useLog(30);
  const [text, setText] = useState('Cuối tuần đi Đà Lạt');
  const [media, setMedia] = useState<MediaDraft[]>([]);
  const [link, setLink] = useState(false);
  const [latency, setLatency] = useState(1500);
  const [failNext, setFailNext] = useState(false);
  const [fbMode, setFbMode] = useState(false);
  const [feed, setFeed] = useState<FeedEntry[]>([{ id: 'p0', optimistic: false, text: 'Bài cũ đã có từ trước', media: [] }]);
  const liveUrls = useRef(new Set<string>());
  const [urlCount, setUrlCount] = useState(0);
  const idRef = useRef(0);

  const urls: UrlFactory = {
    create(b) {
      const u = URL.createObjectURL(b);
      liveUrls.current.add(u);
      setUrlCount(liveUrls.current.size);
      return u;
    },
    revoke(u) {
      URL.revokeObjectURL(u);
      liveUrls.current.delete(u);
      setUrlCount(liveUrls.current.size);
    },
  };

  useEffect(() => () => liveUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const draft = { text, attachmentCount: link ? 1 : 0, media };
  // Dự đoán kiểu chờ mà không tạo object URL: đếm ảnh xem được.
  const previewable = media.filter((m) => m.file && m.fileType !== 'FILE' && m.fileType !== 'UNKNOWN' && !m.state.startsWith('CLIENT_PROCESSING'));
  const fakePreviews = previewable.map(() => ({ url: '', type: 'PHOTO' as const }));
  const predicted = fbMode && media.length > 0 ? 'preview' : chooseLoadingKind(draft, fakePreviews);

  const addPhoto = (processing: boolean) =>
    setMedia((m) => [...m, { file: photoBlob((m.length * 67) % 360), fileType: 'PHOTO', state: processing ? 'CLIENT_PROCESSING' : 'UPLOADED', serverId: `s${m.length + 1}` }]);
  const addFile = () => setMedia((m) => [...m, { file: new Blob(['pdf']), fileType: 'FILE', state: 'UPLOADED' }]);

  const post = async () => {
    const sendFails = failNext;
    setFailNext(false);
    const sent = { ...draft };
    setText('');
    setMedia([]);
    setLink(false);
    add(`Bấm Đăng: kiểu chờ "${KIND_LABEL[predicted]}"`);
    if (fbMode && media.length > 0 && previewable.length === 0) add('Kiểu Facebook: không có ảnh nào xem được mà vẫn chọn "xem trước", vì mảng rỗng khác null', 'warn');
    const result = await publish(sent, {
      send: async (d) => {
        await sleep(latency);
        if (sendFails) throw new Error('500');
        return { id: `srv${++idRef.current}`, text: d.text };
      },
      setFeed: (update) =>
        setFeed((f) => {
          const next = update(f);
          if (fbMode && next[0]?.optimistic && media.length > 0 && previewable.length === 0) next[0] = { ...next[0], loadingKind: 'preview' };
          return next;
        }),
      newId: () => `client-${++idRef.current}`,
      now: Date.now,
      urls,
    });
    add(result === 'ok' ? 'Máy chủ trả bài thật: thay bài tạm, chuyển sang hiện bằng hiệu ứng' : 'Máy chủ lỗi: gỡ bài tạm và thu hồi object URL', result === 'ok' ? 'ok' : 'err');
  };

  const pushRealtime = () => {
    setFeed((f) => [{ id: `rt${++idRef.current}`, optimistic: false, text: 'Bài của bạn bè tới qua realtime', media: [] }, ...f]);
    add('Một bài khác chen vào trong lúc chờ: bài tạm vẫn được thay đúng chỗ', 'muted');
  };

  const removePost = (e: FeedEntry) => {
    releasePost(e, urls);
    setFeed((f) => f.filter((x) => x.id !== e.id));
  };

  return (
    <div className='page opd-demo'>
      <p className='hint'>Soạn bài rồi bấm Đăng. Bài tạm hiện ngay với kiểu chờ hợp với nội dung; máy chủ trả lời thì bài thật thay vào.</p>
      <div className='opd-composer'>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder='Bạn đang nghĩ gì?' />
        <div className='opd-chips'>
          {media.map((m, i) => (
            <span key={i} className='opd-chip'>
              {m.fileType === 'FILE' ? 'tệp PDF' : m.state === 'CLIENT_PROCESSING' ? 'ảnh đang xử lý' : 'ảnh'}
            </span>
          ))}
          {link && <span className='opd-chip'>liên kết</span>}
        </div>
        <div className='toolbar'>
          <button className='btn' onClick={() => addPhoto(false)}>
            + Ảnh
          </button>
          <button className='btn' onClick={() => addPhoto(true)}>
            + Ảnh chưa xử lý xong
          </button>
          <button className='btn' onClick={addFile}>
            + Tệp PDF
          </button>
          <label className='switch'>
            <input type='checkbox' checked={link} onChange={(e) => setLink(e.target.checked)} />
            Kèm liên kết
          </label>
          <button className='btn primary' onClick={post}>
            Đăng
          </button>
        </div>
        <p className='hint'>Kiểu chờ sẽ là: {KIND_LABEL[predicted]}</p>
      </div>
      <div className='toolbar'>
        <label>
          Máy chủ trả lời sau{' '}
          <select value={latency} onChange={(e) => setLatency(+e.target.value)}>
            <option value={600}>600 ms</option>
            <option value={1500}>1500 ms</option>
            <option value={3000}>3000 ms</option>
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={failNext} onChange={(e) => setFailNext(e.target.checked)} />
          Lần đăng tới bị lỗi
        </label>
        <label className='switch'>
          <input type='checkbox' checked={fbMode} onChange={(e) => setFbMode(e.target.checked)} />
          Kiểu Facebook (xét mảng ảnh bằng != null)
        </label>
        <button className='btn' onClick={pushRealtime}>
          Chen bài realtime
        </button>
      </div>
      <div className='stats'>
        <Stat label='bài trong bảng tin' value={feed.length} />
        <Stat label='object URL còn sống' value={urlCount} />
      </div>
      <div className='opd-feed'>
        {feed.map((e) => (
          <article key={e.id} className={`opd-post ${e.optimistic ? 'temp' : ''} ${e.loadingKind ?? ''}`}>
            <header>
              <b>{e.optimistic ? 'Bạn (đang đăng)' : 'Bài'}</b>
              <span className='muted'>{e.id}</span>
              {e.loadingKind && <span className='opd-kind'>{KIND_LABEL[e.loadingKind]}</span>}
              {!e.optimistic && (
                <button className='btn opd-x' onClick={() => removePost(e)} aria-label='Gỡ bài'>
                  ×
                </button>
              )}
            </header>
            {e.optimistic && e.loadingKind === 'loader' && <div className='opd-spinner' aria-label='Đang đăng' />}
            {e.optimistic && e.loadingKind === 'progress' && (
              <div className='opd-progress'>
                <span />
              </div>
            )}
            {(e.loadingKind !== 'loader' || !e.optimistic) && e.text && <p>{e.text}</p>}
            {(e.loadingKind !== 'loader' || !e.optimistic) && e.media.length > 0 && (
              <div className='opd-media'>
                {e.media.map((m) => (
                  <img key={m.url} src={m.url} alt='' width={120} height={75} />
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}

