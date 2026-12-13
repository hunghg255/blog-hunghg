import { useEffect, useMemo, useRef, useState } from 'react';
import { createStopwatchRegistry, createViewDurationTracker } from '../lib/sharedStopwatch';
import { Log, Stat, useLog } from './shared';
import './SharedStopwatchDemo.css';

const KEY = 'comment:1042';

export default function SharedStopwatchDemo() {
  const [feedVisible, setFeedVisible] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [userActive, setUserActive] = useState(true);
  const [covers, setCovers] = useState(false);
  const [logCount, setLogCount] = useState({ shared: 0, naive: 0 });
  const [naiveTotal, setNaiveTotal] = useState(0);
  const [sharedTotal, setSharedTotal] = useState(0);
  const [, force] = useState(0);
  const { lines, add, clear } = useLog(40);
  const addRef = useRef(add);
  addRef.current = add;

  const registry = useMemo(() => createStopwatchRegistry(), []);
  const trackers = useMemo(() => {
    const log = (where: string) => (start: number, ms: number) => {
      setSharedTotal((t) => t + ms);
      setLogCount((c) => ({ ...c, shared: c.shared + 1 }));
      addRef.current(`ghi log từ ${where}: ${(ms / 1000).toFixed(1)} s, bắt đầu ${new Date(start).toLocaleTimeString('vi-VN', { hour12: false })}`, 'ok');
    };
    return { feed: createViewDurationTracker(registry, KEY, log('bảng tin')), dialog: createViewDurationTracker(registry, KEY, log('hộp thoại')) };
  }, [registry]);

  // mỗi bản tự đo riêng để so sánh: cộng hai đồng hồ độc lập
  const naive = useRef({ feed: null as number | null, dialog: null as number | null });
  function naiveUpdate(which: 'feed' | 'dialog', on: boolean) {
    const n = naive.current;
    if (on && n[which] == null) n[which] = Date.now();
    if (!on && n[which] != null) {
      const ms = Date.now() - (n[which] as number);
      n[which] = null;
      setNaiveTotal((t) => t + ms);
      setLogCount((c) => ({ ...c, naive: c.naive + 1 }));
    }
  }

  // hộp thoại che bảng tin thì bảng tin không còn ở lớp đang active.
  // Bản hộp thoại cập nhật trước, để nó xin đồng hồ trước khi bảng tin trả.
  const feedCovered = dialogOpen && covers;
  useEffect(() => {
    trackers.dialog.update({ visible: dialogOpen, userActive });
    trackers.feed.update({ visible: feedVisible, inActiveLayer: !feedCovered, userActive });
    naiveUpdate('dialog', dialogOpen && userActive);
    naiveUpdate('feed', feedVisible && !feedCovered && userActive);
  }, [feedVisible, dialogOpen, feedCovered, userActive, trackers]);

  useEffect(() => {
    const id = setInterval(() => force((x) => x + 1), 200);
    const onHide = () => {
      // trang sắp đóng hoặc ẩn: chốt số liệu
      if (document.visibilityState === 'hidden') setUserActive(false);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onHide);
      trackers.feed.flush();
      trackers.dialog.flush();
    };
  }, [trackers]);

  const snap = registry.snapshot()[0];

  return (
    <div className='page sw-demo'>
      <h1>Đồng hồ dùng chung cho thời gian xem</h1>
      <p className='hint'>
        Cùng một bình luận hiện ở bảng tin và ở khung bên. Mỗi bản xin một đồng hồ theo khoá <code>{KEY}</code>; đồng hồ chạy khi có ít nhất một bản đang được xem, và chỉ bản rời đi cuối cùng mới ghi log.
      </p>
      <div className='toolbar'>
        <button className={`btn${feedVisible ? ' primary' : ''}`} onClick={() => setFeedVisible((v) => !v)}>
          {feedVisible ? 'Cuộn bình luận ra khỏi màn hình' : 'Cuộn tới bình luận ở bảng tin'}
        </button>
        <button className={`btn${dialogOpen ? ' primary' : ''}`} onClick={() => setDialogOpen((v) => !v)}>
          {dialogOpen ? 'Đóng khung bên' : 'Mở bình luận ở khung bên'}
        </button>
        <label className='switch'>
          <input type='checkbox' checked={covers} onChange={(e) => setCovers(e.target.checked)} /> khung bên che bảng tin
        </label>
        <label className='switch'>
          <input type='checkbox' checked={userActive} onChange={(e) => setUserActive(e.target.checked)} /> người dùng còn hoạt động
        </label>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='sw-stage'>
        <div className={`card sw-view${trackers.feed.counting ? ' sw-on' : ''}${feedCovered ? ' sw-covered' : ''}`}>
          <b>Bảng tin</b>
          <span>{!feedVisible ? 'ngoài màn hình' : feedCovered ? 'bị khung bên che' : 'đang hiện'}</span>
        </div>
        <div className={`card sw-view${trackers.dialog.counting ? ' sw-on' : ''}`}>
          <b>Khung bên</b>
          <span>{dialogOpen ? 'đang mở' : 'đóng'}</span>
        </div>
      </div>
      <div className='stats'>
        <Stat label='bản đang giữ đồng hồ' value={snap?.clients ?? 0} />
        <Stat label='đồng hồ chung (giây)' value={snap ? (snap.ms / 1000).toFixed(1) : '—'} />
        <Stat label={`đã ghi log (${logCount.shared} dòng)`} value={`${(sharedTotal / 1000).toFixed(1)} s`} />
        <Stat label={`nếu mỗi bản tự đo (${logCount.naive} dòng)`} value={`${(naiveTotal / 1000).toFixed(1)} s`} />
      </div>
      <div className='split'>
        <p className='hint'>
          Thử: cuộn tới bình luận, mở khung bên, chờ vài giây, đóng khung bên, rồi cuộn đi. Lúc cả hai bản cùng hiện, đồng hồ chung chỉ đếm một lần, còn cách tự đo cộng gấp đôi. Mỗi lần một bản rời đi mà bản kia còn giữ đồng hồ, nó chỉ trả đồng hồ chứ không ghi log; bản rời đi sau cùng ghi một dòng cho cả quãng.
        </p>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}
