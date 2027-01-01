import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-flat-map',
  title: 'Telegram #71: Bảng băm phẳng',
  desc: 'Map và hai typed array, đo ghi, tìm trúng, tìm trượt',
  order: 171,
  load: () => import('../TgFlatMapDemo'),
} satisfies DemoRegistration;
