import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'request-streams',
  title: 'Luồng yêu cầu trên MQTT',
  desc: 'Hàng đợi khi mất mạng, gom lô có id, chia đôi lô quá to, xác nhận ba trạng thái và tự đăng ký lại',
  order: 154,
  load: () => import('../RequestStreamsDemo'),
} satisfies DemoRegistration;
