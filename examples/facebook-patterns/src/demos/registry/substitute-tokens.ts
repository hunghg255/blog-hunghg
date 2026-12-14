import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'substitute-tokens',
  title: 'Thay token không lặp dấu câu',
  desc: 'Bỏ dấu câu của mẫu, chèn phần tử, luật biến âm',
  order: 270,
  load: () => import('../SubstituteTokensDemo'),
} satisfies DemoRegistration;
