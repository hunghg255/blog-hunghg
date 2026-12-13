import { useEffect, useMemo, useState } from 'react';
import { decideAlert, notificationTitle, ThreadAlertCap, type AlertContext, type IncomingMessage } from '../lib/notificationGate';
import { Log, Stat, useLog } from './shared';

type Toggle = 'doNotDisturb' | 'tabVisible' | 'desktopNotifsEnabled' | 'soundEnabled' | 'honorQuietTags' | 'muted' | 'mentionsMuted' | 'hasBlockedParticipant';

const LABELS: Record<Toggle, string> = {
  doNotDisturb: 'Không làm phiền',
  tabVisible: 'Tab đang hiện',
  desktopNotifsEnabled: 'Bật thông báo máy tính',
  soundEnabled: 'Bật âm thanh',
  honorQuietTags: 'Tôn trọng #quiet',
  muted: 'Nhóm đã tắt tiếng',
  mentionsMuted: 'Tắt cả nhắc tên',
  hasBlockedParticipant: 'Nhóm có người đã chặn',
};

const PRESETS: { label: string; msg: Partial<IncomingMessage> }[] = [
  { label: 'Tin thường', msg: { body: 'Tối nay ăn gì?' } },
  { label: 'Nhắc tên tôi', msg: { body: '@Hùng xem giúp', mentionIds: ['me'] } },
  { label: 'Có #quiet', msg: { body: 'Ghi chú cho cả nhóm #quiet' } },
  { label: 'Tin của tôi', msg: { authorId: 'me', body: 'Ok' } },
  { label: 'Tin đã đọc', msg: { isUnread: false } },
  { label: 'Tin chờ', msg: { folder: 'pending' } },
  { label: 'Rời nhóm', msg: { logType: 'unsubscribe', body: '' } },
  { label: 'Cuộc gọi đã nghe', msg: { logType: 'video-call', callAnswered: true } },
];

export default function NotificationGateDemo() {
  const [flags, setFlags] = useState<Record<Toggle, boolean>>({
    doNotDisturb: false,
    tabVisible: false,
    desktopNotifsEnabled: true,
    soundEnabled: true,
    honorQuietTags: true,
    muted: false,
    mentionsMuted: false,
    hasBlockedParticipant: false,
  });
  const [active, setActive] = useState<string | null>('Nhóm Đà Lạt');
  const [thread, setThread] = useState('Nhóm Đà Lạt');
  const [counts, setCounts] = useState({ desktop: 0, sound: 0, none: 0 });
  const [, force] = useState(0);
  const cap = useMemo(() => new ThreadAlertCap({ resetEveryMs: 10_000 }), []);
  const { lines, add } = useLog(40);

  useEffect(() => () => cap.dispose(), [cap]);

  function receive(preset: (typeof PRESETS)[number]) {
    const msg: IncomingMessage = { threadId: thread, authorId: 'lan', isUnread: true, folder: 'inbox', ...preset.msg };
    const ctx: AlertContext = {
      viewerId: 'me',
      doNotDisturb: flags.doNotDisturb,
      activeThreadId: active,
      tabVisible: flags.tabVisible,
      desktopNotifsEnabled: flags.desktopNotifsEnabled,
      soundEnabled: flags.soundEnabled,
      honorQuietTags: flags.honorQuietTags,
      thread: { muted: flags.muted, mentionsMuted: flags.mentionsMuted, hasBlockedParticipant: flags.hasBlockedParticipant },
    };
    const d = decideAlert(msg, ctx);
    if (d.kind === 'none') {
      setCounts((c) => ({ ...c, none: c.none + 1 }));
      add(`${preset.label} → im lặng: ${d.reason}`, 'muted');
    } else if (d.kind === 'sound') {
      setCounts((c) => ({ ...c, sound: c.sound + 1 }));
      add(`${preset.label} → phát tiếng "ting"`, 'ok');
    } else if (!cap.take(thread)) {
      setCounts((c) => ({ ...c, none: c.none + 1 }));
      add(`${preset.label} → đã đủ 3 thông báo cho "${thread}", bỏ qua`, 'warn');
    } else {
      setCounts((c) => ({ ...c, desktop: c.desktop + 1 }));
      const title = notificationTitle({ senderShortName: 'Lan', senderFullName: 'Trần Lan', isOneToOne: thread === 'Lan', groupName: thread === 'Lan' ? undefined : thread });
      add(`${preset.label} → thông báo máy tính "${title}"${d.playSound ? ' kèm tiếng' : ''} (lần ${cap.count(thread)}/3)`, 'ok');
    }
    force((n) => n + 1);
  }

  return (
    <div className='page'>
      <p className='hint'>Chỉnh ngữ cảnh rồi bấm một loại tin. Mỗi tin đi qua chuỗi cổng; log ghi cổng nào chặn. Thông báo máy tính bị giới hạn 3 lần mỗi cuộc trò chuyện (ở demo bộ đếm tự xoá sau 10 giây khi cửa sổ mất focus, bản gốc là 10 phút).</p>
      <div className='toolbar'>
        {(Object.keys(LABELS) as Toggle[]).map((k) => (
          <label key={k} className='switch'>
            <input type='checkbox' checked={flags[k]} onChange={(e) => setFlags((f) => ({ ...f, [k]: e.target.checked }))} /> {LABELS[k]}
          </label>
        ))}
      </div>
      <div className='toolbar'>
        <label>
          Tin tới cuộc trò chuyện{' '}
          <select value={thread} onChange={(e) => setThread(e.target.value)}>
            <option>Nhóm Đà Lạt</option>
            <option>Lan</option>
          </select>
        </label>
        <label>
          Đang mở{' '}
          <select value={active ?? ''} onChange={(e) => setActive(e.target.value || null)}>
            <option value=''>(không mở gì)</option>
            <option>Nhóm Đà Lạt</option>
            <option>Lan</option>
          </select>
        </label>
        <button
          className='btn'
          onClick={() => {
            cap.onBlur();
            add('cửa sổ mất focus: hẹn xoá bộ đếm định kỳ', 'muted');
          }}
        >
          Mất focus
        </button>
        <button
          className='btn'
          onClick={() => {
            cap.onFocus();
            add('cửa sổ có focus lại: xoá bộ đếm', 'muted');
            force((n) => n + 1);
          }}
        >
          Có focus
        </button>
      </div>
      <div className='toolbar'>
        {PRESETS.map((p) => (
          <button key={p.label} className='btn' onClick={() => receive(p)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Thông báo máy tính' value={counts.desktop} />
        <Stat label='Chỉ phát tiếng' value={counts.sound} />
        <Stat label='Im lặng' value={counts.none} />
        <Stat label={`Đã dùng cho "${thread}"`} value={`${cap.count(thread)}/3`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
