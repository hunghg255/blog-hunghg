import{r as h,j as c}from"./index-SpwiGxI3.js";import{n as k}from"./tgPerf-3LFfQqSY.js";const A="attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }",b=`precision highp float;
uniform sampler2D image;
uniform vec2 canvas;
uniform vec2 center;
uniform vec2 size;
uniform float radius;
uniform float thickness;
uniform float index;
uniform float strength;

// âm ở trong, dương ở ngoài, 0 đúng ở mép
float edge(vec2 p) {
  vec2 q = abs(p) - size + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, canvas.y - gl_FragCoord.y);
  vec2 p = at - center;
  float d = edge(p);
  vec2 from = at;
  if (d < 0.0) {
    // mặt kính cong như một phần tư vòng tròn: dựng đứng ở mép, phẳng dần khi vào trong
    float slope = max(thickness + d, 0.0) / thickness;
    vec2 outward = vec2(edge(p + vec2(1.0, 0.0)) - d, edge(p + vec2(0.0, 1.0)) - d);
    vec3 normal = normalize(vec3(outward * slope, sqrt(1.0 - slope * slope)));
    vec3 ray = refract(vec3(0.0, 0.0, -1.0), normal, 1.0 / index);
    float height = d < -thickness ? thickness : sqrt(d * (-2.0 * thickness - d));
    from += ray.xy * (height + 8.0 * thickness) / -ray.z * strength;
    from = clamp(from, center - size + 0.5, center + size - 0.5);
  }
  vec3 color = texture2D(image, from / canvas).rgb;
  float inside = clamp(0.5 - d, 0.0, 1.0);
  // viền sáng mảnh và một lớp trắng rất mỏng
  float rim = smoothstep(2.0, 0.0, abs(d + 1.0)) * 0.35;
  gl_FragColor = vec4(mix(color, vec3(1.0), inside * (0.06 + rim)), 1.0);
}`;function _(o){const e=o.getContext("webgl",{antialias:!1});if(!e)return null;const n=e.createProgram();for(const[t,s]of[[e.VERTEX_SHADER,A],[e.FRAGMENT_SHADER,b]]){const d=e.createShader(t);e.shaderSource(d,s),e.compileShader(d),e.attachShader(n,d)}if(e.bindAttribLocation(n,0,"p"),e.linkProgram(n),!e.getProgramParameter(n,e.LINK_STATUS))throw new Error(e.getProgramInfoLog(n)||"không link được shader");e.useProgram(n),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0);const i=t=>e.getUniformLocation(n,t);return{setImage(t){e.bindTexture(e.TEXTURE_2D,e.createTexture());for(const s of[e.TEXTURE_WRAP_S,e.TEXTURE_WRAP_T])e.texParameteri(e.TEXTURE_2D,s,e.CLAMP_TO_EDGE);for(const s of[e.TEXTURE_MIN_FILTER,e.TEXTURE_MAG_FILTER])e.texParameteri(e.TEXTURE_2D,s,e.LINEAR);e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,t)},draw(t){e.viewport(0,0,o.width,o.height),e.uniform2f(i("canvas"),o.width,o.height),e.uniform2f(i("center"),t.x,t.y),e.uniform2f(i("size"),t.halfWidth,t.halfHeight),e.uniform1f(i("radius"),Math.min(t.radius,t.halfWidth,t.halfHeight)),e.uniform1f(i("thickness"),t.thickness),e.uniform1f(i("index"),t.index),e.uniform1f(i("strength"),t.strength),e.drawArrays(e.TRIANGLES,0,3)},dispose(){e.getExtension("WEBGL_lose_context")?.loseContext()}}}const l=720,m=380;function y(o){const e=new OffscreenCanvas(l*o,m*o),n=e.getContext("2d");n.scale(o,o);const i=n.createLinearGradient(0,0,l,m);for(const[t,s]of[[0,"#2b1055"],[.5,"#c2416c"],[1,"#ffb25b"]])i.addColorStop(t,s);n.fillStyle=i,n.fillRect(0,0,l,m),n.strokeStyle="rgb(255 255 255 / 0.28)";for(let t=0;t<l;t+=24)n.strokeRect(t+.5,-1,24,m+2);for(let t=0;t<m;t+=24)n.strokeRect(-1,t+.5,l+2,24);n.fillStyle="#fff",n.font="700 30px system-ui, sans-serif";for(const[t,s]of["Chữ và đường kẻ cong theo mép kính","Giữa tấm kính thì vẫn thẳng","Kéo tấm kính đi quanh để xem"].entries())n.fillText(s,40,90+t*100);return e}function P(){const o=h.useRef(null),e=h.useRef(null),[n,i]=h.useState({thickness:26,index:1.5,strength:.15}),[t,s]=h.useState({x:260,y:180}),[d,p]=h.useState(!1),a=Math.min(2,window.devicePixelRatio||1);h.useEffect(()=>{const r=_(o.current);if(!r)return p(!0);r.setImage(y(a)),e.current=r},[a]),h.useEffect(()=>{const r=requestAnimationFrame(()=>{const f={x:t.x*a,y:t.y*a,halfWidth:150*a,halfHeight:58*a,radius:58*a,index:n.index,thickness:n.thickness*a,strength:n.strength};e.current?.draw(f)});return()=>cancelAnimationFrame(r)},[t,n,a]);const u=r=>{if(r.type==="pointerdown")r.currentTarget.setPointerCapture(r.pointerId);else if(!r.buttons)return;const f=r.currentTarget.getBoundingClientRect();s({x:(r.clientX-f.left)/f.width*l,y:(r.clientY-f.top)/f.height*m})},g=(r,f,x,v,E)=>c.jsxs("label",{children:[f," ",c.jsx("input",{type:"range",min:x,max:v,step:E,value:n[r],onChange:T=>i(R=>({...R,[r]:Number(T.target.value)}))})," ",c.jsx("span",{children:k(n[r],2)})]});return c.jsxs("div",{className:"page",children:[c.jsx("h1",{children:"Kính lỏng trong một shader"}),c.jsx("p",{className:"hint",children:"Kéo trên ảnh để dời tấm kính. Chiết suất bằng 1 thì kính biến mất, chỉ còn viền sáng."}),d&&c.jsx("p",{className:"err",children:"Trình duyệt này không có WebGL."}),c.jsx("canvas",{ref:o,role:"img","aria-label":"Tấm kính kéo được trên nền ô lưới",className:"tglg",width:l*a,height:m*a,onPointerDown:u,onPointerMove:u}),c.jsxs("div",{className:"toolbar tglg-tools",children:[g("index","Chiết suất",1,2.2,.05),g("thickness","Bề rộng mép",4,58,1),g("strength","Độ bẻ",0,.75,.01)]})]})}export{P as default};
