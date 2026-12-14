import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'layer-hide-on-scroll',
  title: 'Đóng popover khi khung cuộn trôi đi',
  desc: 'Hai luật của Facebook đo khung popover, nên popover tràn ra ngoài đóng ngay ở lần cuộn đầu tiên',
  order: 311,
  load: () => import('../LayerScrollHideDemo'),
} satisfies DemoRegistration;
