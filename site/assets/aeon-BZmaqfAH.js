import{n as e,r as t,t as n}from"./gl-program-D_4nOoAO.js";var r=`#version 300 es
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
/* DAWN_RIM */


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
    if (lensOn && layer != 1 && dawnLight.x > 0.0) light += dawnRadiance(screen, shadowRadius, gap, edge);
    light *= grade.x * vec3(1.0+grade.z,1.0,1.0-grade.z);
    light = pow(max(light,vec3(0)),vec3(grade.y));
    display = displayRGB(1.0 - exp(-light));
  }
  color = vec4(display * mask,1.0);
}
`,i=`uniform vec2 resolution;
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
`,a=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
uniform vec4 dawnLight; // amplitude, halo balance, softness, signed asymmetry
uniform vec4 dawnEdge; // core e-fold CSS pixels, radial scale, tint r/g
uniform float dawnBlue;

vec3 dawnRadiance(vec2 screen, float radius, float gap, float pixelWidth) {
  float heightToCss = .5 * cssHeight;
  float radiusCss = radius * heightToCss;
  float dist = gap * heightToCss;
  float width = max(1.4, min(160.0, radiusCss * dawnEdge.y));
  float haloReach = width * (3.8 + 1.6 * dawnLight.z);
  // Hard exterior mask for the enhancement, independent of the baseline AA.
  if (gap < 0.0 || dist > haloReach) return vec3(0.0);

  vec2 normal = screen / max(radius + gap, 1e-7);
  float along = dot(normal, dawnShape.xy);
  float across = dot(normal, vec2(-dawnShape.y, dawnShape.x));
  float theta = atan(across, along + 1e-10);
  float skew = mix(1.0 - dawnLight.w * .44, 1.0 + dawnLight.w * .44, smoothstep(-.35, .35, theta));
  float angularDist = abs(theta) / skew;
  float arc = dawnShape.z;
  float coreWeight = 1.0 - smoothstep(.12 * arc, arc, angularDist);
  // Integrate a one-sided exponential across the boundary pixel. The color
  // still receives the original shadow coverage in the caller.
  float pixel = max(.01, pixelWidth * heightToCss);
  float coreWidth = dawnEdge.x;
  float inner = max(0.0, dist - .5 * pixel);
  float outer = dist + .5 * pixel;
  float core = coreWeight * coreWidth / pixel * (exp(-inner / coreWidth) - exp(-outer / coreWidth));

  float glowArc = min(2.50, arc * (1.05 + .26 * dawnShape.w));
  float glowWeight = 1.0 - smoothstep(.10 * glowArc, glowArc, angularDist);
  float outward = dist / width;
  float onset = smoothstep(0.0, min(3.0, width * .28), dist + .35 * pixel);
  float end = 1.0 - smoothstep(.68 * haloReach, haloReach, dist);
  float glow = glowWeight * onset * exp(-outward * mix(2.25, 1.30, dawnLight.z)) * end;

  // Horizontal footprint in screen space, with its own reach and bias.
  float x = normal.x - dawnShape.x;
  float spread = .16 + .74 * dawnShape.w;
  float xWeight = 1.0 - smoothstep(.07 * spread, spread, abs(x - .45 * dawnLight.w * spread));
  float scatterArc = min(2.65, arc + .42 + .25 * dawnShape.w);
  float scatterWeight = (1.0 - smoothstep(.05 * scatterArc, scatterArc, angularDist)) * xWeight;
  float scatter = scatterWeight * onset * exp(-outward * mix(1.15, .69, dawnLight.z)) * end;
  vec3 tint = vec3(dawnEdge.zw, dawnBlue);
  return dawnLight.x * (.83 * core * mix(tint, vec3(1.0), .23)
    + dawnLight.y * (.31 * glow + .14 * scatter) * tint);
}
`,o=2*Math.PI,s=Math.PI/180,c=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),l=(e,t,n)=>e+(t-e)*n;function u(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function d(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*u(a[r])+.7152*u(a[r+1])+.0722*u(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return f(o)}function f(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:c((e-a)/(o*1.08)))}function p(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return l(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function m(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function h(e,t,n,r){let i=(n%360+360)%360*s,a=e.dawnMode===0?0:e.dawnObserver/100,u=e.dawnMode===0?0:e.dawnBackground/100,d=e.dawnMode===2?e.dawnAmplitude/100:0,f=p(t,n-22),m=p(t,n+22),h=.56*p(t,n)+.22*(f+m),g=l(.48,h,u),_=c((m-f)*1.6,-1,1)*u,v=.67*Math.sin(o*r/117)+.33*Math.sin(o*r/173+.7),y=Math.sin(o*r/227+.8),b=Math.sin(o*r/617-.7),x=Math.sin(o*r/2183+.9),S=a*(8*Math.sin(i+.2)+70*_)+6*x*d,C=(e.dawnDirection+S)*s,w=c(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*_)+.12*y*d,-.85,.85),T=c(e.dawnTemperature*.5+.5+a*(.35*(g-.42)+.05*Math.cos(i))+.12*b*d),E=e.dawnIntensity/100*l(1,.075+1.36*h**1.3,u)*(1+.06*a*Math.cos(i+.3)+.16*v*d);return{axis:[Math.cos(C),Math.sin(C)],arc:Math.min(2.25,e.dawnArc*s*.5*l(1,.48+1.24*g,a)),horizontal:e.dawnHorizontal/100*l(1,.6+.62*g+.59*Math.abs(_),a)*(1+.18*y*d),radial:e.dawnRadial/100*l(1,.5+.96*g,a)*(1+.16*v*d),core:e.dawnCore,energy:E,halo:e.dawnHalo/100*l(1,.54+.47*g+.85*Math.abs(_),a),softness:e.dawnSoftness/100,aspect:w,tint:[.64+.36*T,.8+.08*T,1-.31*T]}}var g={amplitude:50,asymmetry:0,attraction:70,auto:1,bloom:26,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,debug:0,direction:0,distance:30,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.2,inertia:65,influence:9,latitude:0,layer:2,lens:1,longitude:347.6,maxShift:3,mode:3,motion:0,period:2,radius:42,rate:1,repulsion:1.3,resistance:5,rim:17,scale:1,sensitivity:50,source:0,speed:1,starSize:26,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},_={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],period:[`环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},v={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按涟漪`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],layer:[`图层`,[`合成`,`星场`,`尘带`,`位移场`],0],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},y={auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},b=[`dawnEnabled`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function x(){let e={};for(let[t,n]of Object.entries(_))e[t]=n[4];for(let[t,n]of Object.entries(v))e[t]=n[2];for(let[t,n]of Object.entries(y))e[t]=Number(n[1]);return e}function S(){return{...x(),...g}}function C(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?x():S();t.version<4&&(n.dawnEnabled=0);for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=_[e],a=i?i[2]:(v[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function w(e,t,n){let r=null,i=0,a=0,o=0,s=0,c=0,l=e=>(e%360+360)%360;function u(e,n){t.longitude=l(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function d(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,s=c=0}return e.addEventListener(`pointerdown`,s=>{!s.isPrimary||s.button!==0||t.mode!==1&&t.mode!==2||(t.mode===2?n(s.clientX/e.clientWidth,1-s.clientY/e.clientHeight):(d(),r=s.pointerId,e.setPointerCapture(r),i=s.clientX,a=s.clientY,o=s.timeStamp))}),e.addEventListener(`pointermove`,n=>{if(r!==n.pointerId||t.mode!==1)return;let l=t.sensitivity/50*180/e.clientWidth,d=(i-n.clientX)*l,f=(n.clientY-a)*l,p=Math.max(.008,(n.timeStamp-o)/1e3);s=Math.max(-360,Math.min(360,d/p)),c=t.free?Math.max(-360,Math.min(360,f/p)):0,u(d,f),i=n.clientX,a=n.clientY,o=n.timeStamp}),e.addEventListener(`pointerup`,e=>{if(r!==e.pointerId)return;r=null;let t=Math.exp(-Math.max(0,e.timeStamp-o)/75);s*=t,c*=t}),e.addEventListener(`pointercancel`,d),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&d()}),window.addEventListener(`blur`,d),{stop:d,advance(e){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(s=c=0);let n=1.1+14*(1-t.inertia/100)**2,i=Math.exp(-n*e),a=(1-i)/n,o=t.auto?(t.direction?-6:6)*e/t.period:0;u(s*a+o,c*a),s*=i,c*=i}}}function T(e){let t=document.querySelector(`#lens-controls`),n=t.querySelector(`.lens-settings`),r=S(),i=m(),a=!1,o=0,s=0,c=0,l=!1,u=r.mode,d=[],f=new Float32Array(16);function p(e=.5,t=.5,n=!0){d.length===4&&d.shift(),d.push({x:e,y:t,start:o,central:n})}let h=w(e,r,(e,t)=>p(e,t,!1)),g=new Map,x=new Map,T=document.createElement(`p`);T.setAttribute(`role`,`status`);let E=document.querySelector(`#stats`),D=``;function O(e,t=!1){let r=document.createElement(`details`);r.open=t;let i=document.createElement(`summary`);i.textContent=e,r.append(i);let a=document.createElement(`div`);return a.className=`group-fields`,r.append(a),n.append(r),a}function k(e){let t=g.get(e),n=r[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let i=x.get(e);i&&(i.textContent=Number(n.toFixed(2))+_[e][5])}function A(e,t){for(let n of t){let t=_[n],i=v[n],a=document.createElement(`label`),s=document.createElement(`span`),l=i?document.createElement(`select`):document.createElement(`input`);if(l.id=n,a.htmlFor=n,a.append(s),t&&l instanceof HTMLInputElement){s.textContent=t[0],l.type=`range`,l.min=String(t[1]),l.max=String(t[2]),l.step=String(t[3]);let e=document.createElement(`span`);e.className=`reading`,x.set(n,e),a.append(e)}else i&&l instanceof HTMLSelectElement?(s.textContent=i[0],i[1].forEach((e,t)=>l.add(new Option(e,String(t))))):l instanceof HTMLInputElement&&(s.textContent=y[n][0],l.type=`checkbox`);a.append(l),e.append(a),g.set(n,l),k(n),l.addEventListener(`input`,()=>{r[n]=l instanceof HTMLInputElement&&l.type===`checkbox`?Number(l.checked):Number(l.value),[`mode`,`longitude`,`latitude`,`free`].includes(n)&&h.stop(),n===`latitude`&&r.latitude&&(r.free=1,k(`free`)),n===`free`&&!r.free&&(r.latitude=0,k(`latitude`)),n===`continuous`&&(c=o),k(n)})}}function j(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function M(e){h.stop(),Object.assign(r,e),g.forEach((e,t)=>k(t)),d.length=0,c=o,ee(),re()}let N=O(`观察者`,!0);A(N,[`source`,`mode`,`longitude`,`inertia`]);let P=document.createElement(`details`),F=document.createElement(`summary`);F.textContent=`镜头与自动环绕`;let I=document.createElement(`div`);I.className=`group-fields`,P.append(F,I),N.append(P),A(I,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`period`,`direction`]),j(I,`复位镜头`,()=>{h.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])r[e]=S()[e],k(e)});let L=O(`空间涟漪`,!0);j(L,`释放涟漪 · Pulse`,()=>p()).id=`pulse`,j(L,`清除波纹`,()=>{d.length=0,r.continuous=0,k(`continuous`)}),A(L,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let R=document.createElement(`input`);R.type=`range`,R.min=`0`,R.max=`100`,R.value=`0`,R.id=`scrub`;let z=document.createElement(`label`);z.textContent=`单波时间轴（拖动暂停）`,z.append(R),L.append(z),R.oninput=()=>{r.frozen=1,r.continuous=0,k(`frozen`),k(`continuous`),d.length=0,p(),d[0].start=o-Number(R.value)/100*r.duration},A(O(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let B=O(`鼠标引力 · 恒星读数`);j(B,`启用逐星引力`,()=>{r.source=0,r.mode=3,h.stop(),k(`source`),k(`mode`)}),A(B,[`attraction`,`influence`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let V=document.createElement(`output`);V.className=`star-info`,B.append(V);let H=document.createElement(`a`);H.href=`./credits.txt`,H.target=`_blank`,H.rel=`noopener`,H.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,B.append(H);let U=O(`天文事件`);U.textContent=`掠光、尘埃流、小行星、超新星、恒星诞生与潮汐瓦解均待实现。`;let W=O(`画面与性能`);A(W,[`layer`,`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let G=document.createElement(`output`);G.className=`star-info`;let K=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function ee(){G.textContent=K[r.diagnostic],G.hidden=r.diagnostic===0}g.get(`diagnostic`).addEventListener(`input`,ee),ee(),W.append(G),j(W,`冻结画质基线`,()=>{M({...r,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),j(W,`前进一帧`,()=>{r.frozen=1,k(`frozen`),s+=1/Number(v.fps[1][r.fps])}),A(O(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),A(O(`银河尘带`),[`galaxy`,`galaxyExposure`,`galaxyContrast`]);let q=O(`Dawn Rim / 晨曦光影`),J=document.createElement(`a`);J.href=`./dawn.html`,J.textContent=`打开纯黑光丝实验`,q.append(J);let Y=document.createElement(`output`);Y.className=`star-info`,Y.setAttribute(`role`,`status`);let X=j(q,`冻结晨曦`,()=>{i.toggle(r),ne()});X.id=`freeze-dawn`;let te=j(q,`A/B 对比`,()=>{a=!a,ne()});te.id=`compare-dawn`;function ne(){X.setAttribute(`aria-pressed`,String(i.frozen)),X.textContent=i.frozen?`恢复晨曦动态`:`冻结晨曦`,te.setAttribute(`aria-pressed`,String(a)),Y.textContent=a?`A · 原始边缘`:`B · 晨曦光影`}function re(){i.reset(),a=!1,ne()}function ie(e){for(let t of b)r[t]=e[t],k(t);re()}j(q,`重置晨曦`,()=>ie(S())).id=`reset-dawn`;let ae=`aeon:dawn:v1`;j(q,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(b.map(e=>[e,r[e]]));localStorage.setItem(ae,JSON.stringify({version:4,settings:e})),Y.textContent=`晨曦预设已保存`}catch{Y.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,j(q,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(ae);e&&ie(C(e)),Y.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{Y.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,ne(),q.append(Y),A(q,[...b]);let oe=()=>JSON.stringify({version:4,settings:r},null,2);function se(e){let t=URL.createObjectURL(new Blob([oe()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}j(q,`导出晨曦 JSON`,()=>se(`aeon-dawn-preset.json`));let Z=O(`书签与预设`);j(Z,`恢复默认预设`,()=>M(S()));let ce=e=>`aeon:observatory:v1:`+e,le=`A`;j(Z,`切换 A/B`,()=>{try{let e=localStorage.getItem(ce(`A`)),t=localStorage.getItem(ce(`B`));if(!e||!t){T.textContent=`请先保存 A 和 B`;return}let n=le===`A`?`B`:`A`;M(C(n===`A`?e:t)),le=n,T.textContent=`当前对照 `+n}catch{T.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=ce(e);j(Z,`保存 `+t,()=>{try{localStorage.setItem(n,oe()),T.textContent=`已保存 `+t}catch{T.textContent=`本机存储不可用，可导出 JSON。`}}),j(Z,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(M(C(r)),(e===`A`||e===`B`)&&(le=e)),T.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{T.textContent=`无法读取记录`}})}j(Z,`导出 JSON`,()=>se(`aeon-preset.json`));let Q=document.createElement(`input`);Q.type=`file`,Q.accept=`.json`,Q.hidden=!0,Q.onchange=async()=>{try{Q.files?.[0]&&(M(C(await Q.files[0].text())),T.textContent=`已载入 JSON`)}catch{T.textContent=`文件不符合 AEON 预设格式`}finally{Q.value=``}},Z.append(Q),j(Z,`导入 JSON`,()=>Q.click());function ue(e){l=e,h.stop(),l?(u=r.mode,r.mode=0):(r.mode=u,k(`mode`)),t.hidden=l,E.hidden=l||!r.debug}j(Z,`静默（Esc 或点按画面返回）`,()=>ue(!0)),e.addEventListener(`click`,()=>{l&&ue(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(l?ue(!1):t.open=!1)}),Z.append(T),t.hidden=!1;let de=0,$=0;return{s:r,packed:f,starInfo:V,dawn:i,get dawnVisible(){return r.dawnEnabled&&!a},setRenderInfo(e){D=e},get time(){return o},advance(t,n){let a=r.frozen?s:t*r.rate;s=0,o+=a;let u=r.longitude,m=r.latitude;h.advance(a),i.advance(a,r),(r.longitude!==u||Number(g.get(`longitude`).value).toFixed(1)!==r.longitude.toFixed(1))&&k(`longitude`),(r.latitude!==m||Number(g.get(`latitude`).value).toFixed(1)!==r.latitude.toFixed(1))&&k(`latitude`),r.continuous&&!r.frozen&&o>=c&&(p(),c=o+Math.max(.35,r.duration*.75));for(let e=d.length-1;e>=0;e--)o-d[e].start>=r.duration&&d.splice(e,1);return d.forEach((e,t)=>f.set([e.x,e.y,(o-e.start)/r.duration,Number(e.central)],4*t)),document.activeElement!==R&&(R.value=String(Math.round((d.length?f[(d.length-1)*4+2]:0)*100))),E.hidden=!r.debug||l,de++,$+=n,$>=.5&&(E.textContent=(de/$).toFixed(1)+` FPS · `+(1e3*$/de).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+d.length+` 波 · `+D,de=0,$=0),d.length}}}var E=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,D=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,O=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,k=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function A(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var j=A(18),M=1e-7;Math.log((Math.PI/2-j)/M);function N(e,t=18){if(e<=A(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function P(e=18){let t=A(e),n=Math.log((Math.PI/2-t)/M);return Float32Array.from({length:2048},(r,i)=>N(t+M*Math.exp(n*i/2047),e))}function F(e,t,n=8192){let r=A(t),i=Math.log((Math.PI/2-r)/M)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=M*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var I=Math.PI/180;function L(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*I/2));if(r.lens&&s<=A(r.distance))return null;let c=r.lens?N(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*I,m=r.longitude*I,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var R=class{count;base;direction;velocity;photometry;flux;ids;view;moving;nearest=-1;affected=0;constructor(e){let t=this.view=new DataView(e);if(t.byteLength<12||t.getUint32(0)!==0x47414531||t.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let n=this.count=t.getUint32(4,!0);if(12+n*36!==e.byteLength)throw Error(`星表记录不完整`);this.base=new Float32Array(n*3),this.velocity=new Float32Array(n*3),this.photometry=new Float32Array(n*2),this.ids=new BigUint64Array(n),this.moving=new Uint8Array(n),this.flux=new Float32Array(n);for(let e=0;e<n;e++){let n=12+e*36,r=-t.getFloat32(n+8,!0)*I,i=t.getFloat32(n+12,!0)*I;this.ids[e]=t.getBigUint64(n,!0),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([t.getFloat32(n+28,!0),t.getFloat32(n+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}describe(e){if(e<0)return``;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}advance(e,t,n){if(!t&&!this.affected)return this.nearest=-1,!1;let r=2*Math.sin(n.influence*I/2),i=Math.min(.95*r,n.repulsion*I),a=n.maxShift*I,o=n.elasticity,s=n.resistance,c=Math.max(1,Math.ceil(e*120)),l=e/c,u=this.direction,d=this.velocity,f=this.base,p=!1,m=-1,h=r*r,g=0;for(let _=0;_<this.count;_++){let v=3*_,y=t?t[0]-u[v]:0,b=t?t[1]-u[v+1]:0,x=t?t[2]-u[v+2]:0,S=y*y+b*b+x*x,C=!!t&&S<r*r;if(C&&S<h&&(h=S,m=_),!C&&!this.moving[_])continue;if(e===0){g+=this.moving[_];continue}let w=Math.sqrt(S),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*_])*.55,E=C?n.attraction*.08*T*(1-w/r)**2*(w-i)/Math.max(w,.001):0,D=y*f[v]+b*f[v+1]+x*f[v+2],O=u[v]-f[v],k=u[v+1]-f[v+1],A=u[v+2]-f[v+2];for(let e=0;e<c;e++)d[v]+=l*((y-D*f[v])*E-o*O-s*d[v]),d[v+1]+=l*((b-D*f[v+1])*E-o*k-s*d[v+1]),d[v+2]+=l*((x-D*f[v+2])*E-o*A-s*d[v+2]),O+=l*d[v],k+=l*d[v+1],A+=l*d[v+2];let j=Math.hypot(O,k,A),M=Math.min(1,a/Math.max(j,1e-10)),N=f[v]+M*O,P=f[v+1]+M*k,F=f[v+2]+M*A,I=Math.hypot(N,P,F);if(!C&&j<1e-5&&Math.hypot(d[v],d[v+1],d[v+2])<1e-4){for(let e=v;e<v+3;e++)u[e]=f[e],d[e]=0;this.moving[_]=0}else u[v]=N/I,u[v+1]=P/I,u[v+2]=F/I,this.moving[_]=1,g++;p=!0}return this.affected=g,this.nearest=m,p}},z=Math.PI/180,B=5,V=[1,-1,1,-1];function H(e,t,n,r,i,a){let o=n.longitude*z,s=n.latitude*z,c=Math.sin(o),l=Math.cos(o),u=Math.sin(s),d=Math.cos(s),f=Math.tan(n.fov*z/2),p=(r+60)/i,m=1+60/i,h=f*Math.hypot(p,m),g=a.data.length/2-1,_=g/(a.maximum-a.minimum),v=0;function y(t,n,r,i,a){Math.abs(t)>p||Math.abs(n)>m||a<5e-4||(e[v++]=t,e[v++]=n,e[v++]=r,e[v++]=i,e[v++]=Math.min(a,32))}let{direction:b,photometry:x,flux:S}=t;for(let e=0,t=0;e<b.length;e+=3,t+=2){let r=x[t],i=x[t+1],o=S[t/2];if(r>n.starLimit)continue;let s=l*b[e]-c*b[e+2],p=l*b[e+2]+c*b[e],m=d*b[e+1]-u*p,v=d*p+u*b[e+1];if(!n.lens){v>0&&y(s/(v*f),m/(v*f),r,i,o);continue}let C=Math.sqrt(s*s+m*m),w=Math.atan2(C,v),T=Math.max(C,1e-8);for(let e=0;e<V.length;e++){let t=V[e],n=((e<2?Math.PI:3*Math.PI)-t*w-a.minimum)*_;if(n<0||n>g)continue;let c=Math.min(Math.floor(n),g-1),l=n-c,u=2*c,d=a.data[u]+(a.data[u+2]-a.data[u])*l;if(d>h)continue;let p=a.data[u+1]+(a.data[u+3]-a.data[u+1])*l,v=t*d/(T*f);y(s*v,m*v,r,i,o*Math.min(24,p/T))}}return v/B}var U=B*Float32Array.BYTES_PER_ELEMENT,W=V.length,G=`#version 300 es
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
`,K=`#version 300 es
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
`;function ee(r,a){let o=n(r,G.replace(`/* SPACE_EFFECTS */`,i),K),s=t(r,o,[...e,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`]),c,l=r.createVertexArray();r.bindVertexArray(l);let u=r.createBuffer();r.bindBuffer(r.ARRAY_BUFFER,u);let d=new Float32Array(a.count*W*(U/4));r.bufferData(r.ARRAY_BUFFER,d.byteLength,r.DYNAMIC_DRAW),r.vertexAttribPointer(0,2,r.FLOAT,!1,U,0),r.enableVertexAttribArray(0),r.vertexAttribPointer(1,3,r.FLOAT,!1,U,8),r.enableVertexAttribArray(1),r.bindVertexArray(null);let f=r.createFramebuffer(),p=r.createTexture(),m=[{label:`R11G11B10F`,internal:r.R11F_G11F_B10F,channels:r.RGB,type:r.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:r.RGBA16F,channels:r.RGBA,type:r.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:r.RGBA8,channels:r.RGBA,type:r.UNSIGNED_BYTE,bytes:4}],h=r.getExtension(`EXT_color_buffer_float`)?0:2;r.activeTexture(r.TEXTURE3),r.bindTexture(r.TEXTURE_2D,p),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.NEAREST),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MAG_FILTER,r.NEAREST);let g=0,_=0;return{get bytes(){return g*_*m[h].bytes},get format(){return m[h].label},setOpticalTable(e,t){c=F(e,t)},draw(e,t,n,i){if(r.bindFramebuffer(r.FRAMEBUFFER,f),e!==g||t!==_){for(g=e,_=t,r.activeTexture(r.TEXTURE3),r.bindTexture(r.TEXTURE_2D,p);h<m.length;h++){let n=m[h];if(r.texImage2D(r.TEXTURE_2D,0,n.internal,e,t,0,n.channels,n.type,null),r.framebufferTexture2D(r.FRAMEBUFFER,r.COLOR_ATTACHMENT0,r.TEXTURE_2D,p,0),r.checkFramebufferStatus(r.FRAMEBUFFER)===r.FRAMEBUFFER_COMPLETE)break}if(h===m.length)throw Error(`恒星绘制目标不可用`)}r.viewport(0,0,e,t),r.clearColor(0,0,0,0),r.clear(r.COLOR_BUFFER_BIT),r.useProgram(o),i(s),r.uniform1f(s.renderScale,n.scale),r.uniform1f(s.haloThreshold,n.bloomThreshold),r.uniform3f(s.coreStyle,n.starCore,n.haloRadius,n.haloStrength/100),r.uniform2f(s.peripheral,n.starSize/100,n.bloom/100),r.bindVertexArray(l);let v=H(d,a,n,e,t,c);r.bindBuffer(r.ARRAY_BUFFER,u),v>0&&r.bufferSubData(r.ARRAY_BUFFER,0,d,0,U/4*v),r.enable(r.BLEND),r.blendFunc(r.ONE,r.ONE),r.drawArrays(r.POINTS,0,v),r.disable(r.BLEND),r.bindVertexArray(null),r.bindFramebuffer(r.FRAMEBUFFER,null)}}}var q=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;async function J(o){let s=o.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!s)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let c=s,l=new Image;l.src=E;let u=new Image;u.src=D;let f=new Image;f.src=O;let[p]=await Promise.all([fetch(k).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),l.decode(),u.decode(),f.decode()]),m=new R(p),g=ee(c,m),_=[d(f),d(u)],y=n(c,q,r.replace(`/* SPACE_EFFECTS */`,i).replace(`/* DAWN_RIM */`,a));c.useProgram(y);let b=c.createTexture();c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,b),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_MIN_FILTER,c.NEAREST),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_MAG_FILTER,c.NEAREST),c.uniform1i(c.getUniformLocation(y,`angles`),0),c.uniform1i(c.getUniformLocation(y,`starField`),3);let x=c.getExtension(`EXT_texture_filter_anisotropic`),S=x?Math.min(8,c.getParameter(x.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,C=c.getParameter(c.MAX_TEXTURE_SIZE),w=c.getParameter(c.MAX_VIEWPORT_DIMS);c.pixelStorei(c.UNPACK_COLORSPACE_CONVERSION_WEBGL,c.NONE);for(let[e,t,n]of[[1,l,`sky`],[2,u,`galaxyMap`],[4,f,`observedMap`]])c.activeTexture(c.TEXTURE0+e),c.bindTexture(c.TEXTURE_2D,c.createTexture()),c.texImage2D(c.TEXTURE_2D,0,c.SRGB8_ALPHA8,c.RGBA,c.UNSIGNED_BYTE,t),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_WRAP_T,c.CLAMP_TO_EDGE),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_MIN_FILTER,c.LINEAR_MIPMAP_LINEAR),c.generateMipmap(c.TEXTURE_2D),x&&c.texParameterf(c.TEXTURE_2D,x.TEXTURE_MAX_ANISOTROPY_EXT,S),c.uniform1i(c.getUniformLocation(y,n),e);let j=t(c,y,[...e,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layer`,`diagnostic`,`useCatalog`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`]);c.uniform1f(j.textureAnisotropy,S);let N=T(o),F=N.s,I=0,z=0,B=0,V=null;o.addEventListener(`pointermove`,e=>{V=[e.clientX/o.clientWidth,e.clientY/o.clientHeight]}),o.addEventListener(`pointerleave`,()=>{V=null}),window.addEventListener(`blur`,()=>{V=null});let H=-1/0,U=0,W=0,G=0,K=``,J=0;function Y(e){if(c.isContextLost())return;requestAnimationFrame(Y);let t=1e3/Number(v.fps[1][F.fps]);if(e+.1<G)return;let n=W?(e-W)/1e3:0;W=e,G=G>0&&e-G<t?G+t:e+t;let r=N.advance(Math.min(n,.1),n),i=F.source===0&&F.mode===3&&V?L(V[0],V[1],innerWidth/innerHeight,F):null;if(m.advance(N.time-U,i,F)&&J++,U=N.time,e-H>200){let t=F.source===0?m.count.toLocaleString()+` 个 Gaia DR3 源 · `+m.affected+` 个活动源`:`旧版合成贴图仅用于对照`;N.starInfo.textContent=m.describe(m.nearest)||t,H=e}let a=Math.min(F.scale*devicePixelRatio,C/innerWidth,C/innerHeight,w[0]/innerWidth,w[1]/innerHeight),s=Math.max(1,Math.round(innerWidth*a)),l=Math.max(1,Math.round(innerHeight*a));if((o.width!==s||o.height!==l)&&(o.width=s,o.height=l),I!==F.distance){let e=P(F.distance);z=A(F.distance),B=Math.log((Math.PI/2-z)/M),c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,b),c.texImage2D(c.TEXTURE_2D,0,c.R32F,e.length,1,0,c.RED,c.FLOAT,e),g.setOpticalTable(e,F.distance),I=F.distance}let u=F.longitude*Math.PI/180,d=F.latitude*Math.PI/180,f=N.time*F.driftSpeed*.16,p=F.drift*F.driftStrength*14e-5;function x(e){c.uniform2f(e.resolution,s,l),c.uniform3f(e.lookup,z,M,B),c.uniform4f(e.orbit,Math.sin(u),Math.cos(u),Math.sin(d),Math.cos(d)),c.uniform1f(e.focal,Math.tan(F.fov*Math.PI/360)),c.uniform1i(e.lensOn,F.lens),c.uniform1f(e.tension,F.tension/100),c.uniform1f(e.driftTime,f),c.uniform4f(e.drift,p,F.width*.02,F.turbulence/100,F.coherence/100),c.uniform4fv(e[`waves[0]`],N.packed),c.uniform1i(e.waveCount,r),c.uniform1i(e.waveMode,F.motion),c.uniform4f(e.waveShape,F.radius*.02,F.amplitude*4e-4,F.speed,2*F.wavelength/innerHeight),c.uniform3f(e.waveTrain,F.count,F.damping*.02,F.asymmetry/100)}if(F.source===0&&F.layer<2&&F.diagnostic===0&&F.stars>0){let e=[s,l,F.scale,u,d,F.fov,F.distance,F.lens,J,F.starCore,F.starLimit,F.haloRadius,F.haloStrength,F.starSize,F.bloom,F.bloomThreshold,F.tension,p,F.width,F.turbulence,F.coherence,p?f:0,r,...r?[...N.packed,F.motion,F.radius,F.amplitude,F.speed,F.wavelength,F.count,F.damping,F.asymmetry,innerHeight]:[]].join(`/`);e!==K&&(g.draw(s,l,F,x),K=e)}if(F.debug&&N.setRenderInfo((g.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+g.format),c.viewport(0,0,s,l),c.useProgram(y),x(j),c.uniform1i(j.useCatalog,Number(F.source===0)),c.uniform4f(j.gravityTarget,i?.[0]??0,i?.[1]??0,i?.[2]??0,i?F.influence*Math.PI/180:0),c.uniform1f(j.dustPull,F.dustResponse*F.attraction*3e-5),c.uniform1f(j.cssHeight,innerHeight),c.uniform2f(j.rim,F.rim/100,F.thickness),c.uniform4f(j.grade,2**F.exposure,F.contrast,F.warmth*.0018,F.galaxy),c.uniform2f(j.galaxyStyle,2**F.galaxyExposure,F.galaxyContrast),c.uniform3f(j.starStyle,F.stars,F.starSize/100,F.bloom/100),c.uniform1i(j.layer,F.layer),c.uniform1i(j.diagnostic,F.diagnostic),N.dawnVisible&&F.lens&&F.layer!==1&&F.layer!==3&&!F.diagnostic&&F.dawnIntensity>0){let e=N.dawn.sample(F),t=h(F,_[e.source],e.longitude,e.seconds);c.uniform4f(j.dawnShape,...t.axis,t.arc,t.horizontal),c.uniform4f(j.dawnLight,t.energy,t.halo,t.softness,t.aspect),c.uniform4f(j.dawnEdge,t.core,t.radial,t.tint[0],t.tint[1]),c.uniform1f(j.dawnBlue,t.tint[2])}else c.uniform4f(j.dawnLight,0,0,0,0);c.drawArrays(c.TRIANGLES,0,3)}requestAnimationFrame(Y)}var Y=document.querySelector(`#universe`),X=document.querySelector(`#startup-status`);async function te(){try{await J(Y),X.hidden=!0}catch(e){console.error(e),X.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,X.hidden=!1}}Y.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),X.hidden=!1,X.textContent=`正在等待图形设备恢复…`}),Y.addEventListener(`webglcontextrestored`,()=>location.reload()),te();