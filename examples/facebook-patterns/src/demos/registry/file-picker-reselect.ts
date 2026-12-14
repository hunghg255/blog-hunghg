import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'file-picker-reselect',
  title: 'Ô chọn tệp: chọn lại cùng tệp, bấm Huỷ',
  desc: "Clone input hay value = '', kiểm accept sau khi chọn",
  order: 299,
  load: () => import('../FilePickerDemo'),
} satisfies DemoRegistration;
