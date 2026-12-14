import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'debounce-core',
  title: 'Debounce chạy đầu',
  desc: 'Chạy cuối, chạy đầu, và khoảng chặn được kéo dài',
  order: 273,
  load: () => import('../DebounceCoreDemo'),
} satisfies DemoRegistration;
