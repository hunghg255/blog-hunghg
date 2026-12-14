import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'comparator-factories',
  title: 'Ghép hàm so sánh',
  desc: 'Null luôn ở cuối, hoà thì so tiếp, kiểm ba quy tắc của sort',
  order: 283,
  load: () => import('../ComparatorsDemo'),
} satisfies DemoRegistration;
