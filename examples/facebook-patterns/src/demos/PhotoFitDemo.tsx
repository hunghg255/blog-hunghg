import { useMemo, useState } from 'react';
import { DEFAULT_PADDING, PHOTO_STRIP_HEIGHT, fitImage, fitImageForMaxStage, pickVariant, stageForImage, type ImageVariant, type Size } from '../lib/photoFit';
import { Stat } from './shared';

const PHOTOS: Record<string, Size> = {
  'Ảnh ngang 4000×3000': { x: 4000, y: 3000 },
  'Ảnh dọc 3000×4000': { x: 3000, y: 4000 },
  'Toàn cảnh 6000×1500': { x: 6000, y: 1500 },
  'Ảnh nhỏ 400×300': { x: 400, y: 300 },
};

/**
 * các bản máy chủ có sẵn: cạnh dài 2048, 960, 720, 480, 320, không vượt ảnh gốc; thêm một bản vuông
 * đã cắt (giả định cho demo) để thấy khi các bản không cùng tỉ lệ thì "đủ rộng HOẶC đủ cao" chọn nhầm
 */
function variantsOf(o: Size): ImageVariant[] {
  const long = Math.max(o.x, o.y);
  const side = Math.min(960, o.x, o.y);
  const square = { width: side, height: side, src: `vuông ${side} (cắt)` };
  return [2048, 960, 720, 480, 320]
    .filter((l) => l <= long)
    .map((l) => {
      const k = l / long;
      return { width: Math.round(o.x * k), height: Math.round(o.y * k), src: `${l}px` };
    })
    .concat(long > 2048 ? [] : [{ width: o.x, height: o.y, src: 'gốc' }])
    .concat([square]);
}

export default function PhotoFitDemo() {
  const [vw, setVw] = useState(1280);
  const [vh, setVh] = useState(800);
  const [name, setName] = useState(Object.keys(PHOTOS)[0]);
  const [dpr, setDpr] = useState(1);
  const [both, setBoth] = useState(false);
  const [strip, setStrip] = useState(false);

  const photo = PHOTOS[name];
  const r = useMemo(() => {
    const maxStage = { x: vw - DEFAULT_PADDING.horizontal, y: vh - DEFAULT_PADDING.vertical };
    const stage = stageForImage(photo, maxStage);
    const shown = strip ? fitImageForMaxStage(photo, { x: vw, y: vh }) : fitImage(photo, stage);
    const variants = variantsOf(photo);
    const chosen = pickVariant(variants, shown, dpr, both);
    return { maxStage, stage, shown, variants, chosen };
  }, [vw, vh, photo, dpr, both, strip]);

  const k = 0.3;
  const need = { x: Math.round(r.shown.x * dpr), y: Math.round(r.shown.y * dpr) };
  const upscale = r.chosen ? Math.max(need.x / r.chosen.width, need.y / r.chosen.height) : 0;

  return (
    <div className='page'>
      <p className='hint'>
        Đổi kích thước "cửa sổ", ảnh và mật độ điểm ảnh. Sân khấu là khung nhìn trừ lề, ảnh lớn được thu vừa khít, ảnh nhỏ giữ nguyên. Bản ảnh được chọn là bản nhỏ nhất vẫn đủ rộng
        hoặc đủ cao cho khung hiển thị nhân với devicePixelRatio. Thử ảnh toàn cảnh trong cửa sổ hẹp, rồi bật "đòi đủ cả hai chiều".
      </p>
      <div className='toolbar'>
        <label>
          Cửa sổ rộng {vw} <input type='range' min={480} max={2560} value={vw} onChange={(e) => setVw(+e.target.value)} />
        </label>
        <label>
          cao {vh} <input type='range' min={360} max={1440} value={vh} onChange={(e) => setVh(+e.target.value)} />
        </label>
      </div>
      <div className='toolbar'>
        <select value={name} onChange={(e) => setName(e.target.value)}>
          {Object.keys(PHOTOS).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <label>
          DPR{' '}
          <select value={dpr} onChange={(e) => setDpr(+e.target.value)}>
            {[1, 1.5, 2, 3].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={both} onChange={(e) => setBoth(e.target.checked)} /> Đòi đủ cả hai chiều
        </label>
        <label className='switch'>
          <input type='checkbox' checked={strip} onChange={(e) => setStrip(e.target.checked)} /> Chừa {PHOTO_STRIP_HEIGHT}px cho dải ảnh nhỏ
        </label>
      </div>
      <div className='stats'>
        <Stat label='Sân khấu lớn nhất' value={`${r.maxStage.x}×${r.maxStage.y}`} />
        <Stat label='Hiển thị' value={`${r.shown.x}×${r.shown.y}`} />
        <Stat label='Cần (×DPR)' value={`${need.x}×${need.y}`} />
        <Stat label='Bản được chọn' value={r.chosen ? `${r.chosen.src} (${r.chosen.width}×${r.chosen.height})` : '—'} />
      </div>
      <p className={upscale > 1.05 ? 'warn' : 'ok'}>
        {upscale > 1.05 ? `Bản này phải phóng to ${upscale.toFixed(2)} lần ở chiều thiếu, ảnh sẽ mờ.` : 'Bản này đủ nét cho khung hiển thị.'}
      </p>
      <div style={{ position: 'relative', width: vw * k, height: vh * k, border: '1px dashed rgba(128,128,128,.6)', borderRadius: 4 }}>
        <div
          style={{
            position: 'absolute',
            left: (vw * k - r.shown.x * k) / 2,
            top: ((strip ? vh - PHOTO_STRIP_HEIGHT : vh) * k - r.shown.y * k) / 2,
            width: r.shown.x * k,
            height: r.shown.y * k,
            background: 'linear-gradient(135deg,#f6b26b,#6fa8dc)',
            borderRadius: 2,
          }}
        />
        {strip && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: PHOTO_STRIP_HEIGHT * k, background: 'rgba(128,128,128,.3)' }} />}
      </div>
      <div className='grid'>
        {r.variants.map((v) => (
          <div key={v.src} className='card' style={{ outline: v === r.chosen ? '2px solid currentColor' : undefined }}>
            <b>{v.src}</b> {v.width}×{v.height}
            <div className={v.width >= need.x && v.height >= need.y ? 'ok' : v.width >= need.x || v.height >= need.y ? 'warn' : 'muted'}>
              {v.width >= need.x && v.height >= need.y ? 'đủ cả hai chiều' : v.width >= need.x ? 'chỉ đủ rộng' : v.height >= need.y ? 'chỉ đủ cao' : 'thiếu'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
