import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'landmark-menu',
  title: 'Menu nhảy tới vùng trang',
  desc: 'Quét landmark ARIA, đặt tên theo aria-labelledby, giữ một main, roving tabindex và gõ chữ để nhảy tới mục',
  order: 160,
  load: () => import('../LandmarkMenuDemo'),
} satisfies DemoRegistration;
