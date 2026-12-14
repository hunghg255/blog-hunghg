import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'on-attached',
  title: 'Chờ phần tử gắn vào DOM',
  desc: 'Một MutationObserver chung cho mọi lời chờ, tự tắt khi hết',
  order: 261,
  load: () => import('../OnAttachedDemo'),
} satisfies DemoRegistration;
