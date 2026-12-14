import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'connect-diagnosis',
  title: 'Hẹn giờ chẩn đoán sau khi kết nối',
  desc: 'Đứng xem thứ tự đăng ký topic và tạo phiên, hết giờ thì đếm lỗi theo từng bước',
  order: 209,
  load: () => import('../ConnectDiagnosisDemo'),
} satisfies DemoRegistration;
