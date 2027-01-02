import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-startup-parts',
  title: 'Telegram #90: Nhớ những mẩu đã mở được file',
  desc: 'Lần thứ hai mở video không ra mạng lần nào',
  order: 190,
  load: () => import('../TgStartupPartsDemo'),
} satisfies DemoRegistration;
