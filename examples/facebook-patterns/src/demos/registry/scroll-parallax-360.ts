import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'scroll-parallax-360',
  title: 'Xoay ảnh 360 theo cuộn',
  desc: 'Lia góc nhìn theo vị trí khung, không vượt mép ảnh toàn cảnh',
  order: 286,
  load: () => import('../ScrollParallaxDemo'),
} satisfies DemoRegistration;
