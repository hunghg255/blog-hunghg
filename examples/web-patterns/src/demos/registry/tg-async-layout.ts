import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-async-layout',
  title: 'Telegram #67: Tính bố cục chữ ở worker',
  desc: '3.000 tin nhắn, luồng chính đứng bao lâu',
  order: 167,
  load: () => import('../TgTextLayoutDemo'),
} satisfies DemoRegistration;
