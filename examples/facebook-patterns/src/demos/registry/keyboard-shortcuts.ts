import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'keyboard-shortcuts',
  title: 'Phím tắt theo lớp',
  desc: 'Modal đẩy một lớp phím tắt mới, đóng thì bật lại lớp trang; bỏ qua phím khi đang gõ',
  order: 134,
  load: () => import('../KeyboardShortcutsDemo'),
} satisfies DemoRegistration;
