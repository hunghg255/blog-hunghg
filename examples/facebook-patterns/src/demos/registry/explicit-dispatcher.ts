import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'explicit-dispatcher',
  title: 'Đăng ký store tường minh',
  desc: 'Store chỉ nhận action khi có component dùng nó',
  order: 265,
  load: () => import('../ExplicitDispatcherDemo'),
} satisfies DemoRegistration;
