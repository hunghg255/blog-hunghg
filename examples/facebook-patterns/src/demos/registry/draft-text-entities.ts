import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'draft-text-entities',
  title: 'Ghép ô soạn thành chuỗi và range mention mà không lệch',
  desc: 'Thoát "@[" mọi lần chứ không chỉ lần đầu, và đo offset bằng code point trên chính chuỗi đã ghép',
  order: 320,
  load: () => import('../DraftTextDemo'),
} satisfies DemoRegistration;
