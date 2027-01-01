import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-sparse-list',
  title: 'Telegram #80: Cuộn thẳng tới năm 2019',
  desc: 'Thư viện 120.000 ảnh, chỉ tải chỗ dừng lại',
  order: 180,
  load: () => import('../TgSparseListDemo'),
} satisfies DemoRegistration;
