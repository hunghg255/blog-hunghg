import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'deep-freeze',
  title: 'Đóng băng sâu và cập nhật sâu',
  desc: 'Object vòng, TypedArray, Map; setDeep dùng chung nhánh không đổi',
  order: 296,
  load: () => import('../DeepFreezeDemo'),
} satisfies DemoRegistration;
