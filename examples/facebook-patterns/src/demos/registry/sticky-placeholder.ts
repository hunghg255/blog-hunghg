import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'sticky-placeholder',
  title: 'Placeholder vẫn hiện khi đã focus',
  desc: 'Nghe phím bỏ sót dán bằng chuột, tự điền, gán bằng JS',
  order: 298,
  load: () => import('../StickyPlaceholderDemo'),
} satisfies DemoRegistration;
