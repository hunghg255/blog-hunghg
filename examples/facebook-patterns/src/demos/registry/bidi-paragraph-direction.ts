import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'bidi-paragraph-direction',
  title: 'Hướng chữ cho từng đoạn (bidi)',
  desc: 'Ký tự mạnh đầu tiên, đoạn trung tính thừa hướng đoạn trước, chữ ngoài BMP bị bỏ qua, map hướng giữ nguyên object để memo',
  order: 106,
  load: () => import('../BidiDemo'),
} satisfies DemoRegistration;
