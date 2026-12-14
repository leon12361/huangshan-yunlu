import {points,segments,names,icon,alertText,noticeURL} from './content.js'
import {projection,renderer} from './render.js'
import {build} from './model.js'

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const canvas=$('#model'), route=$('#route'), labels=$('#labels'), panel=$('#details'), frame=$('#viewport')
const ctx=route.getContext('2d'), overlay=$('#photoView'), about=$('#about'), profile=$('#profile')
const icons={sunrise:'dawn',sunset:'dusk',sun:'day',expand:'full',focus:'target',pin:'eye',playIcon:'play'}
for(const e of $$('svg:has(>use)')){
 const k=e.firstElementChild.getAttribute('href').slice(1)
 e.outerHTML=icon(icons[k]||k)
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const twopi=Math.PI*2
const color=i=>i===0?'#577d9c':i<3?'#f27b26':'#078c83'
const stationCol=i=>i===0?'#527799':i<=3?'#e07123':'#148679'
const lerp=(a,b,k)=>a+(b-a)*k
const smooth=k=>k*k*(3-2*k)
const signage=points.map((p,i)=>{
 const el=document.createElement('button')
 el.dataset.stop=i
 el.setAttribute('aria-label','查看'+p.name+'实景与介绍')
 el.className=i===3?'peak':i===0?'start':i===9?'end':''
 el.innerHTML=(i===3?icon('mountain'):i===0?'<em>起</em>':i===9?'<em>终</em>':'')+p.name+(i===3?'<small>1,860 m</small>':'')
 labels.append(el)
 return el
})
let w=0,h=0,dpr,cam,tween,mode='all',current=-1,focusLight=1,mix=[0,1,0],lightAnim
let paths,stops,draw,projected=[],pins=[],view,photos,tagged=true,hover=-1,pending=0,hiResTimer
let playing=false,lap=0,playStart=0,playElapsed=0,paused=false,selectedPhoto=0
const compact=()=>w<770||h<560,phone=()=>w<770
const short=(i)=>points[i].short||points[i].name
const getSegment=i=>short(i)+' 至 '+short(i+1)
const dock=()=>{const r=$('.dock').getBoundingClientRect(); return r.height?r:{top:h-(document.body.classList.contains('wide')?0:99),height:0}}
const fmt=k=>Math.round(k*100)/100
const status=s=>{$('#live').textContent=s}
const setStyle=(el,o)=>Object.assign(el.style,o)

function createProfile(){
 const ys=[38,31,15,4,12,20,15,16,30,40]
 let markup='<svg viewBox="0 0 900 46" preserveAspectRatio="none" aria-hidden="true"><defs>'
 for(let i=0;i<3;i++){
  const col=color([0,1,4][i])
  markup+='<linearGradient id="grad'+i+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+col+'" stop-opacity=".26"/><stop offset="1" stop-color="'+col+'" stop-opacity=".025"/></linearGradient>'
 }
 markup+='</defs>'
 const shape=[[.27,.64],[.12,.73],[.28,.44],[.25,1.3],[.32,.7],[1.18,.52],[.4,.68],[.4,.76],[.4,.67]]
 for(let i=0;i<9;i++){
  const x=i*100, [f,g]=shape[i],a=ys[i],b=ys[i+1],c=color(i),key=i===0?0:i<3?1:2
  const line='M'+x+' '+a+' L'+(x+31)+' '+lerp(a,b,f)+' '+(x+67)+' '+lerp(a,b,g)+' '+(x+100)+' '+b
  markup+='<path d="'+line+' V46 H'+x+'Z" fill="url(#grad'+key+')"/><path data-edge="'+i+'" d="'+line+'" stroke="'+c+'" stroke-width="2.25" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" fill="none" '+(i?'':'stroke-dasharray="3 5"')+'/>'
 }
 profile.innerHTML=markup+'</svg>'+points.map((p,i)=>'<button data-stop="'+i+'" class="'+(i===3?'is-peak':'')+'" style="left:'+i*10+'%;--tone:'+stationCol(i)+'" title="查看'+p.name+'"><i class="knot" style="top:'+(ys[i]+3)+'px"></i>'+short(i)+'</button>').join('')+segments.map((s,i)=>'<button data-section="'+i+'" class="section-hit" aria-label="放大查看'+getSegment(i)+'路况" title="'+getSegment(i)+' · '+s.land+'" style="left:'+(i*10+6.5)+'%"></button>').join('')
}
createProfile()
function homeView(){
 const bottom=dock().top-(h<496?8:phone()?(h<661?85:124):53)
 const top=phone()?(h<496?54:h<661?105:150):Math.max(72,h*.109)
 const room=Math.max(102,bottom-top)
 const scale=Math.min((w-(phone()?18:Math.min(185,w*.14)))/20.93,room/11.12)
 return {yaw:0,pitch:.49,scale,cx:w*.5,cy:top+room*.50+scale*2.12,x:0,y:0,z:0}
}
function focusView(kind,num) {
 const ph=phone()&&h>495, isPoint=kind==='spot'
 const tar=isPoint?[stops[num]]:paths[num]
 const x=tar.map(a=>a[0]), y=tar.map(a=>a[1]), z=tar.map(a=>a[2])
 const mid=a=>(Math.max(...a)+Math.min(...a))/2
 const width=w-(ph?0:panel.offsetWidth+52),right=ph?0:w<1050?24:45
 const ceil=h<496?64:phone()?114:compact()?74:99, bottom=ph?panel.getBoundingClientRect().top-22:dock().top-42
 const height=Math.max(105,bottom-ceil), cx=w-width/2-right,cy=ceil+height/2
 let yaw=(isPoint?[-.18,-.21,-.30,-.14,.35,.55,.30,.17,.44,.21]:[-.2,-.07,-.21,.12,.44,.39,.23,.22,.23])[num]
 let pitch=isPoint?.49:num===0?.84:num===5?.60:.56
 const tgt={pitch,yaw,x:mid(x),y:mid(y)+(isPoint?(num===3?.44:.16):0),z:mid(z),cx,cy,scale:1}
 const proj=projection(tgt), ids=tar.map(proj.map)
 const ranges=axis=>Math.max(...ids.map(p=>p[axis]))-Math.min(...ids.map(p=>p[axis]))
 const fit=Math.min((width-44)/(ranges(0)+1.28),height/(ranges(1)+1.45))
 tgt.scale=Math.max(homeView().scale*1.12,Math.min(isPoint?height/2.78:height/3.0,fit,isPoint?265:240))
 return tgt
}
function fitRotation(){
 if(mode!=='all'||!stops)return
 const base=homeView()
 if(cam.scale>base.scale*1.055||Math.abs(cam.cx-base.cx)>10)return
 const si=Math.sin(cam.pitch),co=Math.cos(cam.pitch),sn=Math.sin(cam.yaw),cs=Math.cos(cam.yaw)
 const radius=si*Math.hypot(10.43*sn,6.09*cs)
 const maxy=radius+.57*co
 const peaks=[[0,7,-3],[-6.5,4.8,-2.95],[3.9,5.9,-2.66],[8.7,3,-.4],[-8.4,3,-1],[4.9,5.7,-2.6],[-3.3,5.4,-3.6],[-1.2,6.3,-3.9],[2.1,5,-4.3],[7.25,3.75,-1.9]]
 const miny=Math.min(-radius,...peaks.map(([x,y,z])=>si*(x*sn+z*cs)-co*y))
 const top=h<496?58:phone()?132:Math.max(84,h*.1),bottom=dock().top-(h<496?12:phone()?128:55)
 const s=Math.min(base.scale,(bottom-top)/(maxy-miny))
 cam.scale=Math.max(s,base.scale*.45)
 cam.cy=(top+bottom-cam.scale*(miny+maxy))/2
}
function cameraTo(target,ms=760){
 const from={...cam}
 target.yaw=from.yaw+Math.atan2(Math.sin(target.yaw-from.yaw),Math.cos(target.yaw-from.yaw))
 tween={from,target,start:performance.now(),duration:reduced?1:ms}
 invalidate()
}
function light(i){
 if(focusLight!==i)lightAnim={from:mix.slice(),to:[0,1,2].map(v=>+(v===i)),start:performance.now(),duration:reduced?1:920}
 focusLight=i
 for(const b of $$('[data-time]'))b.setAttribute('aria-pressed',+b.dataset.time===i)
 $('#dawn').style.opacity=+(i===0);$('#dusk').style.opacity=+(i===2)
 document.documentElement.dataset.sky=names[i]
 invalidate()
}
function invalidate(){
 if(!pending)pending=requestAnimationFrame(tick)
}
function tick(now){
 pending=0
 if(!draw)return
 if(playing){
  let elapsed=now-playStart
  if(elapsed>=5900){if(lap===8){stopTour();overview();status('已抵达慈光阁，漫游结束。');return}
   lap++;travel(lap)
  }
 }
 if(tween){
   const t=clamp((now-tween.start)/tween.duration,0,1),s=smooth(t)
   for(const k of Object.keys(tween.target))cam[k]=lerp(tween.from[k],tween.target[k],s)
   if(t>=1)tween=null
 }
 if(lightAnim){
   const t=clamp((now-lightAnim.start)/lightAnim.duration,0,1)
   mix=lightAnim.from.map((v,i)=>lerp(v,lightAnim.to[i],smooth(t)))
   if(t>=1)lightAnim=null
 }
 const updating=!!(tween||lightAnim||grabbing||zooming)
 view=projection(cam)
 if(!playing||updating||!prevStill){
   draw(view,w,h,mix,updating)
   updateScene()
 }
 prevStill=!updating
 annotation()
 if(tween||lightAnim||playing)invalidate()
}
let prevStill=false, zooming=false
function updateScene(){
 projected=paths.map(l=>l.map(view.map))
 pins=stops.map(view.map)
 const s=cam.scale,o=view.map([0,-.72,0])
 setStyle($('#shadow'),{left:o[0]+'px',top:o[1]+'px',width:(s*2*Math.hypot(10.4*Math.cos(cam.yaw),6*Math.sin(cam.yaw)))+'px',height:(s*2*Math.sin(cam.pitch)*Math.hypot(10.4*Math.sin(cam.yaw),6*Math.cos(cam.yaw)))+'px',transform:'translate(-50%,-50%)' })
 const mist=[[-6.6,.97,1.9,9,1.48,.32],[5.8,1.7,2.6,8,1.85,.27],[-.3,2.05,3.05,8.6,1.68,.21]]
 ;[...$('#mist').children].forEach((el,i)=>{
   const [x,y,z,wide,high,a]=mist[i],p=view.map([x,y,z])
   setStyle(el,{left:p[0]+'px',top:p[1]+'px',width:(wide*s)+'px',height:(high*s)+'px',opacity:a*clamp(2.2-s/homeView().scale,0,1)*clamp(p[2]*.7+.45,.16,1)})
 })
}
function pathDraw(line){
 ctx.beginPath();line.forEach(([x,y],j)=>j?ctx.lineTo(x,y):ctx.moveTo(x,y))
}
function stroke(path,c,width,dash=[]) {
 pathDraw(path);ctx.strokeStyle=c;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])
}
function circle(x,y,r,col,edge,width=2){
 ctx.beginPath();ctx.arc(x,y,r,0,twopi)
 if(col){ctx.fillStyle=col;ctx.fill()}
 if(edge){ctx.strokeStyle=edge;ctx.lineWidth=width;ctx.stroke()}
}
function routeArrow(x,y,angle,s){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle)
 ctx.beginPath();ctx.moveTo(-s*.64,-s*.52);ctx.lineTo(s*.45,0);ctx.lineTo(-s*.64,s*.52)
 ctx.strokeStyle='white';ctx.lineWidth=2.2;ctx.stroke();ctx.restore()
}
function along(line,pos){
 const n=(line.length-1)*pos, i=Math.min(line.length-2,Math.floor(n)),k=n-i
 return line[i].map((v,j)=>lerp(v,line[i+1][j],k))
}
function annotation(){
 if(!view)return
 ctx.clearRect(0,0,w,h)
 let order=projected.map((_,i)=>i)
 if(hover>=0)order.push(order.splice(order.indexOf(hover),1)[0])
 for(const i of order){
   const line=projected[i],hot=hover===i||(mode==='segment'&&i===current)
   const sz=(phone()?3.1:4.5)+(hot?2:0)+(mode!=='all'?1:0)
   ctx.save();ctx.lineJoin=ctx.lineCap='round'
   ctx.globalAlpha=mode==='all'||hot||(mode==='spot'&&(i===current||i===current-1))?1:.28
   if(!tagged)ctx.globalAlpha=.14
   ctx.shadowBlur=4;ctx.shadowColor='#12261daa';ctx.shadowOffsetY=1
   const dash=i?[]:[sz*1.35,sz*1.73]
   stroke(line,'#fffbe9',sz+(phone()?1.9:2.8),dash)
   ctx.shadowColor='transparent'
   stroke(line,color(i),sz,dash)
   if(i){
    const len=line.reduce((sum,a,j)=>sum+(!j?0:Math.hypot(a[0]-line[j-1][0],a[1]-line[j-1][1])),0)
    const count=Math.min(4,Math.floor(len/84))
    for(let n=1;n<=count;n++){
      const q=n/(count+1),a=along(line,q),b=along(line,q-.026)
      routeArrow(a[0],a[1],Math.atan2(a[1]-b[1],a[0]-b[0]),sz*.84)
    }
   }
   ctx.restore()
 }
 placeLabels()
 if(playing||paused){
   const progress=clamp(((playing?performance.now()-playStart:playElapsed)-370)/5090,0,1)
   const [x,y]=along(projected[lap],progress)
   circle(x,y,15,'#fff9');circle(x,y,9,color(lap),'white',3)
 }
}
const layout=[[-89,4],[-84,-26],[-65,-58],[0,-92],[60,-51],[-65,37],[1,-72],[91,-34],[77,-13],[72,26]]
function placeLabels(){
 if(!tagged){for(let el of signage)el.hidden=true;return}
 const occupied=[],ph=phone(),size=cam.scale,overview=mode==='all'
 const priority=overview?[3,0,9,2,7,1,4,5,6,8]:mode==='segment'?[current,current+1]:[current]
 const below=dock().top-10
 for(let i=0;i<10;i++)if(!priority.includes(i))signage[i].hidden=true
 for(const i of priority){
   const [x,y]=pins[i],el=signage[i],active=!overview
   el.classList.toggle('selected',active&&mode==='spot')
   el.hidden=!tagged||x<-28||x>w+28||y<5||y>below+16
   if(el.hidden)continue
   const W=el.offsetWidth,H=el.offsetHeight
   let [a,b]=layout[i],k=ph?.58:Math.max(.85,Math.min(1.18,homeView().scale/47))
   if(active){
     a=(mode==='segment'?(i===current?-1:1):1)*(ph?59:108)
     b=(i===5?1:-1)*(ph?45:68)
   }else if(i===3)b=-Math.max(76,homeView().scale*1.06+37)/k
   if(ph&&overview&&w<=520){
     ;[a,b]=[[-32,42],[-43,-12],[-35,-45],[1,-60],[24,-44],[-35,26],[-10,-61],[49,-21],[35,12],[29,42]][i];k=1
   }
   const freeX=ph||overview?8:panel.offsetWidth+39
   const low=ph&&!overview&&h>495?panel.getBoundingClientRect().top-7:below
   let best=1e8,bx=0,by=0
   for(let [t,v] of [[a*k,b*k],[a*k,b*k-37],[a*k,b*k+37],[-a*k,b*k],[0,-68],[0,66],[-85,0],[86,0],[-63,48],[60,-50],[30,-100],[-80,-93],[18,98],[-55,85]]){
    let left=clamp(x+t-W*.5,freeX,w-W-8),top=clamp(y+v-H*.5,ph&&!overview&&h>495?112:ph?65:12,low-H)
    let score=Math.hypot(left+W*.5-x-a*k,top+H*.5-y-b*k)
    const boxes=[...occupied]
    if(!ph){
     boxes.push([w-77,h*.46-130,77,260],[w-439,0,439,h<771?70:90],[0,0,262,114])
     if(i===3&&overview&&w<1000&&y>88&&Math.abs(cam.yaw%twopi)<.35){
       bx=clamp(w*.46-W/2,268,w-W-11);by=clamp(y-H-43,75,below-H-4);best=0;break
     }
    }
    else if(!overview)boxes.push([w-51,113,53,145])
    for(const [l,u,width,height] of boxes)if(l<left+W+5&&l+width+5>left&&u<top+H+4&&u+height+4>top)score+=1200
    if(left<x+8&&left+W>x-8&&top<y+8&&top+H>y-8)score+=405
    if(score<best){bx=left;by=top;best=score}
   }
   if(best>1100&&overview){el.hidden=true;continue}
   occupied.push([bx,by,W,H]);el.style.transform='translate('+fmt(bx)+'px,'+fmt(by)+'px)'
   const endX=clamp(x,bx+9,bx+W-9),endY=clamp(y,by+7,by+H-7)
   ctx.save();ctx.shadowColor='#0a231cc9';ctx.shadowBlur=3
   stroke([[x,y],[endX,endY]],'#fffdf2',1.45)
   ctx.restore()
 }
 for(let i=0;i<pins.length;i++){
   const [x,y]=pins[i],show=priority.includes(i)
   if(!show&&mode!=='all')continue
   const r=(ph?4.2:6)+(i===3?1:0)
   ctx.save();ctx.shadowColor='#062c28bc';ctx.shadowBlur=5;ctx.shadowOffsetY=1
   circle(x,y,r,stationCol(i),'white',ph?2:2.6);ctx.restore()
   if(tagged&&(!overview||i===0||i===9))circle(x,y,r+4,null,'#ffffffac',1)
 }
}

function playerText(){
 const m=$('#mobilePlayer');m.hidden=!(playing||paused);m.innerHTML=icon(playing?'pause':'play');m.setAttribute('aria-label',playing?'暂停路线漫游':'继续路线漫游')
 const title=playing?'暂停漫游':paused?'继续漫游':'路线漫游'
 $('#playLabel').textContent=title
 $('#playStatus').textContent=mode==='all'?'全程概览':mode==='spot'?short(current):'第 '+(current+1)+' / 9 段'
 const play=$('#play')
 play.title=playing?'暂停漫游':paused?'继续漫游':'播放路线漫游'
 play.setAttribute('aria-label',play.title);play.innerHTML=icon(playing?'pause':'play')
 profile.querySelectorAll('[data-stop]').forEach((b,i)=>b.classList.toggle('is-on',mode==='spot'?i===current:mode==='segment'&&(i===current||i===current+1)))
 profile.querySelectorAll('[data-edge]').forEach((path,i)=>path.setAttribute('stroke-width',i===current&&mode==='segment'?4.5:2.25))
 const row=profile.parentElement
 if(row.scrollWidth>row.clientWidth){
  row.scrollTo({left:mode==='all'?0:profile.offsetWidth*(current*.1+(mode==='spot'?.05:.1))-row.clientWidth/2,behavior:reduced?'auto':'smooth'})
 }
}
function stopTour(){
 playing=false;paused=false;playElapsed=0
}
function travel(i){
 lap=i;playStart=performance.now();playElapsed=0;playing=true;paused=false
 choose('segment',i,true)
}
function toggleTour(){
 if(playing){
  playElapsed=performance.now()-playStart;paused=true;playing=false;playerText()
 }else if(paused){
  playStart=performance.now()-playElapsed;playing=true;paused=false;playerText();invalidate()
 }else travel(mode==='all'?0:Math.min(8,current))
}
function overview() {
 stopTour();mode='all';current=-1;panel.hidden=true
 document.body.classList.remove('with-details');status('全程概览')
 playerText();clearHover()
 cameraTo(homeView())
}
let gallery=[]
function imageContent(full=false){
 const item=gallery[selectedPhoto],label=selectedPhoto+1+' / '+gallery.length
 const img='<img decoding="async" src="photos/'+item.file+'" alt="'+item.title+'">'
 const controls='<button data-do="prevPic" class="prev round" aria-label="上一张实景照片">'+icon('prev')+'</button><button data-do="nextPic" class="next round" aria-label="下一张实景照片">'+icon('next')+'</button>'
 const credit='<a href="'+item.url+'" rel="noopener noreferrer" target="_blank">'+item.credit+icon('link',14)+'</a>'
 return '<div class="imageBox">'+(full?img:'<button class="openPic" data-do="photo" aria-label="放大实景照片">'+img+'</button>')+controls+'<span class="count">'+icon('camera',15)+label+'</span><button class="round quit" data-do="'+(full?'dismissPhoto':'home')+'" aria-label="'+(full?'关闭大图':'关闭详情')+'">'+icon('close')+'</button></div><div class="byline"><span>'+item.title+'</span>'+credit+'</div>'
}
function updatePicture(){
 $('#imageArea').innerHTML=imageContent()
 if(overlay.open)$('#photoBody').innerHTML=imageContent(true)
}
function panelHTML(kind,i){
 const spot=kind==='spot',p=points[i],s=segments[i]
 const first=spot?[i,p.photo]:s.pic
 gallery=[photos[first[0]][first[1]],photos[first[0]][1-first[1]]]
 if(!spot){
  const x=first[0]===i?i+1:i
  gallery.push(...photos[x])
 }
 selectedPhoto=0
 for(const it of gallery){const photo=new Image();photo.src='photos/'+it.file}
 const warn=spot?i===5:[4,5].includes(i)
 const title=spot?p.name:short(i)+'<b>—</b>'+short(i+1)
 const facts=spot?'<div class="subline">'+p.line+'</div>':'<div class="facts"><span>'+icon('clock',17)+s.time+'</span><span>'+icon(i===0?'bus':'mountain',18)+s.land+'</span></div>'
 const link=spot?'<button class="toStop" data-section="'+Math.min(i,8)+'">'+icon('route')+(i<9?'查看到'+short(i+1)+'的路况':'回看最后一段路况')+'</button>':'<button class="toStop" data-stop="'+(i+1)+'">'+icon('camera')+'看'+short(i+1)+'实景</button>'
 const previous='<button data-do="back" class="step" aria-label="'+(spot?'上一景点':'上一段')+'" '+(i===0?'disabled':'')+'>'+icon('prev')+'</button>'
 const next='<button data-do="forward" class="step" aria-label="'+(spot?'下一景点':'下一段')+'" '+(i===(spot?9:8)?'disabled':'')+'>'+icon('next')+'</button>'
 return '<div id="imageArea">'+imageContent()+'</div><div class="content"><div class="cattag">'+(spot?icon(i===0?'bus':i===9?'flag':'mountain')+p.role:icon(['dawn','day','dusk'][s.light])+names[s.light]+'光影 <i></i> '+s.mode)+'</div><h2>'+title+'</h2>'+facts+'<p>'+(spot?p.desc:s.desc)+'</p>'+(spot?'':'<div class="way">'+s.via+'</div>')+
 (warn?'<div class="warning">'+alertText+' <a target="_blank" rel="noopener" href="'+noticeURL+'">查看通告</a></div>':'')+
 '<button class="footinfo" data-do="info">'+icon('info',15)+(spot?'行程与出行提示':'模拟路况 · 用时仅供参考')+'</button></div><div class="cardActions">'+previous+link+next+'</div>'
}
function choose(kind,i,auto=false){
 if(!draw||!photos||i<0||i>=(kind==='spot'?10:9))return
 if(!tagged)toggleLabels()
 if(!auto)stopTour()
 current=i;mode=kind;clearHover();panel.innerHTML=panelHTML(kind,i);panel.hidden=false;panel.scrollTop=0
 document.body.classList.add('with-details')
 light(kind==='spot'?(i<=2?0:i<5?1:2):segments[i].light)
 cameraTo(focusView(kind,i))
 playerText()
 status(kind==='spot'?points[i].name+'，'+points[i].line:getSegment(i)+'，'+segments[i].land)
}
function sectionAt(x,y,threshold=13) {
 let min=threshold**2, id=-1
 for(let k=0;k<projected.length;k++){
   const a=projected[k]
   for(let i=1;i<a.length;i++){
    const [xx,yy]=a[i-1],dx=a[i][0]-xx,dy=a[i][1]-yy
    const t=clamp(((x-xx)*dx+(y-yy)*dy)/(dx*dx+dy*dy||1),0,1)
    const d=(x-xx-dx*t)**2+(y-yy-dy*t)**2
    if(d<min){min=d;id=k}
   }
 }
 return id
}
function stopAt(x,y){
 return pins.findIndex(([a,b])=>Math.hypot(x-a,y-b)<(phone()?13:10))
}
function clearHover(){
 hover=-1;$('#tip').style.display='none';frame.style.cursor=''
}
function overTrail(e){
 if(e.pointerType==='touch'||grabbing||!view||playing)return
 const x=e.clientX,y=e.clientY
 let station=stopAt(x,y)
 const idx=e.target.closest('button')||station!==-1?-1:sectionAt(x,y)
 if(idx!==hover){hover=idx;annotation()}
 if(idx>=0){
  const tip=$('#tip')
  tip.textContent=short(idx)+' — '+short(idx+1)+' · '+segments[idx].land
  setStyle(tip,{display:'block',left:clamp(x,130,w-130)+'px',top:Math.max(50,y-20)+'px'})
  frame.style.cursor='zoom-in'
 }else{
  clearHover()
  if(station!==-1)frame.style.cursor='pointer'
 }
}
let pointers=new Map(),grabbing=false,last,dragDist=0,pinch,dragStart,mouseButton=0
function zoom(factor,px=cam.cx,py=cam.cy){
 const old=cam.scale,next=clamp(old*factor,homeView().scale*.58,Math.max(375,homeView().scale*6.6))
 const t=next/old
 if(mode==='all'){
  cam.cx=px+(cam.cx-px)*t;cam.cy=py+(cam.cy-py)*t
 }
 cam.scale=next
 boundPan()
}
function boundPan(){
 const s=cam.scale
 if(mode==='all'){
  cam.cx=clamp(cam.cx,.10*w-s*8.5,w*.90+s*8.5)
  cam.cy=clamp(cam.cy,.18*h-s*1.6,h*.78+s*6.9)
 }else{
  cam.cx=clamp(cam.cx,.15*w,.94*w);cam.cy=clamp(cam.cy,.10*h,.85*h)
 }
}
function scaleBy(factor,x,y){
 if(!draw)return
 if(playing)toggleTour()
 tween=null;zoom(factor,x,y);zooming=true;invalidate();clearTimeout(hiResTimer)
 hiResTimer=setTimeout(()=>{zooming=false;invalidate()},140)
}
frame.onwheel=e=>{e.preventDefault();scaleBy(Math.exp(-clamp(e.deltaY,-150,150)*.0019),e.clientX,e.clientY)}
frame.oncontextmenu=e=>e.preventDefault()
frame.addEventListener('dblclick',e=>{if(e.target===frame&&sectionAt(e.clientX,e.clientY)===-1)overview()})
frame.addEventListener('pointerdown',e=>{
 if(e.target.closest('button')||!draw)return
 const q=[e.clientX,e.clientY]
 pointers.set(e.pointerId,q)
 frame.setPointerCapture(e.pointerId)
 if(pointers.size===1){dragStart=q;dragDist=0;mouseButton=e.button}
 else {dragDist=100;pinch=distance()}
 last=q;clearHover()
})
function distance(){
 const [a,b]=[...pointers.values()];return Math.max(8,Math.hypot(a[0]-b[0],a[1]-b[1]))
}
frame.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId)){overTrail(e);return}
 const x=e.clientX,y=e.clientY,[px,py]=pointers.get(e.pointerId)
 dragDist=Math.max(dragDist,Math.hypot(x-dragStart[0],y-dragStart[1]))
 if(dragDist<4)return
 if(playing)toggleTour()
 tween=null;grabbing=true
 frame.classList.add('grabbing')
 pointers.set(e.pointerId,[x,y])
 if(pointers.size>=2){
  const [a,b]=[...pointers.values()],d=distance()
  zoom(d/pinch,(a[0]+b[0])/2,(a[1]+b[1])/2);pinch=d
  cam.cx+=(x-px)*.5;cam.cy+=(y-py)*.5;boundPan()
 }else if(mouseButton===2||e.shiftKey){
  cam.cx+=x-px;cam.cy+=y-py;boundPan()
 }else{
  cam.yaw-=(x-px)*.007
  cam.pitch=clamp(cam.pitch+(y-py)*.005,.13,1.47)
  fitRotation()
 }
 invalidate()
})
function pointerEnd(e){
 if(!pointers.has(e.pointerId))return
 pointers.delete(e.pointerId)
 if(!pointers.size){
  grabbing=false;frame.classList.remove('grabbing')
  if(dragDist<4&&e.type==='pointerup'){
   const x=e.clientX,y=e.clientY
   const i=stopAt(x,y),j=sectionAt(x,y,phone()?18:14)
   if(i>=0)choose('spot',i)
   else if(j>=0)choose('segment',j)
   else if(mode!=='all')overview()
  }
  invalidate()
 }
}
frame.addEventListener('pointerup',pointerEnd)
frame.addEventListener('pointercancel',pointerEnd)
frame.onpointerleave=()=>{if(!grabbing){clearHover();annotation()}}
function resize(){
 w=frame.clientWidth;h=frame.clientHeight;dpr=Math.max(1.5,Math.min(2.5,devicePixelRatio))
 route.width=Math.round(w*dpr);route.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)
 tween=null;cam=mode==='all'?homeView():focusView(mode,current)
 prevStill=false;invalidate()
}
window.addEventListener('resize',resize)

let audio,volume,birds
async function forest(){
 const button=$('#sound'),on=button.getAttribute('aria-pressed')!=='true'
 if(!audio){
  audio=new (window.AudioContext||window.webkitAudioContext)()
  volume=audio.createGain();volume.gain.value=0;volume.connect(audio.destination)
  const wind=audio.createBuffer(1,audio.sampleRate*5,audio.sampleRate),samples=wind.getChannelData(0)
  let last=0
  for(let i=0;i<samples.length;i++){last=last*.977+(Math.random()-.5)*.085;samples[i]=last}
  const src=audio.createBufferSource(),filter=audio.createBiquadFilter()
  src.buffer=wind;src.loop=true;filter.type='lowpass';filter.frequency.value=790
  src.connect(filter).connect(volume);src.start()
  const lfo=audio.createOscillator(),gain=audio.createGain()
  lfo.frequency.value=.115;gain.gain.value=364;lfo.connect(gain).connect(filter.frequency);lfo.start()
 }
 const chirp=()=>{
   if(button.getAttribute('aria-pressed')!=='true')return
   const hz=1450+Math.random()*990
   for(let n=0;n<3;n++){
    const osc=audio.createOscillator(),amp=audio.createGain(),t=audio.currentTime+.2*n
    osc.type='sine';osc.frequency.setValueAtTime(hz*(1+n*.06),t);osc.frequency.exponentialRampToValueAtTime(hz*1.37,t+.053)
    osc.frequency.exponentialRampToValueAtTime(hz*.87,t+.148)
    amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(.028,t+.022);amp.gain.exponentialRampToValueAtTime(.0001,t+.158)
    osc.connect(amp).connect(volume);osc.start(t);osc.stop(t+.19)
   }
   birds=setTimeout(chirp,4700+Math.random()*7300)
 }
 clearTimeout(birds)
 await audio.resume()
 volume.gain.setTargetAtTime(on?.27:0,audio.currentTime,.17)
 button.setAttribute('aria-pressed',on);button.title=on?'关闭山林声':'开启山林声';button.setAttribute('aria-label',button.title)
 button.innerHTML=icon(on?'volume':'mute')
 if(on)birds=setTimeout(chirp,440)
}
function fullIcon(){
 const full=!!document.fullscreenElement||document.body.classList.contains('wide')
 const b=$('#full');b.innerHTML=icon(full?'exit':'full');b.title=full?'退出全屏':'全屏';b.setAttribute('aria-label',b.title)
}
document.addEventListener('fullscreenchange',fullIcon)
async function full(){
 if(document.body.classList.contains('wide'))document.body.classList.remove('wide')
 else if(document.fullscreenElement)await document.exitFullscreen()
 else try{await document.documentElement.requestFullscreen()}catch{document.body.classList.add('wide')}
 fullIcon();resize()
}
function toggleLabels(){
 tagged=!tagged
 const b=$('#tags')
 b.setAttribute('aria-pressed',tagged);b.title=tagged?'隐藏标注':'显示标注';b.setAttribute('aria-label',b.title);b.innerHTML=icon(tagged?'eye':'hidden')
 annotation()
}
function changePic(by){selectedPhoto=(selectedPhoto+by+gallery.length)%gallery.length;updatePicture()}
const actions={
 plus:()=>scaleBy(1.26),minus:()=>scaleBy(.795),tags:toggleLabels,home:overview,
 sound:forest,full,play:toggleTour,
 info:()=>{if(playing)toggleTour();about.showModal()},
 dismiss:()=>about.close(),
 photo:()=>{if(playing)toggleTour();$('#photoBody').innerHTML=imageContent(true);overlay.showModal()},
 dismissPhoto:()=>overlay.close(),prevPic:()=>changePic(-1),nextPic:()=>changePic(1),
 back:()=>choose(mode,current-1),forward:()=>choose(mode,current+1)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b||!draw)return
 const d=b.dataset
 if('stop' in d)choose('spot',+d.stop)
 else if('section' in d)choose('segment',+d.section)
 else if('time' in d){if(playing)toggleTour();light(+d.time)}
 else actions[d.do]?.()
})
for(const pop of [overlay,about])pop.addEventListener('click',e=>{
 if(e.target===pop){const r=pop.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)pop.close()}
})
document.addEventListener('keydown',e=>{
 if(!draw||about.open)return
 if(overlay.open){if(e.key==='ArrowLeft')changePic(-1);if(e.key==='ArrowRight')changePic(1);return}
 if(['Escape','Home'].includes(e.key)){if(e.key==='Escape'&&document.body.classList.contains('wide')){full();return}overview()}
 if(e.key==='+'||e.key==='=')scaleBy(1.2)
 if(e.key==='-')scaleBy(1/1.2)
 if(e.target===frame&&e.key.startsWith('Arrow')){
  e.preventDefault();tween=null
  if(playing)toggleTour()
  cam.yaw+=e.key==='ArrowLeft'?.19:e.key==='ArrowRight'?-.19:0
  cam.pitch=clamp(cam.pitch+(e.key==='ArrowUp'?.11:e.key==='ArrowDown'?-.11:0),.13,1.47);fitRotation()
  invalidate()
 }
})
profile.onpointerover=e=>{
 const target=e.target.closest('[data-section]')
 if(target&&view){hover=+target.dataset.section;annotation()}
}
profile.onpointerout=()=>{if(view){hover=-1;annotation()}}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)toggleTour()})
async function start(){
 resize()
 const load=async(url,binary=false)=>{let r=await fetch(url);if(!r.ok)throw new Error(url);return binary?r.arrayBuffer():r.json()}
 const [terrain,lines,pictures,grain]=await Promise.all([load('assets/hills.bin',true),load('assets/trail.json'),load('photos/photos.json'),load('assets/grain.bin',true)])
 photos=pictures
 const {mesh,pts,stations}=build(terrain,lines)
 paths=pts;stops=stations;mesh.grain=new Uint8Array(grain)
 draw=renderer(canvas,mesh)
 canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
 canvas.addEventListener('webglcontextrestored',()=>{draw=renderer(canvas,mesh);invalidate()})
 $('#loading').hidden=true
 resize()
 document.fonts.ready.then(invalidate)
}
start().catch(e=>{
 console.error(e);$('#loading').innerHTML='<span>山体加载失败，请重试</span><button id="retry">重新加载</button>';$('#loading').style.pointerEvents='auto';$('#retry').onclick=()=>location.reload()
})

