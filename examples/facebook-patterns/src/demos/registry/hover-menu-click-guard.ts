import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'hover-menu-click-guard',
  title: 'Menu mở khi rê chuột, nuốt click 250ms',
  desc: 'Rê vào đã mở thì click ngay sau đó không được đóng lại, nhưng khe 8px và cú chọn nhanh trong menu là cái giá',
  order: 310,
  load: () => import('../HoverMenuDemo'),
} satisfies DemoRegistration;
