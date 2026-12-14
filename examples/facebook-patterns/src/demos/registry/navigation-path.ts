import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'navigation-path',
  title: 'Đường đi điều hướng cho log',
  desc: 'Trang nguồn, trang đích, ngăn xếp lớp phủ, điểm bấm sống qua lần tải lại trong 30 giây',
  order: 231,
  load: () => import('../NavPathDemo'),
} satisfies DemoRegistration;
