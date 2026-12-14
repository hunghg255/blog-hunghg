import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'draft-move-block',
  title: 'Di chuyển block trong cây Draft.js',
  desc: 'Sửa bảy con trỏ, vị trí trong danh sách con không lệch một ô',
  order: 289,
  load: () => import('../MoveBlockDemo'),
} satisfies DemoRegistration;
