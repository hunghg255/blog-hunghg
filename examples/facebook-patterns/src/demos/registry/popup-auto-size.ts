import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'popup-auto-size',
  title: 'Popup tự co giãn theo nội dung',
  desc: 'Mở giữa cửa sổ cha, đo mỗi 100ms rồi resizeBy, chiều rộng không bao giờ co',
  order: 233,
  load: () => import('../PopupAutoSizeDemo'),
} satisfies DemoRegistration;
