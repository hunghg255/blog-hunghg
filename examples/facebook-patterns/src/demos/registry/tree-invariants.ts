import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tree-invariants',
  title: 'Kiểm tra cây khối',
  desc: 'Con trỏ cha, con, anh, em phải khớp và cây phải nối liền',
  order: 262,
  load: () => import('../TreeInvariantsDemo'),
} satisfies DemoRegistration;
