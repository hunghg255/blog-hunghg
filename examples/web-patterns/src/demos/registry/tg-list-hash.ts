import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-list-hash',
  title: 'Telegram #49: Hỏi “danh sách này còn đúng không?”',
  desc: 'Gửi một con số, nhận lại “chưa đổi gì” thay vì cả danh sách',
  order: 149,
  load: () => import('../TgListHashDemo'),
} satisfies DemoRegistration;
