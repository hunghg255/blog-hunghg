import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'runtime-keyframes',
  title: 'Sinh @keyframes lúc chạy',
  desc: 'Một thẻ style dùng chung, insertRule, ghi nhớ theo thân keyframes, chạy lại bằng reflow, hai cạm bẫy về class và animationend',
  order: 115,
  load: () => import('../RuntimeKeyframesDemo'),
} satisfies DemoRegistration;
