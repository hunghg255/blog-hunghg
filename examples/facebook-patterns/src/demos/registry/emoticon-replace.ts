import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'emoticon-replace',
  title: 'Đổi :) thành emoji đúng lúc',
  desc: 'Biên trái phải không ăn ký tự, chờ con trỏ rời đi, bỏ qua entity',
  order: 190,
  load: () => import('../EmoticonReplaceDemo'),
} satisfies DemoRegistration;
