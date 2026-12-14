import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'spotlight-four-blinds',
  title: 'Che mờ cả trang trừ một phần tử',
  desc: 'Bốn tấm che, mép lẻ, đệm âm, phần tử sticky; một lớp clip-path evenodd',
  order: 305,
  load: () => import('../SpotlightDemo'),
} satisfies DemoRegistration;
