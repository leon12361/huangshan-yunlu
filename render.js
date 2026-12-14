// The WebGL and CPU renderers share a single orthographic projection and indexed mesh.
// Each vertex stores XYZ + its colour under the three precomputed light fields.
export class Mesh {
  constructor() {
    this.buf=new ArrayBuffer(24*1100000);
    this.f=new Float32Array(this.buf); this.u=new Uint8Array(this.buf);
    this.i=new Uint32Array(3200000); this.n=0;this.m=0;
  }
  point(x,y,z,a,b,c) {
    const k=this.n++, o=k*6, p=k*24+12
    this.f[o]=x; this.f[o+1]=y; this.f[o+2]=z
    this.u[p]=a[0];this.u[p+1]=a[1];this.u[p+2]=a[2]
    this.u[p+4]=b[0];this.u[p+5]=b[1];this.u[p+6]=b[2]
    this.u[p+8]=c[0];this.u[p+9]=c[1];this.u[p+10]=c[2]
    return k
  }
  tri(a,b,c){this.i[this.m++]=a;this.i[this.m++]=b;this.i[this.m++]=c}
  quad(a,b,c,d){this.tri(a,b,d);this.tri(b,c,d)}
  finish(){
    if(this.m>this.i.length||this.n*24>this.buf.byteLength)throw new Error('Geometry limit exceeded')
    this.buf=this.buf.slice(0,24*this.n);this.u=new Uint8Array(this.buf);this.f=new Float32Array(this.buf);this.i=this.i.slice(0,this.m)
    return this
  }
}
export function projection(camera) {
 const {yaw,pitch,scale,cx,cy,x,y,z}=camera,
   C=Math.cos(yaw), S=Math.sin(yaw), A=Math.cos(pitch), B=Math.sin(pitch),
   U=[C,0,-S], V=[B*S,-A,B*C], W=[A*S,B,A*C],
   ox=cx-(C*x-S*z)*scale, oy=cy-(B*S*x-A*y+B*C*z)*scale
 return {U,V,W,ox,oy,scale, map:([x,y,z])=>[ox+scale*(C*x-S*z),oy+scale*(V[0]*x-A*y+V[2]*z),W[0]*x+B*y+W[2]*z]}
}
const vert=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 dawn;
layout(location=2) in vec3 day;
layout(location=3) in vec3 dusk;
uniform vec4 rowX,rowY,rowZ;
uniform vec3 timeMix,haze;
out vec3 color;
out vec3 stone;
layout(location=4) in float material;
void main(){
 stone=vec3(.61*pos.xz+vec2(.37*pos.z,.44*pos.y-.51*pos.z),material);
 stone.y+=.061*pos.x;
 vec4 v=vec4(pos,1.);
 float dep=dot(rowZ,v);
 gl_Position=vec4(dot(rowX,v),dot(rowY,v),-dep*.04,1.);
 vec3 lit=day*timeMix.y+dawn*timeMix.x+dusk*timeMix.z;
 color=mix(lit,haze,clamp(.047-.017*dep,.0,.27));
}`
const frag=`#version 300 es
precision highp float;
in vec3 color;
in vec3 stone;
uniform sampler2D grain;
out vec4 outputColor;
void main(){
 float val=texture(grain,stone.xy).r-.5;
 float tint=1.+val*stone.z*1.5;
 outputColor=vec4(color*tint,1.);
}`
function gpu(gl,mesh) {
 const program=gl.createProgram()
 function compile(src,type){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s)
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s)); gl.attachShader(program,s)}
 compile(vert,gl.VERTEX_SHADER);compile(frag,gl.FRAGMENT_SHADER);gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.u,gl.STATIC_DRAW)
 for(let l=0;l<4;l++){gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,3,l?gl.UNSIGNED_BYTE:gl.FLOAT,!!l,24,l?8+l*4:0)}
 gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,1,gl.UNSIGNED_BYTE,true,24,15)
 const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,512,512,0,gl.RED,gl.UNSIGNED_BYTE,mesh.grain)
 gl.generateMipmap(gl.TEXTURE_2D)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.i,gl.STATIC_DRAW)
 const [rx,ry,rz,tm,hz]=['rowX','rowY','rowZ','timeMix','haze'].map(k=>gl.getUniformLocation(program,k))
 gl.enable(gl.DEPTH_TEST)
 return ({U,V,W,scale,ox,oy},w,h,mix,fog)=>{
  gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight); gl.clearColor(0,0,0,0)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  gl.uniform4f(rx,...U.map(a=>a*2*scale/w),ox*2/w-1);gl.uniform4f(ry,...V.map(a=>-a*2*scale/h),1-oy*2/h);gl.uniform4f(rz,...W,0)
  gl.uniform3fv(tm,mix);gl.uniform3fv(hz,fog.map(v=>v/255))
  gl.drawElements(gl.TRIANGLES,mesh.m,gl.UNSIGNED_INT,0)
 }
}
// A depth-buffered software rasterizer keeps the same 3D landscape interactive
// in embedded browsers which disable hardware graphics.
function raster(canvas,mesh) {
 const ctx=canvas.getContext("2d")
 const {n,f,u,i,m}=mesh, xs=new Float32Array(n),ys=new Float32Array(n),zs=new Float32Array(n),rgb=new Uint32Array(n)
 const uvA=new Float32Array(n),uvB=new Float32Array(n)
 for(let k=0;k<n;k++){
   uvA[k]=(f[6*k]*.61+f[6*k+2]*.37)*512+8192
   uvB[k]=(f[6*k+1]*.44+f[6*k+2]*.10+f[6*k]*.061)*512+8192
 }
 let pixels,depth,raw
 return ({U,V,W,scale,ox,oy},w,h,[a,b,c],fog)=>{
  const wide=canvas.width, high=canvas.height,ratio=wide/w
  if(!pixels||raw.width!==wide||raw.height!==high){
   raw=ctx.createImageData(wide,high);pixels=new Uint32Array(raw.data.buffer);depth=new Float32Array(wide*high)
  }
  depth.fill(-99);pixels.fill(0);scale*=ratio;ox*=ratio;oy*=ratio
  for(let k=0;k<n;k++){
   let p=k*6,x=f[p],y=f[p+1],z=f[p+2],q=k*24+12,d=W[0]*x+W[1]*y+W[2]*z,t=Math.max(0,.047-.017*d)
   xs[k]=ox+scale*(U[0]*x+U[2]*z);ys[k]=oy+scale*(V[0]*x+V[1]*y+V[2]*z);zs[k]=d
   let red=(u[q]*a+u[q+4]*b+u[q+8]*c)*(1-t)+fog[0]*t,green=(u[q+1]*a+u[q+5]*b+u[q+9]*c)*(1-t)+fog[1]*t,blue=(u[q+2]*a+u[q+6]*b+u[q+10]*c)*(1-t)+fog[2]*t
   rgb[k]=0xff000000|((blue|0)<<16)|((green|0)<<8)|(red|0)
  }
  for(let k=0;k<m;k+=3){
   const p=i[k],q=i[k+1],r=i[k+2],x=xs[p],y=ys[p],X=xs[q],Y=ys[q],xx=xs[r],yy=ys[r]
   const x0=Math.max(Math.ceil(Math.min(x,X,xx)),0),x1=Math.min(Math.floor(Math.max(x,X,xx)),wide-1)
   if(x0>x1)continue
   const y0=Math.max(Math.ceil(Math.min(y,Y,yy)),0),y1=Math.min(Math.floor(Math.max(y,Y,yy)),high-1)
   if(y0>y1)continue
   const u1=X-x,v1=Y-y,u2=xx-x,v2=yy-y,det=u1*v2-u2*v1
   if(Math.abs(det)<.00001)continue
   const da=v2/det,db=-v1/det,dc=-u2/det,dd=u1/det,d=zs[p],e=zs[q]-d,g=zs[r]-d
   const P=rgb[p],Q=rgb[q],R=rgb[r],rock=u[24*p+15]*(ratio>=1.2?.0047/255:0)
   for(let j=y0;j<=y1;j++){
    let s=(x0-x)*da+(j-y)*dc,t=(x0-x)*db+(j-y)*dd,offset=j*wide+x0
    for(let l=x0;l<=x1;l++,offset++,s+=da,t+=db){
     if(s<-.0001||t<-.0001||s+t>1.0001)continue
     const z=d+e*s+g*t;if(z<=depth[offset])continue
     depth[offset]=z;const o=1-s-t
     let shade=1
     if(rock>0){
      const a=(uvA[p]*o+uvA[q]*s+uvA[r]*t)&511,b=(uvB[p]*o+uvB[q]*s+uvB[r]*t)&511
      shade+=(mesh.grain[a+b*512]-128)*rock
     }
     const cr=Math.min(255,((P&255)*o+(Q&255)*s+(R&255)*t)*shade),cg=Math.min(255,((P>>8&255)*o+(Q>>8&255)*s+(R>>8&255)*t)*shade),cb=Math.min(255,((P>>16&255)*o+(Q>>16&255)*s+(R>>16&255)*t)*shade)
     pixels[offset]=0xff000000|(cr|0)|(cg<<8)|(cb<<16)
    }
   }
  }
  ctx.putImageData(raw,0,0)
 }
}
export function renderer(canvas,mesh) {
 const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:"low-power"})
 let draw=gl?gpu(gl,mesh):raster(canvas,mesh)
 return (view,w,h,mix,moving)=>{
   const hi=Math.min(2.2,Math.max(devicePixelRatio,1.65),2800/Math.max(w,h))
   const ratio=moving?Math.min(hi,gl?.92:.66):hi
   const width=Math.round(w*ratio),height=Math.round(h*ratio)
   if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
   let fog=[191+51*mix[2],211-42*mix[2],221-71*mix[2]]
   draw(view,w,h,mix,fog)
 }
}
