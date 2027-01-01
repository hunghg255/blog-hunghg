import{r as f,j as r}from"./index-DXw8zhSe.js";import{c as P}from"./tgGl-SQCWxw4F.js";import{S as T}from"./shared-4uyrjol6.js";const E=24,w=`#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec2 aVelocity;
layout(location = 2) in vec2 aLife;
out vec2 vPosition;
out vec2 vVelocity;
out vec2 vLife;
out float vAlpha;
uniform vec2 uSize;
uniform float uTime, uDelta, uPoint;
uniform vec3 uHole; // tâm và bán kính vùng đã mở

float random(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }

// Trường vận tốc lấy từ đạo hàm của một "độ cao" rồi xoay 90 độ: hạt chảy vòng quanh, không dồn cục
vec2 flow(vec2 p, float t) {
  vec2 slope = vec2(0.0);
  slope += vec2(0.050, 0.031) * cos(dot(p, vec2(0.050, 0.031)) + t * 1.3);
  slope += vec2(-0.037, 0.058) * cos(dot(p, vec2(-0.037, 0.058)) - t * 1.7);
  slope += vec2(0.091, -0.023) * cos(dot(p, vec2(0.091, -0.023)) + t * 0.9);
  return vec2(slope.y, -slope.x);
}

void main() {
  vec2 position = aPosition;
  vec2 velocity = aVelocity;
  vec2 life = aLife;
  life.x += uDelta / life.y;
  if (life.x >= 1.0) {
    // hết tuổi: sinh lại ở chỗ ngẫu nhiên. Lúc này độ mờ bằng 0 nên không ai thấy nó nhảy
    float id = float(gl_VertexID);
    position = uSize * vec2(random(vec2(id, uTime)), random(vec2(uTime, id + 7.0)));
    velocity = vec2(0.0);
    life = vec2(0.0, 0.6 + 1.6 * random(vec2(id + 3.0, uTime)));
  }
  velocity += flow(position, uTime + life.y) * 900.0 * uDelta;
  velocity *= exp(-3.0 * uDelta);
  vec2 away = position - uHole.xy;
  float edge = uHole.z - length(away);
  if (uHole.z > 0.0 && edge > -12.0) velocity += normalize(away + 0.01) * 600.0 * uDelta;
  position = mod(position + velocity * uDelta, uSize);

  vPosition = position;
  vVelocity = velocity;
  vLife = life;
  vAlpha = sin(life.x * 3.14159) * (edge > 0.0 && uHole.z > 0.0 ? 0.0 : 1.0);
  gl_PointSize = uPoint;
  vec2 clip = position / uSize * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`,N=`#version 300 es
precision mediump float;
in float vAlpha;
out vec4 color;
uniform vec3 uColor;
void main() {
  float a = vAlpha * smoothstep(0.5, 0.3, length(gl_PointCoord - 0.5));
  color = vec4(uColor * a, a);
}`;function B(n,{count:m,color:d}){const e=n.getContext("webgl2",{premultipliedAlpha:!0,antialias:!1});if(!e)return;const a=Math.min(2,devicePixelRatio),c=n.clientWidth,l=n.clientHeight;n.width=c*a,n.height=l*a;const{program:t,uniform:i}=P(e,w,N,["vPosition","vVelocity","vLife"]),s=Object.fromEntries(["uSize","uTime","uDelta","uPoint","uHole","uColor"].map(o=>[o,i(o)])),p=new Float32Array(m*E/4);for(let o=0;o<m;o++)p.set([Math.random()*c,Math.random()*l,0,0,Math.random(),.6+Math.random()*1.6],o*6);const h=[p,p.byteLength].map(o=>{const u=e.createBuffer(),g=e.createVertexArray();e.bindVertexArray(g),e.bindBuffer(e.ARRAY_BUFFER,u),e.bufferData(e.ARRAY_BUFFER,o,e.DYNAMIC_COPY);for(let y=0;y<3;y++)e.enableVertexAttribArray(y),e.vertexAttribPointer(y,2,e.FLOAT,!1,E,y*8);return{buffer:u,vao:g}});e.bindVertexArray(null),e.bindBuffer(e.ARRAY_BUFFER,null);let b=0,F=performance.now(),A=0,R=Math.random()*100,v;const S=()=>{const o=performance.now(),u=Math.min(.05,(o-F)/1e3);F=o,R+=u;const g=v?Math.max(.01,((o-v.startedAt)/450)**2*Math.hypot(c,l)):0;e.viewport(0,0,n.width,n.height),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),e.useProgram(t),e.uniform2f(s.uSize,c,l),e.uniform1f(s.uTime,R),e.uniform1f(s.uDelta,u),e.uniform1f(s.uPoint,2*a),e.uniform3f(s.uHole,v?.x??0,v?.y??0,g),e.uniform3f(s.uColor,...d),e.bindVertexArray(h[b].vao),e.bindBufferBase(e.TRANSFORM_FEEDBACK_BUFFER,0,h[1-b].buffer),e.beginTransformFeedback(e.POINTS),e.drawArrays(e.POINTS,0,m),e.endTransformFeedback(),e.bindBufferBase(e.TRANSFORM_FEEDBACK_BUFFER,0,null),e.bindVertexArray(null),b=1-b,(!v||g<Math.hypot(c,l)*1.1)&&(A=requestAnimationFrame(S))};return A=requestAnimationFrame(S),{reveal(o,u){v??={x:o,y:u,startedAt:performance.now()}},dispose(){cancelAnimationFrame(A);for(const{buffer:o,vao:u}of h)e.deleteBuffer(o),e.deleteVertexArray(u);e.deleteProgram(t)}}}const C="Hung thủ là ông quản gia, và con mèo biết chuyện đó từ đầu phim.";function V(){const[n,m]=f.useState(6e3),[d,e]=f.useState(0),[a,c]=f.useState(0),[l,t]=f.useState(!0);return f.useEffect(()=>{let i=0,x=performance.now(),s=requestAnimationFrame(function p(){i++;const h=performance.now();h-x>=1e3&&(c(Math.round(i*1e3/(h-x))),i=0,x=h),s=requestAnimationFrame(p)});return()=>cancelAnimationFrame(s)},[]),r.jsxs("div",{className:"page",children:[r.jsx("h1",{children:"Hạt tự sống trên GPU"}),r.jsx("p",{className:"hint",children:"Bấm vào đám hạt để mở, lỗ hổng toả ra từ đúng chỗ bấm. Tăng số hạt lên và nhìn khung hình mỗi giây."}),r.jsxs("div",{className:"toolbar",children:[r.jsxs("label",{className:"switch",children:[n.toLocaleString("vi-VN")," hạt",r.jsx("input",{type:"range",min:1e3,max:12e4,step:1e3,value:n,onChange:i=>m(Number(i.target.value))})]}),r.jsx("button",{className:"primary",onClick:()=>e(i=>i+1),children:"Che lại"})]}),r.jsx(j,{count:n,onUnsupported:()=>t(!1)},`${d}-${n}`),r.jsxs("div",{className:"stats",children:[r.jsx(T,{label:"khung hình mỗi giây",value:a||"…"}),r.jsx(T,{label:"byte JavaScript gửi sang GPU mỗi khung",value:"< 100"})]}),!l&&r.jsx("p",{className:"err",children:"Trình duyệt này không có WebGL2, chữ được che bằng một lớp mờ."})]})}function j({count:n,onUnsupported:m}){const d=f.useRef(null),e=f.useRef(void 0),[a,c]=f.useState();f.useEffect(()=>(e.current=B(d.current,{count:n,color:[.72,.74,.8]}),e.current||m(),()=>e.current?.dispose()),[n,m]);const l=(t,i)=>{a||(e.current?.reveal(t,i),c({x:t,y:i}))};return r.jsxs("div",{className:`tgsp ${a?"open":""}`,style:{"--x":`${a?.x??0}px`,"--y":`${a?.y??0}px`},role:"button",tabIndex:0,"aria-label":a?void 0:"Nội dung bị che, bấm để mở",onClick:t=>{const i=t.currentTarget.getBoundingClientRect();l(t.clientX-i.left,t.clientY-i.top)},onKeyDown:t=>{(t.key==="Enter"||t.key===" ")&&l(t.currentTarget.clientWidth/2,t.currentTarget.clientHeight/2)},children:[r.jsx("p",{"aria-hidden":!a,children:C}),r.jsx("canvas",{ref:d})]})}export{V as default};
