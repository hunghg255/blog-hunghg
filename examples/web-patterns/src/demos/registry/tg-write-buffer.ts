import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-write-buffer',
  title: 'Telegram #78: Gom nghìn lần ghi IndexedDB',
  desc: 'Một giao dịch cho 100 lần ghi, đọc vẫn thấy ngay',
  order: 178,
  load: () => import('../TgWriteBufferDemo'),
} satisfies DemoRegistration;
