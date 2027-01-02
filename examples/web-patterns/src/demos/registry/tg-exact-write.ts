import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-exact-write',
  title: 'Telegram #84: Đo trước, ghi sau',
  desc: 'Ghi nhị phân vào đúng một vùng nhớ vừa khít',
  order: 184,
  load: () => import('../TgExactWriteDemo'),
} satisfies DemoRegistration;
