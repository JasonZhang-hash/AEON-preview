(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})();var e=`#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D angles;
uniform sampler2D sky, galaxyMap;
uniform highp sampler2D starField;
uniform sampler2D observedMap;
uniform bool useCatalog;
uniform bool eventStarOnly;
uniform vec4 gravityTarget; // direction and angular radius (zero when inactive)
uniform float dustPull;
uniform vec3 lookup;
uniform vec4 orbit; // sine/cosine of longitude, then latitude
uniform float focal, cssHeight, textureAnisotropy;
uniform vec2 rim; // optional brightness, width in CSS pixels
uniform int layers, diagnostic;
uniform vec4 grade; // exposure factor, contrast, warmth, galaxy gain
uniform vec3 galaxyStyle; // exposure, contrast, galactic band width
uniform vec3 novaFlare; // image plane position and brief peak gain
uniform vec3 entranceLight; // diffuse sky, stars, dawn
uniform vec3 starStyle; // gain, maximum peripheral spread and halo (0..1)
uniform bool lensOn;
uniform vec4 filamentShape;
uniform vec3 filamentLight;
uniform float filamentTime;
out vec4 color;
/* SPACE_EFFECTS */
/* DAWN_RIM */
/* DAWN_FILAMENTS */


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

vec3 sceneRay(vec2 p, bool bent) {
  vec3 ray = bent ? lensedRay(p) : normalize(vec3(p*focal,1.0));
  ray.yz = vec2(orbit.w * ray.y + orbit.z * ray.z, orbit.w * ray.z - orbit.z * ray.y);
  ray.xz = vec2(orbit.y * ray.x + orbit.x * ray.z, orbit.y * ray.z - orbit.x * ray.x);
  return ray;
}

vec3 dustDirection(vec3 ray) {
  if (useCatalog && gravityTarget.w > 0.0 && dustPull > 0.0) {
    float d = length(ray-gravityTarget.xyz);
    float weight = 1.0-smoothstep(0.0,gravityTarget.w,d);
    return normalize(ray + (ray-gravityTarget.xyz)*dustPull*weight);
  }
  return ray;
}

vec3 diffuseLight(vec3 ray, vec2 p, vec2 dx, vec2 dy) {
  vec2 uv = skyUV(ray);
  vec2 stretch = vec2(1.0, 1.0 / galaxyStyle.z);
  vec2 dustUV = galaxyStyle.z < 1.0 ? vec2(uv.x, .5 + (uv.y-.5) * stretch.y) : uv;
  vec3 gas = useCatalog ? textureGrad(observedMap,dustUV,dx*stretch,dy*stretch).rgb
                        : textureGrad(galaxyMap,dustUV,dx*stretch,dy*stretch).rgb;
  // Calibrate the diffuse radiance to the existing appearance while retaining dark structure.
  if (useCatalog) gas *= .59 + .88 * sqrt(gas);
  float framing = 1.0;
  if (galaxyStyle.z < 1.0) {
    // The projected Galactic plane follows camera pitch. Keep stellar
    // light and the ray lookup outside this presentation adjustment.
    float heightAbovePlane = abs(orbit.w * p.y + orbit.z / focal);
    float distanceInBands = heightAbovePlane / (.078 + .18 * galaxyStyle.z);
    float downlight = .004 + .996 * exp2(-1.2 * distanceInBands * distanceInBands);
    float amount = smoothstep(0.0,.38,1.0-galaxyStyle.z);
    float projectionEdge = 1.0 - smoothstep(.45,.5,abs(dustUV.y - .5));
    framing = mix(1.0,projectionEdge * downlight,amount);
  }
  return pow(max(gas,vec3(0)),vec3(galaxyStyle.y)) * galaxyStyle.x * grade.w * framing;
}

/* LENSED_DAWN */
/* STELLAR_STYLE */
/* METEOR */
/* SKY_EVENTS */
/* ENTRANCE */

void main() {
  vec2 screen = (2.0 * gl_FragCoord.xy - resolution) / resolution.y;
  float shadowRadius = tan(lookup.x) / focal;
  float gap = length(screen) - shadowRadius;
  vec2 shift = displacement(screen, shadowRadius);
  vec2 sampleScreen = screen + shift;
  vec3 ray = sceneRay(sampleScreen, lensOn);
  vec2 uv = skyUV(ray);
  vec3 gasRay = dustDirection(ray);
  vec2 gasUV = skyUV(gasRay);
  vec2 dx = dFdx(gasUV), dy = dFdy(gasUV);
  dx.x -= round(dx.x); dy.x -= round(dy.x);
  vec2 dustStretch = vec2(1.0, 1.0 / galaxyStyle.z);
  float edge = max(fwidth(gap),1e-7);
  float mask = lensOn ? mix(1.0,smoothstep(-0.5*edge,0.5*edge,gap),entranceOptics.x) : 1.0;

  vec3 display;
  if (dawnView != 0) {
    vec3 isolated = lensedDawn(screen,shadowRadius,gap,dx,dy);
    display = displayRGB(1.0 - exp(-3.0*isolated));
  } else if (diagnostic != 0) {
    display = opticalDebug(screen,dx*dustStretch,dy*dustStretch);
  } else {
    vec3 light = vec3(0);
    if ((layers & 2) != 0 && entranceLight.x>0.0) light += entranceLight.x * diffuseLight(gasRay, sampleScreen, dx, dy);
    if (((layers & 1) != 0 || eventStarOnly) && starStyle.x > 0.0 && entranceLight.y>0.0) {
      vec3 stars = useCatalog ? texelFetch(starField,ivec2(gl_FragCoord.xy),0).rgb
                              : legacyStars(uv,dx,dy,length(gl_FragCoord.xy - 0.5 * resolution));
      light += stars * starStyle.x * entranceLight.y;
    }
    if (lensOn) light *= 1.0 + entranceOptics.y * rim.x * exp(-abs(gap) * cssHeight / (2.0 * rim.y));
    if (lensOn && (layers & 4) != 0 && dawnLight.x > 0.0) light += entranceLight.z * dawnRadiance(screen, shadowRadius, gap, edge);
    if (lensOn && (layers & 4) != 0 && gap >= 0.0 && filamentLight.x > 0.0) {
      DawnStyle style = DawnStyle(filamentShape.xy, filamentShape.zw, filamentLight.x,
        filamentLight.y, filamentLight.z, filamentTime);
      light += entranceLight.z * dawnEffect(screen / shadowRadius, 2.0 / (resolution.y * shadowRadius), style, 0);
    }
    if (lensedDawnStyle.x > 0.0) light += entranceLight.z * lensedDawn(screen,shadowRadius,gap,dx,dy);
    if (!lensOn || gap >= 0.0) {
      for (int i=0;i<meteorCount;i++) light += meteorRadiance(ray,i*4);
      if (skyMemoryCount>0 || skyEvents[0].w>=0.0 || skyEvents[1].w>=0.0 || skyEvents[2].w>=0.0 || skyEvents[3].w>=0.0) {
        vec3 echoDust=skyEvents[3].w>=0.0 && dot(ray,skyEvents[3].xyz)>.949 ? diffuseLight(gasRay,sampleScreen,dx,dy) : vec3(0.0);
        vec3 foregroundRay = skyEvents[0].w>=0.0 ? sceneRay(screen,false) : ray;
        light += skyEventRadiance(ray,foregroundRay,echoDust);
      }
    }
    if (novaFlare.z>0.0) {
      vec2 flash=screen-novaFlare.xy;
      float wing=exp2(-abs(flash.x)*31.0);
      float spine=exp2(-abs(flash.y)*resolution.y*1.35);
      light+=vec3(.56,.71,1.0)*wing*spine*novaFlare.z;
    }
    if (entranceCloud.w>0.0) {
      vec2 plane=screen;
      if (lensOn && entranceOptics.y>0.0 && gap>=0.0) {
        vec3 bent=lensedRay(sampleScreen);
        vec2 warped=clamp(bent.xy/(max(.31,abs(bent.z))*focal),vec2(-3.5),vec2(3.5));
        plane=mix(screen,warped,entranceOptics.y);
      }
      light+=distantEntranceCloud(plane);
    }
    if (entranceCamera.w>0.0) light+=crossingEntranceStars(screen);
    if (entranceBeacon.z>0.0 || entranceBeacon.w>0.0) light+=entranceStarlight(screen);
    light *= grade.x * vec3(1.0+grade.z,1.0,1.0-grade.z);
    light = pow(max(light,vec3(0)),vec3(grade.y));
    display = displayRGB(1.0 - exp(-light));
    if ((layers & 8) != 0) {
      vec3 vectors = clamp(vec3(abs(shift.x),abs(shift.y),length(shift)) * 50.0, 0.0, 1.0);
      float opacity = (layers & 23) == 0 ? 1.0 : .35;
      display += (1.0 - display) * vectors * opacity;
    }
  }
  color = vec4(display * mask,1.0);
}
`,t=[3.2,6.14,9.08,12.02,14.96,17.9],n=e=>Math.max(0,Math.min(1,e)),r=(e,t,r)=>{let i=n((r-e)/(t-e));return i*i*(3-2*i)};function i(e){let t=r(0,5.1,e),n=r(7.6,15.6,e),i=r(4.6,7.3,e),a=r(11.7,17.1,e),o=r(4.7,6.6,e),s=r(20.4,23.7,e),c=o*(1-r(8.1,14.9,e));return{travel:.28*Math.min(e,15.6)+10.2*t+3.5*n,cameraSlide:[.96*t+.39*n,.44*t-.27*n],pan:[.33-.54*t+.21*a,-.22+.3*t-.08*a],field:e<15.6?(.7+.3*r(0,1.2,e))*(1-.64*r(3.5,6.9,e))*(1-r(14.85,15.6,e)):0,cloudScale:.82+.18*t+.31*n,cloud:(.84+.16*r(0,4.2,e))*(1-r(20.05,23.8,e)),shadow:r(15.6,17.5,e),bending:r(17.5,20.25,e),flare:c,streak:o*(1-r(7.6,12.6,e)),beacon:o*(1-r(21.4,23.7,e)),beaconHeight:1.49-1.24*i,beaconHandoff:a,dust:r(20.7,23.85,e),stars:r(20.35,23.85,e),magnitude:s,dawn:r(19.01,23.9,e)}}var a=`uniform vec4 entranceCamera; // cross-track x/y, depth travel, foreground gain
uniform vec4 entranceCloud; // pan x/y, angular scale, radiance
uniform vec4 entranceBeacon; // screen x/y, core, broad halo
uniform float entranceDepths[6];
uniform vec3 entranceOptics; // shadow, bending, streak

vec2 introHash(vec2 cell) {
  vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xx+p.yz)*p.zy);
}
float introNoise(vec2 p) {
  vec2 i=floor(p), q=fract(p);
  q=q*q*(3.0-2.0*q);
  vec4 n=vec4(introHash(i).x,introHash(i+vec2(1,0)).x,
              introHash(i+vec2(0,1)).x,introHash(i+1.0).x);
  return mix(mix(n.x,n.y,q.x),mix(n.z,n.w,q.x),q.y);
}
float introCloudNoise(vec2 p) {
  mat2 turn=mat2(.82,.57,-.57,.82);
  float light=0.0, weight=.54;
  for (int i=0;i<5;i++) {
    light+=weight*introNoise(p);
    p=2.08*turn*p+vec2(13.4,3.8);
    weight*=.47;
  }
  return light;
}

vec3 distantEntranceCloud(vec2 screen) {
  vec2 p=(screen+entranceCloud.xy)/entranceCloud.z;
  p=mat2(.89,-.456,.456,.89)*p;
  vec2 field=p*vec2(2.9,3.9);
  vec2 fold=vec2(introCloudNoise(field+2.1),introCloudNoise(field+vec2(-6.4,3.8)));
  float folded=introCloudNoise(field+1.9*fold);
  float detail=introCloudNoise(field*2.4-2.85*fold);
  float stream=p.y+.25*sin(2.8*p.x+.9)+.27*(folded-.51);
  float belt=exp2(-4.0*stream*stream-1.05*(p.x-.26)*(p.x-.26));
  float lane=p.y+.17*sin(4.8*p.x)+.12*(detail-.5);
  float dark=exp2(-31.0*lane*lane);
  float lit=smoothstep(.34,.70,.67*folded+.33*detail);
  float structure=belt*(.08+.92*lit)*(1.0-.76*dark);
  float temperature=smoothstep(.16,.79,fold.y+.21*p.x);
  vec3 tint=mix(vec3(.26,.39,.65),vec3(.67,.38,.27),temperature);
  vec3 cloud=tint*structure*.092;
  cloud+=vec3(.37,.30,.49)*pow(max(lit,0.0),2.4)*belt*.016;
  return cloud*entranceCloud.w;
}

vec3 crossingEntranceStars(vec2 screen) {
  vec3 sum=vec3(0);
  float pixels=0.5*resolution.y;
  for (int i=0;i<6;i++) {
    float band=float(i);
    float depth=entranceDepths[i]-entranceCamera.z;
    // Each cell is a stationary point in a plane of the transition volume.
    if (depth<.23) continue;
    float cells=4.8+.33*band;
    vec2 world=(screen+entranceCloud.xy*.27)*depth+entranceCamera.xy;
    vec2 uv=world*cells+vec2(16.24,6.71)*band;
    vec2 cell=floor(uv);
    vec2 random=introHash(cell);
    float population=mix(.46,.10,band/5.0);
    if (introHash(cell+vec2(14.24,-8.17)).x>population) continue;
    vec2 delta=(fract(uv)-mix(vec2(.13),vec2(.87),random))/(cells*depth);
    vec2 point=screen-delta;
    float bright=.15+.77*pow(random.x,7.0);
    float nearFade=smoothstep(.25,.88,depth);
    float footprint=(.44+1.08*pow(random.x,6.0)+.45/(.35+depth))/pixels;
    vec2 fromCenter=point+vec2(.03,-.06);
    vec2 along=fromCenter/max(.001,length(fromCenter));
    float speed=(1.0-smoothstep(8.3,12.8,entranceCamera.z))/(.45+depth);
    float trail=min(.018, speed*.031)*smoothstep(.56,.93,random.y);
    float stretch=clamp(dot(delta,along),-trail,.001);
    vec2 reduction=delta-along*stretch;
    float star=exp2(-2.60*dot(reduction,reduction)/max(footprint*footprint,1e-8));
    vec3 tint=mix(vec3(.58,.73,1.0),vec3(1.0,.76,.54),random.y);
    sum+=tint*star*bright*nearFade/(1.0+5.0*trail);
  }
  return sum*entranceCamera.w;
}

vec3 entranceStarlight(vec2 screen) {
  vec2 d=screen-entranceBeacon.xy;
  float r2=dot(d,d), r=sqrt(r2);
  float core=exp2(-r2/.000061);
  float body=.36*exp2(-r2/.00075)+.15*exp2(-r2/.0060);
  vec3 light=vec3(.92,.95,1.0)*(core*6.4*entranceBeacon.z+body*entranceBeacon.w);
  if (entranceOptics.z>0.0) {
    float line=exp2(-abs(d.y)*510.0)*exp2(-abs(d.x)*2.9);
    float lightWings=exp2(-abs(d.y)*125.0-abs(d.x)*7.0);
    float spokes=0.0;
    for (int i=0;i<3;i++) {
      float angle=.52+float(i)*.94;
      vec2 axis=vec2(cos(angle),sin(angle));
      float distance=abs(dot(d,vec2(-axis.y,axis.x)));
      spokes+=exp2(-distance*405.0-r*(28.0+float(i)*8.0));
    }
    light+=vec3(1.0,.92,.76)*(.27*line+.070*lightWings+.17*spokes)*entranceOptics.z;
  }
  float scattered=.045*exp2(-r2/.083)+.013*exp2(-r2/.35);
  vec2 ghost=d+vec2(.02,.22);
  float ghostRadius=length(ghost);
  float ghostSkirt=ghostRadius-.51;
  float skirt=exp2(-10.0*ghostSkirt*ghostSkirt)*.008;
  skirt*=.34+.66*smoothstep(-.24,.5,-ghost.y);
  light+=(vec3(.78,.84,.76)*scattered+vec3(.90,.59,.38)*skirt)*entranceBeacon.w;
  return light;
}
`,o=`vec3 stellarTint(float colorIndex) {
  return mix(vec3(.69,.82,1.0), vec3(1.0,.78,.57), clamp((colorIndex+.35)/2.2,0.0,1.0));
}
float stellarCore(float magnitude, float scale) {
  return mix(.72,2.28,smoothstep(0.0,4.8,6.6-magnitude))*scale;
}
`,s=[`dust`,`birth`,`supernova`,`echo`],c=518400,l={meteor:.7,dust:60,birth:c/2.4,supernova:c},u={dust:17,birth:4500,supernova:7200,echo:3300},d={dust:16,birth:18,supernova:22,echo:21},f=[`远观光变`,`不对称抛射`,`撞击周围气体`,`流体抛射`];function p(e,t){return-t*Math.log1p(-Math.max(2**-52,Math.min(1-2**-52,e)))}function m(e,t){let n=p(t(),e);return(r,i)=>{for(n-=r;n<=0;)i(),n+=p(t(),e)}}function h(e,t){let n=Math.sqrt(Math.max(0,1-t*t));return[n*Math.sin(e),t,n*Math.cos(e)]}function g(e){return h(e()*2*Math.PI,(e()-e())*.16)}function _(e,t,n,r=!1,i=0,a=1){return{kind:e,origin:t,start:n,duration:(r?d:u)[e],sample:r,seed:i>>>0,novaProfile:a}}function v(e,t){let n=(t-e.start)/e.duration;return n<0||n>=1?-1:e.sample&&e.kind===`supernova`?n<.47?n*.16/.47:.16+(n-.47)*.84/.53:n}function y(e,t,n){return e.sample||e.kind!==`supernova`||Math.abs(e.origin[1])>.11||t>=.35?null:_(`echo`,e.origin,e.start+900+n*40*60,!1,e.seed)}function b(e,t){let n=Math.max(0,Math.min(1,(e-.22)/.56));return t*(Math.round(40*n*n*(3-2*n))/40)}var x=`aeon:sky-memory:v1`,S=e=>typeof e==`number`&&Number.isFinite(e);function C(e){let t={time:0,active:[],archive:[]};if(!e)return t;try{let n=JSON.parse(e);if(n?.version!==1||!S(n.time)||n.time<0)return t;function r(e,t){let r=[],i=new Set;if(!Array.isArray(e))return r;for(let a of e){if(!a||a.kind!==`birth`&&a.kind!==`supernova`&&(t||a.kind!==`echo`)||!Array.isArray(a.origin)||a.origin.length!==3||!a.origin.every(S)||Math.abs(Math.hypot(...a.origin)-1)>.002||!S(a.start)||a.start<0||a.start>n.time+3600||!Number.isInteger(a.seed)||a.seed<0||a.seed>0xffffffff)continue;let e=a.novaProfile===0||a.novaProfile===2||a.novaProfile===3?a.novaProfile:1,o=_(a.kind,a.origin,a.start,!1,a.seed,e),s=o.start+o.duration<=n.time,c=o.kind+`:`+o.start+`:`+o.seed+`:`+o.novaProfile;!t&&s||i.has(c)||(i.add(c),r.push(o))}return r}return{time:n.time,active:r(n.active,!1),archive:r(n.archive,!0)}}catch{return t}}function w(e,t,n){return JSON.stringify({version:1,time:e,active:[...t].filter(e=>!e.sample&&e.kind!==`dust`),archive:n})}function ee(e,t){t.sample||t.kind!==`birth`&&t.kind!==`supernova`||e.some(e=>e.kind===t.kind&&e.seed===t.seed&&e.start===t.start&&e.novaProfile===t.novaProfile)||e.push(t)}var T=`uniform vec4 skyEvents[4]; // unit world origin and phase
uniform vec4 skyStyle[4];  // seed, extent, rotation, radiance
uniform vec4 skyMemory[24]; // direction/type and style pairs
uniform int skyMemoryCount;
uniform float eventPixel;
uniform int eventDemo;
uniform int novaProfile;

float skyHash(float k,float seed) {
  return fract(sin(k*127.1 + seed*231.73)*43758.5453);
}
float eventStripe(float p,float width) {
  float q=p/max(width,eventPixel*.60);
  return exp2(-2.2*q*q);
}
vec2 eventCoordinates(vec3 ray,vec3 origin,float theta) {
  vec3 right=normalize(cross(vec3(0,1,0),origin));
  vec2 p=vec2(dot(ray,right),dot(ray,cross(origin,right)));
  float c=cos(theta),s=sin(theta);
  return vec2(c*p.x-s*p.y,s*p.x+c*p.y);
}
vec4 eventHash4(vec4 cell) {
  cell=fract(cell*.1031);
  cell*=cell+33.33;
  return fract(cell*(cell+cell));
}
float eventValue(vec3 p) {
  vec3 f=fract(p);
  f=f*f*(3.0-2.0*f);
  float cell=dot(floor(p),vec3(1.0,157.0,113.0));
  vec4 offsets=vec4(0.0,1.0,157.0,158.0);
  vec4 values=mix(eventHash4(cell+offsets),eventHash4(cell+113.0+offsets),f.z);
  vec2 lines=mix(values.xz,values.yw,f.x);
  return mix(lines.x,lines.y,f.y);
}
float dustStructure(vec2 p,float seed) {
  vec3 q=vec3(p,seed*41.1);
  float broad=eventValue(q*1.9);
  float grains=eventValue(q*5.1+vec3(8.2,2.7,4.9));
  return smoothstep(.29,.74,.75*broad+.25*grains);
}

vec3 wanderingDust(vec3 ray,vec4 body,vec4 style) {
  vec2 p=eventCoordinates(ray,body.xyz,style.z)/style.y;
  vec3 light=vec3(0);
  for(int i=0;i<18;i++){
    float j=float(i), depth=skyHash(j+2.4,style.x);
    float x=skyHash(j+10.2,style.x)-.5,y=skyHash(j+15.1,style.x)-.5;
    vec2 position=vec2(.245*x,.095*y+.046*x);
    float t=clamp((body.w-.13*y)*(1.06+.21*depth),0.0,1.0);
    vec2 drift=vec2(.115+.116*depth,.036+.020*sin(j))* (t-.55);
    float visibility=smoothstep(.03,.2,t)*(1.0-smoothstep(.65,.99,t));
    float lane=skyHash(j+36.1,style.x);
    float radius=length((p-position-drift)*vec2(.84,1.0));
    float size=eventPixel*(.70+2.55*depth*depth);
    vec3 tint=mix(vec3(.48,.60,.77),vec3(.91,.74,.51),skyHash(j+22.8,style.x));
    light+=tint*visibility*(.30+.70*lane)*(.11+.33*depth)*eventStripe(radius,size);
  }
  float veil=eventStripe(length((p-vec2(.12*(body.w-.5),.018))*vec2(.53,1.8)),.047);
  return style.w*(light+vec3(.45,.49,.54)*.026*veil*dustStructure(p*15.0,style.x)*sin(body.w*3.14159));
}

vec3 newbornLight(vec2 p,vec4 style,float phase) {
  float t=smoothstep(.02,.23,phase)*(1.0-smoothstep(.65,1.0,phase));
  vec2 q=p/.036;
  float seed=style.x, height=abs(q.y);
  vec3 cell=vec3(q*vec2(4.4,3.3),seed*27.0);
  float bend=.13*q.y+.085*(eventValue(cell*.54)-.5);
  float width=.09+.46*height/(.28+height);
  float sides=abs(q.x-bend)-width;
  float walls=eventStripe(sides,.14)*exp2(-1.65*height*height);
  float envelope=exp2(-3.2*dot(q*vec2(1.2,.68),q*vec2(1.2,.68)));
  float dust=eventValue(cell)*.70+eventValue(cell*2.25+8.1)*.30;
  float shadow=1.0-.94*eventStripe(q.y+.053*q.x,.116)*exp2(-1.1*q.x*q.x);
  float textureLight=smoothstep(.25,.84,dust);
  float jetWidth=.032+.041*height;
  float jet=eventStripe(q.x-bend*.48,jetWidth)*smoothstep(.12,.32,height);
  float knots=smoothstep(.36,.73,eventValue(vec3(q.x*3.0,q.y*7.5,seed*21.0)));
  jet*=knots*eventStripe(height-.38-.69*phase,.58);
  vec3 scattered=vec3(.67,.49,.32)*(walls*.23+envelope*.14)*textureLight*shadow;
  vec3 ionized=vec3(.53,.65,.79)*jet*.24;
  vec3 light=t*(scattered+ionized);
  if (!useCatalog) {
    float flux=smoothstep(.22,.78,phase);
    light+=vec3(.84,.80,.70)*eventStripe(length(p),eventPixel*1.24)*flux*.5;
  }
  return style.w*light;
}

// Integrate a short line of sight through freely expanding clumps. The shock
// changes the emissivity of a broad, uneven volume instead of drawing a contour.
vec3 ejectaVolume(vec2 p,float radius,float age,float seed,int profile) {
  float stretch=profile==2 ? 1.32 : 1.1;
  vec2 q=p/radius*vec2(stretch,1.0/stretch);
  if (dot(q,q)>1.95) return vec3(0);
  vec3 light=vec3(0);
  for (int i=0;i<8;i++) {
    float z=(float(i)-3.5)*.29;
    vec3 sight=vec3(q,z);
    vec3 x=profile==2 ? (sight-vec3(.035,-.09,.035))*vec3(1.75,1.43,1.62) : sight;
    vec3 offset=vec3(seed*31.7,seed*79.1,seed*19.3);
    float coarse=eventValue(x*2.4+offset);
    float r=length(x-vec3(.085,-.10,.025));
    float v=r-.20*(coarse-.43)-.095*x.x+.10*x.y;
    float shock=eventStripe(v-.79,.27);
    float core=eventStripe(r-.43,.34)*(.32+.54*abs(x.y));
    float sheets=eventValue(x*vec3(6.5,7.8,3.7)+offset+vec3(coarse*2.6));
    float detail=eventValue(x*vec3(13.0,16.0,9.0)+offset);
    float clumps=smoothstep(.48,.79,.67*sheets+.33*detail);
    float folds=eventStripe(sheets-.56,.105)*smoothstep(.38,.7,coarse);
    float anisotropy=smoothstep(-.18,.65,coarse-.19*x.y);
    float gas=shock*anisotropy*(.67*clumps+.30*folds)+core*clumps*.57;
    vec3 ion=mix(vec3(.50,.61,.76),vec3(.99,.49,.27),clamp(coarse+.22*detail,0.0,1.0));
    light+=ion*gas*(profile==2 ? .84 : 1.0);
    if (profile==2) {
      // The impact brightens a tilted, pre-existing disc of circumstellar gas.
      vec3 gasPoint=sight+vec3(.035,.035,0.0);
      vec3 ring=vec3(gasPoint.x,.68*gasPoint.y+.733*gasPoint.z,-.733*gasPoint.y+.68*gasPoint.z);
      float ringRadius=length(ring.xz);
      float strata=eventValue(ring*4.8+offset);
      float condensations=eventValue(ring*12.4+offset);
      float density=smoothstep(.46,.75,.69*strata+.31*condensations);
      float reach=smoothstep(.35,.83,age+.29*strata+.13*ring.z);
      float rd=ringRadius-1.13+.115*(strata-.5);
      float knots=eventStripe(ring.y+.11*(strata-.5),.13)
        *eventStripe(rd,.155)*(.07+.93*density);
      light+=vec3(1.0,.49,.24)*knots*reach*1.65;
    }
  }
  return light*.57;
}

// Follow lobes back through a smooth, seeded velocity field. The inverse
// trajectory keeps density recognizable as its folds shear and rotate.
vec3 novaFlowBacktrace(vec3 x,float age,vec3 seed) {
  float radius=length(x);
  vec3 direction=x/max(.07,radius);
  float lobes=eventValue(direction*2.8+seed);
  vec3 parcel=x/(.78+age*(.18+.88*lobes));
  for (int i=0;i<3;i++) {
    vec3 offset=seed+vec3(8.37,5.91,11.67)*float(i);
    vec3 center=vec3(
      eventValue(offset+vec3(2.1,0.0,0.0)),
      eventValue(offset+vec3(0.0,9.4,0.0)),
      eventValue(offset+vec3(0.0,0.0,7.8)))-.5;
    center*=1.32;
    vec3 axis=normalize(vec3(.54-center.z,.67+center.x,.73-center.y));
    vec3 r=parcel-center;
    float swirl=(i==1 ? -1.0 : 1.0)*age*2.55*exp2(-1.55*dot(r,r));
    float c=cos(swirl),sn=sin(swirl);
    parcel=center+r*c+cross(axis,r)*sn+axis*dot(axis,r)*(1.0-c);
  }
  return parcel;
}

vec3 novaFlow(vec2 p,float phase,float seed) {
  float age=smoothstep(.058,.68,phase);
  float expansion=pow(clamp((phase-.061)/.80,0.0,1.0),.58);
  float radius=mix(.009,.071,expansion);
  float activate=smoothstep(.059,.105,phase);
  vec2 ray=p/radius;
  if (activate<=0.0 || dot(ray,ray)>3.18) return vec3(0);
  vec3 offset=vec3(33.1*seed,57.3*seed,18.2*seed);
  float transmittance=1.0;
  vec3 radiance=vec3(0);
  for (int i=0;i<11;i++) {
    vec3 x=vec3(ray,(float(i)-5.0)*.258);
    vec3 parcel=novaFlowBacktrace(x,age,offset);
    float r=length(parcel);
    if (r>1.35) continue;
    float radial=length(x);
    float sector=eventValue(x/max(.07,radial)*5.0+offset+11.3);
    float limit=1.06+.65*sector;
    float silhouette=1.0-smoothstep(limit-.28,limit,radial);
    float low=eventValue(parcel*3.3+offset);
    float medium=eventValue(parcel*8.1+offset+low*1.7);
    float fine=eventValue(parcel*22.0+offset+medium);
    float folds=eventStripe(medium+.13*(low-.5)-.54,.103);
    float envelope=(1.0-smoothstep(.72,1.24,r+.39*(.53-low)))
                  *smoothstep(.28,.66,.65*low+.35*medium);
    float dense=smoothstep(.33,.71,.61*medium+.23*low+.16*fine);
    float veil=envelope*silhouette*(.09+.53*dense);
    float filaments=envelope*silhouette*folds*smoothstep(.32,.65,.68*low+.32*sector)*(.41+.59*fine);
    float heated=1.0-smoothstep(.11,.86,r+.28*(medium-.5));
    float pigment=smoothstep(.13,.84,.56*low+.29*medium+.15*fine);
    vec3 cool=mix(vec3(.34,.52,.66),vec3(.57,.72,.74),pigment);
    vec3 warm=mix(vec3(.48,.25,.27),vec3(.99,.70,.43),pigment);
    vec3 color=mix(warm,cool,.84*heated);
    float strength=veil*(.16+.57*heated)+filaments*(.22+.64*heated);
    radiance+=transmittance*(color*strength+vec3(.88,.93,1.0)*heated*filaments*.52)*.70;
    transmittance*=exp2(-.87*veil);
  }
  float cooling=mix(1.26,.38,smoothstep(.36,1.0,phase));
  return radiance*activate*cooling;
}

vec3 novaLight(vec2 p,vec4 style,float phase,int profile) {
  float r=length(p);
  float rise=smoothstep(.037,.053,phase);
  float spike=rise*exp2(-32.0*max(0.0,phase-.053));
  float cooling=rise*exp2(-11.0*max(0.0,phase-.062));
  float tail=smoothstep(.067,.19,phase)*exp2(-4.2*max(0.0,phase-.19));
  float reveal=smoothstep(.13,.29,phase);
  float age=smoothstep(.12,.9,phase);
  float pixel=max(eventPixel,.00006);
  float unresolved=r/(pixel*(1.18+1.05*spike));
  float psf=1.0/pow(1.0+unresolved*unresolved,2.35);
  float wing=r/max(pixel*4.0,.0008);
  vec3 spectral=mix(vec3(.74,.86,1.0),vec3(1.0,.78,.57),smoothstep(.10,.49,phase));
  vec3 direct=spectral*(psf*(.15*(1.0-rise)+13.5*spike+2.9*cooling+1.55*tail)
    +spike*.46/pow(1.0+wing*wing,1.48));
  direct*=1.0-smoothstep(.72,1.0,phase);
  if (profile==0) return style.w*direct;
  if (profile==3) return style.w*(direct+novaFlow(p,phase,style.x));
  float radius=mix(.013,profile==2 ? .078 : .074,age);
  float fade=mix(1.18,.68,smoothstep(.56,1.0,phase));
  vec3 debris=vec3(0);
  if (reveal>0.0 && r<radius*1.75) debris=ejectaVolume(p,radius,age,style.x,profile);
  return style.w*(direct+debris*reveal*fade);
}

vec3 echoLight(vec2 p,vec4 style,float phase,vec3 diffuse) {
  float seed=style.x;
  float exposure=smoothstep(.012,.08,phase)*(1.0-smoothstep(.77,.98,phase));
  float front=.004+.098*phase;
  float emission=0.0;
  for(int i=0;i<3;i++) {
    float j=float(i);
    float z=.017+.032*skyHash(j+43.1,seed)+.028*j;
    z+=p.x*(.23-.31*skyHash(j+49.0,seed))+p.y*.28;
    z+=.031*(eventValue(vec3(p*18.0,j+seed*21.0))-.5);
    z=max(.005,z);
    float lightDelay=length(vec3(p,z))-z;
    vec2 slab=(p+vec2(.043*j,-.037*j))*16.0;
    float structures=dustStructure(slab,seed+.19*j);
    float spine=p.y+.35*p.x-.036*(j-1.0)+.038*(eventValue(vec3(p.x*11.0,j+2.0,seed*17.0))-.5);
    float density=eventStripe(spine,.029+.014*j)*structures;
    float thickness=.006+.009*skyHash(j+59.9,seed);
    float frontEdge=eventStripe(lightDelay-front,thickness);
    float trailingDust=eventStripe(lightDelay-front+.016,thickness*2.6);
    emission+=density*(frontEdge+.29*trailingDust)*(.82/(1.0+.6*j));
  }
  // Only the intersected dust is seen. Its color comes from the existing Galactic image.
  vec3 sky=min(diffuse,vec3(.88));
  return vec3(.81,.96,1.12)*sky*emission*exposure*style.w*(eventDemo==4 ? 5.4 : 2.25);
}

vec3 skyEventRadiance(vec3 ray,vec3 foregroundRay,vec3 diffuse) {
  vec3 light=vec3(0);
  vec4 dust=skyEvents[0],birth=skyEvents[1],burst=skyEvents[2],echo=skyEvents[3];
  if(dust.w>=0.0 && dot(foregroundRay,dust.xyz)>.939) light+=wanderingDust(foregroundRay,dust,skyStyle[0]);
  if(birth.w>=0.0 && dot(ray,birth.xyz)>.991) {
    vec4 style=skyStyle[1];
    light+=newbornLight(eventCoordinates(ray,birth.xyz,style.z)/style.y,style,birth.w);
  }
  if(burst.w>=0.0 && dot(ray,burst.xyz)>.966) {
    vec4 style=skyStyle[2];
    light+=novaLight(eventCoordinates(ray,burst.xyz,style.z)/style.y,style,burst.w,novaProfile);
  }
  if(echo.w>=0.0 && dot(ray,echo.xyz)>.949) {
    vec4 style=skyStyle[3];
    light+=echoLight(eventCoordinates(ray,echo.xyz,style.z)/style.y,style,echo.w,diffuse);
  }
  for(int i=0;i<skyMemoryCount;i++){
    vec4 saved=skyMemory[i*2],style=skyMemory[i*2+1];
    if(dot(ray,saved.xyz)<(saved.w<1.5 ? .996 : .966)) continue;
    vec2 p=eventCoordinates(ray,saved.xyz,style.z)/style.y;
    light+=saved.w<1.5 ? newbornLight(p,style,1.0) : novaLight(p,style,1.0,int(saved.w)-2);
  }
  return light;
}
`,E=`uniform vec4 meteorData[48];
uniform int meteorCount;
uniform float meteorPixel;
vec3 meteorRadiance(vec3 ray, int index) {
  vec3 meteorOrigin=meteorData[index].xyz, meteorTangent=meteorData[index+1].xyz;
  vec4 meteorShape=meteorData[index+2], meteorPhotometry=meteorData[index+3];
  float phase = meteorShape.x;
  if (phase < 0.0) return vec3(0.0);
  float facing = dot(ray,meteorOrigin);
  if (facing < .69) return vec3(0.0);
  float run = meteorShape.y;
  float u = atan(dot(ray,meteorTangent),facing)/run;
  float back = phase-u;
  if (u < -.012 || u > 1.012 || back < -.014 || back > .21) return vec3(0.0);
  vec3 normal = cross(meteorOrigin,meteorTangent);
  float actual = dot(ray,normal);
  float bend = meteorShape.z*sin(3.14159265*clamp(u,0.0,1.0));
  float lengthEnvelope=smoothstep(-.01,.026,u)*(1.0-smoothstep(.965,1.01,u));
  float width=meteorPixel*1.35*stellarCore(meteorPhotometry.x,meteorPhotometry.w);
  float tail=exp2(-23.0*max(back,0.0))*(1.0-smoothstep(.15,.21,back))*smoothstep(-.014,0.0,back);
  float head=exp2(-26000.0*back*back);
  float crossDistance=(actual-bend)/width;
  float streak=exp2(-2.6*crossDistance*crossDistance);
  float headGlow=exp2(-.84*crossDistance*crossDistance);
  // Compress only the motion streak highlight, keeping ordinary stars more frequent than bright ones.
  float intensity = min(1.45,.22+.30*log(1.0+2.8*meteorPhotometry.z));
  return stellarTint(meteorPhotometry.y) * intensity * (tail*.44*streak+head*.78*headGlow) * lengthEnvelope;
}
`,D={minMs:65,maxMs:650,distance:.09,speed:.95,efficiency:.72},O=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],te=(e,t,n)=>{let r=Math.hypot(e,t,n);return r?[e/r,t/r,n/r]:[0,0,0]};function k(e,t){if(e.length<4||t<=0)return null;let n=e[0],r=e[e.length-1],i=r.t-n.t;if(i<D.minMs||i>D.maxMs)return null;let a=r.x-n.x,o=r.y-n.y,s=Math.hypot(a,o);if(s<t*D.distance)return null;let c=0,l=0,u=0,d=0,f=0;for(let i=1;i<e.length;i++){let p=e[i],m=e[i-1];for(c+=Math.hypot(p.x-m.x,p.y-m.y);u<i-1&&p.t-e[u].t>130;)u++;let h=e[u],g=p.t-h.t;g>=45&&g<=130&&r.t-p.t<=130&&(l=Math.max(l,Math.hypot(p.x-h.x,p.y-h.y)*1e3/(g*t)));let _=((p.x-n.x)*a+(p.y-n.y)*o)/(s*s);_>.22&&_<.78&&(d+=(a*(p.y-n.y)-o*(p.x-n.x))/(s*s),f++)}return s/c<D.efficiency||l<D.speed?null:{first:n,last:r,speed:l,bow:Math.max(-.18,Math.min(.18,(f?d/f:0)*1.35))}}function A(e){return .24+.43*(1-Math.exp(-Math.max(0,e-D.speed)/1.5))}function j(e,t,n,r){let i=O(e,t),a=te(t[0]-e[0]*i,t[1]-e[1]*i,t[2]-e[2]*i);if(Math.abs(i)>.99999)return null;let o=Math.max(.1,Math.min(.7,1.22*Math.acos(Math.max(-1,Math.min(1,i)))));return{origin:e,tangent:a,run:o,bow:Math.max(-.18,Math.min(.18,n))*o,duration:Math.max(.18,o/r)}}function M(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0,t/4294967296)}function ne(e,t){let n=e()*Math.PI*2,r=.26+e()*.48,i=.25+e()*.5,a=.13+.1*e(),o=Math.cos(n)*a/Math.max(1,t),s=Math.sin(n)*a;return{x:r-o,y:i-s,endX:r+o,endY:i+s,bow:(e()-.5)*.23,speed:.29+.53*(e()+e())*.5}}function re(e){let t=e()*Math.PI*2,n=2*e()-1,r=Math.sqrt(1-n*n),i=Math.sin(t),a=Math.cos(t),o=[r*i,n,r*a],s=e()*Math.PI*2,c=Math.cos(s),l=Math.sin(s),u=[c*a-l*n*i,l*r,-c*i-l*n*a],d=.13+.17*e(),f=.35+1.7*e()**1.25,p=d*f;return{origin:o,tangent:u,run:p,duration:f,bow:(e()-.5)*.28*p}}function N(e,t,n){let r=0;for(let n=0;n<e.length;n+=2)e[n]<=t&&Number.isFinite(e[n])&&Number.isFinite(e[n+1])&&r++;let i=Math.min(r-1,Math.floor(Math.max(0,n)*r));for(let n=0;n<e.length;n+=2){let r=e[n],a=e[n+1];if(r<=t&&Number.isFinite(r)&&Number.isFinite(a)&&i--===0)return{magnitude:r,colorIndex:a,flux:.32*10**(-.4*(r-6.6))}}return{magnitude:6.6,colorIndex:.65,flux:.32}}function ie(e,t,n){let r=null,i=[],a=()=>{r=null,i=[]},o=e=>{i.length>=192||i.length&&e.timeStamp-i[0].t>D.maxMs?a():i.at(-1)?.t!==e.timeStamp&&i.push({x:e.clientX,y:e.clientY,t:e.timeStamp})};e.addEventListener(`pointerdown`,e=>{e.isPrimary&&e.button===0&&t()&&(r=e.pointerId,i=[],o(e))}),e.addEventListener(`pointermove`,e=>{if(r===e.pointerId){if(!(e.buttons&1)||!t())a();else{for(let t of e.getCoalescedEvents?.()??[]){if(r===null)break;o(t)}r!==null&&o(e)}}}),e.addEventListener(`pointerup`,s=>{if(r!==s.pointerId||s.button!==0)return;o(s);let c=e.getBoundingClientRect(),l=t()?k(i,Math.min(c.width,c.height)):null;a(),l&&n(l,c)}),e.addEventListener(`pointercancel`,a),e.addEventListener(`pointerleave`,a),window.addEventListener(`blur`,a)}var P=`uniform vec2 resolution;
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
`,ae=`// Dawn rescales existing near-critical lensed radiance in a small exterior sector.
uniform vec4 lensedDawnShape; // axis xy, half-arc, tangent reach
uniform vec4 lensedDawnStyle; // gain, core gain, scatter gain, asymmetry
uniform vec4 lensedDawnEdge; // core CSS pixels, radial reach, softness, subtle tint
uniform vec3 lensedDawnDetail; // background weight, filament detail, slow phase
uniform int dawnView; // combined, source, core, scatter

vec3 dawnSourceAt(vec2 p, vec2 dx, vec2 dy) {
  vec3 ray = sceneRay(p, true);
  vec2 uv = skyUV(ray);
  vec3 source = vec3(0.0);
  int sources = (layers & 3) == 0 ? 3 : layers;
  if ((sources & 2) != 0) source += diffuseLight(dustDirection(ray), p, dx, dy);
  if ((sources & 1) != 0 && starStyle.x > 0.0) {
    ivec2 xy = clamp(ivec2((p * resolution.y + resolution) * .5),
      ivec2(0), ivec2(resolution) - 1);
    vec3 stars = useCatalog ? texelFetch(starField, xy, 0).rgb : legacyStar(uv, dx, dy);
    source += stars * starStyle.x;
  }
  float luminance = dot(source, vec3(.2126, .7152, .0722));
  float threshold = mix(.009, .055, lensedDawnDetail.x);
  float weight = smoothstep(threshold * .2, threshold + .095, luminance);
  return source * weight / (1.0 + 3.5*luminance);
}

vec3 dawnSectorSource(float angle, float radius, vec2 axis, vec2 dx, vec2 dy) {
  float span = lensedDawnShape.z * (1.0 + lensedDawnStyle.w*.42*tanh(8.0*angle));
  float x = angle / span;
  if (abs(x) >= 1.0) return vec3(0.0);
  vec2 direction = axis*cos(angle) + vec2(-axis.y, axis.x)*sin(angle);
  float sector = (1.0 - smoothstep(.22, 1.0, abs(x))) * exp2(-1.65*x*x);
  return dawnSourceAt(direction * radius, dx, dy) * sector;
}

vec3 lensedDawn(vec2 screen, float radius, float gap, vec2 dx, vec2 dy) {
  if (gap < 0.0 || lensedDawnStyle.x <= 0.0) return vec3(0.0);
  float pixel = 2.0 / resolution.y;
  float coreWidth = max(.65*pixel, lensedDawnEdge.x*2.0/cssHeight);
  float radialReach = radius * lensedDawnEdge.y;
  if (gap >= max(radialReach, 3.5*coreWidth)) return vec3(0.0);

  vec2 axis = lensedDawnShape.xy;
  vec2 radial = screen / max(length(screen), 1e-6);
  float angle = atan(dot(radial, vec2(-axis.y,axis.x)), dot(radial,axis));
  float tangent = lensedDawnShape.w;
  if (abs(angle) >= lensedDawnShape.z*1.43 + tangent) return vec3(0.0);

  float probe = radius + max(2.0*pixel, .025*radius);
  vec3 seed = dawnSectorSource(angle, probe, axis, dx, dy);
  if (dawnView == 1) {
    float sourceBand = 1.0 - smoothstep(pixel, 2.8*pixel, abs(gap-(probe-radius)));
    return sourceBand * seed;
  }

  float detail = lensedDawnDetail.y;
  float phase = lensedDawnDetail.z;
  float grain = .52 + .48*sin(27.0*angle + 1.9*sin(11.0*angle) + phase);
  float coreOffset = coreWidth*(.48 + .31*detail*grain);
  float coreDistance = abs(gap-coreOffset)/coreWidth;
  vec3 core = seed * exp2(-2.8*coreDistance*coreDistance) * smoothstep(0.0,.7*pixel,gap);
  core *= lensedDawnStyle.y * mix(1.0, .64+.36*grain, detail);
  vec3 tint = vec3(1.0+lensedDawnEdge.w, 1.0, 1.0-lensedDawnEdge.w);
  if (dawnView == 2) return tint * core * lensedDawnStyle.x;

  vec3 scatter = vec3(0.0);
  if (lensedDawnStyle.z > 0.0 && gap < radialReach) {
    float r = gap / radialReach;
    float stepAngle = tangent * (.13 + .55*r);
    vec3 left = dawnSectorSource(angle-stepAngle, probe, axis, dx, dy);
    vec3 right = dawnSectorSource(angle+stepAngle, probe, axis, dx, dy);
    vec3 far = dawnSectorSource(angle-stepAngle*(1.8+.4*lensedDawnStyle.w), probe, axis, dx, dy);
    vec3 spread = .34*seed + (.24+.10*lensedDawnStyle.w)*left
      + (.32-.10*lensedDawnStyle.w)*right + .10*far;
    float fall = exp2(-mix(7.4,4.1,lensedDawnEdge.z)*r) * (1.0-smoothstep(.66,1.0,r));
    float crease = .5 + .5*sin(38.0*r + 2.6*sin(15.0*angle + phase));
    float strands = mix(.74, .58+.42*crease*grain, detail);
    scatter = spread * fall * strands * smoothstep(.15*pixel,1.6*pixel,gap) * lensedDawnStyle.z;
  }
  return tint * (dawnView == 3 ? scatter : core+scatter) * lensedDawnStyle.x;
}
`,oe=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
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
`,se=`struct DawnStyle {
  vec2 axis;
  vec2 extent;
  float fire;
  float opening;
  float warmth;
  float time;
};

uniform vec4 tracks[56]; // 20 optical filaments and 8 tangential tails, two vectors each

float dawnHash(float key) {
  return fract(sin(key * 7.311 + 9.17) * 4375.29);
}
float dawnNoise(float x) {
  float cell = floor(x);
  float t = fract(x);
  return mix(dawnHash(cell), dawnHash(cell + 1.0), t*t*(3.0-2.0*t));
}
float feather(float x, float start, float end, float edge) {
  return smoothstep(start, start + edge, x) * (1.0 - smoothstep(end - edge, end, x));
}
float strandLine(float dist, float width, float pixel) {
  // Approximate the convolution of the narrow core with a one-pixel footprint.
  float footprint = sqrt(width*width + .29*pixel*pixel);
  float q = dist / footprint;
  return exp2(-1.8 * q*q) * min(1.0, width / footprint);
}
vec3 dawnEffect(vec2 point, float pixel, DawnStyle style, int layer) {
  float squared = dot(point,point);
  if (squared < 1.0 || squared > 2.17 || style.fire <= 0.0) return vec3(0.0);
  float r = sqrt(squared);
  float d = r - 1.0;
  vec2 rim = point / r;
  float facing = dot(rim, style.axis);
  if (facing < .12) return vec3(0.0);
  float theta = atan(dot(rim,vec2(-style.axis.y,style.axis.x)), facing);
  float reach = theta < 0.0 ? style.extent.x : style.extent.y;
  if (abs(theta) > reach * 1.46 + .07) return vec3(0.0);
  float arc = theta / reach;
  float tau = style.time * .037;

  float golden = pow(style.warmth,.69);
  vec3 cream = mix(vec3(.82,.91,1.0), vec3(1.0,.72,.39), golden);
  vec3 amber = mix(vec3(.47,.61,1.0), vec3(1.0,.37,.075), golden);
  vec3 copper = mix(vec3(.37,.46,.85), vec3(1.0,.23,.045), golden);
  vec3 emission = vec3(0.0);
  if (layer == 0 || layer == 1) {
    float coreMask = (1.0 - smoothstep(.02,.77,abs(arc))) * exp2(-4.3 * arc * arc);
    float width = .0028 + .0015 * style.opening;
    float core = smoothstep(0.0,.8*pixel,d) * exp(-d / max(width, pixel*.60));
    emission += cream * 3.45 * coreMask * core * min(1.0, width / (pixel*.60));
  }
  if (layer != 1 && layer != 4 && d < .36) {
    float outerFeather = (1.0 - smoothstep(.23,.36,d)) * (1.0 - smoothstep(1.08,1.42,abs(arc)));
    float noise = .63*dawnNoise(13.0*theta + tau) + .37*dawnNoise(32.0*theta - tau) - .5;
    for (int i = 0; i < 28; i++) {
      bool tail = i >= 20;
      if ((layer == 2 && tail) || (layer == 3 && !tail)) continue;
      vec4 path = tracks[2*i];
      vec4 glow = tracks[2*i+1];
      if (glow.x <= .0001) continue;
      float u = (arc-path.x)/(path.y-path.x);
      if (u <= 0.0 || u >= 1.0) continue;
      float tip = feather(u,0.0,1.0,.22 + .25*glow.w);
      float arch = sin(3.14159265*u);
      float curve = sin((5.0+6.0*glow.y)*theta + 19.0*glow.z);
      float shape = tail ? mix(.93,.13,u) : .18+.82*pow(arch,.73);
      float center = max(.003,path.z*shape + (.009*noise+.006*curve)*arch);
      float width = path.w * (.35+.79*arch);
      float radiance = glow.x * tip * exp2(-3.8*d) * outerFeather;
      vec3 hue = mix(cream,amber,tail ? .85 : .31+.57*glow.w);
      float core = strandLine(d-center,width,pixel);
      float sheath = strandLine(d-center,2.45*width,pixel);
      emission += radiance * (hue * core + .16*amber*sheath);
    }
  }
  if (layer == 0 || layer == 4) {
    float wash = 1.0 - smoothstep(.18,1.30,abs(arc));
    float onset = smoothstep(0.0,.014,d);
    float cutoff = 1.0 - smoothstep(.26,.46,d);
    emission += copper * (.023 * style.opening * wash * onset * cutoff * exp2(-15.0*d));
  }
  return style.fire * smoothstep(.12,.26,facing) * emission;
}
`,ce=2*Math.PI,le=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},ue={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function F(e){return(e%360+360)%360}function I(e){return le(.035,.43,e)*(1-le(.58,.96,e))}function de(e,t,n){let r=F(e)/360,i=I(r),a=le(.04,.16,r)*(1-le(.8,.94,r)),o=.62+n.spread*.0092,s=.012+.71*I(r+.067)*o,c=.012+.82*I(r-.058)*o,l=6*Math.sin(ce*(r-.25))+1.15*Math.sin(ce*t/85);return{opening:i,left:s,right:c,fire:n.intensity/100*a*(.22+.78*i),axis:(n.direction+l)*Math.PI/180}}function fe(e,t){let n={...ue,intensity:100},r=de(156,0,n),i=de(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}function pe(e,t,n){let r=Math.imul(e+1,0x5f356495)^Math.imul(t+31,0xe336beb9)^Math.imul(n+7,0x85ebca77);return r=Math.imul(r^r>>>16,0x85ebca77),((r^r>>>13)>>>0)/4294967296}function me(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function he(e,t,n,r){let i=t/100*(4+16*n),a=t/100*8*(.35+.65*n);for(let t=0;t<28;t++){let o=t>=20,s=o?t-20:t,c=s/(o?8:20),l=r/((o?4.1:2.65)+(o?4.7:5.45)*pe(t,0,0))+pe(t,0,1),u=Math.floor(l),d=l-u,f=pe(t,u,2),p=pe(t,u,3),m=pe(t,u,4),h=me(.02,.67,d),g=me(0,.21,d)*(1-me(.53,1,d)),_=me(s,s+.82,o?a:i),v=(o?s%2==0:f>.48)?1:-1,y=(o?.19+.54*f:-.26+.69*f)+(.05+.19*p)*d,b=y+(o?.34+.76*h:.1+(.4+.69*p)*h),x=o?(.016+.068*m)*(.5+.5*n)*(.62+.49*d):(.013+(.044+.12*m)*c+.065*m*m+.048*d)*(.32+.68*n)*(.42+.58*h),S=o?.0016+.002*m:.0022+.0035*m,C=_*g*(o?.38:1.5)*(.53+.87*p)*(1-.4*c),w=8*t;e[w]=v*y,e[w+1]=v*b,e[w+2]=x,e[w+3]=S,e[w+4]=C,e[w+5]=f,e[w+6]=p,e[w+7]=m}}var L=2*Math.PI,ge=Math.PI/180,R=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),z=(e,t,n)=>e+(t-e)*n;function B(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function _e(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*B(a[r])+.7152*B(a[r+1])+.0722*B(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return ve(o)}function ve(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:R((e-a)/(o*1.08)))}function V(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return z(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function ye(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function be(e,t,n,r){let i=(n%360+360)%360*ge,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=V(t,n-22),l=V(t,n+22),u=.56*V(t,n)+.22*(c+l),d=z(.48,u,o),f=R((l-c)*1.6,-1,1)*o,p=.67*Math.sin(L*r/117)+.33*Math.sin(L*r/173+.7),m=Math.sin(L*r/227+.8),h=Math.sin(L*r/617-.7),g=Math.sin(L*r/2183+.9),_=a*(8*Math.sin(i+.2)+70*f)+6*g*s,v=(e.dawnDirection+_)*ge,y=R(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*f)+.12*m*s,-.85,.85),b=R(e.dawnTemperature*.5+.5+a*(.35*(d-.42)+.05*Math.cos(i))+.12*h*s),x=e.dawnIntensity/100*z(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*p*s);return{axis:[Math.cos(v),Math.sin(v)],arc:Math.min(2.25,e.dawnArc*ge*.5*z(1,.48+1.24*d,a)),horizontal:e.dawnHorizontal/100*z(1,.6+.62*d+.59*Math.abs(f),a)*(1+.18*m*s),radial:e.dawnRadial/100*z(1,.5+.96*d,a)*(1+.16*p*s),core:e.dawnCore,energy:x,warmth:b,halo:e.dawnHalo/100*z(1,.54+.47*d+.85*Math.abs(f),a),softness:e.dawnSoftness/100,aspect:y,tint:[.64+.36*b,.8+.08*b,1-.31*b]}}function xe(e,t,n,r){let i=be(e,t,n,r),a=(n%360+360)%360*ge,o=e.dawnMode===0?0:e.dawnObserver/100,s=V(t,n),c=z(1,.15+.85*(.5+.5*Math.cos(a-4.9))**1.55,o),l=z(1,.53+.67*c,o),u=e.dawnMode===2?e.dawnAmplitude/100:0,d=u*Math.sin(L*r/151)*.12;return{axis:i.axis,arc:R(i.arc*(.45+.55*c),.12,1.1),tangent:R(i.horizontal*.35*(.3+.7*c),0,.68),gain:i.energy*c*.8,coreGain:e.dawnCoreIntensity/100*l*(1+d),scatterGain:i.halo*(.2+.65*c)*(1-d),asymmetry:i.aspect,coreWidth:i.core*z(1,.68+.48*c,o),radial:R(i.radial*(.28+.7*c),.012,.27),softness:i.softness,tint:.105*(i.warmth-.5),background:e.dawnBackground/100,detail:e.dawnFilamentDensity/100,phase:u*(Math.sin(L*r/127)+.6*Math.sin(L*r/253+.8))+o*.38*Math.sin(a+s)}}var H={amplitude:50,asymmetry:0,attraction:91,auto:1,bloom:26,bloomThreshold:1.25,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,dawnAmplitude:26,dawnArc:78,dawnAsymmetry:8,dawnBackground:72,dawnCore:.9,dawnCoreIntensity:62,dawnDirection:8,dawnEnabled:1,dawnEvolution:1,dawnFilamentDensity:52,dawnHalo:38,dawnHorizontal:68,dawnIntensity:75,dawnMode:2,dawnObserver:92,dawnRadial:17,dawnRender:2,dawnSoftness:66,dawnSpeed:.7,dawnTemperature:0,dayOffset:-4,debug:0,diagnostic:0,direction:0,distance:25,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.3,galaxyBand:62,galaxyContrast:1.15,galaxyExposure:1.1,haloRadius:4,haloStrength:14,inertia:65,influence:12,latitude:0,layerStars:1,layerDust:1,layerDawn:1,layerDisplacement:0,layerMeteor:1,meteorAuto:0,meteorDrag:1,skyEventsAuto:0,lens:1,longitude:290.69,maxShift:3,mode:3,motion:0,orbitClock:1,period:2,radius:42,rate:1,repulsion:1.1,resistance:5,rim:8,scale:1,sensitivity:50,shockRadius:5,shockStrength:1,source:0,speed:1,starCore:.9,starLimit:5.4,starSize:79,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},Se={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyBand:[`银河带宽`,35,100,1,100,`%`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],shockRadius:[`震荡半径`,1,25,.5,5,`°`],shockStrength:[`震荡系数`,0,2,.05,1,`×`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnCoreIntensity:[`核心光强`,0,100,1,62,`%`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},Ce={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按震荡`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`,`透镜晨曦`],2],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},we={layerStars:[`星场`,!0],layerDust:[`尘带`,!0],layerDawn:[`晨曦光丝`,!0],layerDisplacement:[`位移场`,!1],layerMeteor:[`流星`,!0],meteorAuto:[`随机流星`,!1],meteorDrag:[`快拖召唤`,!0],skyEventsAuto:[`随机尘埃与天象`,!1],auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},Te=[`layerStars`,`layerDust`,`layerDawn`,`layerDisplacement`,`layerMeteor`],Ee={stars:1,dust:2,dawn:4,displacement:8,meteor:16},U=[7,1,2,8,4];function De(e){return Te.reduce((t,n,r)=>t|e[n]<<r,0)}var W=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnCoreIntensity`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function Oe(){let e={};for(let[t,n]of Object.entries(Se))e[t]=n[4];for(let[t,n]of Object.entries(Ce))e[t]=n[2];for(let[t,n]of Object.entries(we))e[t]=Number(n[1]);return e}function G(){return{...Oe(),...H}}function K(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?Oe():G();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0),t.settings.galaxyBand===void 0&&(n.galaxyBand=100);let r=t.settings.layer;if(r!==void 0){if(!Number.isInteger(r)||r<0||r>=U.length)throw Error(`预设图层数值越界`);let e=U[r];Te.forEach((t,r)=>{n[t]=e>>r&1})}for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=Se[e],a=i?i[2]:(Ce[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function ke(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function Ae(e,t,n){let r=null,i=null,a=0,o=0,s=0,c=0,l=0,u=e=>(e%360+360)%360;function d(e,n){t.longitude=u(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function f(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,i=null,c=l=0}return e.addEventListener(`pointerdown`,n=>{n.isPrimary&&n.button===0&&(t.mode===1&&(f(),r=n.pointerId,e.setPointerCapture(r),a=n.clientX,o=n.clientY,s=n.timeStamp),i={id:n.pointerId,x:n.clientX,y:n.clientY})}),e.addEventListener(`pointermove`,n=>{if(i?.id===n.pointerId&&Math.hypot(n.clientX-i.x,n.clientY-i.y)>5&&(i=null),r!==n.pointerId||t.mode!==1)return;let u=t.sensitivity/50*180/e.clientWidth,f=(a-n.clientX)*u,p=(n.clientY-o)*u,m=Math.max(.008,(n.timeStamp-s)/1e3);c=Math.max(-360,Math.min(360,f/m)),l=t.free?Math.max(-360,Math.min(360,p/m)):0,d(f,p),a=n.clientX,o=n.clientY,s=n.timeStamp}),e.addEventListener(`pointerup`,t=>{if(i?.id===t.pointerId&&t.button===0){let r=e.getBoundingClientRect(),a=(i.x-r.left)/r.width,o=(i.y-r.top)/r.height;Math.hypot(t.clientX-i.x,t.clientY-i.y)<=5&&a>=0&&a<=1&&o>=0&&o<=1&&n(a,1-o),i=null}if(r!==t.pointerId)return;r=null;let a=Math.exp(-Math.max(0,t.timeStamp-s)/75);c*=a,l*=a}),e.addEventListener(`pointercancel`,f),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&f(),i?.id===e.pointerId&&(i=null)}),e.addEventListener(`pointerleave`,e=>{i?.id===e.pointerId&&(i=null)}),window.addEventListener(`blur`,f),{stop:f,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(c=l=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,s=ke(t,e,n);d(c*o+s,l*o),c*=a,l*=a}}}function je(e,t,n,r,i){let a=document.querySelector(`#lens-controls`),o=a.querySelector(`.lens-settings`),s=G(),c=ye(),l=!1,u=0,d=0,p=0,m=0,h=!1,g=s.mode,_=[],v=new Float32Array(16);function y(e=.5,t=.5,n=!0){_.length===4&&_.shift(),_.push({x:e,y:t,start:d,central:n})}let b=Ae(e,s,(e,n)=>{h||s.frozen||s.source!==0||s.mode!==2&&s.mode!==3||t.release(e,1-n)}),x=new Map,S=new Map,C=document.createElement(`p`);C.setAttribute(`role`,`status`);let w=document.querySelector(`#stats`),ee=``;function T(e,t=!1){let n=document.createElement(`details`);n.open=t;let r=document.createElement(`summary`);r.textContent=e,n.append(r);let i=document.createElement(`div`);return i.className=`group-fields`,n.append(i),o.append(n),i}function E(e){let t=x.get(e),n=s[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let r=S.get(e);r&&document.activeElement!==r&&(r.value=D(e))}function D(e){return e===`fps`?Ce.fps[1][s.fps]:String(Number(s[e].toFixed(4)))}function O(e,t){s[e]=t,[`mode`,`longitude`,`latitude`,`free`].includes(e)&&b.stop(),e===`latitude`&&s.latitude&&(s.free=1,E(`free`)),e===`free`&&!s.free&&(s.latitude=0,E(`latitude`)),e===`continuous`&&(m=d),E(e)}function te(e,t,n,r,i,a,o,s,c=`any`){let l=document.createElement(`input`);l.id=t+`-value`,l.type=`number`,l.step=c,l.min=String(r),l.max=String(i),l.value=o(),l.setAttribute(`aria-label`,n+`数值`+(a?` · `+a.trim():``));let u=document.createElement(`span`);u.className=`number-entry`;let d=document.createElement(`span`);d.textContent=a,u.append(l,d),e.append(u);let f=!1;function p(){f&&Number.isFinite(l.valueAsNumber)&&s(Math.max(r,Math.min(i,l.valueAsNumber))),f=!1,l.value=o()}return l.addEventListener(`input`,()=>{f=!0}),l.addEventListener(`change`,p),l.addEventListener(`blur`,p),l.addEventListener(`keydown`,e=>{e.key===`Escape`&&(e.stopPropagation(),f=!1,p(),l.blur()),e.key===`Enter`&&(e.preventDefault(),p(),l.blur())}),l}function k(e,t){for(let n of t){let t=Se[n],r=Ce[n],i=document.createElement(t||n===`fps`?`div`:`label`);i.className=`control-row`;let a=document.createElement(t||n===`fps`?`label`:`span`),o=r?document.createElement(`select`):document.createElement(`input`);o.id=n,i instanceof HTMLLabelElement&&(i.htmlFor=n),a instanceof HTMLLabelElement&&(a.htmlFor=n),i.append(a),t&&o instanceof HTMLInputElement?(a.textContent=t[0],o.type=`range`,o.min=String(t[1]),o.max=String(t[2]),o.step=String(t[3]),S.set(n,te(i,n,t[0],t[1],t[2],t[5],()=>D(n),e=>O(n,n===`count`?Math.round(e):e),String(t[3])))):r&&o instanceof HTMLSelectElement?(a.textContent=r[0],r[1].forEach((e,t)=>o.add(new Option(e,String(t)))),n===`fps`&&S.set(n,te(i,n,r[0],15,120,` FPS`,()=>D(n),e=>{let t=Ce.fps[1].indexOf(String(e));t!==-1&&O(n,t)},`1`))):o instanceof HTMLInputElement&&(a.textContent=we[n][0],o.type=`checkbox`),n===`fps`?i.insertBefore(o,i.lastElementChild):i.append(o),e.append(i),x.set(n,o),E(n),o.addEventListener(`input`,()=>{O(n,o instanceof HTMLInputElement&&o.type===`checkbox`?Number(o.checked):Number(o.value))})}}function A(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function j(e){b.stop(),Object.assign(s,e),x.forEach((e,t)=>E(t)),_.length=0,t.clear(),m=d,ve(),ke()}let M=T(`观察者`,!0);k(M,[`source`,`mode`,`longitude`,`inertia`]),A(M,`播放入场动画`,()=>{i.replay(),a.open=!1}),A(M,`跳过入场`,()=>i.skip());let ne=document.createElement(`details`),re=document.createElement(`summary`);re.textContent=`镜头与自动环绕`;let N=document.createElement(`div`);N.className=`group-fields`,ne.append(re,N),M.append(ne),k(N,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),A(N,`复位镜头`,()=>{b.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])s[e]=G()[e],E(e)});let ie=T(`空间涟漪`,!0);A(ie,`释放涟漪 · Pulse`,()=>y()).id=`pulse`,A(ie,`清除波纹`,()=>{_.length=0,t.clear(),s.continuous=0,E(`continuous`)}),k(ie,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let P=document.createElement(`input`);P.type=`range`,P.min=`0`,P.max=`100`,P.value=`0`,P.id=`scrub`;let ae=document.createElement(`div`);ae.className=`control-row`;let oe=document.createElement(`label`);oe.htmlFor=P.id,oe.textContent=`单波时间轴`,ae.append(oe);let se=te(ae,P.id,`单波时间轴`,0,100,`%`,()=>P.value,e=>ce(Math.round(e)),`1`);ae.append(P),ie.append(ae),P.oninput=()=>ce(P.valueAsNumber);function ce(e){P.value=String(e),document.activeElement!==se&&(se.value=P.value),s.frozen=1,s.continuous=0,E(`frozen`),E(`continuous`),_.length=0,t.clear(),y(),_[0].start=d-e/100*s.duration}k(T(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let le=T(`鼠标引力 · 恒星读数`);A(le,`启用逐星引力`,()=>{s.source=0,s.mode=3,b.stop(),E(`source`),E(`mode`)}),k(le,[`attraction`,`influence`,`shockRadius`,`shockStrength`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let ue=document.createElement(`output`);ue.className=`star-info`,le.append(ue);let F=document.createElement(`a`);F.href=`./credits.txt`,F.target=`_blank`,F.rel=`noopener`,F.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,le.append(F);let I=T(`天文事件`);k(I,[`meteorAuto`,`meteorDrag`,`skyEventsAuto`]);let de=document.createElement(`label`);de.className=`control-row`,de.textContent=`仅显示本次演示`;let fe=document.createElement(`input`);fe.type=`checkbox`,fe.id=`event-preview-only`,de.append(fe),I.append(de);let pe=[[`meteor`,`预览流星`],[`dust`,`预览尘埃漫游`],[`birth`,`预览恒星初生`],[`supernova`,`预览超新星`],[`echo`,`预览光回声`]];function me(e,t){h||(s.diagnostic=0,E(`diagnostic`),ve(),u=0,De.value=`0`,Oe(),e===`meteor`&&(s.layerMeteor=1,E(`layerMeteor`)),he.textContent=``,n(e,t))}for(let[e,t]of pe)A(I,t,()=>me(e));f.forEach((e,t)=>A(I,`超新星对照 · ${e}`,()=>me(`supernova`,t)));let he=document.createElement(`output`);he.className=`star-info`,he.setAttribute(`aria-live`,`polite`),A(I,`保留最近预览的星点或遗迹`,()=>{he.textContent=r()}),I.append(he);let L=document.createElement(`div`);L.className=`star-info`,L.textContent=`左键快划后松开可召唤流星。单次预览可在场景暂停时播放。`,I.append(L);let ge=T(`画面与性能`),R=document.createElement(`fieldset`);R.className=`layer-options`;let z=document.createElement(`legend`);z.textContent=`图层`,R.append(z),ge.append(R),k(R,[...Te]),k(ge,[`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let B=document.createElement(`output`);B.className=`star-info`;let _e=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function ve(){B.textContent=_e[s.diagnostic],B.hidden=s.diagnostic===0}x.get(`diagnostic`).addEventListener(`input`,ve),ve(),ge.append(B),A(ge,`冻结画质基线`,()=>{i.skip(),j({...s,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),A(ge,`前进一帧`,()=>{s.frozen=1,E(`frozen`),p+=1/Number(Ce.fps[1][s.fps])}),k(T(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),k(T(`银河尘带`),[`galaxyBand`,`galaxy`,`galaxyExposure`,`galaxyContrast`]);let V=T(`Dawn Rim / 晨曦光影`),be=document.createElement(`output`);be.className=`star-info`,be.setAttribute(`role`,`status`);let xe=A(V,`冻结晨曦`,()=>{c.toggle(s),Oe()});xe.id=`freeze-dawn`;let H=A(V,`A/B 对比`,()=>{l=!l,Oe()});H.id=`compare-dawn`;let Ee=[`合成画面`,`Dawn Source · 晨曦源`,`Rim Core · 锐核`,`Scattered Glow · 散射`],U=document.createElement(`label`);U.className=`control-row`,U.textContent=`晨曦调试视图`;let De=document.createElement(`select`);De.id=`dawn-view`,Ee.forEach((e,t)=>De.add(new Option(e,String(t)))),De.addEventListener(`change`,()=>{u=Number(De.value),u!==0&&(s.dawnRender=2,E(`dawnRender`)),Oe()}),U.append(De),V.append(U);function Oe(){xe.setAttribute(`aria-pressed`,String(c.frozen)),xe.textContent=c.frozen?`恢复晨曦动态`:`冻结晨曦`,H.setAttribute(`aria-pressed`,String(l)),be.textContent=l?`A · 原始边缘`:`B · `+Ee[u]}function ke(){c.reset(),l=!1,u=0,De.value=`0`,Oe()}function je(e){for(let t of W)s[t]=e[t],E(t);ke()}A(V,`重置晨曦`,()=>je(G())).id=`reset-dawn`;let Me=`aeon:dawn:v1`;A(V,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(W.map(e=>[e,s[e]]));localStorage.setItem(Me,JSON.stringify({version:4,settings:e})),be.textContent=`晨曦预设已保存`}catch{be.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,A(V,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(Me);e&&je(K(e)),be.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{be.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,Oe(),V.append(be),k(V,[...W]);let Ne=()=>JSON.stringify({version:4,settings:s},null,2);function Pe(e){let t=URL.createObjectURL(new Blob([Ne()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}A(V,`导出晨曦 JSON`,()=>Pe(`aeon-dawn-preset.json`));let q=T(`书签与预设`),Fe=`aeon:observatory:preset:v1:`,J=document.createElement(`input`);J.type=`text`,J.maxLength=64,J.placeholder=`预设名称`,J.setAttribute(`aria-label`,`预设名称`),q.append(J);let Y=document.createElement(`select`);Y.setAttribute(`aria-label`,`已保存的预设`),q.append(Y);function Ie(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(Fe)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));Y.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)Y.add(new Option(e,e));Y.value=t.includes(e)?e:``}A(q,`将当前设置保存为预设`,()=>{let e=J.value.trim();if(!e)C.textContent=`请输入预设名称`,J.focus();else try{let t=Fe+e;if(localStorage.getItem(t)!==null){C.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,Ne()),Ie(e),J.value=``,C.textContent=`已保存预设 `+e}catch{C.textContent=`本机存储不可用，可导出 JSON。`}}),A(q,`载入所选预设`,()=>{let e=Y.value;if(!e)C.textContent=`请先选择预设`;else try{let t=localStorage.getItem(Fe+e);if(t===null){Ie(),C.textContent=`找不到所选预设`;return}j(K(t)),C.textContent=`已载入预设 `+e}catch{C.textContent=`无法读取预设`}});try{Ie()}catch{C.textContent=`本机存储不可用，可导出 JSON。`}A(q,`恢复默认预设`,()=>j(G()));let Le=e=>`aeon:observatory:v1:`+e,Re=`A`;A(q,`切换 A/B`,()=>{try{let e=localStorage.getItem(Le(`A`)),t=localStorage.getItem(Le(`B`));if(!e||!t){C.textContent=`请先保存 A 和 B`;return}let n=Re===`A`?`B`:`A`;j(K(n===`A`?e:t)),Re=n,C.textContent=`当前对照 `+n}catch{C.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=Le(e);A(q,`保存 `+t,()=>{try{localStorage.setItem(n,Ne()),C.textContent=`已保存 `+t}catch{C.textContent=`本机存储不可用，可导出 JSON。`}}),A(q,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(j(K(r)),(e===`A`||e===`B`)&&(Re=e)),C.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{C.textContent=`无法读取记录`}})}A(q,`导出 JSON`,()=>Pe(`aeon-preset.json`));let X=document.createElement(`input`);X.type=`file`,X.accept=`.json`,X.hidden=!0,X.onchange=async()=>{try{X.files?.[0]&&(j(K(await X.files[0].text())),C.textContent=`已载入 JSON`)}catch{C.textContent=`文件不符合 AEON 预设格式`}finally{X.value=``}},q.append(X),A(q,`导入 JSON`,()=>X.click());function Z(e){h=e,b.stop(),h?(g=s.mode,s.mode=0):(s.mode=g,E(`mode`)),a.hidden=h,w.hidden=h||!s.debug}A(q,`静默（Esc 或点按画面返回）`,()=>Z(!0)),e.addEventListener(`click`,()=>{h&&Z(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(h?Z(!1):a.open=!1)}),q.append(C),a.hidden=!1;let Q=0,ze=0;return{s,packed:v,starInfo:ue,dawn:c,get eventsOnly(){return fe.checked},get silent(){return h},get dawnView(){return l?0:u},get dawnVisible(){return s.dawnEnabled&&!l},setRenderInfo(e){ee=e},get time(){return d},advance(t,n,r=!1){let i=p,a=s.frozen?i:t*s.rate;p=0,d+=a,r||b.advance(a,s.frozen?i:n),c.advance(a,s);for(let e of[`longitude`,`latitude`]){let t=S.get(e);document.activeElement!==t&&t.value!==D(e)&&E(e)}s.continuous&&!s.frozen&&d>=m&&(y(),m=d+Math.max(.35,s.duration*.75));for(let e=_.length-1;e>=0;e--)d-_[e].start>=s.duration&&_.splice(e,1);return _.forEach((e,t)=>v.set([e.x,e.y,(d-e.start)/s.duration,Number(e.central)],4*t)),document.activeElement!==P&&document.activeElement!==se&&(se.value=P.value=String(Math.round((_.length?v[(_.length-1)*4+2]:0)*100))),w.hidden=!s.debug||h,Q++,ze+=n,ze>=.5&&(w.textContent=(Q/ze).toFixed(1)+` FPS · `+(1e3*ze/Q).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+_.length+` 波 · `+ee,Q=0,ze=0),_.length}}}var Me=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,Ne=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,Pe=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,q=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function Fe(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var J=Fe(18),Y=1e-7;Math.log((Math.PI/2-J)/Y);function Ie(e,t=18){if(e<=Fe(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function Le(e=18){let t=Fe(e),n=Math.log((Math.PI/2-t)/Y);return Float32Array.from({length:2048},(r,i)=>Ie(t+Y*Math.exp(n*i/2047),e))}function Re(e,t,n=8192){let r=Fe(t),i=Math.log((Math.PI/2-r)/Y)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=Y*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var X=Math.PI/180;function Z(e){return Number.isFinite(e)&&e>0?Math.min(1,Math.log1p(e)/Math.log1p(45)):0}function Q(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*X/2));if(r.lens&&s<=Fe(r.distance))return null;let c=r.lens?Ie(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*X,m=r.longitude*X,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var ze=class{count;base;direction;velocity;photometry;flux;depthWeight;ids;view;moving;shocks=[];nearest=-1;affected=0;constructor(e,t=0){let n=this.view=new DataView(e);if(n.byteLength<12||n.getUint32(0)!==0x47414531||n.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let r=this.count=n.getUint32(4,!0);if(12+r*36!==e.byteLength)throw Error(`星表记录不完整`);let i=r+t;this.base=new Float32Array(i*3),this.velocity=new Float32Array(i*3),this.photometry=new Float32Array(i*2),this.ids=new BigUint64Array(r),this.moving=new Uint8Array(i),this.flux=new Float32Array(i),this.depthWeight=new Float32Array(i);for(let e=0;e<r;e++){let t=12+e*36,r=-n.getFloat32(t+8,!0)*X,i=n.getFloat32(t+12,!0)*X;this.ids[e]=n.getBigUint64(t,!0),this.depthWeight[e]=Z(n.getFloat32(t+24,!0)),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([n.getFloat32(t+28,!0),n.getFloat32(t+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}setTransient(e,t,n,r){let i=this.count+e;this.clearTransient(e),this.base.set(t,3*i),this.direction.set(t,3*i),this.photometry.set([n,r],2*i)}clearTransient(e){let t=this.count+e;this.moving[t]&&this.affected--,this.moving[t]=0,this.flux[t]=0,this.velocity.fill(0,3*t,3*t+3);for(let e of this.shocks)for(let n=e.impacts.length-1;n>=e.next;n--)e.impacts[n].index===t&&e.impacts.splice(n,1)}describe(e){if(e<0)return``;if(e>=this.count)return`模拟恒星 · 新生星点`;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}clearShocks(){this.shocks.length=0}releaseShock(e,t,n=0){let r=2*Math.sin(t.shockRadius*X/2),i=.2625*t.shockStrength;if(!i)return;let a=[],o=this.direction,s=this.base;for(let c=n;c<this.flux.length;c++){if(c>=this.count&&!this.flux[c]&&!this.moving[c]||t.mode===3&&!this.moving[c])continue;let n=3*c,l=o[n]-e[0],u=o[n+1]-e[1],d=o[n+2]-e[2],f=Math.hypot(l,u,d)/r;if(f>=1)continue;let p=l*s[n]+u*s[n+1]+d*s[n+2],m=l-p*s[n],h=u-p*s[n+1],g=d-p*s[n+2],_=Math.hypot(m,h,g);if(_<1e-6)continue;let v=i*(1-f*f)/_;a.push({index:c,delay:.22*f,velocity:[v*m,v*h,v*g]})}a.length&&(a.sort((e,t)=>e.delay-t.delay),this.shocks.length===3&&this.shocks.shift(),this.shocks.push({time:0,next:0,impacts:a}))}advanceShocks(e){let t=this.velocity;for(let n=this.shocks.length-1;n>=0;n--){let r=this.shocks[n];for(r.time+=e;r.next<r.impacts.length&&r.impacts[r.next].delay<=r.time;){let e=r.impacts[r.next++],n=3*e.index,i=t[n]+e.velocity[0],a=t[n+1]+e.velocity[1],o=t[n+2]+e.velocity[2],s=Math.min(1,.5/Math.max(1e-6,Math.hypot(i,a,o)));t[n]=i*s,t[n+1]=a*s,t[n+2]=o*s,this.moving[e.index]||(this.moving[e.index]=1,this.affected++)}r.next===r.impacts.length&&this.shocks.splice(n,1)}}advance(e,t,n,r=0){if((n.source!==0||n.mode!==2&&n.mode!==3)&&this.clearShocks(),e>0&&this.shocks.length&&this.advanceShocks(e),!t&&!this.affected)return this.nearest=-1,!1;let i=2*Math.sin(n.influence*X/2),a=Math.min(.95*i,n.repulsion*X),o=n.maxShift*X,s=n.elasticity,c=n.resistance,l=Math.max(1,Math.ceil(e*120)),u=e/l,d=this.direction,f=this.velocity,p=this.base,m=!1,h=-1,g=i*i,_=0;for(let v=0;v<this.flux.length;v++){if(v>=this.count&&!this.flux[v]&&!this.moving[v])continue;let y=3*v,b=t?t[0]-d[y]:0,x=t?t[1]-d[y+1]:0,S=t?t[2]-d[y+2]:0,C=b*b+x*x+S*S,w=!!t&&v>=r&&C<i*i;if(w&&C<g&&(g=C,h=v),!w&&!this.moving[v])continue;if(e===0){_+=this.moving[v];continue}let ee=Math.sqrt(C),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*v])*.55,E=w?n.attraction*.08*T*(1-ee/i)**2*(ee-a)/Math.max(ee,.001):0,D=b*p[y]+x*p[y+1]+S*p[y+2],O=d[y]-p[y],te=d[y+1]-p[y+1],k=d[y+2]-p[y+2];for(let e=0;e<l;e++)f[y]+=u*((b-D*p[y])*E-s*O-c*f[y]),f[y+1]+=u*((x-D*p[y+1])*E-s*te-c*f[y+1]),f[y+2]+=u*((S-D*p[y+2])*E-s*k-c*f[y+2]),O+=u*f[y],te+=u*f[y+1],k+=u*f[y+2];let A=Math.hypot(O,te,k),j=Math.min(1,o/Math.max(A,1e-10)),M=p[y]+j*O,ne=p[y+1]+j*te,re=p[y+2]+j*k,N=Math.hypot(M,ne,re);if(!w&&A<1e-5&&Math.hypot(f[y],f[y+1],f[y+2])<1e-4){for(let e=y;e<y+3;e++)d[e]=p[e],f[e]=0;this.moving[v]=0}else d[y]=M/N,d[y+1]=ne/N,d[y+2]=re/N,this.moving[v]=1,_++;m=!0}return this.affected=_,this.nearest=h,m}},$=Math.PI/180,Be=5,Ve=[1,-1,1,-1];function He(e,t,n,r,i,a,o=0,s){let c=n.longitude*$,l=n.latitude*$,u=Math.sin(c),d=Math.cos(c),f=Math.sin(l),p=Math.cos(l),m=Math.tan(n.fov*$/2),h=(r+60)/i,g=1+60/i,_=m*Math.hypot(h,g),v=a.data.length/2-1,y=v/(a.maximum-a.minimum),b=0;function x(t,n,r,i,a){Math.abs(t)>h||Math.abs(n)>g||a<5e-4||(e[b++]=t,e[b++]=n,e[b++]=r,e[b++]=i,e[b++]=Math.min(a,32))}let{direction:S,photometry:C,flux:w,depthWeight:ee}=t;for(let e=3*o,t=2*o;e<S.length;e+=3,t+=2){let r=C[t],i=C[t+1],o=w[t/2];if(o<=0||r>n.starLimit)continue;let c=s?ee[t/2]:0,l=d*S[e]-u*S[e+2]-(s?.[0]??0)*c,h=d*S[e+2]+u*S[e],g=p*S[e+1]-f*h-(s?.[1]??0)*c,b=p*h+f*S[e+1];if(!n.lens){b>0&&x(l/(b*m),g/(b*m),r,i,o);continue}let T=Math.sqrt(l*l+g*g),E=Math.atan2(T,b),D=Math.max(T,1e-8);for(let e=0;e<Ve.length;e++){let t=Ve[e],n=((e<2?Math.PI:3*Math.PI)-t*E-a.minimum)*y;if(n<0||n>v)continue;let s=Math.min(Math.floor(n),v-1),c=n-s,u=2*s,d=a.data[u]+(a.data[u+2]-a.data[u])*c;if(d>_)continue;let f=a.data[u+1]+(a.data[u+3]-a.data[u+1])*c,p=t*d/(D*m);x(l*p,g*p,r,i,o*Math.min(24,f/D))}}return b/Be}var Ue=Be*Float32Array.BYTES_PER_ELEMENT,We=Ve.length;function Ge(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var Ke=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function qe(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var Je=`#version 300 es
precision highp float;
layout(location = 0) in vec2 imageCenter;
layout(location = 1) in vec3 photometry; // magnitude, BP-RP, weighted linear flux
uniform vec3 lookup;
uniform float focal, renderScale, haloThreshold;
uniform vec3 coreStyle; // FWHM multiplier, halo radius, halo fraction
uniform vec2 peripheral;
uniform float revealMagnitude;
flat out vec2 pointCenter;
flat out vec3 flux;
flat out vec4 psf;
flat out float spreadFraction;
/* SPACE_EFFECTS */
/* STELLAR_STYLE */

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
  float core = stellarCore(photometry.x,coreStyle.x);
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
  vec3 tint = stellarTint(photometry.y);
  float reveal=smoothstep(-.38,.18,revealMagnitude-photometry.x);
  flux = tint * photometry.z * reveal;
}
`,Ye=`#version 300 es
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
`;function Xe(e,t){let n=Ge(e,Je.replace(`/* SPACE_EFFECTS */`,P).replace(`/* STELLAR_STYLE */`,o),Ye),r=qe(e,n,[...Ke,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`,`revealMagnitude`]),i,a=e.createVertexArray();e.bindVertexArray(a);let s=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,s);let c=new Float32Array(t.flux.length*We*(Ue/4));e.bufferData(e.ARRAY_BUFFER,c.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,Ue,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,Ue,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let l={direction:new Float32Array(3),photometry:new Float32Array([0,0]),flux:new Float32Array([1]),depthWeight:new Float32Array(1)},u=new Float32Array(We*Ue/4),d=e.createFramebuffer(),f=e.createTexture(),p=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],m=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,f),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let h=0,g=0;return{get bytes(){return h*g*p[m].bytes},get format(){return p[m].label},setOpticalTable(e,t){i=Re(e,t)},flashPosition(e,t,n,r){l.direction.set(e);let a=He(u,l,r,t,n,i),o=0,s=-1;for(let e=0;e<a;e++){let t=e*Ue/4;u[t+4]>o&&(o=u[t+4],s=t)}return s>=0?[u[s],u[s+1]]:null},entranceAnchor(e,n,r,a){let o=He(c,t,r,e,n,i),s=Math.max(.48,a+.21),l=-.76*s,u=.65*s,d=-1,f=1/0;for(let t=0;t<o;t++){let r=t*Ue/4,[i,o,s]=[c[r],c[r+1],c[r+2]];if(i>-.055||i<-.88*e/n||o<.035||o>.87||Math.hypot(i,o)<a+.075)continue;let p=Math.hypot(i-l,o-u)+.045*Math.max(0,s-1.5);p<f&&(d=r,f=p)}return d>=0?[c[d],c[d+1],c[d+2]]:[l,u,2]},draw(o,l,u,_,v=!1,y,b=u.starLimit+1){if(e.bindFramebuffer(e.FRAMEBUFFER,d),o!==h||l!==g){for(h=o,g=l,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,f);m<p.length;m++){let t=p[m];if(e.texImage2D(e.TEXTURE_2D,0,t.internal,o,l,0,t.channels,t.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,f,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(m===p.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,o,l),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(n),_(r),e.uniform1f(r.renderScale,u.scale),e.uniform1f(r.haloThreshold,u.bloomThreshold),e.uniform1f(r.revealMagnitude,b),e.uniform3f(r.coreStyle,u.starCore,u.haloRadius,u.haloStrength/100),e.uniform2f(r.peripheral,u.starSize/100,u.bloom/100),e.bindVertexArray(a);let x=He(c,t,u,o,l,i,v?t.count:0,y);e.bindBuffer(e.ARRAY_BUFFER,s),x>0&&e.bufferSubData(e.ARRAY_BUFFER,0,c,0,Ue/4*x),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,x),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var Ze=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,Qe=12,$e=13;async function et(n){let r=n.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!r)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let c=r,u=new Image;u.src=Me;let d=new Image;d.src=Ne;let f=new Image;f.src=Pe;let[p]=await Promise.all([fetch(q).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),u.decode(),d.decode(),f.decode()]),h=new ze(p,$e),S=Xe(c,h),D=[_e(f),_e(d)],O=Ge(c,Ze,e.replace(`/* SPACE_EFFECTS */`,P).replace(`/* DAWN_RIM */`,oe).replace(`/* DAWN_FILAMENTS */`,se).replace(`/* LENSED_DAWN */`,ae).replace(`/* STELLAR_STYLE */`,o).replace(`/* METEOR */`,E).replace(`/* SKY_EVENTS */`,T).replace(`/* ENTRANCE */`,a));c.useProgram(O);let te=c.createTexture();c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,te),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_MIN_FILTER,c.NEAREST),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_MAG_FILTER,c.NEAREST),c.uniform1i(c.getUniformLocation(O,`angles`),0),c.uniform1i(c.getUniformLocation(O,`starField`),3);let k=c.getExtension(`EXT_texture_filter_anisotropic`),ce=k?Math.min(8,c.getParameter(k.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,le=c.getParameter(c.MAX_TEXTURE_SIZE),ue=c.getParameter(c.MAX_VIEWPORT_DIMS);c.pixelStorei(c.UNPACK_COLORSPACE_CONVERSION_WEBGL,c.NONE);for(let[e,t,n]of[[1,u,`sky`],[2,d,`galaxyMap`],[4,f,`observedMap`]])c.activeTexture(c.TEXTURE0+e),c.bindTexture(c.TEXTURE_2D,c.createTexture()),c.texImage2D(c.TEXTURE_2D,0,c.SRGB8_ALPHA8,c.RGBA,c.UNSIGNED_BYTE,t),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_WRAP_T,c.CLAMP_TO_EDGE),c.texParameteri(c.TEXTURE_2D,c.TEXTURE_MIN_FILTER,c.LINEAR_MIPMAP_LINEAR),c.generateMipmap(c.TEXTURE_2D),k&&c.texParameterf(c.TEXTURE_2D,k.TEXTURE_MAX_ANISOTROPY_EXT,ce),c.uniform1i(c.getUniformLocation(O,n),e);let F=qe(c,O,[...Ke,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layers`,`diagnostic`,`useCatalog`,`entranceLight`,`eventStarOnly`,`novaProfile`,`entranceCamera`,`entranceCloud`,`entranceBeacon`,`entranceOptics`,`entranceDepths[0]`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`,`tracks[0]`,`lensedDawnShape`,`lensedDawnStyle`,`lensedDawnEdge`,`lensedDawnDetail`,`dawnView`,`meteorData[0]`,`meteorCount`,`meteorPixel`,`skyEvents[0]`,`eventPixel`,`eventDemo`,`novaFlare`,`skyStyle[0]`,`skyMemory[0]`,`skyMemoryCount`]),I=new Float32Array(224);c.uniform1f(F.textureAnisotropy,ce),c.uniform1fv(F[`entranceDepths[0]`],new Float32Array(t));let[de,pe]=crypto.getRandomValues(new Uint32Array(2)),me=M(de),L=M(pe),ge=m(l.meteor,M(de^332366683)),R={dust:m(l.dust,M(de^0x4c312bea)),birth:m(l.birth,M(de^0xbb54eca9)),supernova:m(l.supernova,M(de^0x45f50df7))},z=new Float32Array(192),B=new Float32Array(s.length*4),ve=new Float32Array(s.length*4),V=new Float32Array(96),ye=C(null);try{ye=C(localStorage.getItem(x))}catch{}let H=ye.archive,Se=new Map,we=h.photometry.subarray(0,2*h.count),Te=[],U=new Map(ye.active.map(e=>[e.kind,e])),W=ye.time,Oe=ye.time,G=0,K=null,ke=null;function Ae(){Oe=W;try{return localStorage.setItem(x,w(W,U.values(),H)),!0}catch{return!1}}window.addEventListener(`pagehide`,()=>{(H.length||U.size)&&Ae()});let J=matchMedia(`(prefers-reduced-motion: reduce)`).matches||new URLSearchParams(location.search).get(`intro`)===`off`?24:0,Ie=``,Re=[-.37,.32,2],X={replay(){J=0,Ie=``,K=null},skip(){J=24}};n.addEventListener(`pointerdown`,X.skip);let Z=je(n,{release(e,t){let n=Q(e,t,innerWidth/innerHeight,$);n&&h.releaseShock(n,$,Z.eventsOnly?h.count:0)},clear(){h.clearShocks()}},We,Je,X),$=Z.s;function Be(){return $.dawnRender===2&&$.lens&&Z.dawnVisible&&Z.dawnView}function Ve(){return $.layerMeteor&&!$.diagnostic&&!Be()}function He(e,t=!1){if(Te.length===12){if(!t)return;Te.shift()}Te.push({...e,start:t?G:W,demo:t,photometry:N(we,$.starLimit,L())})}function Ue(e,t,n,r,i,a,o,s=!1){if($.frozen&&!s||!Ve())return;let c={...$,lens:0},l=j(Q(e,t,i,c),Q(n,r,i,c),a,o);l&&He(l,s)}function We(e,t){X.skip();let r=n.clientWidth/Math.max(1,n.clientHeight);if(e===`meteor`){K=null;let e=ne(L,r);Ue(e.x,e.y,e.endX,e.endY,r,e.bow,e.speed,!0);return}let i=t===void 0?.15+.17*L():.23,a=t===void 0?e===`dust`?.22+.15*L():e===`supernova`?.33+.1*L():.47+.08*L():.39;K=_(e,Q(i,a,r,e===`dust`?{...$,lens:0}:$)??Q(i,a,r,{...$,lens:0}),G,!0,t===void 0?Math.floor(L()*4294967296):844951893,t??(e===`supernova`?3:1)),(e===`birth`||e===`supernova`)&&(ke=t===0?null:K)}function Je(){let e=ke;return e?(H.some(t=>t.kind===e.kind&&t.seed===e.seed&&t.novaProfile===e.novaProfile)||ee(H,_(e.kind,e.origin,W,!1,e.seed,e.novaProfile)),Ae()?`已记住这颗天体的位置`:`已保留在当前会话，浏览器存档不可用`):`先播放恒星初生、超新星抛射或气体撞击`}function Ye(e){let t=e.seed/4294967296,n=M(e.seed);return[t,.78+.46*n(),e.kind===`dust`?(n()-.5)*.92:n()*Math.PI*2,.84+.32*n()]}function et(e){if(U.has(e))return;let t=n.clientWidth/Math.max(1,n.clientHeight),r=e===`dust`?Q(.15+L()*.7,.25+L()*.5,t,{...$,lens:0}):g(L),i=Math.floor(L()*4294967296),a=e===`supernova`?i%5==0?2:3:1,o=_(e,r,W,!1,i,a);U.set(e,o);let s=y(o,me(),me());s&&U.set(`echo`,s),e!==`dust`&&Ae()}ie(n,()=>!(!$.meteorDrag||$.mode===1||$.frozen||Z.silent||!Ve()),({first:e,last:t,bow:n,speed:r},i)=>{Ue((e.x-i.left)/i.width,(e.y-i.top)/i.height,(t.x-i.left)/i.width,(t.y-i.top)/i.height,i.width/i.height,-n,A(r))});let tt=0,nt=0,rt=0,it=null;n.addEventListener(`pointermove`,e=>{it=[e.clientX/n.clientWidth,e.clientY/n.clientHeight]}),n.addEventListener(`pointerleave`,()=>{it=null}),window.addEventListener(`blur`,()=>{it=null});let at=-1/0,ot=0,st=0,ct=0,lt=``,ut=0,dt=(e,t)=>e.kind===t.kind&&e.seed===t.seed&&e.novaProfile===t.novaProfile,ft=e=>[e.seed,...e.origin].join(`/`),pt=e=>K?.kind===e?K:Z.eventsOnly||!$.skyEventsAuto?void 0:U.get(e),mt=e=>v(e,e.sample?G:W);function ht(e,t){let n=new Map(t.filter(e=>e.kind===`birth`).map(e=>[ft(e),{event:e,phase:1}]));e&&n.set(ft(e),{event:e,phase:mt(e)});for(let[e,t]of Se)n.has(e)||(h.clearTransient(t),Se.delete(e),ut++);let r=new Set(Se.values());for(let[e,{event:t,phase:i}]of n){let n=t.seed/4294967296,a=4.1+1.45*n,o=Se.get(e);if(o===void 0){for(o=0;r.has(o);)o++;r.add(o),Se.set(e,o),h.setTransient(o,t.origin,a,.47+1.15*n)}let s=h.count+o,c=Math.fround(b(i,.32*10**(-.4*(a-6.6))));h.flux[s]!==c&&(h.flux[s]=c,ut++)}}function gt(e){if(!H.length||Z.eventsOnly||$.diagnostic||Be())return[];let t=Q(.5,.5,e,{...$,lens:0}),n=e=>e.origin[0]*t[0]+e.origin[1]*t[1]+e.origin[2]*t[2];return(H.length>Qe?H.slice().sort((e,t)=>n(t)-n(e)):H).filter(e=>!K||!dt(e,K)).slice(0,Qe)}function _t(e){if(c.isContextLost())return;requestAnimationFrame(_t);let t=1e3/Number(Ce.fps[1][$.fps]);if(e+.1<ct)return;let r=st?(e-st)/1e3:0;st=e,ct=ct>0&&e-ct<t?ct+t:e+t;let a=!document.hidden&&r<2?r:0,o=J<24;J=Math.min(24,J+a);let l=J<24?i(J):null,u=Z.advance(Math.min(r,.1),r,o),d=$.frozen||o?0:a;G+=a,W+=d;for(let e=Te.length-1;e>=0;e--){let t=Te[e];(t.demo?G:W)-t.start>=1.22*t.duration&&Te.splice(e,1)}K&&G>=K.start+K.duration&&(K=null);for(let[e,t]of U)W>=t.start+t.duration&&(ee(H,t),U.delete(e),e!==`dust`&&Ae());W-Oe>=15&&(H.length||U.size)&&Ae(),$.meteorAuto&&Ve()&&!Z.eventsOnly&&ge(d,()=>He(re(L))),$.skyEventsAuto&&!Z.eventsOnly&&!$.diagnostic&&!Be()&&(R.dust(d,()=>et(`dust`)),R.birth(d,()=>et(`birth`)),R.supernova(d,()=>et(`supernova`)));let f=n.clientWidth/Math.max(1,n.clientHeight),p=l?[]:gt(f),m=l?void 0:pt(`birth`);(m||p.length||Se.size)&&ht(m,p);let g=!l&&$.source===0&&$.mode===3&&it?Q(it[0],it[1],innerWidth/innerHeight,$):null;if(h.advance(Z.time-ot,g,$,Z.eventsOnly?h.count:0)&&ut++,ot=Z.time,e-at>200){let t=$.source===0?h.count.toLocaleString()+` 个 Gaia DR3 源 · `+h.affected+` 个活动源`:`旧版合成贴图仅用于对照`;Z.starInfo.textContent=h.describe(h.nearest)||t,at=e}let _=Math.min($.scale*devicePixelRatio,le/innerWidth,le/innerHeight,ue[0]/innerWidth,ue[1]/innerHeight),v=Math.max(1,Math.round(innerWidth*_)),y=Math.max(1,Math.round(innerHeight*_));if((n.width!==v||n.height!==y)&&(n.width=v,n.height=y),tt!==$.distance){let e=Le($.distance);nt=Fe($.distance),rt=Math.log((Math.PI/2-nt)/Y),c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,te),c.texImage2D(c.TEXTURE_2D,0,c.R32F,e.length,1,0,c.RED,c.FLOAT,e),S.setOpticalTable(e,$.distance),tt=$.distance}let b=$;if(l&&l.beacon>0){let e=[v,y,$.longitude,$.latitude,$.fov,$.distance,$.lens,$.source,$.starLimit].join(`/`);if(e!==Ie){let t=$.lens?Math.tan(nt)/Math.tan($.fov*Math.PI/360):0;Re=$.source===0?S.entranceAnchor(v,y,$,t):[-.42,.34,2],Ie=e}}let x=l?-2.1+($.starLimit+3.1)*l.magnitude:$.starLimit+1,C=b.longitude*Math.PI/180,w=b.latitude*Math.PI/180,T=Z.time*$.driftSpeed*.16,E=$.drift*$.driftStrength*14e-5;function k(e){c.uniform2f(e.resolution,v,y),c.uniform3f(e.lookup,nt,Y,rt),c.uniform4f(e.orbit,Math.sin(C),Math.cos(C),Math.sin(w),Math.cos(w)),c.uniform1f(e.focal,Math.tan(b.fov*Math.PI/360)),c.uniform1i(e.lensOn,b.lens),c.uniform1f(e.tension,$.tension/100),c.uniform1f(e.driftTime,T),c.uniform4f(e.drift,E,$.width*.02,$.turbulence/100,$.coherence/100),c.uniform4fv(e[`waves[0]`],Z.packed),c.uniform1i(e.waveCount,u),c.uniform1i(e.waveMode,$.motion),c.uniform4f(e.waveShape,$.radius*.02,$.amplitude*4e-4,$.speed,2*$.wavelength/innerHeight),c.uniform3f(e.waveTrain,$.count,$.damping*.02,$.asymmetry/100)}let A=Z.eventsOnly&&!l?Ee.meteor:De($),j=!l&&$.dawnRender===2&&$.lens&&Z.dawnVisible?Z.dawnView:0,M=Z.dawnVisible&&b.lens&&(l?l.dawn>0:$.diagnostic===0)&&$.dawnIntensity>0&&((A&Ee.dawn)!==0||j!==0),ne=M&&$.dawnRender===2&&(A&(Ee.stars|Ee.dust))===0,N=Z.eventsOnly&&K?.kind===`birth`&&$.source===0;if($.source===0&&((A&Ee.stars)!==0||ne||N)&&(l?l.stars>0||M:$.diagnostic===0)&&$.stars>0){let e=[v,y,$.scale,C,w,b.fov,$.distance,b.lens,ut,N,x,$.starCore,$.starLimit,$.haloRadius,$.haloStrength,$.starSize,$.bloom,$.bloomThreshold,$.tension,E,$.width,$.turbulence,$.coherence,E?T:0,u,...u?[...Z.packed,$.motion,$.radius,$.amplitude,$.speed,$.wavelength,$.count,$.damping,$.asymmetry,innerHeight]:[]].join(`/`);e!==lt&&(S.draw(v,y,b,k,N,void 0,x),lt=e)}if($.debug&&Z.setRenderInfo((S.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+S.format),c.viewport(0,0,v,y),c.useProgram(O),k(F),c.uniform1i(F.useCatalog,Number($.source===0)),c.uniform3f(F.entranceLight,l?.dust??1,l?.stars??1,l?.dawn??1),l){let{cameraSlide:e,travel:t,field:n,pan:r,cloudScale:i,cloud:a,beacon:o,beaconHeight:s,beaconHandoff:u,flare:d,streak:f,shadow:p,bending:m}=l;c.uniform4f(F.entranceCamera,e[0],e[1],t,n),c.uniform4f(F.entranceCloud,r[0],r[1],i,a),c.uniform4f(F.entranceBeacon,Re[0]*u,s+(Re[1]-s)*u,o,d),c.uniform3f(F.entranceOptics,p,m,f)}else c.uniform4f(F.entranceCamera,0,0,0,0),c.uniform4f(F.entranceCloud,0,0,1,0),c.uniform4f(F.entranceBeacon,0,0,0,0),c.uniform3f(F.entranceOptics,1,1,0);if(c.uniform1i(F.eventStarOnly,Number(N)),c.uniform4f(F.gravityTarget,g?.[0]??0,g?.[1]??0,g?.[2]??0,g?$.influence*Math.PI/180:0),c.uniform1f(F.dustPull,$.dustResponse*$.attraction*3e-5),c.uniform1f(F.cssHeight,innerHeight),c.uniform2f(F.rim,$.rim/100,$.thickness),c.uniform4f(F.grade,2**$.exposure,$.contrast,$.warmth*.0018,$.galaxy),c.uniform3f(F.galaxyStyle,2**$.galaxyExposure,$.galaxyContrast,$.galaxyBand/100),c.uniform3f(F.starStyle,$.stars,$.starSize/100,$.bloom/100),c.uniform1i(F.layers,A),c.uniform1i(F.diagnostic,l?0:$.diagnostic),c.uniform3f(F.filamentLight,0,0,0),c.uniform4f(F.dawnLight,0,0,0,0),c.uniform1i(F.dawnView,$.diagnostic||l?0:j),c.uniform4f(F.lensedDawnStyle,0,0,0,0),M){let e=Z.dawn.sample(b),t=D[e.source];if($.dawnRender===2){let n=xe($,t,e.longitude,e.seconds);c.uniform4f(F.lensedDawnShape,...n.axis,n.arc,n.tangent),c.uniform4f(F.lensedDawnStyle,n.gain,n.coreGain,n.scatterGain,n.asymmetry),c.uniform4f(F.lensedDawnEdge,n.coreWidth,n.radial,n.softness,n.tint),c.uniform3f(F.lensedDawnDetail,n.background,n.detail,n.phase)}else if($.dawnRender===1){let n=be($,t,e.longitude,e.seconds),r=fe(e.longitude,$.dawnMode===0?0:$.dawnObserver/100),i=n.arc/.58*(.66+.5*n.horizontal),a=Math.max(.012,r.left*i*(1-.5*n.aspect)),o=Math.max(.012,r.right*i*(1+.5*n.aspect));c.uniform4f(F.filamentShape,...n.axis,a,o);let s=1.7+e.seconds;c.uniform3f(F.filamentLight,n.energy*r.fire,r.opening,n.warmth),c.uniform1f(F.filamentTime,s),he(I,$.dawnFilamentDensity,r.opening,s),c.uniform4fv(F[`tracks[0]`],I)}else{let n=be($,t,e.longitude,e.seconds);c.uniform4f(F.dawnShape,...n.axis,n.arc,n.horizontal),c.uniform4f(F.dawnLight,n.energy,n.halo,n.softness,n.aspect),c.uniform4f(F.dawnEdge,n.core,n.radial,n.tint[0],n.tint[1]),c.uniform1f(F.dawnBlue,n.tint[2])}}let ie=0;if(!l&&Ve()&&(!Z.eventsOnly||!K))for(let e of Te){if(Z.eventsOnly&&!e.demo)continue;let{magnitude:t,colorIndex:n,flux:r}=e.photometry;z.set([...e.origin,0,...e.tangent,0,((e.demo?G:W)-e.start)/e.duration,e.run,e.bow,0,t,n,r,$.starCore],ie++*16)}c.uniform1i(F.meteorCount,ie);let P=2*Math.tan($.fov*Math.PI/360)/innerHeight;ie&&(c.uniform4fv(F[`meteorData[0]`],z,0,ie*16),c.uniform1f(F.meteorPixel,P)),s.forEach((e,t)=>{let n=l?void 0:pt(e);if(n){if(B.set([...n.origin,mt(n)],t*4),e===`birth`&&$.source===0){let e=3*(h.count+Se.get(ft(n)));B.set(h.direction.subarray(e,e+3),t*4)}ve.set(Ye(n),t*4)}else B[t*4+3]=-1}),c.uniform4fv(F[`skyEvents[0]`],B),c.uniform4fv(F[`skyStyle[0]`],ve);let ae=l?void 0:pt(`supernova`);c.uniform1i(F.novaProfile,ae?.novaProfile??1);let oe=B[11];if(ae?.novaProfile===3&&oe>.041&&oe<.071){let e=Math.min(1,(oe-.041)/.012),t=Math.max(0,1-(oe-.053)/.018),n=S.flashPosition(ae.origin,v,y,b);c.uniform3f(F.novaFlare,n?.[0]??0,n?.[1]??0,n?.47*e*e*t*t:0)}else c.uniform3f(F.novaFlare,0,0,0);let se=0;for(let e of p)(e.kind!==`birth`||$.source!==0)&&V.set([...e.origin,e.kind===`birth`?1:2+e.novaProfile,...Ye(e)],se++*8);c.uniform1i(F.skyMemoryCount,se),se&&c.uniform4fv(F[`skyMemory[0]`],V,0,se*8),c.uniform1f(F.eventPixel,P),c.uniform1i(F.eventDemo,K?s.indexOf(K.kind)+1:0),c.drawArrays(c.TRIANGLES,0,3)}requestAnimationFrame(_t)}var tt=document.querySelector(`#universe`),nt=document.querySelector(`#startup-status`);async function rt(){try{await et(tt),nt.hidden=!0}catch(e){console.error(e),nt.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,nt.hidden=!1}}tt.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),nt.hidden=!1,nt.textContent=`正在等待图形设备恢复…`}),tt.addEventListener(`webglcontextrestored`,()=>location.reload()),rt();