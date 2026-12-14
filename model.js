import { Mesh } from './render.js'
const PI=Math.PI, tau=PI*2
const limit=v=>Math.max(0,Math.min(1,v)), clamp=v=>Math.min(255,Math.max(0,v|0))
let seed=122442
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const between=(a,b)=>a+(b-a)*rand()
const mult=(col,k)=>[col[0]*k,col[1]*k,col[2]*k]
const sunny=[[.83,.62,.38],[.86,.78,.58],[1.08,.52,.23]],ambient=[[.53,.59,.66],[.53,.62,.65],[.59,.46,.56]]
const lights=[[-.91,.40,-.16],[-.58,.75,.33],[.92,.29,-.27]]
const N=481,M=281,step=21/480,ox=10.5,oz=6.125
const cell=(x,z)=>Math.max(0,Math.min(N*M-1,Math.round((z+oz)/step)*N+Math.round((x+ox)/step)))
export function build(data,paths) {
 const mesh=new Mesh(),hills=new Uint8Array(data), heights=new Uint16Array(data), margin=new Float32Array(M*N).fill(100)
 const h=(x,z)=>heights[cell(x,z)*8]/7000
 const pts=paths.map(l=>l.map(([x,z,y])=>[x,y+.058,z]))
 const stations=[...pts.map(l=>l[0]),pts.at(-1).at(-1)]
 for (const [x,,z] of pts.flat()){
   const k=cell(x,z)
   for(let u=-9;u<=9;u++)for(let v=-9;v<=9;v++){
    const j=k+u+v*N,d=Math.hypot(x-((j%N)*step-ox),z-((j/N|0)*step-oz))
    if(d<margin[j])margin[j]=d
   }
 }
 let shade=[1,1,1],ao=1
 function illumination(x,z,exposed=0){
  const k=16*cell(x,z)
  shade=lights.map((_,i)=>Math.min(1,hills[k+11+i]/255+exposed))
  ao=Math.min(1,hills[k+14]/255+.12+exposed)
 }
 function ink(col,normal=[-.3,.94,.2],glow=0) {
  const [nx,ny,nz]=normal
  let a=[]
  for(let i=0;i<3;i++){
   const L=lights[i],direct=shade[i]*Math.max(0,nx*L[0]+ny*L[1]+nz*L[2])
   const amb=ao*(.93+.07*ny)
   a.push([0,1,2].map(k=>clamp(col[k]*(amb*ambient[i][k]+sunny[i][k]*direct+glow)+[6,9,10][k])))
  }
  return a
 }
 function p(x,y,z,col){return mesh.point(x,y,z,...col)}
 function face(a,b,c,d,col) {mesh.quad(p(...a,col),p(...b,col),p(...c,col),p(...d,col))}
 function box(x,y,z,w,H,d,col,bright=0) {
  const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2,t=y+H
  face([a,y,c],[b,y,c],[b,t,c],[a,t,c],ink(col,[0,0,-1],bright))
  face([a,y,e],[b,y,e],[b,t,e],[a,t,e],ink(col,[0,0,1],bright))
  face([a,y,c],[a,y,e],[a,t,e],[a,t,c],ink(col,[-1,0,0],bright))
  face([b,y,c],[b,y,e],[b,t,e],[b,t,c],ink(col,[1,0,0],bright))
  face([a,t,c],[b,t,c],[b,t,e],[a,t,e],ink(col,[0,1,0],bright))
 }
 function rod(a,b,r1,r2,col,n=5,glow=.04) {
   let bot=[],top=[]
   for(let i=0;i<n;i++){
    const t=i*tau/n,dx=Math.cos(t),dz=Math.sin(t),c=ink(col,[dx,.2,dz],glow)
    bot.push(p(a[0]+dx*r1,a[1],a[2]+dz*r1,c))
    top.push(p(b[0]+dx*r2,b[1],b[2]+dz*r2,c))
   }
   for(let i=0;i<n;i++){const j=(i+1)%n;mesh.quad(bot[i],bot[j],top[j],top[i])}
 }
 const trees=[]
 function dapple(x,z,r,strength) {
  const k=cell(x,z),n=Math.ceil(r/step)
  for(let dv=-n;dv<=n;dv++)for(let du=-n;du<=n;du++){
   const dd=(du*du+dv*dv)*step*step/(r*r)
   if(dd>1)continue
   const j=(k+du+dv*N)*16
   for(let t=2;t<11;t++)hills[j+t]*=1-(1-dd)*strength
  }
 }
 // The canopy has two scales. Woods fill the lower slopes, with isolated wind-shaped pines above.
 for(let k=0;k<19800;k++){
  const x=between(-10.35,10.35),z=between(-6,6),j=cell(x,z),y=h(x,z),coast=Math.hypot(x/10.4,z/6.05)
  if(coast>.993||margin[j]<.135||hills[j*16+15]<65||rand()>.4+.6*hills[j*16+15]/255-y*.102)continue
  if(stations.some(([a,,b],i)=>Math.hypot((x-a)*(.62+(i===7?.12:0)),z-b+.12)<(i===5?.21:i===0?.61:.50)))continue
  const sz=(.134+.25*rand()**1.5)*(.88+Math.sin(z*2+x)*.09+.12*rand())*(coast>.94?.64:1)*(y>3?.84:1)
  if(margin[j]<sz*.77||rand()<.12)continue
  const pine=rand()>.52||y>2.67
  trees.push([x,y,z,sz,pine])
  dapple(x,z,sz*.67,.47)
  dapple(x+sz*.26,z-.13*sz,sz*.49,.24)
 }
 for(const [x,,z] of stations)dapple(x,z-.12,.49,.5)
 // Surface cell diagonals follow the smoother edge to avoid crossing cliff faces.
 const grid=new Int32Array(N*M).fill(-1)
 for(let k=0;k<N*M;k++){
   const j=k*16,x=(k%N)*step-ox,z=(k/N|0)*step-oz
   if(Math.hypot(x/10.4,z/6.05)>1.002)continue
   grid[k]=mesh.point(x,heights[k*8]/7000,z,hills.subarray(j+2,j+5),hills.subarray(j+5,j+8),hills.subarray(j+8,j+11))
   mesh.u[grid[k]*24+15]=255-hills[j+15]*.72
   if(k<N||grid[k-1]<0||grid[k-N]<0||grid[k-N-1]<0)continue
   if(Math.abs(heights[k*8]-heights[(k-N-1)*8])<Math.abs(heights[(k-1)*8]-heights[(k-N)*8]))mesh.quad(grid[k-1],grid[k],grid[k-N],grid[k-N-1])
   else mesh.quad(grid[k],grid[k-N],grid[k-N-1],grid[k-1])
 }
 // Shallow gallery plinth with a turned edge and a fine brass inlay.
 shade=[1,1,1];ao=1
 const rim=[
 [0,.009,[54,74,52]],[1,.009,[71,91,61]],[1.002,-.045,[56,73,52]],
 [1.007,-.055,[166,154,120]],[1.008,-.105,[123,110,86]],[1.006,-.122,[74,82,72]],
 [1.004,-.34,[47,66,62]],[1.003,-.38,[51,66,61]],[1.003,-.4,[187,148,85]],
 [1.002,-.425,[187,151,93]],[1.001,-.455,[41,55,49]],[.992,-.515,[33,51,45]],[0,-.515,[29,40,38]]
 ]
 let last=[]
 for(const [r,y,c] of rim){
  const ring=[]
  for(let k=0;k<280;k++){
   const a=k*tau/280,x=Math.cos(a),z=Math.sin(a)
   ring.push(p(10.4*r*x,y,6.05*r*z,ink(c,[x,.33,z],.16)))
  }
  if(last.length)for(let k=0;k<ring.length;k++){const j=(k+1)%ring.length;mesh.quad(last[k],last[j],ring[j],ring[k])}
  last=ring
 }
 function tuft(x,y,z,w,t,c,n=6) {
   let edge=[], a0=rand()*tau
   const top=p(x,y+t,z,ink(mult(c,1.18),[-.1,1,.04],.02)),bot=p(x,y-.82*t,z,ink(mult(c,.52),[0,-1,0]))
   for(let m=0;m<n;m++){
    const a=a0+tau*m/n,dx=Math.cos(a),dz=Math.sin(a),r=w*between(.73,1.17)
    edge.push(p(x+dx*r,y+t*between(-.42,.37),z+dz*r*.91,ink(mult(c,between(.76,1.04)),[dx*.87,.42,dz*.87])))
   }
   for(let m=0;m<n;m++){
    const l=edge[m],r=edge[(m+1)%n]
    mesh.tri(l,r,top);mesh.tri(l,r,bot)
   }
 }
 const trunk=[75,56,38]
 for(const [x,y,z,s,pine] of trees){
  illumination(x,z,.155)
  let g=rand(),t=rand()<.051&&y<3? [165,116+g*48,42]:pine?[29+g*50,69+g*45,46+g*13]:[56+g*71,92+g*57,56+g*15]
  if(pine){
   const lean=between(-.26,.26)*s
   rod([x,y-.11,z],[x+lean,y+s*.88,z],.062*s,.026*s,trunk,3)
   for(let j=0;j<3;j++){
    const a=j*2.4+x*8,span=(2-j)*s*.107
    tuft(x+span*Math.cos(a)+lean*(.56+j*.2),y+s*(.51+j*.2),z+span*Math.sin(a),s*(.385-j*.068),s*(.158-j*.012),mult(t,.84+j*.128),6)
   }
  }else{
   tuft(x,y+s*.27,z,s*.52,s*.53,t,7)
   tuft(x-s*.20,y+s*.32,z+s*.22,s*.33,s*.31,mult(t,.97),6)
  }
 }
 function heroPine(x,y,z,s,sign) {
  illumination(x,z,.55)
  const v=(a,b,c)=>[x+a*s*sign,y+b*s,z+c*s]
  const stem=[v(0,-.14,0),v(.02,.22,0),v(-.12,.43,.03),v(-.05,.62,.04),v(.1,.78,.08),v(.06,.92,0)]
  for(let i=0;i<stem.length-1;i++)rod(stem[i],stem[i+1],s*(.069-.01*i),s*(.06-.01*i),trunk,7)
  const limbs=[[2,.96,.56,.05],[2,-.38,.56,.14],[3,.49,.72,-.04],[4,-.34,.81,-.12],[4,.28,.91,.14],[5,.04,1.01,0]]
  for(const [from,a,b,c] of limbs){
   const tip=v(a,b,c),mid=v(a*.68,b-.108,c)
   rod(stem[from],mid,.035*s,.022*s,trunk)
   rod(mid,tip,.023*s,.012*s,trunk)
   for(let i=0;i<12;i++){
    const q=v(a*between(.58,1.13)+between(-.18,.12),b+.045+between(-.055,.067),c+between(-.19,.16))
    tuft(...q,s*between(.12,.236),s*between(.052,.11),mult([52,99,49],between(.75,1.21)),8)
   }
  }
 }
 heroPine(5.86,3.59,.32,.87,1)
 for(const [x,z,s,o] of [[-8.4,-.54,.56,-1],[-2.13,.7,.58,-1],[-1.08,2.32,.54,1],[.2,1.09,.46,-1],[3.10,1.84,.53,-1],[-6.86,-2.56,.45,-1],[6.96,-1.29,.57,1],[-4.9,2.12,.53,1],[-2.3,3.98,.52,-1],[1.68,4.21,.50,1],[7.42,-1.45,.59,1]]) heroPine(x,h(x,z),z,s,o)

 // Build short flights of level-tread stairs and railings in world space.
 for(let s=0;s<pts.length;s++){
   const line=pts[s],bus=s===0
   const stride=bus?1:s===5?1:2
   let prev=[],edge=null
   for(let j=0;j<line.length-1;j+=stride){
    const a=line[j],b=line[Math.min(line.length-1,j+stride)]
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)
    if(len<.001)continue
    const ext=(bus?.153:s===5?.138:.104)/len
    const [x,y,z]=a;illumination(x,z,.25)
    let level=Math.max(a[1],b[1])-.027
    const at=(v,side,dy=0)=>[v[0]+dz*ext*side,(bus?v[1]-.02:level)+dy,v[2]-dx*ext*side]
    const stone=bus?[83,85,82]:mult([194,175,144],between(.88,1.12))
    const startL=at(a,-1),startR=at(a,1),endL=at(b,-1),endR=at(b,1)
    if(edge){startL[0]=edge[0][0];startL[2]=edge[0][2];startR[0]=edge[1][0];startR[2]=edge[1][2]}
    face(startL,endL,endR,startR,ink(stone,[0,1,0]))
    if(edge)face(edge[0],edge[1],startR,startL,ink([139,128,118],[0,.5,.4]))
    edge=[endL,endR]
    if(!bus){
     const low=b[1]>a[1]?a:b
     face(at(low,-1),at(low,1),at(low,1,-.15),at(low,-1,-.15),ink([101,97,88]))
    }
    for(let o of [-1,1]){
     face(at(a,o),at(b,o),at(b,o,-.18),at(a,o,-.18),ink([113,108,94]))
     if(j%(bus?5:4)===0&&(s===4||s===5||s===7||bus)){
      const top=at(a,o,.105)
      rod(at(a,o,-.03),top,.013,.014,[145,135,112])
      if(prev[o]){const t=prev[o];face([t[0],t[1]-.022,t[2]],t,top,[top[0],top[1]-.022,top[2]],ink([171,152,118]))}
      prev[o]=top
     }
    }
  }
 }
 const red=[154,57,31],tile=[55,62,61],cream=[234,217,183],gold=[224,172,65]
 function roof(x,y,z,w,d,H){
   for(let sign of [-1,1]){
    let last=[]
    for(let j=0;j<=22;j++){
     const f=j/11-1,k=Math.pow(Math.abs(f),5)
     const v=(l,m,n)=>[x+f*l*w/2,y+(m+.39*k*(1-m*.56))*H,z+sign*d/2*n]
     const line=[v(1,0,1),v(.87,.30,.48),v(.7,1,0)]
     if(last.length){
      for(let i=0;i<2;i++)face(last[i],line[i],line[i+1],last[i+1],ink(mult(tile,j%2?.94:1.44),[f*.25,.84,sign*.5],.09))
      const down=p=>[p[0],p[1]-H*.16,p[2]]
      face(last[0],line[0],down(line[0]),down(last[0]),ink(red,[0,.5,sign*.85],.18))
      face(last[2],line[2],down(line[2]),down(last[2]),ink(gold,[0,.8,.2],.18))
     }
     if(j===0||j===22){
      face([x+f*w/2,y,z],...line,ink(tile,[f*.6,.8,0],.08))
      face([x+f*w/2,y-.04,z],[x+f*w/2,y,z],line[2],[line[2][0],y,z],ink(tile))
     }
     last=line
    }
   }
 }
 function house(x,y,z,s,floors=1,temple=false){
  illumination(x,z,.20)
  box(x,y-.172*s,z,.95*s,.211*s,.59*s,[163,152,136])
  for(let f=0;f<floors;f++){
   let v=y+(.034+.258*f)*s,w=(.80-f*.126)*s,d=(.48-f*.105)*s
   const column=temple?[171,44,20]:[91,61,42]
   box(x,v,z,w,.229*s,d,temple?[220,152,68]:cream,.09)
   for(const o of [-1,1]){
    for(let l=-2;l<=2;l++){
     box(x+l*w*.187,v+.048*s,z+o*d*.503,w*.110,.129*s,.018*s,[36,48,51],.03)
     box(x+l*w*.187,v+.05*s,z+o*d*.53,w*.011,.117*s,.014*s,column,.12)
    }
    for(let l=0;l<=5;l++)box(x+(l/5-.5)*w,v,z+o*d*.603,.026*s,.238*s,.029*s,column,.16)
    box(x,v+.196*s,z+o*d*.62,w*1.13,.035*s,.024*s,column,.12)
   }
   box(x,v+.16*s,z+d*.66,s*.21,.078*s,s*.01,[44,48,40])
   for(let b=-1;b<=1;b++)box(x+b*.059*s,v+.181*s,z+d*.674,s*.028,s*.035,s*.01,gold,.2)
   roof(x,v+.22*s,z,w*1.42,d*1.51,.163*s)
  }
 }
 house(-7.34,1.18,.026,.93,2,true);house(-7.91,1.18,-.08,.51)
 house(-4.74,4.01,-1.76,.77)
 house(4.44,3.7,.03,.98,2,true);house(4.98,3.69,.02,.5,1)
 house(7.52,1.64,1.54,.80,1,true)
 house(4.52,.38,4.15,.96,2);house(3.91,.38,4.14,.56)
 house(-6.6,.33,3.49,.85);house(-7.08,.33,3.46,.5)
 // Coach with a white body and blue-green band by the exchange centre.
 const busX=-5.95
 box(busX,.36,3.91,.59,.228,.21,[230,236,222],.14)
 box(busX,.40,3.91,.61,.06,.22,[22,106,111],.14)
 box(busX+.3,.475,3.91,.016,.09,.21,[27,58,70])
 for(const sign of [-1,1]){
   for(let i=-3;i<=3;i++)box(busX+i*.08,.47,3.91+sign*.108,.069,.085,.012,[30,64,71])
   for(let i of [-1,1]) box(busX+i*.18,.335,3.91+sign*.099,.085,.089,.05,[32,34,31])
 }
 // Bright Summit weather observatory and radome.
 illumination(-.82,-3,.75)
 const a=-.85,b=-3.08
 box(a,6.02,b,.60,.389,.5,[215,207,188],.09)
 box(a,6.39,b,.62,.04,.51,[110,117,110])
 for(let i=-2;i<=2;i++){
   for(let j=0;j<2;j++)box(a+i*.099,6.08+j*.17,b+.252,.043,.113,.02,[37,68,78])
 }
 house(a-.48,6.05,b-.014,.46)
 rod([a,6.7,b],[a,7.04,b],.012,.005,[173,169,158],5)
 let old=[]
 for(let j=0;j<=11;j++){
   let ring=[],phi=(j/11-.5)*PI
   for(let i=0;i<20;i++){
    const angle=(i+(j%2)*.5)*tau/20,x=Math.cos(phi)*Math.cos(angle),z=Math.cos(phi)*Math.sin(angle),y=Math.sin(phi)
    ring.push(p(a+x*.281,6.645+y*.281,b+z*.281,ink(mult([248,251,252],between(.88,.99)),[x,y,z],.17)))
   }
   if(old.length)for(let i=0;i<20;i++){const l=(i+1)%20;mesh.quad(old[i],old[l],ring[l],ring[i])}
   old=ring
 }
 rod([-.27,6.05,-2.99],[-.27,6.84,-2.99],.015,.011,[175,164,150],6)
 face([-.27,6.84,-2.99],[.017,6.82,-3.06],[.017,6.65,-3.06],[-.27,6.66,-2.99],ink([237,50,29],[0,.75,.49],.32))
 return {mesh:mesh.finish(),pts,stations}
}
