import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'data-context',
  title: 'Gom ngữ cảnh log theo cây DOM',
  desc: 'data-ft gần nhất thắng, mã đường đi nối dần, menu tách lớp vẫn giữ ngữ cảnh nhờ data-ownerid',
  order: 174,
  load: () => import('../DataContextDemo'),
} satisfies DemoRegistration;
