import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'eme-license',
  title: 'Xin license DRM qua EME',
  desc: 'Dò key system, dựng request license hai kiểu và chạy một vòng ClearKey thật trong trình duyệt',
  order: 148,
  load: () => import('../EmeLicenseDemo'),
} satisfies DemoRegistration;
