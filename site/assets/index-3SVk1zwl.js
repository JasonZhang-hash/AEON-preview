(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})();var e=`#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D angles;
uniform sampler2D sky, galaxyMap;
uniform highp sampler2D starField;
uniform sampler2D observedMap;
uniform bool useCatalog;
uniform vec4 gravityTarget; // direction and angular radius (zero when inactive)
uniform float dustPull;
uniform vec3 lookup;
uniform vec4 orbit; // sine/cosine of longitude, then latitude
uniform float focal, cssHeight, textureAnisotropy;
uniform vec2 rim; // optional brightness, width in CSS pixels
uniform int layer, diagnostic;
uniform vec4 grade; // exposure factor, contrast, warmth, galaxy gain
uniform vec2 galaxyStyle; // exposure and contrast
uniform vec3 starStyle; // gain, maximum peripheral spread and halo (0..1)
uniform bool lensOn;
out vec4 color;
/* SPACE_EFFECTS */


// Keep camera direction continuous across the texture's longitude seam.
vec2 skyUV(vec3 ray) {
  return vec2(atan(ray.x, ray.z) / (2.0 * PI) + 0.5, acos(clamp(ray.y, -1.0, 1.0)) / PI);
}
vec3 lensedRay(vec2 p) {
  float offset = atan(length(p) * focal) - lookup.x;
  int last = textureSize(angles, 0).x - 1;
  float index = clamp(log(max(offset, lookup.y) / lookup.y) / lookup.z, 0.0, 1.0) * float(last);
  int left = int(floor(index));
  float sweep = mix(texelFetch(angles, ivec2(left, 0), 0).r,
                    texelFetch(angles, ivec2(min(left + 1, last), 0), 0).r, fract(index));
  return vec3(p / max(length(p), 1e-8) * sin(sweep), -cos(sweep));
}
vec3 legacyStar(vec2 uv, vec2 dx, vec2 dy) {
  return max(vec3(0), textureGrad(sky, uv, dx, dy).rgb - textureGrad(galaxyMap, uv, dx, dy).rgb);
}
vec3 legacyStars(vec2 uv, vec2 dx, vec2 dy, float radius) {
  vec3 core = legacyStar(uv, dx, dy), light = core;
  float weight = smoothstep(0.20 * min(resolution.x,resolution.y), 0.50 * max(resolution.x,resolution.y), radius);
  float spread = starStyle.y * weight, halo = starStyle.z * weight;
  float ratio = resolution.y / cssHeight;
  if (spread > 0.0) {
    float reach = 3.0 * spread * ratio;
    vec3 across = max(legacyStar(uv+dx*reach,dx,dy),legacyStar(uv-dx*reach,dx,dy));
    vec3 along = max(legacyStar(uv+dy*reach,dx,dy),legacyStar(uv-dy*reach,dx,dy));
    light += 0.65 * spread * max(max(across,along) - core,vec3(0));
  }
  if (halo > 0.0) {
    float footprint = max(1.0, 6.0 * ratio);
    light += 2.0 * halo * max(legacyStar(uv,dx*footprint,dy*footprint) - core,vec3(0));
  }
  return light;
}
float majorEigenvalue(float a, float b, float d) {
  return 0.5 * (a + d + length(vec2(a-d,2.0*b)));
}
vec3 opticalDebug(vec2 screen, vec2 dx, vec2 dy) {
  if (diagnostic == 1) {
    vec2 size = useCatalog ? vec2(textureSize(observedMap,0)) : vec2(textureSize(galaxyMap,0));
    vec2 x = dx * size, y = dy * size;
    float a = dot(x,x), b = dot(x,y), d = dot(y,y);
    float major = sqrt(majorEigenvalue(a,b,d));
    float minor = abs(x.x*y.y-x.y*y.x) / max(major,1e-8);
    float lod = clamp(log2(max(minor, major / textureAnisotropy)) / 5.0, 0.0, 1.0);
    return mix(vec3(.08,.28,.53),vec3(1.0,.52,.12),lod);
  }
  vec3 straight = normalize(vec3(screen*focal,1.0));
  vec3 physical = lensOn ? lensedRay(screen) : straight;
  vec3 a = dFdx(physical), b = dFdy(physical);
  if (diagnostic == 2) {
    float mu = length(cross(dFdx(straight),dFdy(straight))) / max(length(cross(a,b)),1e-10);
    float stops = clamp(log2(mu) / 4.0, -1.0, 1.0);
    return mix(vec3(.25),stops >= 0.0 ? vec3(1.0,.44,.08) : vec3(.05,.35,1.0),abs(stops));
  }
  float aa = dot(a,a), bb = dot(b,b), ab = dot(a,b);
  float major = majorEigenvalue(aa,ab,bb);
  float anisotropy = length(cross(a,b)) / max(major,1e-10);
  float axis = 0.5 * atan(2.0*ab, aa-bb+1e-15) + 0.5 * PI;
  vec3 hue = 0.5 + 0.48 * cos(2.0 * axis - vec3(0.0, 2.0944, 4.1888));
  return mix(vec3(.24),hue,clamp(1.0-anisotropy,0.0,1.0));
}
vec3 displayRGB(vec3 linearLight) {
  return mix(12.92 * linearLight, 1.055 * pow(linearLight, vec3(1.0 / 2.4)) - .055,
             greaterThan(linearLight,vec3(.0031308)));
}

void main() {
  vec2 screen = (2.0 * gl_FragCoord.xy - resolution) / resolution.y;
  float shadowRadius = tan(lookup.x) / focal;
  float gap = length(screen) - shadowRadius;
  vec2 shift = displacement(screen, shadowRadius);
  vec2 sampleScreen = screen + shift;
  vec3 ray = lensOn ? lensedRay(sampleScreen) : normalize(vec3(sampleScreen * focal,1.0));
  ray.yz = vec2(orbit.w * ray.y + orbit.z * ray.z, orbit.w * ray.z - orbit.z * ray.y);
  ray.xz = vec2(orbit.y * ray.x + orbit.x * ray.z, orbit.y * ray.z - orbit.x * ray.x);
  vec2 uv = skyUV(ray);
  vec3 gasRay = ray;
  if (useCatalog && gravityTarget.w > 0.0 && dustPull > 0.0) {
    float d = length(ray-gravityTarget.xyz);
    float weight = 1.0-smoothstep(0.0,gravityTarget.w,d);
    gasRay = normalize(ray + (ray-gravityTarget.xyz)*dustPull*weight);
  }
  vec2 gasUV = skyUV(gasRay);
  vec2 dx = dFdx(gasUV), dy = dFdy(gasUV);
  dx.x -= round(dx.x); dy.x -= round(dy.x);
  float edge = max(fwidth(gap),1e-7);
  float mask = lensOn ? smoothstep(-0.5*edge,0.5*edge,gap) : 1.0;

  vec3 display;
  if (diagnostic != 0) {
    display = opticalDebug(screen,dx,dy);
  } else if (layer == 3) {
    display = vec3(abs(shift.x),abs(shift.y),length(shift)) * 50.0;
  } else {
    vec3 light = vec3(0);
    if (layer != 1) {
      vec3 gas = useCatalog ? textureGrad(observedMap,gasUV,dx,dy).rgb : textureGrad(galaxyMap,uv,dx,dy).rgb;
      // Calibrate the diffuse radiance to the existing appearance while retaining dark structure.
      if (useCatalog) gas *= .59 + .88 * sqrt(gas);
      light += pow(max(gas,vec3(0)),vec3(galaxyStyle.y)) * galaxyStyle.x * grade.w;
    }
    if (layer != 2 && starStyle.x > 0.0) {
      vec3 stars = useCatalog ? texelFetch(starField,ivec2(gl_FragCoord.xy),0).rgb
                              : legacyStars(uv,dx,dy,length(gl_FragCoord.xy - 0.5 * resolution));
      light += stars * starStyle.x;
    }
    if (lensOn) light *= 1.0 + rim.x * exp(-abs(gap) * cssHeight / (2.0 * rim.y));
    light *= grade.x * vec3(1.0+grade.z,1.0,1.0-grade.z);
    light = pow(max(light,vec3(0)),vec3(grade.y));
    display = displayRGB(1.0 - exp(-light));
  }
  color = vec4(display * mask,1.0);
}
`,t=`uniform vec2 resolution;
uniform float tension, driftTime;
uniform vec4 drift;
uniform vec4 waves[4];
uniform int waveCount, waveMode;
uniform vec4 waveShape;
uniform vec3 waveTrain;
const float PI = 3.14159265359;

vec2 waveShift(vec2 screen, float shadowRadius, vec4 wave) {
  vec2 center = (wave.xy * 2.0 - 1.0) * vec2(resolution.x / resolution.y, 1.0);
  vec2 delta = screen - center;
  float r = length(delta);
  vec2 outward = delta / max(r, 0.00001);
  float gap = r - shadowRadius * wave.w;
  float reach = waveShape.x * (1.0 + 0.35 * waveTrain.z * outward.x);
  float age = wave.z;
  float travel = age * waveShape.z;
  float front = reach * travel;
  if (waveMode == 1) front = reach * (1.0 - travel);
  if (waveMode == 2) front = reach * (0.5 - 0.5 * cos(2.0 * PI * travel));
  float spacing = waveShape.w;
  float behind = (front - gap) / spacing;
  // One smooth packet with the selected number of signed crests.
  float window = smoothstep(-0.55, 0.0, behind) * (1.0 - smoothstep(waveTrain.x - 1.0, waveTrain.x - 0.45, behind));
  float envelope = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.78, 1.0, age));
  float falloff = exp(-waveTrain.y * (age + max(0.0, gap) / reach));
  float boundary = smoothstep(0.0, 0.028, gap) * (1.0 - smoothstep(reach, reach + spacing * 0.5, gap));
  return outward * cos(2.0 * PI * behind) * window * envelope * falloff * boundary * waveShape.y;
}

vec2 displacement(vec2 screen, float shadowRadius) {
  float r = length(screen);
  float gap = r - shadowRadius;
  vec2 outward = screen / max(r, 1e-8);
  float theta = atan(outward.y, outward.x + 1e-10);
  float band = smoothstep(0.0, 0.25, gap / drift.y) * (1.0 - smoothstep(0.45, 1.0, gap / drift.y));
  float sector = smoothstep(-0.30, 0.75, cos(3.0 * theta - 2.0 * drift.z * sin(theta)));
  float variation = sin(driftTime + 2.0 * theta + drift.z * sin(5.0 * theta));
  float slide = drift.x * band * sector * mix(variation, sin(driftTime), drift.w);
  vec2 sum = vec2(0);
  for (int i=0; i<4; i++) { if (i >= waveCount) break; sum += waveShift(screen, shadowRadius, waves[i]); }
  sum *= min(1.0, 0.045 / max(0.00001,length(sum)));
  return tension * (vec2(-outward.y,outward.x) * slide + sum);
}
`,n={amplitude:50,asymmetry:0,attraction:70,auto:1,bloom:26,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,debug:0,direction:0,distance:30,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.2,inertia:65,influence:9,latitude:0,layer:2,lens:1,longitude:347.6,maxShift:3,mode:3,motion:0,period:2,radius:42,rate:1,repulsion:1.3,resistance:5,rim:17,scale:1,sensitivity:50,source:0,speed:1,starSize:26,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},r={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],period:[`环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`]},i={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按涟漪`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],layer:[`图层`,[`合成`,`星场`,`尘带`,`位移场`],0],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0]},a={auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1]};function o(){let e={};for(let[t,n]of Object.entries(r))e[t]=n[4];for(let[t,n]of Object.entries(i))e[t]=n[2];for(let[t,n]of Object.entries(a))e[t]=Number(n[1]);return e}function s(){return{...o(),...n}}function c(e){let t=JSON.parse(e);if(![1,2,3].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?o():s();for(let e of Object.keys(n)){let a=t.settings[e];if(a===void 0)continue;if(!Number.isFinite(a))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(a*=50);let o=r[e],s=o?o[2]:(i[e]?.[1].length??2)-1,c=o?o[1]:0;if(a<c||a>s||!o&&!Number.isInteger(a))throw Error(`预设数值越界`);n[e]=a}return n}function l(e,t,n){let r=null,i=0,a=0,o=0,s=0,c=0,l=e=>(e%360+360)%360;function u(e,n){t.longitude=l(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function d(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,s=c=0}return e.addEventListener(`pointerdown`,s=>{!s.isPrimary||s.button!==0||t.mode!==1&&t.mode!==2||(t.mode===2?n(s.clientX/e.clientWidth,1-s.clientY/e.clientHeight):(d(),r=s.pointerId,e.setPointerCapture(r),i=s.clientX,a=s.clientY,o=s.timeStamp))}),e.addEventListener(`pointermove`,n=>{if(r!==n.pointerId||t.mode!==1)return;let l=t.sensitivity/50*180/e.clientWidth,d=(i-n.clientX)*l,f=(n.clientY-a)*l,p=Math.max(.008,(n.timeStamp-o)/1e3);s=Math.max(-360,Math.min(360,d/p)),c=t.free?Math.max(-360,Math.min(360,f/p)):0,u(d,f),i=n.clientX,a=n.clientY,o=n.timeStamp}),e.addEventListener(`pointerup`,e=>{if(r!==e.pointerId)return;r=null;let t=Math.exp(-Math.max(0,e.timeStamp-o)/75);s*=t,c*=t}),e.addEventListener(`pointercancel`,d),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&d()}),window.addEventListener(`blur`,d),{stop:d,advance(e){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(s=c=0);let n=1.1+14*(1-t.inertia/100)**2,i=Math.exp(-n*e),a=(1-i)/n,o=t.auto?(t.direction?-6:6)*e/t.period:0;u(s*a+o,c*a),s*=i,c*=i}}}function u(e){let t=document.querySelector(`#lens-controls`),n=t.querySelector(`.lens-settings`),o=s(),u=0,d=0,f=0,p=!1,m=o.mode,h=[],g=new Float32Array(16);function _(e=.5,t=.5,n=!0){h.length===4&&h.shift(),h.push({x:e,y:t,start:u,central:n})}let v=l(e,o,(e,t)=>_(e,t,!1)),y=new Map,b=new Map,x=document.createElement(`p`);x.setAttribute(`role`,`status`);let S=document.querySelector(`#stats`),C=``;function w(e,t=!1){let r=document.createElement(`details`);r.open=t;let i=document.createElement(`summary`);i.textContent=e,r.append(i);let a=document.createElement(`div`);return a.className=`group-fields`,r.append(a),n.append(r),a}function T(e){let t=y.get(e),n=o[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let i=b.get(e);i&&(i.textContent=Number(n.toFixed(2))+r[e][5])}function E(e,t){for(let n of t){let t=r[n],s=i[n],c=document.createElement(`label`),l=document.createElement(`span`),d=s?document.createElement(`select`):document.createElement(`input`);if(d.id=n,c.htmlFor=n,c.append(l),t&&d instanceof HTMLInputElement){l.textContent=t[0],d.type=`range`,d.min=String(t[1]),d.max=String(t[2]),d.step=String(t[3]);let e=document.createElement(`span`);e.className=`reading`,b.set(n,e),c.append(e)}else s&&d instanceof HTMLSelectElement?(l.textContent=s[0],s[1].forEach((e,t)=>d.add(new Option(e,String(t))))):d instanceof HTMLInputElement&&(l.textContent=a[n][0],d.type=`checkbox`);c.append(d),e.append(c),y.set(n,d),T(n),d.addEventListener(`input`,()=>{o[n]=d instanceof HTMLInputElement&&d.type===`checkbox`?Number(d.checked):Number(d.value),[`mode`,`longitude`,`latitude`,`free`].includes(n)&&v.stop(),n===`latitude`&&o.latitude&&(o.free=1,T(`free`)),n===`free`&&!o.free&&(o.latitude=0,T(`latitude`)),n===`continuous`&&(f=u),T(n)})}}function D(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function O(e){v.stop(),Object.assign(o,e),y.forEach((e,t)=>T(t)),h.length=0,f=u,U()}let k=w(`观察者`,!0);E(k,[`source`,`mode`,`longitude`,`inertia`]);let A=document.createElement(`details`),j=document.createElement(`summary`);j.textContent=`镜头与自动环绕`;let M=document.createElement(`div`);M.className=`group-fields`,A.append(j,M),k.append(A),E(M,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`period`,`direction`]),D(M,`复位镜头`,()=>{v.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])o[e]=s()[e],T(e)});let N=w(`空间涟漪`,!0);D(N,`释放涟漪 · Pulse`,()=>_()).id=`pulse`,D(N,`清除波纹`,()=>{h.length=0,o.continuous=0,T(`continuous`)}),E(N,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let P=document.createElement(`input`);P.type=`range`,P.min=`0`,P.max=`100`,P.value=`0`,P.id=`scrub`;let F=document.createElement(`label`);F.textContent=`单波时间轴（拖动暂停）`,F.append(P),N.append(F),P.oninput=()=>{o.frozen=1,o.continuous=0,T(`frozen`),T(`continuous`),h.length=0,_(),h[0].start=u-Number(P.value)/100*o.duration},E(w(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let I=w(`鼠标引力 · 恒星读数`);D(I,`启用逐星引力`,()=>{o.source=0,o.mode=3,v.stop(),T(`source`),T(`mode`)}),E(I,[`attraction`,`influence`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let L=document.createElement(`output`);L.className=`star-info`,I.append(L);let R=document.createElement(`a`);R.href=`./credits.txt`,R.target=`_blank`,R.rel=`noopener`,R.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,I.append(R);let z=w(`天文事件`);z.textContent=`掠光、尘埃流、小行星、超新星、恒星诞生与潮汐瓦解均待实现。`;let B=w(`画面与性能`);E(B,[`layer`,`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let V=document.createElement(`output`);V.className=`star-info`;let H=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function U(){V.textContent=H[o.diagnostic],V.hidden=o.diagnostic===0}y.get(`diagnostic`).addEventListener(`input`,U),U(),B.append(V),D(B,`冻结画质基线`,()=>{O({...o,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0})}),D(B,`前进一帧`,()=>{o.frozen=1,T(`frozen`),d+=1/Number(i.fps[1][o.fps])}),E(w(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),E(w(`银河尘带`),[`galaxy`,`galaxyExposure`,`galaxyContrast`]);let W=w(`书签与预设`);D(W,`恢复默认预设`,()=>O(s()));let G=()=>JSON.stringify({version:3,settings:o},null,2),K=e=>`aeon:observatory:v1:`+e,q=`A`;D(W,`切换 A/B`,()=>{try{let e=localStorage.getItem(K(`A`)),t=localStorage.getItem(K(`B`));if(!e||!t){x.textContent=`请先保存 A 和 B`;return}let n=q===`A`?`B`:`A`;O(c(n===`A`?e:t)),q=n,x.textContent=`当前对照 `+n}catch{x.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=K(e);D(W,`保存 `+t,()=>{try{localStorage.setItem(n,G()),x.textContent=`已保存 `+t}catch{x.textContent=`本机存储不可用，可导出 JSON。`}}),D(W,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(O(c(r)),(e===`A`||e===`B`)&&(q=e)),x.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{x.textContent=`无法读取记录`}})}D(W,`导出 JSON`,()=>{let e=URL.createObjectURL(new Blob([G()],{type:`application/json`})),t=document.createElement(`a`);t.download=`aeon-preset.json`,t.href=e,t.click(),setTimeout(()=>URL.revokeObjectURL(e),1e3)});let J=document.createElement(`input`);J.type=`file`,J.accept=`.json`,J.hidden=!0,J.onchange=async()=>{try{J.files?.[0]&&(O(c(await J.files[0].text())),x.textContent=`已载入 JSON`)}catch{x.textContent=`文件不符合 AEON 预设格式`}finally{J.value=``}},W.append(J),D(W,`导入 JSON`,()=>J.click());function Y(e){p=e,v.stop(),p?(m=o.mode,o.mode=0):(o.mode=m,T(`mode`)),t.hidden=p,S.hidden=p||!o.debug}D(W,`静默（Esc 或点按画面返回）`,()=>Y(!0)),e.addEventListener(`click`,()=>{p&&Y(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(p?Y(!1):t.open=!1)}),W.append(x),t.hidden=!1;let X=0,Z=0;return{s:o,packed:g,starInfo:L,setRenderInfo(e){C=e},get time(){return u},advance(t,n){let r=o.frozen?d:t*o.rate;d=0,u+=r;let i=o.longitude,a=o.latitude;v.advance(r),(o.longitude!==i||Number(y.get(`longitude`).value).toFixed(1)!==o.longitude.toFixed(1))&&T(`longitude`),(o.latitude!==a||Number(y.get(`latitude`).value).toFixed(1)!==o.latitude.toFixed(1))&&T(`latitude`),o.continuous&&!o.frozen&&u>=f&&(_(),f=u+Math.max(.35,o.duration*.75));for(let e=h.length-1;e>=0;e--)u-h[e].start>=o.duration&&h.splice(e,1);return h.forEach((e,t)=>g.set([e.x,e.y,(u-e.start)/o.duration,Number(e.central)],4*t)),document.activeElement!==P&&(P.value=String(Math.round((h.length?g[(h.length-1)*4+2]:0)*100))),S.hidden=!o.debug||p,X++,Z+=n,Z>=.5&&(S.textContent=(X/Z).toFixed(1)+` FPS · `+(1e3*Z/X).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+h.length+` 波 · `+C,X=0,Z=0),h.length}}}var d=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,f=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,p=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,m=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function h(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var g=h(18),_=1e-7;Math.log((Math.PI/2-g)/_);function v(e,t=18){if(e<=h(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function y(e=18){let t=h(e),n=Math.log((Math.PI/2-t)/_);return Float32Array.from({length:2048},(r,i)=>v(t+_*Math.exp(n*i/2047),e))}function b(e,t,n=8192){let r=h(t),i=Math.log((Math.PI/2-r)/_)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=_*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var x=Math.PI/180;function S(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*x/2));if(r.lens&&s<=h(r.distance))return null;let c=r.lens?v(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*x,m=r.longitude*x,g=Math.cos(p)*d+Math.sin(p)*f,_=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*_,g,Math.cos(m)*_-Math.sin(m)*u]}var C=class{count;base;direction;velocity;photometry;flux;ids;view;moving;nearest=-1;affected=0;constructor(e){let t=this.view=new DataView(e);if(t.byteLength<12||t.getUint32(0)!==0x47414531||t.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let n=this.count=t.getUint32(4,!0);if(12+n*36!==e.byteLength)throw Error(`星表记录不完整`);this.base=new Float32Array(n*3),this.velocity=new Float32Array(n*3),this.photometry=new Float32Array(n*2),this.ids=new BigUint64Array(n),this.moving=new Uint8Array(n),this.flux=new Float32Array(n);for(let e=0;e<n;e++){let n=12+e*36,r=-t.getFloat32(n+8,!0)*x,i=t.getFloat32(n+12,!0)*x;this.ids[e]=t.getBigUint64(n,!0),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([t.getFloat32(n+28,!0),t.getFloat32(n+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}describe(e){if(e<0)return``;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}advance(e,t,n){if(!t&&!this.affected)return this.nearest=-1,!1;let r=2*Math.sin(n.influence*x/2),i=Math.min(.95*r,n.repulsion*x),a=n.maxShift*x,o=n.elasticity,s=n.resistance,c=Math.max(1,Math.ceil(e*120)),l=e/c,u=this.direction,d=this.velocity,f=this.base,p=!1,m=-1,h=r*r,g=0;for(let _=0;_<this.count;_++){let v=3*_,y=t?t[0]-u[v]:0,b=t?t[1]-u[v+1]:0,x=t?t[2]-u[v+2]:0,S=y*y+b*b+x*x,C=!!t&&S<r*r;if(C&&S<h&&(h=S,m=_),!C&&!this.moving[_])continue;if(e===0){g+=this.moving[_];continue}let w=Math.sqrt(S),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*_])*.55,E=C?n.attraction*.08*T*(1-w/r)**2*(w-i)/Math.max(w,.001):0,D=y*f[v]+b*f[v+1]+x*f[v+2],O=u[v]-f[v],k=u[v+1]-f[v+1],A=u[v+2]-f[v+2];for(let e=0;e<c;e++)d[v]+=l*((y-D*f[v])*E-o*O-s*d[v]),d[v+1]+=l*((b-D*f[v+1])*E-o*k-s*d[v+1]),d[v+2]+=l*((x-D*f[v+2])*E-o*A-s*d[v+2]),O+=l*d[v],k+=l*d[v+1],A+=l*d[v+2];let j=Math.hypot(O,k,A),M=Math.min(1,a/Math.max(j,1e-10)),N=f[v]+M*O,P=f[v+1]+M*k,F=f[v+2]+M*A,I=Math.hypot(N,P,F);if(!C&&j<1e-5&&Math.hypot(d[v],d[v+1],d[v+2])<1e-4){for(let e=v;e<v+3;e++)u[e]=f[e],d[e]=0;this.moving[_]=0}else u[v]=N/I,u[v+1]=P/I,u[v+2]=F/I,this.moving[_]=1,g++;p=!0}return this.affected=g,this.nearest=m,p}},w=Math.PI/180,T=5,E=[1,-1,1,-1];function D(e,t,n,r,i,a){let o=n.longitude*w,s=n.latitude*w,c=Math.sin(o),l=Math.cos(o),u=Math.sin(s),d=Math.cos(s),f=Math.tan(n.fov*w/2),p=(r+60)/i,m=1+60/i,h=f*Math.hypot(p,m),g=a.data.length/2-1,_=g/(a.maximum-a.minimum),v=0;function y(t,n,r,i,a){Math.abs(t)>p||Math.abs(n)>m||a<5e-4||(e[v++]=t,e[v++]=n,e[v++]=r,e[v++]=i,e[v++]=Math.min(a,32))}let{direction:b,photometry:x,flux:S}=t;for(let e=0,t=0;e<b.length;e+=3,t+=2){let r=x[t],i=x[t+1],o=S[t/2];if(r>n.starLimit)continue;let s=l*b[e]-c*b[e+2],p=l*b[e+2]+c*b[e],m=d*b[e+1]-u*p,v=d*p+u*b[e+1];if(!n.lens){v>0&&y(s/(v*f),m/(v*f),r,i,o);continue}let C=Math.sqrt(s*s+m*m),w=Math.atan2(C,v),T=Math.max(C,1e-8);for(let e=0;e<E.length;e++){let t=E[e],n=((e<2?Math.PI:3*Math.PI)-t*w-a.minimum)*_;if(n<0||n>g)continue;let c=Math.min(Math.floor(n),g-1),l=n-c,u=2*c,d=a.data[u]+(a.data[u+2]-a.data[u])*l;if(d>h)continue;let p=a.data[u+1]+(a.data[u+3]-a.data[u+1])*l,v=t*d/(T*f);y(s*v,m*v,r,i,o*Math.min(24,p/T))}}return v/T}var O=T*Float32Array.BYTES_PER_ELEMENT,k=E.length;function A(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var j=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function M(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var N=`#version 300 es
precision highp float;
layout(location = 0) in vec2 imageCenter;
layout(location = 1) in vec3 photometry; // magnitude, BP-RP, weighted linear flux
uniform vec3 lookup;
uniform float focal, renderScale, haloThreshold;
uniform vec3 coreStyle; // FWHM multiplier, halo radius, halo fraction
uniform vec2 peripheral;
flat out vec2 pointCenter;
flat out vec3 flux;
flat out vec4 psf;
flat out float spreadFraction;
/* SPACE_EFFECTS */

void main() {
  vec2 image = imageCenter;
  float shadowRadius = tan(lookup.x) / focal;
  // Solve the same small artistic displacement as the diffuse pass, without resampling a point.
  if (waveCount > 0 || (drift.x > 0.0 && abs(length(image) - shadowRadius) <= drift.y + 0.02)) {
    for (int i = 0; i < 3; ++i) image = imageCenter - displacement(image, shadowRadius);
  }
  pointCenter = 0.5 * (resolution + image * resolution.y);
  float radius = length(pointCenter - 0.5 * resolution);
  float radial = smoothstep(0.20 * min(resolution.x,resolution.y), 0.50 * max(resolution.x,resolution.y), radius);
  float core = mix(0.72, 2.28, smoothstep(0.0, 4.8, 6.6 - photometry.x)) * coreStyle.x;
  // Use intrinsic G magnitude for the gate so conjugate images use the same PSF.
  float intrinsic = 0.32 * pow(10.0, -0.4 * (photometry.x - 6.6));
  float haloGate = smoothstep(haloThreshold, 2.0 * haloThreshold, intrinsic);
  float haloFraction = haloGate * coreStyle.z * (0.5 + 0.5 * peripheral.y * radial);
  spreadFraction = 0.32 * peripheral.x * radial;
  float spread = core * (1.0 + 1.65 * peripheral.x * radial);
  float haloRadius = max(core, coreStyle.y * mix(0.65, 1.0, peripheral.y * radial));
  psf = vec4(core * renderScale, haloRadius * renderScale, haloFraction, spread * renderScale);
  float support = max(psf.x, max(spreadFraction > 0.0 ? psf.w : 0.0, haloFraction > 0.0 ? psf.y : 0.0));

  if (any(lessThan(pointCenter, vec2(-support))) || any(greaterThan(pointCenter, resolution + support))) {
    gl_Position = vec4(3.0,3.0,0.0,1.0);
    gl_PointSize = 1.0;
    return;
  }
  vec2 rasterCenter = clamp(pointCenter, vec2(0.5), resolution - 0.5);
  gl_Position = vec4(2.0 * rasterCenter / resolution - 1.0, 0.0, 1.0);
  gl_PointSize = ceil(2.0 * (support + length(rasterCenter - pointCenter))) + 3.0;
  vec3 tint = mix(vec3(0.69, 0.82, 1.0), vec3(1.0, 0.78, 0.57), clamp((photometry.y + 0.35) / 2.2, 0.0, 1.0));
  flux = tint * photometry.z;
}
`,P=`#version 300 es
precision highp float;
flat in vec2 pointCenter;
flat in vec3 flux;
flat in vec4 psf;
flat in float spreadFraction;
out vec4 pixel;

// CDF of a unit-area tent; subtract pixel-edge values to integrate its flux.
vec2 tentIntegral(vec2 x) {
  vec2 tail = 0.5 * pow(max(1.0 - abs(x), 0.0), vec2(2.0));
  return mix(tail, 1.0 - tail, greaterThanEqual(x, vec2(0.0)));
}
float pixelFraction(vec2 d, float support) {
  vec2 area = tentIntegral((d + 0.5) / support) - tentIntegral((d - 0.5) / support);
  return area.x * area.y;
}
void main() {
  vec2 d = gl_FragCoord.xy - pointCenter;
  float core = pixelFraction(d, psf.x);
  if (spreadFraction > 0.0) core = mix(core, pixelFraction(d, psf.w), spreadFraction);
  if (psf.z > 0.0) core = mix(core, pixelFraction(d, psf.y), psf.z);
  pixel = vec4(flux * core, 0.0);
}
`;function F(e,n){let r=A(e,N.replace(`/* SPACE_EFFECTS */`,t),P),i=M(e,r,[...j,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`]),a,o=e.createVertexArray();e.bindVertexArray(o);let s=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,s);let c=new Float32Array(n.count*k*(O/4));e.bufferData(e.ARRAY_BUFFER,c.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,O,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,O,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let l=e.createFramebuffer(),u=e.createTexture(),d=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],f=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let p=0,m=0;return{get bytes(){return p*m*d[f].bytes},get format(){return d[f].label},setOpticalTable(e,t){a=b(e,t)},draw(t,h,g,_){if(e.bindFramebuffer(e.FRAMEBUFFER,l),t!==p||h!==m){for(p=t,m=h,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u);f<d.length;f++){let n=d[f];if(e.texImage2D(e.TEXTURE_2D,0,n.internal,t,h,0,n.channels,n.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,u,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(f===d.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,t,h),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(r),_(i),e.uniform1f(i.renderScale,g.scale),e.uniform1f(i.haloThreshold,g.bloomThreshold),e.uniform3f(i.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(i.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(o);let v=D(c,n,g,t,h,a);e.bindBuffer(e.ARRAY_BUFFER,s),v>0&&e.bufferSubData(e.ARRAY_BUFFER,0,c,0,O/4*v),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,v),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var I=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;async function L(n){let r=n.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!r)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let a=r,o=new Image;o.src=d;let s=new Image;s.src=f;let c=new Image;c.src=p;let[l]=await Promise.all([fetch(m).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),o.decode(),s.decode(),c.decode()]),g=new C(l),v=F(a,g),b=A(a,I,e.replace(`/* SPACE_EFFECTS */`,t));a.useProgram(b);let x=a.createTexture();a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,x),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.NEAREST),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.NEAREST),a.uniform1i(a.getUniformLocation(b,`angles`),0),a.uniform1i(a.getUniformLocation(b,`starField`),3);let w=a.getExtension(`EXT_texture_filter_anisotropic`),T=w?Math.min(8,a.getParameter(w.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,E=a.getParameter(a.MAX_TEXTURE_SIZE),D=a.getParameter(a.MAX_VIEWPORT_DIMS);a.pixelStorei(a.UNPACK_COLORSPACE_CONVERSION_WEBGL,a.NONE);for(let[e,t,n]of[[1,o,`sky`],[2,s,`galaxyMap`],[4,c,`observedMap`]])a.activeTexture(a.TEXTURE0+e),a.bindTexture(a.TEXTURE_2D,a.createTexture()),a.texImage2D(a.TEXTURE_2D,0,a.SRGB8_ALPHA8,a.RGBA,a.UNSIGNED_BYTE,t),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR_MIPMAP_LINEAR),a.generateMipmap(a.TEXTURE_2D),w&&a.texParameterf(a.TEXTURE_2D,w.TEXTURE_MAX_ANISOTROPY_EXT,T),a.uniform1i(a.getUniformLocation(b,n),e);let O=M(a,b,[...j,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layer`,`diagnostic`,`useCatalog`,`gravityTarget`,`dustPull`]);a.uniform1f(O.textureAnisotropy,T);let k=u(n),N=k.s,P=0,L=0,R=0,z=null;n.addEventListener(`pointermove`,e=>{z=[e.clientX/n.clientWidth,e.clientY/n.clientHeight]}),n.addEventListener(`pointerleave`,()=>{z=null}),window.addEventListener(`blur`,()=>{z=null});let B=-1/0,V=0,H=0,U=0,W=``,G=0;function K(e){if(a.isContextLost())return;requestAnimationFrame(K);let t=1e3/Number(i.fps[1][N.fps]);if(e+.1<U)return;let r=H?(e-H)/1e3:0;H=e,U=U>0&&e-U<t?U+t:e+t;let o=k.advance(Math.min(r,.1),r),s=N.source===0&&N.mode===3&&z?S(z[0],z[1],innerWidth/innerHeight,N):null;if(g.advance(k.time-V,s,N)&&G++,V=k.time,e-B>200){let t=N.source===0?g.count.toLocaleString()+` 个 Gaia DR3 源 · `+g.affected+` 个活动源`:`旧版合成贴图仅用于对照`;k.starInfo.textContent=g.describe(g.nearest)||t,B=e}let c=Math.min(N.scale*devicePixelRatio,E/innerWidth,E/innerHeight,D[0]/innerWidth,D[1]/innerHeight),l=Math.max(1,Math.round(innerWidth*c)),u=Math.max(1,Math.round(innerHeight*c));if((n.width!==l||n.height!==u)&&(n.width=l,n.height=u),P!==N.distance){let e=y(N.distance);L=h(N.distance),R=Math.log((Math.PI/2-L)/_),a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,x),a.texImage2D(a.TEXTURE_2D,0,a.R32F,e.length,1,0,a.RED,a.FLOAT,e),v.setOpticalTable(e,N.distance),P=N.distance}let d=N.longitude*Math.PI/180,f=N.latitude*Math.PI/180,p=k.time*N.driftSpeed*.16,m=N.drift*N.driftStrength*14e-5;function C(e){a.uniform2f(e.resolution,l,u),a.uniform3f(e.lookup,L,_,R),a.uniform4f(e.orbit,Math.sin(d),Math.cos(d),Math.sin(f),Math.cos(f)),a.uniform1f(e.focal,Math.tan(N.fov*Math.PI/360)),a.uniform1i(e.lensOn,N.lens),a.uniform1f(e.tension,N.tension/100),a.uniform1f(e.driftTime,p),a.uniform4f(e.drift,m,N.width*.02,N.turbulence/100,N.coherence/100),a.uniform4fv(e[`waves[0]`],k.packed),a.uniform1i(e.waveCount,o),a.uniform1i(e.waveMode,N.motion),a.uniform4f(e.waveShape,N.radius*.02,N.amplitude*4e-4,N.speed,2*N.wavelength/innerHeight),a.uniform3f(e.waveTrain,N.count,N.damping*.02,N.asymmetry/100)}if(N.source===0&&N.layer<2&&N.diagnostic===0&&N.stars>0){let e=[l,u,N.scale,d,f,N.fov,N.distance,N.lens,G,N.starCore,N.starLimit,N.haloRadius,N.haloStrength,N.starSize,N.bloom,N.bloomThreshold,N.tension,m,N.width,N.turbulence,N.coherence,m?p:0,o,...o?[...k.packed,N.motion,N.radius,N.amplitude,N.speed,N.wavelength,N.count,N.damping,N.asymmetry,innerHeight]:[]].join(`/`);e!==W&&(v.draw(l,u,N,C),W=e)}N.debug&&k.setRenderInfo((v.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+v.format),a.viewport(0,0,l,u),a.useProgram(b),C(O),a.uniform1i(O.useCatalog,Number(N.source===0)),a.uniform4f(O.gravityTarget,s?.[0]??0,s?.[1]??0,s?.[2]??0,s?N.influence*Math.PI/180:0),a.uniform1f(O.dustPull,N.dustResponse*N.attraction*3e-5),a.uniform1f(O.cssHeight,innerHeight),a.uniform2f(O.rim,N.rim/100,N.thickness),a.uniform4f(O.grade,2**N.exposure,N.contrast,N.warmth*.0018,N.galaxy),a.uniform2f(O.galaxyStyle,2**N.galaxyExposure,N.galaxyContrast),a.uniform3f(O.starStyle,N.stars,N.starSize/100,N.bloom/100),a.uniform1i(O.layer,N.layer),a.uniform1i(O.diagnostic,N.diagnostic),a.drawArrays(a.TRIANGLES,0,3)}requestAnimationFrame(K)}var R=document.querySelector(`#universe`),z=document.querySelector(`#startup-status`);async function B(){try{await L(R),z.hidden=!0}catch(e){console.error(e),z.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,z.hidden=!1}}R.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),z.hidden=!1,z.textContent=`正在等待图形设备恢复…`}),R.addEventListener(`webglcontextrestored`,()=>location.reload()),B();