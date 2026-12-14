import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'block-tree',
  title: 'Cây lá của khối chữ',
  desc: 'Chia khối theo decorator rồi theo kiểu chữ, so metadata bằng === nhờ bể dùng chung',
  order: 199,
  load: () => import('../BlockTreeDemo'),
} satisfies DemoRegistration;
