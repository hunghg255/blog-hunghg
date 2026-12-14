import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'error-sampler',
  title: 'Lọc lỗi JS có trọng số bù',
  desc: 'Cửa sổ trượt theo dấu vân tay, trọng số và chuỗi lỗi trước',
  order: 255,
  load: () => import('../ErrorSamplerDemo'),
} satisfies DemoRegistration;
