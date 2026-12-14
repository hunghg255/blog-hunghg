import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'json-rpc',
  title: 'JSON-RPC hai chiều',
  desc: 'Một lớp cho cả hai đầu kênh, mỗi request một trả lời',
  order: 274,
  load: () => import('../JsonRpcDemo'),
} satisfies DemoRegistration;
