import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'viewport-bounds',
  title: 'Thanh cố định và cuộn tới phần tử',
  desc: 'Sổ thanh cố định bốn cạnh, cho phần tử hiện đủ mà không bị thanh xanh che, đo thanh cuộn',
  order: 176,
  load: () => import('../ViewportBoundsDemo'),
} satisfies DemoRegistration;
