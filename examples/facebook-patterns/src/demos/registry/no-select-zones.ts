import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'no-select-zones',
  title: 'Chặn bôi đen chữ theo vùng',
  desc: 'Tổ tiên gần nhất quyết định, đếm chủ giữ, miễn ô soạn thảo',
  order: 300,
  load: () => import('../NoSelectDemo'),
} satisfies DemoRegistration;
