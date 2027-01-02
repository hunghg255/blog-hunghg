import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-link-scan',
  title: 'Telegram #85: Tìm link từ dấu chấm',
  desc: 'Nhảy tới ký tự hiếm thay vì chạy regex ở mọi chữ',
  order: 185,
  load: () => import('../TgLinkScanDemo'),
} satisfies DemoRegistration;
