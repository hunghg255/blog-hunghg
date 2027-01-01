import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-date-format',
  title: 'Telegram #75: Giờ gửi của 2.000 tin',
  desc: 'Giá của việc dựng Intl.DateTimeFormat',
  order: 175,
  load: () => import('../TgDateFormatDemo'),
} satisfies DemoRegistration;
