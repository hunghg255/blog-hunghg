import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-frame-delta',
  title: 'Telegram #70: Cache khung hình bằng phần chênh lệch',
  desc: 'Nén 60 khung sticker, và lỗi dồn khi so nhầm khung',
  order: 170,
  load: () => import('../TgFrameDeltaDemo'),
} satisfies DemoRegistration;
