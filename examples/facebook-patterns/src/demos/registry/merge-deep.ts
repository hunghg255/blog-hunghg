import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'merge-deep',
  title: 'Gộp sâu có chiến lược mảng',
  desc: 'IndexByIndex, Clobber, Concat, giới hạn độ sâu và khoá __proto__',
  order: 264,
  load: () => import('../MergeDeepDemo'),
} satisfies DemoRegistration;
