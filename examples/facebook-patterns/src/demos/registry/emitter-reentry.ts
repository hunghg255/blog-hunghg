import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'emitter-reentry',
  title: 'EventEmitter khi đang phát',
  desc: 'Xoá hết, phát lồng, đăng ký cũ gỡ muộn',
  order: 290,
  load: () => import('../EmitterReentryDemo'),
} satisfies DemoRegistration;
