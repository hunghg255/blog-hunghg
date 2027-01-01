import{r as p,j as m}from"./index-9xVFi-Lv.js";import{c as b}from"./tgGl-SQCWxw4F.js";import{S as C}from"./shared-BzFFtAX8.js";const A=`#version 300 es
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
precision mediump float;
in vec2 vCenter;
in float vAlpha;
out vec4 color;
uniform sampler2D uImage;
uniform vec2 uGrid;
void main() {
  if (vAlpha <= 0.0) discard;
  // mỗi hạt vẽ đúng mẩu ảnh của ô mình, nên lúc chưa bay thì ghép lại liền như ảnh gốc
  color = texture(uImage, vCenter + (gl_PointCoord - 0.5) / uGrid) * vAlpha;
}`,_=1900;function S(r){const t=r.getContext("webgl2",{premultipliedAlpha:!0,antialias:!1});if(!t)return;const{program:h,uniform:g}=b(t,A,P),o=Object.fromEntries(["uCanvas","uOrigin","uSize","uGrid","uTime","uCell","uDpr","uImage"].map(e=>[e,g(e)])),x=t.createVertexArray();let s=[],f=0;const i=()=>{const e=devicePixelRatio,a=r.clientWidth,l=r.clientHeight;r.width!==Math.round(a*e)&&(r.width=Math.round(a*e)),r.height!==Math.round(l*e)&&(r.height=Math.round(l*e));const u=performance.now();t.viewport(0,0,r.width,r.height),t.clearColor(0,0,0,0),t.clear(t.COLOR_BUFFER_BIT),t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.useProgram(h),t.bindVertexArray(x),t.uniform2f(o.uCanvas,a,l),t.uniform1f(o.uDpr,e),t.uniform1i(o.uImage,0);for(const n of s)t.bindTexture(t.TEXTURE_2D,n.texture),t.uniform2f(o.uOrigin,n.box.x,n.box.y),t.uniform2f(o.uSize,n.box.width,n.box.height),t.uniform2f(o.uGrid,...n.grid),t.uniform1f(o.uCell,n.cell),t.uniform1f(o.uTime,(u-n.startedAt)/1e3),t.drawArrays(t.POINTS,0,n.grid[0]*n.grid[1]);const d=s.filter(n=>u-n.startedAt>_);s=s.filter(n=>!d.includes(n));for(const n of d)t.deleteTexture(n.texture),n.done();f=s.length?requestAnimationFrame(i):0};return{burst(e,a,l=6e4){const u=Math.max(1.5,Math.sqrt(a.width*a.height/l)),d=[Math.ceil(a.width/u),Math.ceil(a.height/u)],n=t.createTexture();t.bindTexture(t.TEXTURE_2D,n),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,e),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE);const T=new Promise(R=>s.push({texture:n,box:a,grid:d,cell:u,startedAt:performance.now(),done:R}));return f||=requestAnimationFrame(i),{particles:d[0]*d[1],finished:T}},dispose(){cancelAnimationFrame(f);for(const e of s)t.deleteTexture(e.texture);s=[],t.deleteProgram(h),t.deleteVertexArray(x)}}}const E=[{id:1,text:"Tối nay xem phim không?",mine:!1},{id:2,text:"Có chứ! Phim gì?",mine:!0},{id:3,text:"Phim có ông tay đeo găng vàng, búng một cái là mọi thứ thành bụi.",mine:!1},{id:4,text:"À, tin này lỡ tay, xoá nhé",mine:!0},{id:5,text:"Mua vé rồi đó 🍿",mine:!1}],v={mine:"#2b6cb0",theirs:"#3a3a48",text:"#ffffff"};function M(r,t){const h=r.getBoundingClientRect(),g=document.createElement("canvas");g.width=Math.round(h.width*devicePixelRatio),g.height=Math.round(h.height*devicePixelRatio);const c=g.getContext("2d");c.scale(devicePixelRatio,devicePixelRatio),c.fillStyle=t?v.mine:v.theirs,c.beginPath(),c.roundRect(0,0,h.width,h.height,16),c.fill();const o=getComputedStyle(r);c.font=`${o.fontWeight} ${o.fontSize} ${o.fontFamily}`,c.fillStyle=v.text,c.textBaseline="alphabetic";const x=r.firstChild,s=document.createRange(),f=new Map;for(const{segment:e,index:a}of new Intl.Segmenter("vi",{granularity:"grapheme"}).segment(x.data)){s.setStart(x,a),s.setEnd(x,a+e.length);const l=s.getBoundingClientRect(),u=Math.round(l.top),d=f.get(u);d?d.text+=e:f.set(u,{text:e,left:l.left-h.left,bottom:l.bottom-h.top})}const i=c.measureText("g").fontBoundingBoxDescent;for(const e of f.values())c.fillText(e.text,e.left,e.bottom-i);return g}function N(){const r=p.useRef(null),t=p.useRef(null),h=p.useRef(void 0),g=p.useRef(new Map),[c,o]=p.useState(E),[x,s]=p.useState(0);p.useEffect(()=>(h.current=S(t.current),()=>h.current?.dispose()),[]);const f=i=>{const e=g.current.get(i.id);if(!e||i.gone)return;const a=r.current.getBoundingClientRect(),l=e.getBoundingClientRect();if(!matchMedia("(prefers-reduced-motion: reduce)").matches){const u=h.current?.burst(M(e,i.mine),{x:l.left-a.left,y:l.top-a.top,width:l.width,height:l.height});u&&s(u.particles)}o(u=>u.map(d=>d.id===i.id?{...d,gone:!0}:d))};return m.jsxs("div",{className:"page",children:[m.jsx("h1",{children:"Bấm vào tin để xoá"}),m.jsx("p",{className:"hint",children:"Mỗi hạt bụi là một mẩu ảnh của chính tin nhắn. Không có bộ đệm đỉnh nào, GPU tự suy ra hạt từ số thứ tự."}),m.jsxs("div",{className:"toolbar",children:[m.jsx("button",{className:"primary",onClick:()=>o(E),children:"Đặt lại tin nhắn"}),m.jsx("button",{onClick:()=>c.forEach(f),children:"Xoá hết"})]}),m.jsxs("div",{className:"tgdu",ref:r,children:[c.map(i=>m.jsx("div",{className:`tgdu-row ${i.gone?"gone":""}`,children:m.jsx("div",{children:m.jsx("button",{ref:e=>{e&&g.current.set(i.id,e)},className:i.mine?"mine":"",style:{background:i.mine?v.mine:v.theirs,color:v.text},onClick:()=>f(i),children:i.text})})},i.id)),m.jsx("canvas",{ref:t})]}),m.jsx("div",{className:"stats",children:m.jsx(C,{label:"số hạt của lần xoá gần nhất",value:x.toLocaleString("vi-VN")})})]})}export{N as default};
