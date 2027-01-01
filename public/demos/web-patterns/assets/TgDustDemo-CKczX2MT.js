import{r as x,j as h}from"./index-DXw8zhSe.js";import{c as R}from"./tgGl-SQCWxw4F.js";import{S as C}from"./shared-4uyrjol6.js";const A=`#version 300 es
precision highp float;
uniform vec2 uCanvas, uOrigin, uSize, uGrid;
uniform float uTime, uCell, uDpr;
out vec2 vCenter;
out float vAlpha;

float random(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }

void main() {
  // không có bộ đệm nào: số thứ tự đỉnh tự nói nó là ô nào trong lưới
  float id = float(gl_VertexID);
  vec2 cell = vec2(mod(id, uGrid.x), floor(id / uGrid.x));
  vCenter = (cell + 0.5) / uGrid;

  // vệt tan đi từ trái sang phải, lởm chởm một chút cho đỡ thẳng hàng
  float t = max(0.0, uTime - vCenter.x * 0.55 - random(cell) * 0.12);
  float angle = random(cell + 1.7) * 6.28318;
  vec2 kick = vec2(cos(angle), sin(angle)) * mix(20.0, 70.0, random(cell + 4.1));
  // ma sát làm vận tốc giảm theo hàm mũ; quãng đường là tích phân của nó, tính thẳng ra được
  vec2 moved = kick * (1.0 - exp(-2.2 * t)) / 2.2;
  moved += vec2(14.0, -38.0) * t * t; // gió đẩy lên và sang phải

  float span = mix(0.55, 1.15, random(cell + 9.3));
  vAlpha = 1.0 - smoothstep(span * 0.45, span, t);
  vec2 position = uOrigin + vCenter * uSize + moved;
  gl_PointSize = uCell * uDpr;
  gl_Position = vec4(position.x / uCanvas.x * 2.0 - 1.0, 1.0 - position.y / uCanvas.y * 2.0, 0.0, 1.0);
}`,P=`#version 300 es
precision highp float; // uGrid có ở cả hai shader, độ chính xác phải giống nhau thì mới nối được
in vec2 vCenter;
in float vAlpha;
out vec4 color;
uniform sampler2D uImage;
uniform vec2 uGrid;
void main() {
  if (vAlpha <= 0.0) discard;
  // mỗi hạt vẽ đúng mẩu ảnh của ô mình, nên lúc chưa bay thì ghép lại liền như ảnh gốc
  color = texture(uImage, vCenter + (gl_PointCoord - 0.5) / uGrid) * vAlpha;
}`,S=1900;function _(r){const t=r.getContext("webgl2",{premultipliedAlpha:!0,antialias:!1});if(!t)return;const{program:a,uniform:m}=R(t,A,P),c=Object.fromEntries(["uCanvas","uOrigin","uSize","uGrid","uTime","uCell","uDpr","uImage"].map(i=>[i,m(i)])),g=t.createVertexArray();let l=[],f=0;const p=()=>{const i=devicePixelRatio,e=r.clientWidth,o=r.clientHeight;r.width!==Math.round(e*i)&&(r.width=Math.round(e*i)),r.height!==Math.round(o*i)&&(r.height=Math.round(o*i));const d=performance.now();t.viewport(0,0,r.width,r.height),t.clearColor(0,0,0,0),t.clear(t.COLOR_BUFFER_BIT),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.useProgram(a),t.bindVertexArray(g),t.uniform2f(c.uCanvas,e,o),t.uniform1f(c.uDpr,i),t.uniform1i(c.uImage,0);for(const n of l)t.bindTexture(t.TEXTURE_2D,n.texture),t.uniform2f(c.uOrigin,n.box.x,n.box.y),t.uniform2f(c.uSize,n.box.width,n.box.height),t.uniform2f(c.uGrid,...n.grid),t.uniform1f(c.uCell,n.cell),t.uniform1f(c.uTime,(d-n.startedAt)/1e3),t.drawArrays(t.POINTS,0,n.grid[0]*n.grid[1]);const u=l.filter(n=>d-n.startedAt>S);l=l.filter(n=>!u.includes(n));for(const n of u)t.deleteTexture(n.texture),n.done();f=l.length?requestAnimationFrame(p):0};return{burst(i,e,o=6e4){const d=Math.max(1.5,Math.sqrt(e.width*e.height/o)),u=[Math.ceil(e.width/d),Math.ceil(e.height/d)],n=t.createTexture();t.bindTexture(t.TEXTURE_2D,n),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,i),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE);const E=new Promise(b=>l.push({texture:n,box:e,grid:u,cell:d,startedAt:performance.now(),done:b}));return f||=requestAnimationFrame(p),{particles:u[0]*u[1],finished:E}},dispose(){cancelAnimationFrame(f);for(const i of l)t.deleteTexture(i.texture);l=[],t.deleteProgram(a),t.deleteVertexArray(g)}}}const T=[{id:1,text:"Tối nay xem phim không?",mine:!1},{id:2,text:"Có chứ! Phim gì?",mine:!0},{id:3,text:"Phim có ông tay đeo găng vàng, búng một cái là mọi thứ thành bụi.",mine:!1},{id:4,text:"À, tin này lỡ tay, xoá nhé",mine:!0},{id:5,text:"Mua vé rồi đó 🍿",mine:!1}],v={mine:"#2b6cb0",theirs:"#3a3a48",text:"#ffffff"};function y(r,t){const a=r.getBoundingClientRect(),m=document.createElement("canvas");m.width=Math.round(a.width*devicePixelRatio),m.height=Math.round(a.height*devicePixelRatio);const s=m.getContext("2d");s.scale(devicePixelRatio,devicePixelRatio),s.fillStyle=t?v.mine:v.theirs,s.beginPath(),s.roundRect(0,0,a.width,a.height,16),s.fill();const c=getComputedStyle(r);s.font=`${c.fontWeight} ${c.fontSize} ${c.fontFamily}`,s.fillStyle=v.text,s.textBaseline="alphabetic";const g=r.firstChild,l=document.createRange(),f=new Map;for(const{segment:i,index:e}of new Intl.Segmenter("vi",{granularity:"grapheme"}).segment(g.data)){l.setStart(g,e),l.setEnd(g,e+i.length);const o=l.getBoundingClientRect(),d=Math.round(o.top),u=f.get(d);u?u.text+=i:f.set(d,{text:i,left:o.left-a.left,bottom:o.bottom-a.top})}const p=s.measureText("g").fontBoundingBoxDescent;for(const i of f.values())s.fillText(i.text,i.left,i.bottom-p);return m}function N(){const r=x.useRef(null),t=x.useRef(null),a=x.useRef(void 0),m=x.useRef(new Map),[s,c]=x.useState(T),[g,l]=x.useState(0),[f,p]=x.useState(!0);x.useEffect(()=>(a.current=_(t.current),p(!!a.current),()=>a.current?.dispose()),[]);const i=e=>{const o=m.current.get(e.id);if(!o||e.gone)return;const d=r.current.getBoundingClientRect(),u=o.getBoundingClientRect();if(!matchMedia("(prefers-reduced-motion: reduce)").matches){const n=a.current?.burst(y(o,e.mine),{x:u.left-d.left,y:u.top-d.top,width:u.width,height:u.height});n&&l(n.particles)}c(n=>n.map(E=>E.id===e.id?{...E,gone:!0}:E))};return h.jsxs("div",{className:"page",children:[h.jsx("h1",{children:"Bấm vào tin để xoá"}),h.jsx("p",{className:"hint",children:"Mỗi hạt bụi là một mẩu ảnh của chính tin nhắn. Không có bộ đệm đỉnh nào, GPU tự suy ra hạt từ số thứ tự."}),h.jsxs("div",{className:"toolbar",children:[h.jsx("button",{className:"primary",onClick:()=>c(T),children:"Đặt lại tin nhắn"}),h.jsx("button",{onClick:()=>s.forEach(i),children:"Xoá hết"})]}),h.jsxs("div",{className:"tgdu",ref:r,children:[s.map(e=>h.jsx("div",{className:`tgdu-row ${e.gone?"gone":""}`,children:h.jsx("div",{children:h.jsx("button",{ref:o=>{o&&m.current.set(e.id,o)},className:e.mine?"mine":"",style:{background:e.mine?v.mine:v.theirs,color:v.text},onClick:()=>i(e),children:e.text})})},e.id)),h.jsx("canvas",{ref:t})]}),h.jsx("div",{className:"stats",children:h.jsx(C,{label:"số hạt của lần xoá gần nhất",value:g.toLocaleString("vi-VN")})}),!f&&h.jsx("p",{className:"err",children:"Trình duyệt này không có WebGL2, tin biến mất mà không có bụi."})]})}export{N as default};
