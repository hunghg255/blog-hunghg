import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'deep-equals',
  title: 'So sâu: vị trí và tập hợp',
  desc: 'Hai hàm so sâu và những cặp bản gốc so sai',
  order: 272,
  load: () => import('../DeepEqualDemo'),
} satisfies DemoRegistration;
