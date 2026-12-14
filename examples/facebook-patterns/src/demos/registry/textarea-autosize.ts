import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'textarea-autosize',
  title: 'Textarea tự giãn bằng ô gương',
  desc: 'Đo scrollHeight của một textarea ẩn, chép đủ thuộc tính chữ, thêm ba dấu chấm, so với field-sizing',
  order: 142,
  load: () => import('../TextareaAutosizeDemo'),
} satisfies DemoRegistration;
