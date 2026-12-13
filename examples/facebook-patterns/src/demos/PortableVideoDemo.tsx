import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  addOrUpdatePlace,
  createPorts,
  currentPlace,
  moveElement,
  pruneUnlinked,
  removePlace,
  setPreferredPlace,
  type MoveMethod,
  type PortsState,
} from '../lib/portableVideo';
import { Log, useLog } from './shared';
import './PortableVideoDemo.css';

const SRC = `${import.meta.env.BASE_URL}media/clock.mp4`;
const PLACES = [
  { id: 'feed', label: 'Bảng tin' },
  { id: 'mini', label: 'Cửa sổ nổi' },
  { id: 'watch', label: 'Xem lớn' },
] as const;
type PlaceId = (typeof PLACES)[number]['id'];

// Dời video ngay trong lúc commit (cùng tác vụ với lần gỡ chỗ cũ), không đợi sau khi vẽ.
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function PortableVideoDemo() {
  const { lines, add, clear } = useLog(30);
  const [ports, setPorts] = useState<PortsState>(() => addOrUpdatePlace(createPorts(), 'feed', 'v1'));
  const [shown, setShown] = useState<Record<PlaceId, boolean>>({ feed: true, mini: false, watch: false });
  const [useMoveBefore, setUseMoveBefore] = useState(true);
  const [keepMs, setKeepMs] = useState(4000);
  const [time, setTime] = useState({ moved: 0, naive: 0 });
  const [method, setMethod] = useState<MoveMethod | null>(null);
  const [alive, setAlive] = useState(true);
  const [ready, setReady] = useState(false);
  const slots = useRef(new Map<string, HTMLDivElement>());
  const parking = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const naiveRef = useRef<HTMLVideoElement | null>(null);

  // Một thẻ <video> duy nhất, tạo ngoài React để React không bao giờ tạo lại nó.
  useEffect(() => {
    const v = document.createElement('video');
    Object.assign(v, { src: SRC, muted: true, loop: true, playsInline: true, autoplay: true });
    v.className = 'pv-video';
    videoRef.current = v;
    parking.current?.appendChild(v);
    v.play().catch(() => {});
    setReady(true);
    const id = setInterval(() => {
      setTime({ moved: videoRef.current?.currentTime ?? 0, naive: naiveRef.current?.currentTime ?? 0 });
    }, 200);
    return () => {
      clearInterval(id);
      v.pause();
      v.removeAttribute('src');
      v.remove();
      videoRef.current = null;
      setReady(false);
    };
  }, []);

  // Sau mỗi lần đổi chỗ: dời thẻ <video> sang chỗ đang giữ nó.
  const cur = currentPlace(ports, 'v1');
  const curId = cur?.id ?? null;
  useIsoLayoutEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const target = curId ? slots.current.get(curId) : parking.current;
    if (!target || v.parentElement === target) return;
    const m = moveElement(v, target, null, useMoveBefore);
    setMethod(m);
    add(`dời video sang ${curId ?? 'chỗ tạm giữ (ẩn)'} bằng ${m}, đang ở giây ${v.currentTime.toFixed(1)}`, 'ok');
    if (v.paused && alive) v.play().catch(() => {});
  }, [curId, useMoveBefore, add, alive, ready]);

  // Chỗ tạm giữ quá hạn thì video bị huỷ.
  useEffect(() => {
    const hasUnlinked = [...ports.places.values()].some((p) => p.unlinkedAt !== null);
    if (!hasUnlinked) return;
    const t = setTimeout(() => {
      const next = pruneUnlinked(ports, Date.now(), keepMs);
      if (next === ports) return;
      setPorts(next);
      if (!next.videos.has('v1') && ports.videos.has('v1')) {
        add(`quá ${keepMs / 1000} giây không chỗ nào nhận: huỷ video`, 'warn');
        videoRef.current?.pause();
        setAlive(false);
      }
    }, keepMs + 50);
    return () => clearTimeout(t);
  }, [ports, keepMs, add]);

  function toggle(id: PlaceId, on: boolean) {
    const v = videoRef.current;
    add(`${on ? 'mount' : 'unmount'} chỗ ${id}`, 'muted');
    if (on) {
      if (!ports.videos.has('v1') && v) {
        // Video đã bị huỷ: phát lại từ đầu.
        v.currentTime = 0;
        v.play().catch(() => {});
        setAlive(true);
        add('video được tạo lại, phát từ đầu', 'warn');
      }
      setPorts(addOrUpdatePlace(ports, id, 'v1'));
    } else {
      // Chỗ sắp unmount đang chứa video: đưa video ra chỗ đỗ trước, kẻo React gỡ nó theo.
      if (v && parking.current && v.parentElement === slots.current.get(id)) moveElement(v, parking.current, null, useMoveBefore);
      setPorts(removePlace(ports, id, Date.now()));
    }
    setShown((s) => ({ ...s, [id]: on }));
  }

  function prefer(id: PlaceId | null) {
    setPorts((s) => setPreferredPlace(s, 'v1', id));
  }

  const preferred = ports.videos.get('v1')?.preferredPlaceId ?? null;
  const naivePlace = (['watch', 'mini', 'feed'] as PlaceId[]).find((p) => shown[p]) ?? null;

  return (
    <div className='page pv-demo'>
      <h1>Một video, nhiều chỗ: dời thẻ video thay vì tạo lại</h1>
      <p className='hint'>
        Bật tắt các chỗ bên dưới. Video luôn hiện ở chỗ được ưu tiên, không có thì ở chỗ mount sau cùng. Bên phải là cách ngây thơ: mỗi chỗ một thẻ video riêng
        (React tạo lại khi đổi chỗ).
      </p>
      <div className='toolbar'>
        {PLACES.map((p) => (
          <label key={p.id} className='switch'>
            <input type='checkbox' checked={shown[p.id]} onChange={(e) => toggle(p.id, e.target.checked)} /> {p.label}
          </label>
        ))}
      </div>
      <div className='toolbar'>
        <label>
          ưu tiên{' '}
          <select value={preferred ?? ''} onChange={(e) => prefer((e.target.value || null) as PlaceId | null)}>
            <option value=''>(không, lấy chỗ mount sau cùng)</option>
            {PLACES.filter((p) => shown[p.id]).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={useMoveBefore} onChange={(e) => setUseMoveBefore(e.target.checked)} /> dùng moveBefore nếu có
        </label>
        <label>
          giữ tạm{' '}
          <select value={keepMs} onChange={(e) => setKeepMs(Number(e.target.value))}>
            <option value={4000}>4 giây</option>
            <option value={10000}>10 giây (như bản gốc)</option>
          </select>
        </label>
      </div>

      <div className='pv-layout'>
        <div className='pv-places'>
          {PLACES.map((p) =>
            shown[p.id] ? (
              <div key={p.id} className={`pv-place pv-${p.id} ${curId === p.id ? 'current' : ''}`}>
                <b>
                  {p.label} {curId === p.id ? '(đang giữ video)' : '(chỉ hiện ảnh chờ)'}
                </b>
                <div
                  className='pv-slot'
                  ref={(el) => {
                    if (el) slots.current.set(p.id, el);
                    else slots.current.delete(p.id);
                  }}
                />
              </div>
            ) : null,
          )}
          <div ref={parking} className='pv-parking' aria-hidden='true' />
        </div>
        <div className='pv-naive'>
          <b>Cách ngây thơ: {naivePlace ?? 'không chỗ nào'}</b>
          {naivePlace && <video key={naivePlace} ref={naiveRef} className='pv-video' src={SRC} muted loop playsInline autoPlay />}
        </div>
      </div>

      <div className='stats'>
        <div className='stat'>
          <b>{time.moved.toFixed(1)} s</b>
          <span>video được dời</span>
        </div>
        <div className='stat'>
          <b>{time.naive.toFixed(1)} s</b>
          <span>video tạo lại</span>
        </div>
        <div className='stat'>
          <b>{method ?? '–'}</b>
          <span>cách dời gần nhất</span>
        </div>
        <div className='stat'>
          <b>{alive ? 'còn' : 'đã huỷ'}</b>
          <span>video</span>
        </div>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
