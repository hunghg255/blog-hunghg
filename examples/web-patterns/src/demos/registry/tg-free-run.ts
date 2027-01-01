import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-free-run',
  title: 'Telegram #28: Animation trong worker mà không nhắn tin từng khung',
  desc: 'Đồng hồ chung thay cho tin nhắn từng khung',
  order: 128,
  load: () => import('../TgFreeRunDemo'),
} satisfies DemoRegistration;
