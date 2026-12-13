import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'subscription-bag',
  title: 'Túi huỷ đăng ký và menu vừa màn hình',
  desc: 'Nhận mọi kiểu huỷ, thêm sau khi thả thì huỷ ngay, giới hạn chiều cao tới đáy khung',
  order: 212,
  load: () => import('../SubscriptionBagDemo'),
} satisfies DemoRegistration;
