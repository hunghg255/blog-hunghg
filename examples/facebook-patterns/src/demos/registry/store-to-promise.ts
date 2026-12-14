import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'store-to-promise',
  title: 'Đổi store thành Promise',
  desc: 'Đăng ký trước rồi mới đọc, có huỷ và hết giờ',
  order: 282,
  load: () => import('../StorePromiseDemo'),
} satisfies DemoRegistration;
