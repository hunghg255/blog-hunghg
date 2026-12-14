import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'easing-algebra',
  title: 'Đại số của hàm easing',
  desc: 'out là phản chiếu của in, inOut ghép hai nửa, kẹp hai đầu cho đúng 0 và 1',
  order: 189,
  load: () => import('../EasingAlgebraDemo'),
} satisfies DemoRegistration;
