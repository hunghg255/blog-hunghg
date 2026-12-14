import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'ime-composition',
  title: 'Gõ bộ gõ trong Draft.js',
  desc: 'Để trình duyệt tự sửa DOM khi gõ ghép, ghi lại lá bị sửa, chốt sau 20 ms rồi vẽ lại',
  order: 200,
  load: () => import('../ImeCompositionDemo'),
} satisfies DemoRegistration;
