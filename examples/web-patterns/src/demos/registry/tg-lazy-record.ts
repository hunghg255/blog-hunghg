import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-lazy-record',
  title: 'Telegram #76: Đọc ba trường, không parse cả tin',
  desc: 'Bản ghi nhị phân nhảy qua phần không cần',
  order: 176,
  load: () => import('../TgLazyRecordDemo'),
} satisfies DemoRegistration;
