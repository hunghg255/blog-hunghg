import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'deferred-module',
  title: 'Module tải lười giữ mức ưu tiên',
  desc: 'Chờ hay tải ngay, gọi lại đúng mức ưu tiên lúc gọi',
  order: 222,
  load: () => import('../DeferredModuleDemo'),
} satisfies DemoRegistration;
