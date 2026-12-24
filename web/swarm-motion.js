/* Evidence-driven animation. Bounded presentation field, never a scanner scheduler. */
(function(root){
'use strict';
const PRESETS={quiet:{duration:0,halfLife:0,max:0,particles:0},smooth:{duration:760,halfLife:1150,max:48,particles:4},vivid:{duration:1050,halfLife:1800,max:80,particles:8}};
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
function position(a,b,t){const u=ease(t);return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,angle:Math.atan2(b.y-a.y,b.x-a.x),u};}
function strength(age,halfLife){return halfLife>0?Math.pow(2,-Math.max(0,age)/halfLife):0;}
function gait(t,distance=100){
 const phase=clamp(t)*Math.max(2,Math.min(12,distance/13))*Math.PI*2;
 return Array.from({length:8},(_,i)=>{const side=i<4?-1:1,j=i%4,w=Math.sin(phase+((j+(side>0?1:0))%2)*Math.PI);return {side,j,swing:w*3.3,lift:Math.max(0,w)*2.1};});
}
class Field{
 constructor(){this.edges=new Map();}
 clear(){this.edges.clear();}
 deposit(e,now,preset='smooth'){
  const spec=PRESETS[preset]||PRESETS.smooth;
  if(!spec.max||!e||!e.from||!e.to||!Number.isFinite(now))return;
  const key=e.from+'>'+e.to,old=this.edges.get(key);
  this.edges.delete(key);this.edges.set(key,{from:e.from,to:e.to,worker:e.worker,seq:e.seq,at:now,weight:Math.min(3,1+(old?old.weight*strength(now-old.at,spec.halfLife):0))});
  while(this.edges.size>spec.max)this.edges.delete(this.edges.keys().next().value);
 }
 samples(now,preset='smooth'){
  const spec=PRESETS[preset]||PRESETS.smooth,out=[];
  for(const [k,e] of this.edges){const intensity=e.weight*strength(now-e.at,spec.halfLife);if(intensity<.07||now-e.at>spec.halfLife*4){this.edges.delete(k);continue;}out.push({...e,intensity:clamp(intensity)});}
  return out;
 }
 active(now,preset='smooth'){return this.samples(now,preset).length>0;}
}
function crawler(ctx,p,color,t,distance){
 const legs=gait(t,distance);ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);
 ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round';
 for(const l of legs){const x=-6+l.j*4,side=l.side;ctx.beginPath();ctx.moveTo(x,side*4.5);ctx.lineTo(x+2+l.swing*.6,side*(10-l.lift));ctx.lineTo(x-4+l.swing,side*(15-l.lift));ctx.stroke();}
 ctx.fillStyle='#14202c';ctx.strokeStyle=color;ctx.lineWidth=1.7;
 ctx.beginPath();ctx.ellipse(-4.7,0,8.4,6.8,0,0,Math.PI*2);ctx.fill();ctx.stroke();
 ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(5.2,0,6.2,5.2,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#152333';ctx.beginPath();ctx.ellipse(7,0,3.5,3.3,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f4fbff';ctx.fillRect(7,-2.4,1.8,1.5);ctx.fillRect(7,.8,1.8,1.5);
 ctx.restore();
}
function render(ctx,field,pulses,project,allowed,now,preset,colorFor,width,height,skin='original'){
 const spec=PRESETS[preset]||PRESETS.smooth;let drawn=0;
 if(!spec.max)return 0;
 const onscreen=p=>p&&p.x>=-35&&p.x<=width+35&&p.y>=-35&&p.y<=height+35;
 ctx.save();ctx.lineCap='round';
 for(const e of field.samples(now,preset)){
  if(!allowed(e.to)||!allowed(e.from))continue;const a=project(e.from),b=project(e.to);if(!a||!b||(!onscreen(a)&&!onscreen(b)))continue;
  const c=colorFor(e.worker);ctx.strokeStyle=c;ctx.globalAlpha=e.intensity*.11;ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.globalAlpha=e.intensity*.48;ctx.lineWidth=1.7;ctx.stroke();drawn++;
 }
 // At most one moving spider per worker, no movement between unrelated directories.
 let rank=0;
 const recent=new Map();for(const pulse of pulses)recent.set(pulse.event.worker,pulse);
 for(const p of [...recent.values()].slice(-12)){
  const e=p.event;if(!allowed(e.to)||(e.from&&!allowed(e.from)))continue;const b=project(e.to),a=e.from&&allowed(e.from)?project(e.from):null;if(!b||(!onscreen(a)&&!onscreen(b)))continue;
  const age=Math.max(0,now-p.start),t=clamp(age/spec.duration),c=colorFor(e.worker);
  if(a&&t<1){
   const head=position(a,b,t),tail=position(a,b,Math.max(0,t-.24));ctx.globalAlpha=.85;ctx.strokeStyle=c;ctx.lineWidth=3.2;ctx.beginPath();ctx.moveTo(tail.x,tail.y);ctx.lineTo(head.x,head.y);ctx.stroke();
   for(let i=1;i<=spec.particles;i++){const f=t-i*.025;if(f<0)break;const q=position(a,b,f);ctx.globalAlpha=(1-i/(spec.particles+1))*.82;ctx.fillStyle=c;ctx.beginPath();ctx.arc(q.x,q.y,1.8-i/(spec.particles+1),0,Math.PI*2);ctx.fill();}
   ctx.globalAlpha=1;
   if(skin==='original')crawler(ctx,head,c,t,Math.hypot(b.x-a.x,b.y-a.y));
   else characters.travel(ctx,p,head,b,t,now,skin,preset,rank++);
   drawn++;
  }else if(age<spec.duration+500){const f=clamp((age-spec.duration)/500);ctx.globalAlpha=(1-f)*.75;ctx.strokeStyle=c;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(b.x,b.y,5+f*14,0,Math.PI*2);ctx.stroke();}
 }
 ctx.restore();return drawn;
}
// Right-handed ground coordinates in character units. +Y points toward the face.
const SpiderRig=(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (x, lo=0, hi=1) => Math.max(lo, Math.min(x,hi));
  const smooth = x => clamp(x)**2*(3-2*clamp(x));
  const mix = (a,b,t) => a+(b-a)*t;
  const rotate = (x,y,angle) => [x*Math.cos(angle)+y*Math.sin(angle), y*Math.cos(angle)-x*Math.sin(angle)];
  const names = ['Idle','Walk','Explore','Probe','Discover','Listen','Maintain','Communicate','Think','Alert','Retract'];
  const angles = [0,0,-90,90,180,45,135];
  const anchors = Array.from({length:8},(_,i)=>{
    const j=i%4, side=i<4?-1:1;
    return {id:(side<0?'L':'R')+(j+1), side, group:(j+(side>0?1:0))%2,
      hip:[side*[36,48,48,36][j],[-32,-13,13,32][j],[38,34,30,22][j]],
      toe:[side*[94,110,96,62][j],[-72,-22,30,80][j],0]};
  });
  function camera(view) {
    const angle=angles[view]*Math.PI/180, top=view===1;
    const tilt=top?1:0.525, up=Math.sqrt(1-tilt**2);
    return (x,y,z)=>{
      const [u,d]=rotate(x,y,angle);
      return [u,d*tilt+(50-z)*up,d*up+(z-50)*tilt];
    };
  }
  // Horizontal coxa plus two links in the vertical plane through its tip and the planted toe.
  function solve(hip,toe,twist=0) {
    const dx=toe[0]-hip[0], dy=toe[1]-hip[1];
    const reach=Math.max(.01,Math.hypot(dx,dy)), nx=dx/reach, ny=dy/reach;
    const a=Math.min(12,reach*.33);
    const at=(r,z)=>[hip[0]+nx*r,hip[1]+ny*r,z];
    const joint=at(a,hip[2]+4);
    const h=joint[2]-toe[2], span=reach-a, d=Math.max(.01,Math.hypot(span,h));
    // Compliant telescoping shin keeps the effector locked even on long turns.
    const upper=33, lower=clamp(d*.58+10,37,62);
    const along=clamp((upper**2-lower**2+d*d)/(2*d),-upper,upper);
    const bend=Math.sqrt(Math.max(0,upper**2-along**2));
    const rise=bend*Math.cos(twist),offset=bend*Math.sin(twist);
    const knee=at(a+(along*span+rise*h)/d,joint[2]+(rise*span-along*h)/d);
    knee[0]-=ny*offset;
    knee[1]+=nx*offset;
    return [hip,joint,knee,toe];
  }
  function restToe(leg,x,y,yaw) {
    const [u,v]=rotate(leg.toe[0],leg.toe[1],yaw);
    return [x+u,y+v,0];
  }
  const neutral = () => ({speed:1,length:1,rate:1,bend:1,bounce:1,solo:-1,turn:.14});
  class Rig {
    constructor(state='Idle'){
      this.time=0;this.clock=0;this.stride=0;this.velocity=0;this.yaw=0;this.x=0;this.y=0;
      this.state=state;this.age=0;this.phase=0;
      this.weights=Object.fromEntries(names.map(s=>[s,+(state===s)]));
      this.feet=anchors.map(l=>({p:l.toe.slice(),swing:null}));
      this.reach=0;this.spring=0;this.lag=0;this.lagSpeed=0;
      this.settings=neutral();this.turnTime=0;this.soloTime=0;
      this.sweep=0;this.soloWeights=Array(8).fill(0);this.next=0;this.stepWait=0;this.settled=state==='Idle';
    }
    change(s){
      if(!names.includes(s)) throw Error('Unknown pose');
      this.state=s;this.age=0;this.phase=0;this.settled=false;
    }
    advance(seconds, settings=this.settings){
      this.settings=settings;
      if(!(seconds>0))return;
      const parts=Math.max(1,Math.ceil(seconds*120));
      for(let j=0;j<parts;j++) this.step(seconds/parts);
    }
    step(dt){
      const cfg=this.settings, w=this.weights;
      this.time+=dt;this.age+=dt;this.phase+=dt*cfg.rate;
      const blend=1-Math.exp(-dt*10);
      for(const k of names)w[k]=mix(w[k],+(k===this.state),blend);
      this.sweep+=dt*(.75*w.Explore+2*w.Listen+1.2*w.Probe);
      this.soloWeights=this.soloWeights.map((v,i)=>mix(v,+(cfg.solo===i),blend));
      const moving=w.Walk+w.Explore*.73;
      const solo=cfg.solo>=0;
      const goal=solo?0:moving*cfg.speed;
      this.velocity=mix(this.velocity,goal,1-Math.exp(-dt*8));
      if(this.velocity<.001)this.velocity=0;
      this.clock+=dt*(.44+.56*cfg.speed);
      this.turnTime+=dt*this.velocity;
      this.stride+=dt*this.velocity*1.72;
      const yawGoal=Math.sin(this.turnTime*1.72)*cfg.turn*moving;
      const last=this.yaw;
      this.yaw=mix(last,yawGoal,1-Math.exp(-dt*9));
      const steer=clamp((this.yaw-last)/dt,-.45,.45);
      const v=51*this.velocity;
      this.x+=Math.sin(this.yaw)*dt*v;this.y+=Math.cos(this.yaw)*dt*v;
      this.soloTime+=dt*cfg.speed;
      this.stepWait-=dt;
      const duration=clamp(.233/(.33+.67*cfg.speed),.115,.38);
      let swinging=false;
      for(const f of this.feet){
        if(!f.swing)continue;
        const a=f.swing;
        a.t=Math.min(1,a.t+dt/a.duration);
        const t=smooth(a.t);
        f.p=[mix(a.start[0],a.end[0],t),mix(a.start[1],a.end[1],t),a.lift*Math.sin(Math.PI*t)];
        if(a.t>=1){f.p=a.end;f.swing=null;}else swinging=true;
      }
      if(this.stepWait<=0 && !swinging) {
        const walking=this.velocity>.10;
        const lead=walking?duration*1.57:0;
        for(const [i,l] of anchors.entries()){
          if(l.group!==this.next)continue;
          const f=this.feet[i];
          const end=restToe(l,this.x+Math.sin(this.yaw)*lead*v,this.y+Math.cos(this.yaw)*lead*v,this.yaw+steer*lead);
          const delta=Math.hypot(end[0]-f.p[0],end[1]-f.p[1]);
          if(delta<(walking?2:.38))continue;
          f.swing={start:f.p.slice(),end,t:0,duration,lift:clamp(delta*.43,2,15)};
          swinging=true;
        }
        this.next=1-this.next;this.stepWait=duration*1.13;
      }
      const target=cfg.length*w.Maintain*(.62+.11*Math.sin(6*this.phase));
      const stiffness=12*cfg.rate;
      this.spring+=dt*((target-this.reach)*stiffness**2-(2.12-.50*cfg.bounce)*stiffness*this.spring);
      this.reach=clamp(this.reach+this.spring*dt,0,1.65);
      this.lagSpeed+=dt*((this.spring*.07-this.lag)*90-this.lagSpeed*10);
      this.lag+=this.lagSpeed*dt;
      if(this.state==='Retract' && this.reach<.004 && this.age>.55)this.change('Idle');
      const home=this.feet.every((f,i)=>{
        const p=restToe(anchors[i],this.x,this.y,this.yaw);
        return Math.hypot(p[0]-f.p[0],p[1]-f.p[1])<.45;
      });
      this.settled=this.state==='Idle'&&!solo&&!swinging&&home&&this.velocity===0&&this.reach<.001&&w.Idle>.999;
    }
    pose(view){
      const project=camera(view),w=this.weights,t=this.clock;
      const lean=clamp(this.velocity)*Math.sin(this.stride*TAU);
      const dx=2*lean+1.7*w.Listen*Math.sin(t*3);
      const bob=2.9*clamp(this.velocity)*Math.sin(this.stride*TAU*2)
        +w.Discover*(4-4*Math.cos(this.clock*4))+w.Alert*4-w.Think*3
        +w.Maintain*2.7*Math.sin(6*this.clock);
      const origin=project(dx,0,50+bob);
      const legs=anchors.map((l,i)=>{
        const foot=this.feet[i].p;
        const toe=[foot[0]-this.x,foot[1]-this.y,foot[2]];
        if(this.soloWeights[i]>.001){
          const u=this.soloTime*TAU*1.4;
          toe[1]+=this.soloWeights[i]*12*Math.sin(u);toe[2]+=this.soloWeights[i]*10*(1-Math.cos(u));
        }
        const [x,y]=rotate(l.hip[0],l.hip[1],this.yaw);
        const joints=solve([x+dx,y,l.hip[2]+bob],toe,-l.side*[.32,.65,.53,.47][i%4]);
        return {...l,layer:project(...l.toe)[2],joints,points:joints.map(p=>project(...p)),lift:toe[2]};
      });
      return {view,origin,legs,t,w,angle:angles[view]*Math.PI/180+this.yaw,beat:this.phase%3.6,lean,
        reach:this.reach,lag:this.lag,sweep:this.sweep,settings:this.settings,turn:this.yaw};
    }
  }
  // An eight-segment sample of a moving cubic, with a damped lateral residual.
  function tendril(start,target,pose,side=1){
    const {reach,lag,t,settings:cfg}=pose;
    const dx=target[0]-start[0],dy=target[1]-start[1];
    const d=Math.max(1,Math.hypot(dx,dy)),nx=dx/d,ny=dy/d;
    const amount=Math.min(d,reach*175),u=amount/d;
    const bend=cfg.bend*side*(.22*amount+Math.sin(t*4+side)*5*u+lag*42);
    const end=[start[0]+dx*u,start[1]+dy*u];
    const count=8,points=[];
    for(let j=0;j<=count;j++){
      const q=j/count;
      const curve=4*q*(1-q)*bend*(1.3-1.8*q);
      points.push([mix(start[0],end[0],q)-ny*curve,mix(start[1],end[1],q)+nx*curve]);
    }
    return points;
  }
  return {TAU,clamp,mix,smooth,tendril,Rig,neutral};
})();

// Screen-space occupational skins. Geometry and colors follow the approved seven-view rigs.
const SpiderPaint=(() => {
  'use strict';
  const {TAU,clamp,tendril} = SpiderRig;
  const palettes=[
    ['#549cf5','#b2e1ff','#2957b2','#153f82','#70e4ff'],
    ['#36b9d8','#a8eeff','#166f9e','#124973','#7ce9ff'],
    ['#ff9a35','#ffe798','#ca581d','#8b351a','#ffdb76'],
    ['#a685ef','#e7d6ff','#7150bf','#4b3589','#efbaff'],
    ['#ec6c98','#ffd2e3','#b83b6a','#7a2248','#ffb8d4']
  ];
  const round=x=>Math.round(x*100)/100;
  const pt=p=>round(p[0])+' '+round(p[1]);
  const line=points=>'M'+points.map(pt).join('L');
  const cache=new Map();
  class Painter {
    constructor(ctx){
      this.c=ctx;ctx.lineCap='round';ctx.lineJoin='round';
    }
    begin(id,x=0,y=0,r=0,sx=1,sy=1,alpha=1){
      const c=this.c;
      c.save();c.translate(x,y);c.rotate(r);c.scale(sx,sy);c.globalAlpha*=alpha;
    }
    end(){this.c.restore();}
    gradient(y1,y2,...stops){
      const g=this.c.createLinearGradient(0,y1,0,y2);
      stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));
      return g;
    }
    shape(type,args,fill,stroke,width){
      const c=this.c;
      if(fill){c.fillStyle=fill;c.fill(args);}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(args);}
    }
    path(d,fill,stroke,width=1){
      let p=cache.get(d);
      if(!p){
        p=new Path2D(d);
        if(cache.size>=480)cache.clear();
        if(!d.includes('.'))cache.set(d,p);
      }
      this.shape('path',p,fill,stroke,width);
    }
    stroke(d,s,w){this.path(d,null,s,w);}
    box(x,y,w,h,r,f,s,b=1){
      const p=new Path2D();p.roundRect(x,y,w,h,r);this.shape('rect',p,f,s,b);
    }
    oval(x,y,rx,ry,f,s,b=1){
      const p=new Path2D();p.ellipse(x,y,rx,ry,0,0,TAU);this.shape('ellipse',p,f,s,b);
    }
    dot(x,y,r,f,s,b){this.oval(x,y,r,r,f,s,b);}
  }
  function look(role,style,lod){
    const [base,light,mid,deep,glint]=palettes[role];
    const ink=style===0,white=style===2;
    return {role,base,light,mid,deep,glint,ink,white,lod,
      outline:ink?'#162639':deep,border:ink?4.7:2.6,limb:white?'#f2f7fa':base};
  }
  function leg(p,L,k){
    const [hip,root,knee,toe]=L.points;
    const {base,light,mid,deep,outline,ink,white,lod}=k;
    const far=L.layer< -38;
    const color=ink?(far?base:light):far?mid:base;
    p.begin('leg-'+L.id);
    if(lod===0){
      p.stroke(line([hip,knee,toe]),color,11);
    }else{
      p.begin(L.id+'-coxa');
      p.stroke(line([hip,root]),outline,18);
      p.stroke(line([hip,root]),color,11);
      p.end();
      const segment=(id,a,b,width,coat)=>{
        p.begin(L.id+'-'+id);
        const path=line([a,b]);
        if(!ink)p.stroke(path,outline,width+4);
        p.stroke(path,coat,width);
        if(!ink&&lod>1){
          const d=[(b[0]-a[0])*.74,(b[1]-a[1])*.74];
          p.stroke(line([[a[0]-1,a[1]-2],[a[0]+d[0]-1,a[1]+d[1]-2]]),far?base:'#ffffff80',width*.28);
        }
        p.end();
      };
      segment('femur',root,knee,12,white&&!far?'#edf4fa':color);
      segment('tibia',knee,toe,9,color);
      p.begin(L.id+'-hinge');
      p.dot(...knee.slice(0,2),ink?6.4:8,ink?color:far?mid:white?'#f2f7ff':light,ink?null:outline,2);
      if(lod>1&&!ink)p.dot(knee[0],knee[1],3.4,deep);
      p.end();
      p.begin(L.id+'-pad');
      p.oval(toe[0],toe[1],ink?5:7,ink?5:6,ink?color:'#23344c',ink?null:outline,1.4);
      if(lod>1&&!ink)p.oval(toe[0]-.5,toe[1]-2,4.8,2.8,far?base:light);
      p.end();
    }
    p.end();
  }
  function shell(p,k,pose){
    const {outline,base,light,mid,deep,ink,white,border,lod}=k;
    const top=pose.view===1;
    const h=top?62:52;
    p.begin('shell');
    const coat=ink?base:white?p.gradient(-h,h,'#ffffff','#f6fafc','#d1e3ef','#93acc4'):p.gradient(-h,h,light,base,base,mid);
    p.box(-65,-h+3,130,h*2,top?56:47,ink?mid:deep,outline,border);
    p.box(-65,-h,130,h*2-4,top?57:46,coat,outline,border);
    if(lod>1){
      p.stroke('M-53 -24Q-46 -41 -25 -43L-8 -43',ink?light:'#ffffffb0',ink?5:4);
      if(!ink){
        p.path('M-59 -12Q-55 -48 -18 -48H15Q40 -48 50 -32Q16 -44 -22 -30Q-49 -20 -59 -12Z','#ffffff32');
        p.stroke('M32 41Q49 36 55 22',white?light:'#ffffff66',3);
      }
    }
    p.end();
  }
  function aerials(p,k,pose){
    const {t,w,angle}=pose;
    const {light,base,outline,glint,role}=k;
    for(const side of [-1,1]){
      const scan=w.Explore+w.Listen*1.6+w.Probe;
      const swing=Math.sin(4*t+side*.75)*(scan*.3+w.Walk*.09)+w.Alert*side*.28;
      const length=role===4?37:22;
      const x=side*41*Math.cos(angle)-Math.sin(angle)*17;
      const top=pose.view===1;
      p.begin('feeler-'+(side<0?'L':'R'),x,top?-30:-32,.56*side+swing);
      p.stroke('M0 0 Q-2 -10 0 -'+length,outline,5);
      p.stroke('M0 0 Q-2 -10 0 -'+length,light,2.4);
      p.dot(0,-length,role===4?6:4.7,role===4?glint:base,outline,2.1);
      p.dot(-1,-length-1,1.7,'#fff');
      p.end();
    }
  }
  function face(p,k,pose) {
    const {role,ink,white,outline,mid,base,light,glint,lod}=k;
    const {w,t,angle,view}=pose;
    const cosine=Math.cos(angle),side=Math.sin(angle),top=view===1;
    const facing=![4,6].includes(view);
    const profile=view===2||view===3;
    if(!facing){
      p.begin('service-panel',side*41,4,0,Math.max(.52,-cosine),1);
      p.box(-40,-29,80,57,22,white?base:mid,outline,2.7);
      p.box(-35,-25,70,48,19,white?light:base,light,2);
      p.dot(0,-2,16,mid,outline,3);
      p.dot(0,-2,10,'#1a3042',light,2);
      p.path('M0 -9L5 -2L0 5L-5 -2Z',glint);
      for(const s of [-1,1])for(let i=-1;i<=1;i++)p.box(s*26-4,i*7-3,8,3,1.5,outline);
      p.stroke('M-7 19H7',glint,3);
      p.end();return;
    }
    const mx=profile?side*51:side*26;
    const sx=profile?.26:1-.32*Math.abs(side);
    p.begin('display',mx,top?42:7,0,sx,top?.52:1);
    p.begin('visor');
    if(!ink)p.box(-54,-33,108,69,32,white?base:light);
    p.box(-52,-33,104,64,30,ink?'#101f31':p.gradient(-32,32,'#2a4059','#0a1729','#101f35'),'#13283d',ink?3:4);
    if(lod>1&&!ink){
      p.path('M-46 -9Q-41 -28 -22 -28H24Q38 -27 43 -16Q-5 -23 -46 -9Z','#ffffff1b');
      p.stroke('M-34 -21Q-29 -25 -19 -25','#ffffff75',2.6);
    }
    p.end();
    const blink=1-.94*clamp((.092-Math.abs(t%3.75-3.43))/.073);
    const gaze=4*w.Explore*Math.sin(3*t)+4*(w.Probe+w.Communicate)-w.Think*3;
    const eyes=profile?[side>0?-1:1]:[-1,1];
    for(const s of eyes){
      const x=profile?0:s*20;
      p.begin('eye-'+(s<0?'L':'R'),x+gaze,-3-3*w.Think,0,profile?2.2:1,blink);
      const eh=(ink?6.5:lod===0?10:8.3)+2*w.Alert-3*w.Think;
      p.oval(0,0,lod===0?8:6.1,eh,ink?'#f7fcff':glint);
      if(!ink)p.oval(-.8,-1,4.6,eh*.77,'#f5ffff');
      if(w.Alert>.01){
        p.begin('brow-'+(s<0?'L':'R'),0,0,-s*.28,1,1,w.Alert);
        p.stroke('M-7 -15H7','#ffab6c',3.4);p.end();
      }
      p.end();
      if(!profile && lod>1 && role!==3){
        if(!ink)p.oval(x+s*12,7,5.4,2.5,'#ff9d91');
      }
    }
    p.begin('mouth');
    if(!profile){
      const r=7+3*w.Discover;
      p.stroke('M'+(-r)+' 10 Q0 '+round(21-10*w.Think-18*w.Alert)+' '+r+' 10','#f4fbff',3.6);
    }
    p.end();
    if(role===3){
      p.begin('glasses');
      for(const s of eyes)p.dot(profile?0:s*20,-3,15,null,'#e3d8ff',3.6);
      if(!profile)p.stroke('M-5 -4Q0 -7 5 -4','#e3d8ff',3);
      p.end();
    }
    p.end();
    if(profile||(!top&&Math.abs(side)>.48)){
      p.begin('ear-dial',-side*37,1,0,Math.abs(side),1);
      p.dot(0,0,16,mid,outline,2.1);p.dot(0,0,12,white?'white':light,outline,2);
      p.stroke('M-4 -4V4M2 -4V4',mid,2.7);p.end();
    }
  }
  function gear(p,k,pose){
    const {role,ink,base,light,mid,deep,outline,border,lod}=k;
    const {angle,t,w}=pose;
    const c=Math.cos(angle),s=Math.sin(angle),top=pose.view===1;
    const sy=top?.9:1;
    const sx=.70+.30*Math.abs(c);
    const bright=ink?light:p.gradient(-30,14,'white',light,base);
    const bp=ink?3.9:2.8;
    p.begin('equipment',top?0:-s*5,top?-9:-43,0,sx,sy);
    if(role===0){
      p.begin('field-pack',-c*15,0,-.03);
      p.box(-28,-25,56,28,9,mid,outline,bp);
      p.box(-28,-28,56,25,8,bright,outline,bp);
      for(const x of [-16,10]){
        p.box(x,-28,6,25,2,deep);
        if(lod>1)p.box(x-1,-11,8,6,1.5,'#ffcd76',outline,1);
      }
      p.end();
      p.begin('compass',c*30+Math.abs(s)*13,-4,.19*Math.sin(t*3)*w.Explore);
      p.dot(0,0,23,mid,outline,bp);
      p.dot(0,-2,19,'#f9f9eb',outline,2);
      if(lod>1)for(let i=0;i<8;i++)p.dot(Math.sin(i*TAU/8)*15,Math.cos(i*TAU/8)*15-2,1.35,mid);
      p.path('M8 -15L5 1L-5 -5Z','#ff6c40','#cc501e',1);
      p.path('M-8 11L5 1L-5 -5Z',deep);
      p.dot(0,-2,2.7,'white',outline,1);
      p.end();
    }else if(role===1){
      p.stroke('M0 3L6 -21',outline,11);p.stroke('M0 3L6 -21',light,6);
      p.begin('radar',c*10,-20);
      p.dot(0,0,27,base,outline,bp);p.dot(0,0,23,'#122e47',light,2.5);
      p.dot(0,0,14,null,'#3b7aa3',1.6);
      p.stroke('M0 -20V20M-20 0H20','#5ca5d6',1.6);
      p.begin('sweep',0,0,-.1+pose.sweep);
      p.path('M0 0L2 -21A21 21 0 0 1 18 -11Z','#7bd8ff70');
      p.stroke('M0 0L18 -11','#91e8ff',2.6);p.end();
      p.dot(0,0,3,'#d9f6ff');p.dot(10,-9,3.2,'#ffdb70');p.end();
    }else if(role===2){
      p.begin('hardhat',0,top?-2:8);
      p.path('M-54 0Q-53 -41 -10 -44H10Q53 -40 54 0Z',ink?'#ffc64e':p.gradient(-44,0,'#fff2aa','#ffbd38','#ff9c13'),outline,border);
      p.box(-8,-46,16,28,6,'#ffd663',outline,2);
      p.box(-61,-8,122,14,7,'#ffd359',outline,bp);
      p.box(-16,-31,32,24,7,'#fff1ba',outline,2);
      p.stroke('M-7 -25L6 -13M-6 -13L6 -25M3 -27L8 -22','#8f471a',4);
      p.stroke('M-40 -16Q-39 -23 -30 -29','#fff6bf',4);p.end();
    }else if(role===3){
      p.begin('book',0,1,-.05*w.Think*Math.sin(t*3));
      p.path('M-39 -30Q-15 -36 0 -27Q16 -36 39 -30V1Q16 -5 0 5Q-16 -5 -39 1Z',mid,outline,bp);
      p.path('M-35 -36Q-16 -40 0 -30Q16 -40 35 -36V-5Q17 -9 0 0Q-17 -9 -35 -5Z','#fff7ea',outline,2.6);
      p.stroke('M0 -30V-1',mid,2.6);
      if(lod>1)p.stroke('M-27 -26Q-19 -27 -8 -22M-27 -18Q-19 -19 -8 -14M27 -26Q20 -27 9 -22M27 -18Q20 -19 9 -14','#aa91d6',2.7);
      p.path('M15 -36H24V-21L19 -25L15 -22Z','#fa7c67');p.end();
    }else{
      p.begin('receiver',-c*16,0,.1*Math.sin(t*4)*w.Listen);
      p.stroke('M0 0V-32',outline,9);p.stroke('M0 0V-32',light,4.5);
      p.dot(0,-34,12,bright,outline,bp);p.dot(-3,-37,4,'#fff');
      p.end();
      p.begin('terminal',c*24+Math.abs(s)*20,-10,.08*c);
      p.box(-22,-20,44,34,7,light,outline,bp);p.box(-18,-16,36,26,5,'#1d2438');
      p.stroke('M-11 -10L-4 -4L-11 2M2 2H10','#ffbfd8',3.9);
      p.end();
    }
    p.end();
  }
  function cable(p,k,pose,side,target,force=false){
    const start=[side*55,16],end=target||[side*70,19];
    const chain=tendril(start,end,pose,side);
    const d=Math.hypot(chain.at(-1)[0]-start[0],chain.at(-1)[1]-start[1]);
    p.begin('manipulator-'+(side<0?'L':'R'));
    if(d>1||force){
      p.stroke(line(chain),k.outline,7);
      p.stroke(line(chain),k.light,3.5);
      for(let j=1;j<chain.length-1;j++)p.dot(...chain[j],Math.min(d/16,3.6),k.mid,k.outline,1.1);
    }
    const tip=chain.at(-1);
    p.dot(...tip,5.4,k.base,k.outline,2);p.dot(...tip,2.7,k.glint);
    p.end();
    return tip;
  }
  function draw(p,role,style,pose,opts={}){
    const k=look(role,style,opts.lod??2);
    const [x,y]=pose.origin;
    const legs=pose.legs.slice().sort((a,b)=>a.layer-b.layer);
    const front=l=>l.layer>31 && pose.view!==1;
    for(const l of legs)if(!front(l))leg(p,l,k);
    p.begin('body',x,y,pose.lean*.026);
    if(k.lod>0)aerials(p,k,pose);
    shell(p,k,pose);
    p.end();
    for(const l of legs)if(front(l))leg(p,l,k);
    p.begin('head',x,y,pose.lean*.026);
    face(p,k,pose);gear(p,k,pose);
    p.end();
    for(const side of [-1,1]){
      const dst=opts.targets?.[side];
      if(k.lod>0){
        p.begin('socket-'+(side<0?'L':'R'),x,y);
        cable(p,k,pose,side,dst?[dst[0]-x,dst[1]-y]:[side*75,21]);p.end();
      }
    }
    if(opts.bones){
      p.begin('skeleton');
      for(const l of legs){
        const tone=l.group?'#fcb733':'#55fbe4';
        p.stroke(line(l.points),'#1b2b3c',4.6);p.stroke(line(l.points),tone,2.3);
        for(const j of l.points)p.dot(j[0],j[1],3.7,tone,'#172538',1.6);
      }
      p.end();
    }
  }
  return {draw,Painter};
})();

// Small Ink, an original monochrome assistant. The contour and every arm share one solid ink.
const SmallInk=(() => {
  'use strict';
  const {clamp,mix,smooth,TAU}=SpiderRig;
  const ink='#000000';
  const REST=6;
  const rays=[-44,136,44,224,0,180,270,90,298,118,62,242].map(a=>a*TAU/360);
  const fmt=v=>Math.round(v*100)/100;
  const xy=([x,y])=>fmt(x)+' '+fmt(y);
  const polar=(a,d)=>[Math.cos(a)*d,Math.sin(a)*d];
  const add=(p,q)=>[p[0]+q[0],p[1]+q[1]];
  function spring(s,goal,h,f,damping) {
    s.v+=h*((goal-s.x)*f*f-2*damping*f*s.v);
    s.x+=s.v*h;
  }
  const channel=(x=0)=>({x,v:0});
  // Swept variable-radius stroke with rounded caps. Tangent normals keep it seamless when curled.
  function ribbon(points,radii){
    const edges=[[],[]];
    for(let i=0;i<points.length;i++){
      const prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)];
      const a=Math.atan2(next[1]-prev[1],next[0]-prev[0]);
      for(const [j,sign] of [1,-1].entries())edges[j].push(add(points[i],polar(a+sign*Math.PI/2,radii[i])));
    }
    const side=pts=>{
      let d='L'+xy(pts[0]);
      for(let i=1;i<pts.length-1;i++){
        const mid=[(pts[i][0]+pts[i+1][0])/2,(pts[i][1]+pts[i+1][1])/2];
        d+='Q'+xy(pts[i])+' '+xy(mid);
      }
      return d+'L'+xy(pts.at(-1));
    };
    return 'M'+xy(edges[0][0])+side(edges[0])+side(edges[1].reverse())+'Z';
  }
  const defaults=()=>({count:8,rate:1,length:1,bend:1,bounce:1});
  class Inkling{
    constructor(){
      this.arms=rays.map((angle,i)=>({angle,amount:channel(),lag:channel(),bearing:channel(angle),index:i}));
      this.pullX=channel();this.pullY=channel();this.squeeze=channel();
      this.capture=null;this.config=defaults();this.frame=0;
    }
    grab(target){
      const a=Math.atan2(target[1],target[0]);
      const active=this.arms.slice(0,Math.min(REST,this.config.count));
      const nearest=active.sort((a1,a2)=>Math.cos(a2.angle-a)-Math.cos(a1.angle-a))[0];
      this.capture={target,index:nearest.index};
    }
    drop(){this.capture=null;}
    // Only a live pointer, verified handoff or recorded advancing edge supplies a target.
    advance(seconds,target=null){
      const steps=Math.max(1,Math.ceil(seconds*120));
      for(let s=0;s<steps;s++)this.step(seconds/steps,target);
    }
    step(h,target){
      const {rate,bounce,length}=this.config;
      let fx=0,fy=0,energy=0;
      this.busy=false;
      for(const arm of this.arms){
        const {index:i,angle:a,amount,lag,bearing}=arm;
        const grabbed=this.capture?.index===i;
        const active=grabbed||(!this.capture&&!!target&&i>=REST&&i<this.config.count);
        const f=(15-(i%3)*.9)*rate;
        spring(amount,+active,h,f,1-.49*bounce);
        spring(lag,amount.x,h,12*rate,.73);
        // Paired tips approach the same endpoint from opposite sides.
        arm.to=grabbed?this.capture.target:(active?target:arm.lock||polar(a,96));
        let desired=a;
        if(active||amount.x>.08){
          if(!active&&arm.lock)arm.to=arm.lock;
          desired=Math.atan2(arm.to[1],arm.to[0]);
        }
        if(active)arm.lock=arm.to;
        desired=bearing.x+Math.atan2(Math.sin(desired-bearing.x),Math.cos(desired-bearing.x));
        spring(bearing,desired,h,16*rate,.77);
        const v=amount.v;
        energy+=v;fx+=Math.cos(bearing.x)*amount.x;fy+=Math.sin(bearing.x)*amount.x;
        if(Math.abs(v)>.01||Math.abs(amount.x)>.002)this.busy=true;
        arm.range=Math.min(Math.hypot(...arm.to),length*(grabbed?540:254));
      }
      spring(this.pullX,clamp(fx*11,-15,15),h,15,.60);
      spring(this.pullY,clamp(fy*10,-13,13),h,15,.60);
      spring(this.squeeze,clamp(energy*.012,-.19,.16),h,19,.5);
      this.busy ||= Math.abs(this.pullX.x)+Math.abs(this.pullY.x)+Math.abs(this.squeeze.x)>.005;
    }
    geometry(rig,view,lod=2){
      const {bend,bounce,length}=this.config;
      const core=clamp(this.config.core??.6,.30,1);
      const {weights:w,clock:t,yaw:turn}=rig;
      const lean=clamp(rig.velocity)*Math.sin(rig.stride*TAU);
      const angle=view===1?turn*.65:turn*.36;
      const body=[this.pullX.x+lean*3,this.pullY.x+Math.sin(rig.stride*TAU*2)*clamp(rig.velocity)*3-6*w.Discover];
      const curves=[];
      for(const arm of this.arms){
        const {angle:a,bearing,index:i,amount,lag}=arm;
        const extra=i>=Math.min(REST,this.config.count), power=clamp(amount.x,0,1.16);
        if(extra&&((arm.range||0)*power+19*core*(1-power))<38*core)continue;
        const progress=clamp(power);
        const deviation=clamp((amount.x-lag.x)*bounce,-.84,.84);
        const stride=Math.sin(rig.stride*TAU+((i%2)?Math.PI:0))*clamp(rig.velocity);
        const wag=Math.sin(t*3.3+1.43*i);
        const heading=bearing.x+(1-progress)*(angle+stride*.19+wag*(.075+.13*w.Listen));
        const rest=extra?19*core:(i===4||i===5?105:93)+wag*5+stride*8;
        const reach=mix(rest,arm.range||0,power);
        const start=add(body,polar(heading,23*core));
        const end=polar(heading,reach);
        const dir=Math.atan2(end[1]-start[1],end[0]-start[0]);
        const sign=i===6?-1:i===7?1:i===4?-1:i===5?1:Math.cos(a)*Math.sin(a)>0?1:-1;
        const points=[],radii=[];
        const moving=clamp(power*1.2);
        const segments=lod===0?6:lod===1?12:24;
        for(let j=0;j<=segments;j++){
          const u=j/segments;
          const wave=Math.sin(Math.PI*u);
          const curl=(1-.58*moving)*sign*(19+5*Math.sin(t*3+i))*(1.55-2.65*u);
          const residual=deviation*38*Math.sin(5*u-1)+moving*6*Math.sin(6*u+3*t+i);
          const v=bend*wave*(curl+residual);
          const point=add([mix(start[0],end[0],u),mix(start[1],end[1],u)],polar(dir+Math.PI/2,v));
          points.push(point);
          radii.push((2.5+11.4*core*(1-u)**2+2.4*smooth((u-.82)/.18))*(1-.42*moving)*(extra?smooth(power*2.5):1));
        }
        curves.push({i,points,radii,contact:arm.to&&Math.hypot(end[0]-arm.to[0],end[1]-arm.to[1])<4,tip:end});
      }
      const squash=this.squeeze.x+lean*.035;
      return {body,curves,squash,t,w,view,angle,length,core};
    }
    draw(p,rig,view,options={}){
      const g=this.geometry(rig,view,options.lod);
      const {body,curves,squash,angle}=g;
      for(const c of curves){
        p.begin('arm-'+(c.i+1));
        p.path(ribbon(c.points,c.radii),ink);
        p.dot(...c.tip,c.radii.at(-1),ink);p.end();
      }
      p.begin('body',body[0],body[1],angle,1+squash,1-squash);
      p.begin('shell');p.oval(0,0,47*g.core,43*g.core,ink);p.end();
      p.end();
      return g;
    }
  }
  return {Inkling,REST};
})();

// Palettes are cardinal colors in clockwise order: north, east, south, west.
const sparkPalettes={
 classic:['四色',['#fc413d','#3186ff','#00bb64','#ffda14']],
 lagoon:['海湾',['#97fff7','#2ba4ff','#6845ff','#21efbc']],
 dusk:['晚霞',['#ff6359','#ef52b5','#9258ff','#ffc044']],
 aurora:['极光',['#bd90ff','#48eaff','#24ec91','#fff292']],
 ice:['冰川',['#ffffff','#8ca5ff','#36b4ff','#bbf8ff']]
};
const sparkKey='spider-observatory-spark-v1';
function sparkOptions(input={}){
 const palette=Object.hasOwn(sparkPalettes,input?.palette)?input.palette:'classic';
 const arms=Number.isInteger(input?.arms)?clamp(input.arms,4,8):6;
 return {palette,arms,varied:input?.varied!==false};
}
function readSpark(){
 try{return sparkOptions(JSON.parse(localStorage.getItem(sparkKey)));}catch{return sparkOptions();}
}
let sparkStyle=readSpark();
function sparkLook(key='',prefs=sparkStyle){
 let seed=0;
 for(const ch of String(key))seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
 // The reference explorer always retains the standard four cardinal colors.
 const profiles={Sentinel:9,sentinel:9,Maintainer:16,maintainer:16,'Knowledge Worker':18,knowledge:18,'Agent Scout':5,'agent-scout':5};
 let mix=key&&prefs.varied?(Object.hasOwn(profiles,key)?profiles[key]:seed%24):0;
 const pool=sparkPalettes[prefs.palette][1].slice(),colors=[];
 while(pool.length){
  const n=pool.length;colors.push(pool.splice(mix%n,1)[0]);mix=Math.floor(mix/n);
 }
 return {colors,arms:prefs.arms,phase:(seed%97)*.064};
}
// Independent filaments curl around the body. Their tips never claim a graph endpoint.
function sparkArms(t,look){
 const {arms,phase}=look;
 return Array.from({length:arms},(_,i)=>{
  const f=phase+2.4*i;
  const quadrant=i%4;
  const pair=quadrant<arms-4;
  const a=(quadrant+.5)*Math.PI/2-Math.PI/2+(pair?(i<4?-.255:.255):0);
  const wave=Math.sin(t*2.6+f);
  const reach=65+54*(.5+.5*Math.sin(t*1.95+f+.53*Math.sin(t*1.1+i)));
  const tip=a+.19*wave+.105*Math.sin(3.4*t+f);
  const curl=.78*Math.cos(t*2+f);
  const pos=(r,b)=>[r*Math.cos(b),r*Math.sin(b)];
  return {a:pos(26,a),b:pos(reach*.57,a+curl),c:pos(reach*.79,tip-curl*.44),
   d:pos(reach,tip),color:look.colors[Math.round((a+Math.PI/2)*2/Math.PI)%4]};
 });
}
function drawFilaments(c,time,look,lod){
 c.save();c.lineCap='round';
 for(const arm of sparkArms(time,look)){
  const {a,b,c:p,d,color}=arm;
  const path=new Path2D();path.moveTo(...a);path.bezierCurveTo(...b,...p,...d);
  c.strokeStyle=color;c.lineWidth=lod===1?8.6:5;c.stroke(path);
  c.fillStyle=color;c.beginPath();c.arc(...d,lod===1?6:4,0,2*Math.PI);c.fill();
  if(lod>1){
   c.fillStyle='#ffffff99';c.beginPath();c.arc(d[0]-1,d[1]-1,1.8,0,2*Math.PI);c.fill();
  }
 }
 c.restore();
}
// Four independently extensible lobes and an anchored hub. Time alone drives
// ambient motion, including on the shared, stateless card and marker renderer.
const Spark=(()=>{
 const tips=[[0,-110],[110,0],[0,110],[-110,0]];
 const rotate=([x,y])=>[-y,x];
 const smooth=u=>u*u*(3-2*u);
 const paths=new Map(),fields=new Map();
 // Paint the gradient on a reusable opaque square. Clip exactly once so
 // low-resolution slanted edges never accumulate the blue base coat.
 function colorField(lod,limit){
  const size=lod===1?96:256;
  if(!fields.has(size)){
   const surface=document.createElement('canvas');surface.width=surface.height=size;
   fields.set(size,surface.getContext('2d',{alpha:false}));
  }
  const field=fields.get(size),k=size/(limit*2);
  field.setTransform(k,0,0,k,size/2,size/2);
  return field;
 }
 function template(steps){
  if(paths.has(steps))return paths.get(steps);
  const points=[];
  for(let side=0;side<4;side++){
   const put=(x,y)=>{
    for(let j=0;j<side;j++)[x,y]=rotate([x,y]);
    // Bind each half-flank to its own shaft. The diagonal seam stays on the hub.
    const arm=Math.abs(y)>=Math.abs(x)?(y<0?0:2):(x>0?1:3);
    const radius=Math.max(Math.abs(x),Math.abs(y));
    const u=clamp((radius-36)/74),bias=Math.exp(-((110-radius)**2)/(2*42**2));
    // Straight axial stretch plus cubic sideways bend, with a soft root.
    const onset=.17,extension=(u<onset?u*u/(2*onset):u-onset*.5)/(1-onset*.5);
    points.push({x,y,arm,axial:extension*(.87+.13*bias),sway:u*u*(2-u),curl:3*u*u*(1-u)});
   };
   // Rounded tips meet four inward-curving flanks. Only the neutral samples are cached.
   for(let i=0;i<4;i++){
    const t=i/4;
    put(-4+8*t,-104-6*Math.sin(Math.PI*t));
   }
   for(let j=0;j<steps;j++){
    const t=j/steps,u=1-t;
    const curve=(a,b,c,d)=>a*u*u*u+3*b*u*u*t+3*c*u*t*t+d*t*t*t;
    put(curve(4,15,43,104),curve(-104,-43,-15,-4));
   }
  }
  paths.set(steps,points);return points;
 }
 class Spark {
  constructor(){
   this.offsets=tips.map(()=>({x:0,y:0,vx:0,vy:0,drive:0,vd:0}));
   this.busy=false;this.held=null;
  }
  grab(x,y){
   if(!this.held){
    if(Math.hypot(x,y)<8)return;
    const index=Math.abs(y)>=Math.abs(x)?(y<0?0:2):(x>0?1:3);
    this.held={index,x,y};
   }
   this.held.x=x;this.held.y=y;
  }
  release(){this.held=null;}
  advance(dt,goal){
   const count=Math.max(1,Math.ceil(dt*120)),h=dt/count;
   const distance=goal?Math.hypot(...goal):0;
   const nx=distance?goal[0]/distance:0,ny=distance?goal[1]/distance:0;
   this.busy=false;
   for(const [i,[x,y]] of tips.entries()){
    const s=this.offsets[i],alignment=(nx*x+ny*y)/110;
    const weight=this.held?Number(i===this.held.index):goal?smooth(clamp((alignment-.48)/.36)):0;
    const span=clamp(distance,54,230);
    // Drag ownership is fixed on press, including when crossing a diagonal.
    const dx=weight*((this.held?.x??nx*span)-x),dy=weight*((this.held?.y??ny*span)-y);
    for(let n=0;n<count;n++){
     s.vx+=h*((dx-s.x)*390-23*s.vx);s.vy+=h*((dy-s.y)*390-23*s.vy);
     s.vd+=h*((weight-s.drive)*390-23*s.vd);
     s.x+=s.vx*h;s.y+=s.vy*h;s.drive+=s.vd*h;
    }
    if(Math.abs(s.x)+Math.abs(s.y)+Math.abs(s.vx)+Math.abs(s.vy)+Math.abs(s.drive)+Math.abs(s.vd)>.02)this.busy=true;
   }
  }
  // Project spring displacement onto the local axis and its perpendicular.
  // The distal control point trails the tip as it swings or changes direction.
  mainArms(rig,look=sparkLook(),limit=122){
   const w=rig?.weights||{},t=rig?.clock||0;
   const walk=Math.min(1,rig?.velocity||0),beat=(rig?.stride||0)*2*Math.PI;
   const lift=(w.Listen||0)*Math.sin(t*4)*7+(w.Discover||0)*9+walk*5*Math.sin(beat);
   const flex=(w.Think||0)*.065+(w.Alert||0)*.09*Math.cos(t*6)+walk*.052*Math.cos(beat);
   const amount=smooth(clamp(t/.32));
   return tips.map(([x,y],i)=>{
    const nx=x/110,ny=y/110,s=this.offsets[i];
    const p=look.phase+i*1.71,theta=t*(2.35+.095*i)+p+.44*Math.sin(1.31*t+p);
    const free=amount*(1-s.drive);
    const extent=limit>130?Math.min(limit,145):121;
    const low=limit>130?72:69;
    const pulse=.5+.5*Math.sin(theta);
    const stretch=low+(extent-low)*pulse;
    const swing=28*Math.sin(1.17*theta+.7*i)+9*Math.sin(3.7*t-p);
    const reach=clamp(110+free*(stretch-110)+nx*s.x+ny*s.y+
     (1-s.drive)*(110*flex*(nx*nx-ny*ny)-ny*lift),64,limit);
    const maxSide=Math.min(62,.67*reach);
    const side=clamp(free*swing+nx*s.y-ny*s.x-(1-s.drive)*nx*lift,-maxSide,maxSide);
    const lag=clamp((nx*s.vy-ny*s.vx)*.044,-26,26);
    const bend=free*(24*Math.cos(theta+.31)+12*Math.sin(4*t+p))-lag-.31*side;
    return {nx,ny,reach,side,bend,x:nx*reach-ny*side,y:ny*reach+nx*side};
   });
  }
  contour(rig,lod=2,arms=this.mainArms(rig)){
   return template(lod>1?22:12).map(({x,y,arm,axial,sway,curl})=>{
    const {nx,ny,reach,side,bend,flare=0}=arms[arm];
    const d=(reach-110)*axial,b=side*sway+bend*curl+(y*nx-x*ny)*flare*curl;
    return [x+nx*d-ny*b,y+ny*d+nx*b];
   });
  }
  // Map a screen-space target to one lobe. This deforms only the freshly
  // computed pose, never the shared spring or the discovery data.
  touch(arms,{dx,dy,elapsed}){
   const index=Math.abs(dy)>=Math.abs(dx)?(dy<0?0:2):(dx>0?1:3);
   const a=arms[index],x=8*dx,y=8*dy;
   const extend=ease(elapsed/.55)*(1-ease((elapsed-.74)/.43));
   const recoil=clamp((elapsed-1.17)/.38);
   const pulse=-Math.sin(recoil*Math.PI*2)*Math.pow(1-recoil,2)*16;
   a.reach+=(x*a.nx+y*a.ny-a.reach)*extend+pulse;
   a.side+=(y*a.nx-x*a.ny-a.side)*extend;
   a.flare=extend*1.65;
   a.bend+=(Math.sin(elapsed*3.9+.2)*83-.14*a.side-a.bend)*extend;
   a.x=a.nx*a.reach-a.ny*a.side;a.y=a.ny*a.reach+a.nx*a.side;
   return {index,x:a.x/8,y:a.y/8,contact:elapsed>=.55&&elapsed<=.74&&Math.hypot(a.x-x,a.y-y)<1};
  }
  draw(c,rig,lod=2,bones=false,look=sparkLook(),limit=122,probe=null){
   const time=rig?.clock||0;
   drawFilaments(c,time,look,lod);
   const [north,east,south,west]=look.colors;
   const arms=this.mainArms(rig,look,limit);
   const probes=Array.isArray(probe)?probe:(probe?[probe]:[]);
   const hits=probes.map(p=>({...this.touch(arms,p),probe:p}));
   const pts=this.contour(rig,lod,arms),p=new Path2D();
   const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
   p.moveTo(...mid(pts.at(-1),pts[0]));
   pts.forEach((point,i)=>p.quadraticCurveTo(...point,...mid(point,pts[(i+1)%pts.length])));
   p.closePath();c.save();c.clip(p);
   const radius=hits.reduce((r,t)=>Math.max(r,Math.ceil(Math.max(Math.abs(t.x),Math.abs(t.y))*8)+32),limit+4);
   const field=colorField(lod,radius);
   const layer=(x,y,r,stops)=>{
    const g=field.createRadialGradient(x,y,0,x,y,r);
    for(const [at,color] of stops)g.addColorStop(at,color);
    field.fillStyle=g;field.fillRect(x-r,y-r,2*r,2*r);
   };
   field.fillStyle=east;field.fillRect(-radius,-radius,radius*2,radius*2);
   layer(-21,68,102,[[0,south],[.41,south],[.68,south+'bc'],[1,south+'00']]);
   layer(-73,-18,94,[[0,west],[.36,west],[.62,west+'c0'],[1,west+'00']]);
   layer(-24,-75,94,[[0,north],[.41,north],[.68,north+'93'],[1,north+'00']]);
   for(const tip of hits){
    const a=arms[tip.index],color=look.colors[tip.index];
    const g=field.createLinearGradient(a.nx*40,a.ny*40,a.nx*112,a.ny*112);
    g.addColorStop(0,color+'00');g.addColorStop(1,color);
    field.fillStyle=g;field.fillRect(-radius,-radius,radius*2,radius*2);
   }
   // Follow each moving tip with its own palette stop, even on a tight curl.
   for(const [i,{x,y,reach}] of arms.entries()){
    const color=look.colors[i];
    layer(x,y,clamp(reach-50,38,108),[[0,color],[.39,color],[1,color+'00']]);
   }
   c.drawImage(field.canvas,-radius,-radius,radius*2,radius*2);
   c.restore();
   for(const tip of hits){
    const probe=tip.probe;if(probe.elapsed<.55||probe.elapsed>=1.01)continue;
    const u=(probe.elapsed-.55)/.46;
    c.save();c.strokeStyle=look.colors[tip.index];c.globalAlpha=1-u;
    c.lineWidth=12;c.beginPath();c.arc(probe.dx*8,probe.dy*8,32+64*ease(u),0,2*Math.PI);c.stroke();
    c.restore();
   }
   if(bones){
    c.save();c.strokeStyle='#172532';c.lineWidth=1.8;
    for(const {x,y,nx,ny,bend} of arms){
     c.beginPath();c.moveTo(nx*36,ny*36);c.quadraticCurveTo(x*.65-ny*bend,y*.65+nx*bend,x,y);c.stroke();
     c.beginPath();c.arc(x,y,4,0,2*Math.PI);c.fillStyle='#fff';c.fill();
    }
    c.restore();
   }
   return 4;
  }
 }
 return Spark;
})();

// The market and the actual graph share the same procedural silhouettes and motion state.
const spiritArt=(()=>{
 const tau=2*Math.PI,{sin,cos}=Math;
 function gradient(g,...colors){colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;}
 function dot(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
 }
 function halo(c,x,y,r,tint){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,tint);g.addColorStop(1,tint.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
 }
 function glint(c,x,y,r,color='#fff'){
  c.save();c.translate(x,y);c.scale(r,r);c.fillStyle=color;
  c.beginPath();c.moveTo(0,-1.35);
  for(let i=0;i<4;i++){c.quadraticCurveTo(0,0,1.35,0);c.rotate(Math.PI/2);}
  c.fill();c.restore();
 }
 function aurora(c,t,dx,dy,fine){
  const squeeze=sin(t*2.4),lift=-6*squeeze;
  c.translate(dx,lift+dy);
  // Long filaments lag the bell, shortening at the edges. Each end has its own phase.
  const lengths=[94,73,114,86,104,71,97,82];
  c.lineCap='round';
  for(let i=0;i<8;i++){
   const x=(i-3.5)*16,f=i*.96,s=i%2?1:-1;
   const len=lengths[i]+sin(t*2+f)*5;
   const end=x*1.09+16*sin(2*t+f)-dx*1.2;
   const shade=gradient(c.createLinearGradient(0,-13,0,len),'#6373ff','#95faff',i%2?'#d4acff':'#37e5fc');
   function thread(){
    c.beginPath();c.moveTo(x,-21);
    c.bezierCurveTo(x+s*28+dx*.45,26,x-s*22+sin(t+f)*14,27,end,len*.65);
    c.quadraticCurveTo(end+17*cos(t*2+f),len*.86,end-9*s,len);
   }
   if(fine){thread();c.strokeStyle='#60bbff40';c.lineWidth=i%3?6:11;c.stroke();}
   thread();c.lineWidth=(i%3?1.9:4.3)+(fine?0:2);c.strokeStyle=shade;c.stroke();
   dot(c,end-9*s,len,2.7,i%2?'#d0aeff':'#a9fbff');
  }
  c.scale(1+.048*squeeze,1-.045*squeeze);
  const bell=new Path2D('M-83-12C-80-66-48-105 0-105C48-105 80-66 83-12C83 8 45 19 0 19C-45 19-83 8-83-12Z');
  c.fillStyle=gradient(c.createLinearGradient(-40,-104,23,20),'#c0fffa','#4ce9ee','#2884eb','#8057e4','#e1a2ff');c.fill(bell);
  c.save();c.clip(bell);
  halo(c,-32,-81,60,'#dafffeaa');halo(c,50,-32,64,'#ad62ffba');
  for(let j=-3;j<=3;j++){
   c.beginPath();c.moveTo(0,-104);c.quadraticCurveTo(j*31,-91,j*24,-5);
   c.strokeStyle='#ecffff52';c.lineWidth=1.5;c.stroke();
  }
  if(fine)for(let i=0;i<36;i++){
   const x=70*sin(i*87.4),y=-87+(i*57.31)%78;
   dot(c,x,y,1.6+sin(i*12),i%2?'#ffffffba':'#adfffbd4');
  }
  c.restore();c.lineWidth=2.3;c.strokeStyle='#9dffff';c.stroke(bell);
  c.beginPath();c.ellipse(0,-6,81,21,0,0,tau);
  c.fillStyle=gradient(c.createLinearGradient(0,-28,0,16),'#332978','#7f69fa','#83faff');c.fill();
  c.strokeStyle='#d6fffe';c.lineWidth=2.8;c.stroke();
  for(let i=-3;i<=3;i++){
   const y=10-i*i*1.46+sin(t*3+i)*2;
   c.beginPath();c.arc(i*20,y,11,0,Math.PI);c.fillStyle=i%2?'#92f7fe':'#d3b7ff';c.fill();
  }
  c.beginPath();c.moveTo(-58,-60);c.quadraticCurveTo(-47,-85,-23,-90);c.lineWidth=6;c.strokeStyle='#e3ffffd9';c.stroke();
  glint(c,35,-56,7);glint(c,-22,-33,4);
 }
 function eclipse(c,t,dx,dy,fine){
  c.translate(dx,dy+4*sin(t*2));c.rotate(-.37+.07*sin(t));
  halo(c,0,0,122,'#ff622ac5');
  if(fine)for(let i=0;i<80;i++){
   const a=i*2.4+t*.17,r=82+12*sin(14*i+t);
   dot(c,cos(a)*r,sin(a)*r,1.4+cos(i*52),'#ffc880a3');
  }
  c.strokeStyle='#ff925f';c.lineWidth=2;c.beginPath();c.ellipse(0,0,119,30,0,0,tau);c.stroke();
  dot(c,0,0,77,gradient(c.createLinearGradient(0,-78,0,78),'#fff3ad','#ffb144','#ed5735'));
  dot(c,0,0,72,gradient(c.createRadialGradient(16,-20,2,8,0,75),'#361c32','#140f20','#080914','#5b2025'));
  c.save();c.scale(1,.225);c.lineWidth=24;c.strokeStyle=gradient(c.createLinearGradient(-120,0,120,0),'#e95226','#ffab3f','#fff1ac','#ff9732');
  c.beginPath();c.arc(0,0,111,0,Math.PI);c.stroke();c.restore();
  for(let i=0;i<3;i++){
   c.beginPath();c.ellipse(0,0,115-i*6,32+i*4,0,.04,Math.PI-.04);
   c.lineWidth=i===0?3:1.25;c.strokeStyle=i===1?'#ffd797':'#fc7541';c.stroke();
  }
  const a=2.08+t*.43,x=74*cos(a),y=74*sin(a);
  halo(c,x,y,41,'#ffc668ed');glint(c,x,y,14,'#fff6c5');
  dot(c,82,-54,9,'#ffeac0');dot(c,-101,-39,4,'#ffae76');
 }
 function bloom(c,t,dx,dy,fine){
  c.translate(dx,dy+sin(t*1.7)*5);c.rotate(.13+sin(t*.87)*.18);
  for(let j=0;j<2;j++){
   c.save();c.rotate(j*.63);
   for(let i=0;i<5;i++){
    c.rotate(tau/5);c.save();c.scale(1,(1-j*.29)*(1+.04*sin(t*2.3+i)));
    const p=new Path2D('M0 3C-25-15-63-68-32-98Q-16-113 0-94Q16-113 32-98C63-68 25-15 0 3Z');
    c.fillStyle=j?gradient(c.createLinearGradient(0,-110,0,0),'#fff5d9','#ffb0be','#f74f85'):gradient(c.createLinearGradient(0,-110,0,0),'#ffc9df','#ff6899','#b91f70');
    c.fill(p);c.strokeStyle='#ffe0eea6';c.lineWidth=1.5;c.stroke(p);
    if(fine)for(const k of [-1,1]){
     c.beginPath();c.moveTo(0,-8);c.quadraticCurveTo(k*4,-47,k*23,-81);
     c.lineWidth=1.4;c.strokeStyle='#fff2d583';c.stroke();
    }
    c.restore();
   }
   c.restore();
  }
  halo(c,0,0,38,'#ffd055');
  for(let i=0;i<15;i++){
   const a=i*tau/15,r=24+5*sin(i*9+t);
   c.beginPath();c.moveTo(0,0);c.lineTo(r*cos(a),r*sin(a));c.strokeStyle='#ffe7b5';c.lineWidth=1.2;c.stroke();
   dot(c,r*cos(a),r*sin(a),3.5,'#fff4b3');
  }
  dot(c,0,0,10,'#ffdf72');glint(c,0,0,8);
 }
 return {aurora,eclipse,bloom};
})();

// A shared renderer for the graph, position cards and workstation. No independent demo clock.
const characters=(()=>{
 const roles=['Explorer','Sentinel','Maintainer','Knowledge Worker','Agent Scout'];
 const finishes=['ink','glaze','porcelain'];
 const choices=[['inkling','小墨'],['spark','星芒'],['aurora','极光水母'],['eclipse','日蚀环'],['bloom','樱花'],['ink','经典描线'],['glaze','糖果釉面'],['porcelain','陶瓷白壳'],['original','原版机器人']];
 const spirit=skin=>skin==='inkling'||skin==='spark'||Object.hasOwn(spiritArt,skin);
 const tints=['#aed5fa','#9be2f7','#ffd396','#d2baf1','#f7b6d0'];
 const coreKey='spider-observatory-ink-core-v1',defaultCore=60;
 const validCore=raw=>Number.isFinite(Number(raw))&&raw!==null&&raw!==''?clamp(Math.round(Number(raw)),30,100):defaultCore;
 let core=defaultCore;
 const skinKey='spider-observatory-skin-v1';
 const normalize=value=>choices.some(([k])=>k===value)?value:'inkling';
// One editor across the graph, workstation and fitting room. Draft until confirmed.
 function sparkEditor(button,get,commit,trial=false,canAnimate=()=>true){
  const dialog=document.createElement('dialog');
  dialog.className='spark-editor';dialog.setAttribute('aria-label','星芒样式');
  dialog.innerHTML='<form method="dialog">'+
   '<header><h2>星芒样式</h2><button type="button" aria-label="关闭" data-close>×</button></header>'+
   '<div class="spark-samples" aria-label="四色方向与个体预览"></div>'+
   '<fieldset><legend>色系</legend><div class="spark-swatches"></div></fieldset>'+
   '<label class="spark-range">小触须数量<input type="range" min="4" max="8" step="1"><output></output></label>'+
   '<label class="spark-vary"><input type="checkbox">为不同机器人分配不同色块</label>'+
   '<p>关闭后所有机器人沿用同一排列。四色默认上红、左黄、下绿、右蓝。</p>'+
   '<footer><button type="button" data-cancel>取消</button><button class="primary" type="submit">'+(trial?'试穿样式':'应用样式')+'</button></footer></form>';
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s),range=q('[type=range]'),varied=q('[type=checkbox]');
  const examples=['','Sentinel','Maintainer'].map(key=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=210;
   q('.spark-samples').append(canvas);return {key,c:canvas.getContext('2d')};
  });
  let draft,previewTimer;
  function samples(){
   clearTimeout(previewTimer);
   const live=dialog.open&&!document.hidden&&canAnimate()&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
   for(const {key,c} of examples)sparkFrame(c,210,sparkLook(key,draft),live?performance.now()/1000:0,2);
   if(live)previewTimer=setTimeout(samples,55);
  }
  dialog.addEventListener('close',()=>clearTimeout(previewTimer));
  document.addEventListener('visibilitychange',()=>{if(dialog.open)samples();});
  for(const [id,[name,colors]] of Object.entries(sparkPalettes)){
   const label=document.createElement('label'),input=document.createElement('input'),sample=document.createElement('i');
   input.type='radio';input.name='palette';input.value=id;
   sample.style.background='conic-gradient('+[...colors,colors[0]].join(',')+')';
   label.append(input,sample,name);q('.spark-swatches').append(label);
  }
  const preview=()=>{
   draft=sparkOptions({palette:q('[type=radio]:checked').value,arms:+range.value,varied:varied.checked});
   q('output').textContent=draft.arms+' 根';
   samples();
  };
  button.onclick=()=>{
   const current=get();range.value=current.arms;varied.checked=current.varied;
   q('[value="'+current.palette+'"]').checked=true;
   dialog.showModal();preview();
  };
  q('form').oninput=preview;
  q('form').onsubmit=e=>{e.preventDefault();if(commit(draft)!==false)dialog.close();else q('p').textContent='无法保存，请允许本地存储。';};
  q('[data-cancel]').onclick=q('[data-close]').onclick=()=>dialog.close();
 }
 function sparkFrame(c,size,look,time,lod=1,probe=null){
  c.setTransform(1,0,0,1,size/2,size/2);c.clearRect(-size/2,-size/2,size,size);
  const scale=size/(probe?208*8:256);
  c.save();c.scale(scale,scale);
  neutralSpark.draw(c,{clock:time},lod,false,look,122,probe);
  c.restore();
 }
 const neutralSpark=new Spark();
 function saveSpark(value){
  const next=sparkOptions(value);
  try{localStorage.setItem(sparkKey,JSON.stringify(next));}catch{return false;}
  sparkStyle=next;stamps.clear();return true;
 }
 function bind(select,changed){
  const menu=!!select;
  if(!select)select=document.createElement('select');
  let value='inkling';
  try{value=normalize(localStorage.getItem(skinKey));}catch{}
  try{core=validCore(localStorage.getItem(coreKey));}catch{}
  const label=document.createElement('label'),range=document.createElement('input'),number=document.createElement('output');
  label.className='ink-size';label.htmlFor='inkRadius';
  range.type='range';range.min='30';range.max='100';range.step='1';range.id='inkRadius';
  range.title='小墨中心圆大小，双击恢复 60%';number.htmlFor.add(range.id);
  label.append('中心圆',range,number);
  (select.closest('label')||select).after(label);
  const style=document.createElement('button');
  if(menu){
   style.type='button';style.id='sparkStyle';style.textContent='星芒样式';label.after(style);
   sparkEditor(style,()=>sparkStyle,draft=>{
    if(!saveSpark(draft))return false;
    changed(value,false,core);return true;
   },false,()=>{
    try{const p=JSON.parse(localStorage.getItem('spider-observatory-ui-v1')||'{}');return p.motionPreset!=='quiet'&&p.spiderActions!==false;}catch{return true;}
   });
  }
  function resize(raw,persist=true,notify=true){
   core=validCore(raw);range.value=core;number.textContent=core+'%';range.setAttribute('aria-valuetext',core+'%');
   if(persist)try{localStorage.setItem(coreKey,String(core));}catch{}
   stamps.clear();
   if(notify&&(!menu||value==='inkling'))changed(value,true,core);
  }
  resize(core,false,false);
  range.oninput=()=>resize(range.value);range.ondblclick=()=>resize(defaultCore);
  select.replaceChildren(...choices.map(([v,text])=>new Option(text,v)));
  function set(next,persist=true,reset=false){
   if(reset)resize(defaultCore,true,false);
   value=normalize(next);select.value=value;label.hidden=value!=='inkling';style.hidden=value!=='spark';
   if(persist)try{localStorage.setItem(skinKey,value);}catch{}
   changed(value,false,core);
  }
  // The market keeps try-ons local. Only acknowledge an equip after storage succeeds.
  set.equip=(id,size)=>{
   if(id!==normalize(id))return false;
   try{
    if(id==='inkling'&&core!==validCore(size)){
     localStorage.setItem(coreKey,String(validCore(size)));
     resize(size,false,false);
    }
    localStorage.setItem(skinKey,id);
   }catch{return false;}
   set(id,false);return true;
  };
  select.onchange=()=>set(select.value);
  window.addEventListener('storage',e=>{if(e.key===sparkKey||e.key===null){sparkStyle=readSpark();stamps.clear();if(value==='spark'||!menu)changed(value,false,core);}if(e.key===skinKey||e.key===null)set(e.newValue,false);if(e.key===coreKey||e.key===null)resize(e.newValue,false);});
  window.addEventListener('pageshow',e=>{
   if(e.persisted)try{sparkStyle=readSpark();resize(localStorage.getItem(coreKey),false,false);set(localStorage.getItem(skinKey),false);}catch{}
  });
  set(value,false);
  return set;
 }
 function pose(row){
  if(row?.role==='Sentinel'&&row.state==='listening')return 'Listen';
  if(row?.role==='Maintainer'&&row.state==='checking'&&row.node_id)return 'Maintain';
  if(row?.role==='Knowledge Worker'&&row.state==='waiting_review'&&row.node_id&&row.task_id)return 'Think';
  return 'Idle';
 }
 function snapshot(layers,runtime){
  return layers?.source_revision && layers.revision && runtime?.source_revision===layers.source_revision &&
   runtime.layer_revision===layers.revision && Array.isArray(runtime.roles) ? runtime:null;
 }
 function actor(state='Idle'){
  return {rig:new SpiderRig.Rig(state),ink:new SmallInk.Inkling(),spark:new Spark(),settings:{...SpiderRig.neutral(),turn:0},at:null};
 }
 function step(who,now,target=null){
  const dt=who.at===null?1/60:clamp((now-who.at)/1000,0,.082);
  who.at=now;who.rig.advance(dt,who.settings);who.ink.advance(dt,target);who.spark.advance(dt,who.ink.capture?.target||target);
 }
 // Light belongs to the stage behind the character. The body and every arm stay #000.
 function light(c,r,role,soft){
  if(soft){
   const g=c.createRadialGradient(0,0,0,0,0,1.6*r);
   g.addColorStop(0,tints[role]);g.addColorStop(.53,tints[role]+'ed');g.addColorStop(1,tints[role]+'00');
   c.fillStyle=g;c.fillRect(-1.6*r,-1.6*r,r*3.2,r*3.2);
  }else{
   c.fillStyle=tints[role];c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();
  }
 }
 function paint(c,who,skin,role,size,view=0,lod=1,travel=false,underlay=null,trialCore=null){
  const index=Math.max(0,roles.indexOf(role));
  c.save();
  if(skin==='inkling')light(c,size*.49,index,travel);
  if(underlay)underlay(c);
  c.scale(size/256,size/256);
  const pen=new SpiderPaint.Painter(c);
  let arms=0;
  if(skin==='inkling'){
   who.ink.config.core=validCore(trialCore??core)/100;
   arms=who.ink.draw(pen,who.rig,0,{lod}).curves.length;
  }else if(skin==='spark')arms=who.spark.draw(c,who.rig,lod,false,sparkLook(who.identity??(index?role:''),who.sparkStyle??sparkStyle),travel?182:who.sparkLimit??122);
  else if(Object.hasOwn(spiritArt,skin)){
   const pull=who.spark.offsets.reduce((v,p)=>[v[0]+p.x,v[1]+p.y],[0,0]);
   const limit=travel?24:11;
   const x=clamp(pull[0]*.31,-limit,limit),y=clamp(pull[1]*.31,-limit,limit);
   c.rotate(x*.011);
   spiritArt[skin](c,who.rig.clock,x,y,lod>1);
  }else SpiderPaint.draw(pen,index,Math.max(0,finishes.indexOf(skin)),who.rig.pose(view),{lod});
  c.restore();return arms;
 }
 const stamps=new Map();
 function stamp(ctx,skin,role,x,y,size){
  const key=skin+'/'+role;
  if(!stamps.has(key)){
   const image=document.createElement('canvas');image.width=image.height=144;
   const c=image.getContext('2d',{willReadFrequently:true});c.translate(72,72);
   paint(c,actor(),skin,role,144,0,2);stamps.set(key,image);
  }
  ctx.drawImage(stamps.get(key),x-size/2,y-size/2,size,size);
 }
 function portrait(host,skin,role){
  host.dataset.skin=skin;
  if(skin==='original'){host.replaceChildren();return null;}
  let canvas=host.querySelector('canvas');
  if(!canvas){
   canvas=document.createElement('canvas');canvas.width=canvas.height=168;canvas.setAttribute('aria-hidden','true');
   host.replaceChildren(canvas);
  }
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.setTransform(1,0,0,1,84,84);c.clearRect(-84,-84,168,168);
  stamp(c,skin,role,0,0,168);
  return c;
 }
 function travel(ctx,pulse,p,b,t,now,skin,preset,rank){
  if(!pulse.actor)pulse.actor=actor('Walk');
  const a=pulse.actor,size=preset==='vivid'?48:39;
  a.identity='explorer:'+pulse.event.worker;
  a.settings.speed=1+Math.sin(Math.PI*t)*.85;
  // Both probing tips follow the actual end of this edge, and retract before arrival.
  const d=Math.hypot(b.x-p.x,b.y-p.y);
  const target=skin==='inkling'&&t>.05&&t<.63&&d>size*.38?[Math.min(180,d*256/size),0]:null;
  const starTarget=spirit(skin)&&skin!=='inkling'&&t>.04&&t<.68&&d>size*.25
    ?[Math.cos(p.angle)*Math.min(182,d*256/size),Math.sin(p.angle)*Math.min(182,d*256/size)]:null;
  step(a,now,starTarget||target);
  ctx.save();ctx.translate(p.x,p.y);
  if(skin==='inkling'||!spirit(skin))ctx.rotate(skin==='inkling'?p.angle:p.angle-Math.PI/2);
  const lod=rank<4&&preset==='vivid'?2:1;
  paint(ctx,a,skin,'Explorer',size,1,lod,true);
  ctx.restore();
 }
 return {roles,choices,spirit,bind,sparkOptions,sparkLook,sparkArms,sparkEditor,sparkFrame,readSpark,saveSpark,normalize,pose,snapshot,actor,step,paint,stamp,portrait,travel,Spark,validCore};
})();
const api={characters,PRESETS,clamp,ease,position,strength,gait,Field,render};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SpiderMotion=api;
})(typeof globalThis!=='undefined'?globalThis:this);
