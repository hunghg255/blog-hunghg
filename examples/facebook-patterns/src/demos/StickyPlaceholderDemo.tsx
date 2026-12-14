import { useRef, useState } from 'react';
import {
  ACTIONS,
  applyAction,
  initialField,
  isShowingPlaceholder,
  legacyRegisterValue,
  staleStrategies,
  STICKY_PLACEHOLDER_CSS,
  type Strategy,
} from '../lib/stickyPlaceholder';
import { Log, Stat, useLog } from './shared';

const HINT = 'Tìm bạn bè';
const NAMES: Record<Strategy, string> = { legacy: 'Bản gốc (phím)', 'input-event': 'Nghe input', css: 'CSS :placeholder-shown' };

export default function StickyPlaceholderDemo() {
  const [field, setField] = useState(initialField());
  const { lines, add, clear } = useLog();
  const live = useRef<HTMLInputElement>(null);
  const [liveState, setLiveState] = useState('đang hiện gợi ý');

  const run = (id: string) => {
    const action = ACTIONS.find((a) => a.id === id)!;
    const next = applyAction(field, action);
    setField(next);
    const stale = staleStrategies(next);
    add(
      `${action.label} → value "${next.value}". ${stale.length ? 'Sai: ' + stale.map((s) => NAMES[s]).join(', ') : 'Cả ba đúng'}`,
      stale.length ? 'warn' : 'ok',
    );
  };

  const checkLive = () => setLiveState(live.current && isShowingPlaceholder(live.current) ? 'đang hiện gợi ý' : 'đã có chữ');

  return (
    <div className='page'>
      <style>{STICKY_PLACEHOLDER_CSS}</style>
      <p className='hint'>
        Ô bên dưới dùng bản viết lại: chỉ CSS. Bấm vào ô, gợi ý vẫn hiện mờ; gõ, dán, kéo thả hay nút &quot;Gán bằng JS&quot; đều
        làm gợi ý cập nhật ngay. Phần mô phỏng phía dưới cho thấy mỗi thao tác phát sự kiện gì và cách nào bị trễ.
      </p>
      <div className='toolbar'>
        <label className='sticky-ph' style={{ minWidth: 260 }}>
          <input ref={live} placeholder={HINT} onInput={checkLive} style={{ padding: '0.5em 0.6em' }} />
          <span className='sticky-ph__hint' aria-hidden='true'>
            {HINT}
          </span>
        </label>
        <button
          className='btn'
          onClick={() => {
            if (live.current) live.current.value = live.current.value ? '' : 'Gán bằng JS';
            checkLive();
          }}
        >
          Gán bằng JS
        </button>
        <span className='muted'>Ô thật: {liveState}</span>
      </div>
      <div className='toolbar'>
        {ACTIONS.map((a) => (
          <button key={a.id} className='btn' onClick={() => run(a.id)}>
            {a.label}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            const v = legacyRegisterValue(HINT, HINT);
            setField(initialField(v));
            add(`Trang render lại với value "${HINT}" (trùng gợi ý): bản gốc đổi thành "${v}"`, 'err');
          }}
        >
          Gõ đúng &quot;{HINT}&quot; rồi render lại
        </button>
        <button
          className='btn'
          onClick={() => {
            setField(initialField());
            clear();
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Giá trị thật' value={field.value ? `"${field.value}"` : '(rỗng)'} />
        {(Object.keys(NAMES) as Strategy[]).map((s) => (
          <Stat
            key={s}
            label={NAMES[s]}
            value={(field.shownEmpty[s] ? 'hiện gợi ý' : 'ẩn gợi ý') + (staleStrategies(field).includes(s) ? ' (sai)' : '')}
          />
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
