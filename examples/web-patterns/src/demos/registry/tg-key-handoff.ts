import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-key-handoff',
  title: 'Telegram #41: Mang khoá giải mã qua một lần tải lại trang',
  desc: 'Bàn giao khoá giải mã, dùng một lần',
  order: 141,
  load: () => import('../TgKeyHandoffDemo'),
} satisfies DemoRegistration;
