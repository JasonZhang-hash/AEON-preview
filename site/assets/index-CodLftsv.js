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
  float introGap=length(screen)-shadowRadius*entranceLens.w;
  float mask = lensOn ? mix(1.0,smoothstep(-0.5*edge,0.5*edge,introGap),entranceOptics.x) : 1.0;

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
    if (entranceLens.z>0.0 || entranceCamera.z>0.0) {
      vec3 worldRay=entranceRay(screen,entranceLens.x,entranceView.xy);
      if (entranceLens.z>0.0) {
        vec3 cloudRay=worldRay;
        if (lensOn && entranceOptics.y>0.0 && gap>=0.0) {
          cloudRay=mix(normalize(worldRay),lensedRay(sampleScreen),entranceOptics.y);
        }
        light+=distantEntranceCloud(cloudRay);
      }
      if (entranceCamera.z>0.0) light+=crossingEntranceStars(screen,worldRay);
    }
    if (entranceBeacon.x>0.0 || entranceBeacon.y>0.0 || entranceBeacon.w>0.0 || entrancePrism.y>0.0) light+=entranceStarlight(screen);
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
`,t=[3.2,6.14,9.08,12.02,14.96,17.9],n=1/32,r=1440,i=1.18,a=27.4,o=.15,s=.65,c=3.2,l=10.1,u=10.2,d=1.12,f=Math.tan(62*Math.PI/360),p=e=>Math.max(0,Math.min(1,e)),m=(e,t,n)=>{let r=p((n-e)/(t-e));return r*r*(3-2*r)};function h(e,t,n){let r=p((n-e)/(t-e));return(t-e)*r*r*r*(1-.5*r)+Math.max(0,n-t)}var g=h(o,s,l)-h(c,l,l);function _(e){let t=1-2*Math.atan(e*d)/Math.PI;return c+6.8999999999999995*(.5-Math.sin(Math.asin(1-2*t)/3))}function v(e,t=f){let n=m(u,15.6,e),r=Math.min(e,l),a=(h(o,s,r)-h(c,l,r))/g,d=m(c,l,e),p=_(t),v=e-p,y=m(-.8,-.16,v),b=m(14.45,17.12,e);return{depth:i*a+17.28*n,pitch:(d-1)*Math.PI/2,focalScale:1+.1200000000000001*(1-n)-.092*Math.sin(Math.PI*n),field:(1-.25*m(p-1.7,p-.23,e))*(1-.4*m(p+.56,10.899999999999999,e))*(1-m(14.75,15.6,e)),cloud:m(4.2,10.4,e)*(1-m(20.05,23.85,e)),shadow:m(16.72,17.62,e),shadowScale:m(16.72,18.23,e),bending:m(17.91,20.25,e),flare:y*(1-m(u,14.9,e)),reflections:m(-1.92,-1.1,v)*(1-m(10.28,14.6,e)),coolGlare:m(-.225,-.145,v)*(1-m(.013,.095,v)),sinceEntry:v,streak:m(.015,.115,v)*(1-m(10.42,13.4,e)),beacon:y*(1-m(16.52,17.18,e)),collapse:b,envelope:m(13.95,15.45,e)*(1-m(16.45,17.38,e)),dust:m(20.7,23.85,e),stars:m(20.35,23.85,e),magnitude:m(20.4,23.7,e),dawn:m(19.01,23.9,e)}}function y(e,t){let n=t*e.focalScale,r=e.pitch;return{aperture:n,depth:e.depth,sinPitch:Math.sin(r),cosPitch:Math.cos(r)}}function b(e,t){return a/(a-e.depth)*(t/e.aperture)}function x(e,t){let n=e?0:24,i=e?`playing`:`idle`;function a(e){Number.isFinite(e)&&(n=Math.min(r,Math.max(0,Math.round(e)))/60,i=`paused`,t())}return{get time(){return n},get frame(){return Math.round(n*60)},get state(){return i},get active(){return i!==`idle`},seek:a,step(e){a(Math.round(n*60)+e)},toggle(){i===`playing`?i=`paused`:((i===`idle`||n===24)&&(n=0),i=`playing`,t())},skip(){n=24,i=`idle`},advance(e){i===`playing`&&(n=Math.min(24,n+e),n===24&&(i=`idle`))}}}var S=`uniform vec3 entranceCamera; // travel, previous travel, foreground gain
uniform vec4 entranceView; // pitch sine and cosine at the current and previous exposure
uniform vec4 entranceLens; // field slope, previous slope, cloud gain, shadow growth
uniform vec4 entranceBeacon; // core gain, wide scatter, collapse progress, fading photosphere
uniform vec4 entrancePrism; // magnification, reflections, cool exposure, seconds from image entry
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

vec3 entranceRay(vec2 p, float slope, vec2 pitch) {
  vec2 vertical=vec2(p.y*slope,1.0);
  return vec3(p.x*slope,pitch.y*vertical.x+pitch.x,pitch.y-pitch.x*vertical.x);
}

vec3 distantEntranceCloud(vec3 ray) {
  const float nebulaDepth=82.0;
  vec2 slope=clamp(ray.xy/max(.28,abs(ray.z)),vec2(-2.8),vec2(2.8));
  vec2 p=slope*((nebulaDepth-entranceCamera.x)/(nebulaDepth*focal));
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
  vec3 cloud=tint*structure*.081;
  cloud+=vec3(.37,.30,.49)*pow(max(lit,0.0),2.4)*belt*.014;
  // A fixed pocket of gas is revealed through the falling veiling glare.
  vec2 gas=(slope/focal+vec2(-.028,.012))*(1.0-entranceCamera.x/nebulaDepth);
  vec2 pocket=gas*vec2(5.1,6.4);
  float ragged=introCloudNoise(pocket*2.9+vec2(8.3,-5.1));
  float cloudlet=exp2(-3.8*dot(pocket,pocket))*smoothstep(.26,.75,ragged);
  float beyond=smoothstep(0.0,11.0,entranceCamera.x);
  cloud+=mix(vec3(.56,.36,.34),vec3(.36,.31,.58),smoothstep(-.14,.28,pocket.x))*cloudlet*(.038+.060*beyond);
  return cloud*entranceLens.z;
}

vec3 crossingEntranceStars(vec2 screen,vec3 ray) {
  vec3 sum=vec3(0);
  vec3 previousRay=entranceRay(screen,entranceLens.y,entranceView.zw);
  // Oblique world planes stay visible at both ends of the 90-degree tilt.
  // Project onto their fixed tangent coordinates, including the camera's rise.
  const float diagonal=.70710678;
  float incidence=ray.z-ray.y;
  if (incidence<=.18) return sum;
  float previousIncidence=max(.18,previousRay.z-previousRay.y);
  vec2 slope=vec2(ray.x,diagonal*(ray.y+ray.z))/incidence;
  vec2 previousSlope=vec2(previousRay.x,diagonal*(previousRay.y+previousRay.z))/previousIncidence;
  float pixels=.5*resolution.y;
  float edgeFade=smoothstep(.23,.77,incidence);
  for (int i=0;i<6;i++) {
    float band=float(i), plane=entranceDepths[i];
    float depth=plane-entranceCamera.x;
    if (depth<.23) continue;
    float cells=3.20+.23*band;
    vec2 world=slope*depth+vec2(0.0,entranceCamera.x*diagonal);
    vec2 previousWorld=previousSlope*(plane-entranceCamera.y)+vec2(0.0,entranceCamera.y*diagonal);
    vec2 uv=world*cells+vec2(16.24,6.71)*band;
    vec2 cell=floor(uv);
    vec2 random=introHash(cell);
    float population=mix(.267,.032,band/5.0);
    if (introHash(cell+vec2(14.24,-8.17)).x>population) continue;

    vec2 delta=fract(uv)-mix(vec2(.25),vec2(.75),random);
    // Integrate a short shutter interval with the actual previous camera pose.
    vec2 motion=(world-previousWorld)*cells;
    float span=length(motion);
    motion*=min(1.0,.22/max(.001,span));
    float section=clamp(dot(delta,motion)/max(.000001,dot(motion,motion)),0.0,1.0);
    vec2 toExposure=delta-motion*section;
    float bright=.12+.86*pow(random.x,7.0);
    float nearFade=smoothstep(.25,.88,depth);
    float footprint=(.53+1.28*pow(random.x,6.0)+.47/(.35+depth))/pixels;
    float radius=footprint*cells*depth*entranceLens.x/max(.27,incidence);
    float star=exp2(-2.55*dot(toExposure,toExposure)/max(radius*radius,1e-8));
    vec3 tint=mix(vec3(.58,.73,1.0),vec3(1.0,.76,.54),random.y);
    sum+=tint*star*bright*nearFade/(1.0+2.1*min(.22,span));
  }
  return sum*entranceCamera.z*edgeFade;
}

float entranceMoffat(float r2,float radius,float power) {
  return pow(1.0+r2/(radius*radius),-power);
}

// Sparse optical ghosts along the axis, with separate motion and exposure.
vec3 entrancePrismLight(vec2 screen,vec2 source,float approach) {
  float gain=entrancePrism.y;
  if (gain<=0.0) return vec3(0.0);

  float sinceEntry=entrancePrism.w;
  float offAxis=clamp(source.y,0.0,1.65);
  float warm=smoothstep(.023,.138,sinceEntry);

  // The top of a diffuse reflection rises out of the bottom of the frame.
  // It is a broad, filled cap with a softer falloff on its lower side.
  float pre=1.0-smoothstep(-1.04,-.41,sinceEntry);
  float x=screen.x;
  float y=screen.y;
  float capY=-.42+.115*smoothstep(-1.89,-1.28,sinceEntry)
                  -.20*smoothstep(-1.16,-.36,sinceEntry)-.31*x*x;
  float fromCap=y-capY;
  float cap=fromCap/mix(.39,.085,smoothstep(-.06,.07,fromCap));
  float capLight=exp2(-cap*cap-1.88*x*x);
  vec3 light=vec3(.49,.48,.45)*capLight*.055*pre;

  // A soft patch near the upper edge is an independent reflection.
  vec2 teal=vec2(x/.28,(y-.49+.16*smoothstep(-1.62,-.70,sinceEntry))/.13);
  light+=vec3(.13,.38,.36)*exp2(-dot(teal,teal))*.027*pre;

  // The oblique reflection stretches vertically as the source crosses the top.
  // A broad rust inner edge and a soft cyan outer edge overlap imperfectly.
  float glass=smoothstep(-.67,-.23,sinceEntry);
  vec2 center=vec2(0.0,.265-.25*offAxis+.085*approach);
  vec2 ellipse=vec2(.84+.19*glass+.09*warm,.60+.34*glass+.06*warm+.18*approach);
  vec2 q=(screen-center)/ellipse;
  float d=length(vec2(q.x*(1.0+.13*q.y),q.y))-1.0;
  float sides=smoothstep(.15,.71,abs(q.x));
  float aperture=clamp(.14+.65*sides-.49*q.y,0.0,1.0);
  float innerBand=(d+.041)/(.168-.054*warm);
  float outerBand=(d-.067)/(.117-.032*warm+.023*approach);
  float broad=exp2(-innerBand*innerBand);
  float fringe=exp2(-outerBand*outerBand);
  float rimGain=1.0-.47*smoothstep(.18,.88,sinceEntry);
  light+=glass*aperture*rimGain*(broad*mix(vec3(.34,.36,.24),vec3(.54,.28,.16),warm)*.030
                                +fringe*vec3(.12,.35,.43)*.024);

  // Rose appears low during the blue flash. A vertical pair of faint amber
  // ghosts then drifts back along the axis as the source settles.
  float rose=smoothstep(-.29,-.125,sinceEntry)*(1.0-smoothstep(.035,.23,sinceEntry));
  vec2 rosy=vec2(x/.39,(y+.91-.075*warm)/.21);
  light+=vec3(.67,.35,.39)*exp2(-dot(rosy,rosy))*.061*rose;
  float echo=smoothstep(.12,.29,sinceEntry)*(1.0-smoothstep(.32,.81,sinceEntry));
  vec2 amber=vec2(x/.16,(y+.67+.07*offAxis)/.215);
  vec2 gold=vec2(x/.10,(y+.38+.10*offAxis)/.14);
  light+=echo*(vec3(.65,.35,.17)*exp2(-dot(amber,amber))*.027
              +vec3(.58,.43,.18)*exp2(-dot(gold,gold))*.013);
  return light*gain;
}

vec3 entranceStarlight(vec2 screen) {
  vec2 source=vec2(0.0,-entranceView.x/max(.001,entranceView.y*entranceLens.x));
  vec2 d=screen-source;
  float r2=dot(d,d);
  float fieldRadius=length(source*vec2(resolution.y/resolution.x,.87));
  float fieldTransmission=1.0-smoothstep(.98,1.60,fieldRadius);
  float approach=1.0-exp2(-1.44*max(0.0,entrancePrism.x-.892857));
  float focusWake=4.0*approach*(1.0-approach);
  float shine=entranceBeacon.y*(.36+.64*fieldTransmission)*(1.0+.51*focusWake);
  float pixel=2.0/resolution.y;
  float collapse=entranceBeacon.z;
  float glarePeak=smoothstep(.16,.49,fieldRadius)*(1.0-smoothstep(.82,1.15,fieldRadius));
  float resolvedStar=.0067+.0092*glarePeak*shine+.0175*approach*approach;
  float coreRadius=max(.56*pixel,mix(resolvedStar,.0016,collapse));
  float core=entranceMoffat(r2,coreRadius,2.35);
  float skirt=entranceMoffat(r2,.031+.041*glarePeak+.034*focusWake,1.74)*(.81+1.29*glarePeak)
             +entranceMoffat(r2,.119+.055*approach,2.04)*.24;
  float coolExposure=entrancePrism.z;
  vec3 color=mix(vec3(1.0,.955,.875),vec3(.65,.83,1.0),coolExposure);
  color=mix(color,vec3(1.0,.61,.32),collapse*.83);
  vec3 light=color*(core*10.2*entranceBeacon.x+skirt*shine);
  // The warm, mottled photosphere contracts into the same projected point.
  if (entranceBeacon.w>0.0) {
    float envelopeRadius=mix(.089+.097*approach,.012,collapse);
    vec2 cloud=d/max(.004,envelopeRadius);
    float partial=introCloudNoise(cloud*2.68+vec2(6.1,9.4));
    float edge=exp2(-2.78*dot(cloud,cloud));
    light+=vec3(1.0,.47,.21)*edge*smoothstep(.24,.65,partial)*entranceBeacon.w*.46;
  }

  float aspect=resolution.x/resolution.y;
  float compression=1.0-.43*focusWake;
  float axisFalloff=exp2(-abs(d.x)*mix(2.68,4.76,approach)/max(1.1,aspect));
  float y=abs(d.y);
  float profile=exp2(-y/max(.86*pixel,.0027*compression));
  float shoulders=exp2(-y/(.014+.012*focusWake)-abs(d.x)*3.82);
  float streak=entranceOptics.z*fieldTransmission;
  light+=vec3(1.0,.92,.80)*(.56*profile*axisFalloff+.144*shoulders)*streak;
  // A faint blue shoulder remains under the white horizontal line.
  float fringe=exp2(-abs(d.y+.0041)/.0057)*axisFalloff;
  light+=vec3(.29,.62,1.0)*fringe*.058*streak;

  // An asymmetric ridge near the limb softens into an oval skirt.
  // Its broad profile avoids long repeated radial spikes as the flare recedes.
  vec2 caustic=d-vec2(-.017,.009);
  float along=dot(caustic,vec2(.84,.54));
  float across=dot(caustic,vec2(-.54,.84));
  float smear=exp2(-along*along/.0036-across*across/.00014);
  light+=vec3(.85,.93,1.0)*smear*.24*shine*(1.0-.66*approach);
  float veil=.058*entranceMoffat(r2,.52,2.25)+.027*entranceMoffat(r2,1.10,2.35);
  light+=mix(vec3(.90,.85,.78),vec3(.56,.72,1.0),coolExposure)*veil*shine;
  // A wide pale reflection peaks first, then gives way to a more localized blue wash.
  float sinceEntry=entrancePrism.w;
  float pale=smoothstep(-.61,-.282,sinceEntry)*(1.0-smoothstep(-.220,-.127,sinceEntry));
  vec2 paleXY=d*vec2(.94,.69);
  float wideSpill=entranceMoffat(dot(paleXY,paleXY),1.34,1.85);
  light+=vec3(.68,.76,.83)*wideSpill*.171*pale;
  vec2 blueXY=d*vec2(1.05,.83);
  float blueSpill=entranceMoffat(dot(blueXY,blueXY),1.02,1.87);
  light+=vec3(.30,.54,.95)*blueSpill*.154*coolExposure;
  vec2 hot=d+vec2(.027,-.021)*clamp(fieldRadius+.28,0.0,1.0);
  vec2 cool=d-vec2(.033,.012)*clamp(fieldRadius+.32,0.0,1.0);
  light+=shine*(vec3(.84,.49,.29)*.079*entranceMoffat(dot(hot,hot),.065,2.4)
              +vec3(.27,.56,.80)*.052*entranceMoffat(dot(cool,cool),.142,2.3));

  return light+entrancePrismLight(screen,source,approach);
}
`,C=`vec3 stellarTint(float colorIndex) {
  return mix(vec3(.69,.82,1.0), vec3(1.0,.78,.57), clamp((colorIndex+.35)/2.2,0.0,1.0));
}
float stellarCore(float magnitude, float scale) {
  return mix(.72,2.28,smoothstep(0.0,4.8,6.6-magnitude))*scale;
}
`,w=[`dust`,`birth`,`supernova`,`echo`],ee=518400,T={meteor:.7,dust:60,birth:ee/2.4,supernova:ee},E={dust:17,birth:4500,supernova:7200,echo:3300},D={dust:16,birth:18,supernova:22,echo:21},O=[`远观光变`,`不对称抛射`,`撞击周围气体`,`流体抛射`];function k(e,t){return-t*Math.log1p(-Math.max(2**-52,Math.min(1-2**-52,e)))}function A(e,t){let n=k(t(),e);return(r,i)=>{for(n-=r;n<=0;)i(),n+=k(t(),e)}}function j(e,t){let n=Math.sqrt(Math.max(0,1-t*t));return[n*Math.sin(e),t,n*Math.cos(e)]}function M(e){return j(e()*2*Math.PI,(e()-e())*.16)}function N(e,t,n,r=!1,i=0,a=1){return{kind:e,origin:t,start:n,duration:(r?D:E)[e],sample:r,seed:i>>>0,novaProfile:a}}function te(e,t){let n=(t-e.start)/e.duration;return n<0||n>=1?-1:e.sample&&e.kind===`supernova`?n<.47?n*.16/.47:.16+(n-.47)*.84/.53:n}function P(e,t,n){return e.sample||e.kind!==`supernova`||Math.abs(e.origin[1])>.11||t>=.35?null:N(`echo`,e.origin,e.start+900+n*40*60,!1,e.seed)}function F(e,t){let n=Math.max(0,Math.min(1,(e-.22)/.56));return t*(Math.round(40*n*n*(3-2*n))/40)}var ne=`aeon:sky-memory:v1`,I=e=>typeof e==`number`&&Number.isFinite(e);function re(e){let t={time:0,active:[],archive:[]};if(!e)return t;try{let n=JSON.parse(e);if(n?.version!==1||!I(n.time)||n.time<0)return t;function r(e,t){let r=[],i=new Set;if(!Array.isArray(e))return r;for(let a of e){if(!a||a.kind!==`birth`&&a.kind!==`supernova`&&(t||a.kind!==`echo`)||!Array.isArray(a.origin)||a.origin.length!==3||!a.origin.every(I)||Math.abs(Math.hypot(...a.origin)-1)>.002||!I(a.start)||a.start<0||a.start>n.time+3600||!Number.isInteger(a.seed)||a.seed<0||a.seed>0xffffffff)continue;let e=a.novaProfile===0||a.novaProfile===2||a.novaProfile===3?a.novaProfile:1,o=N(a.kind,a.origin,a.start,!1,a.seed,e),s=o.start+o.duration<=n.time,c=o.kind+`:`+o.start+`:`+o.seed+`:`+o.novaProfile;!t&&s||i.has(c)||(i.add(c),r.push(o))}return r}return{time:n.time,active:r(n.active,!1),archive:r(n.archive,!0)}}catch{return t}}function ie(e,t,n){return JSON.stringify({version:1,time:e,active:[...t].filter(e=>!e.sample&&e.kind!==`dust`),archive:n})}function ae(e,t){t.sample||t.kind!==`birth`&&t.kind!==`supernova`||e.some(e=>e.kind===t.kind&&e.seed===t.seed&&e.start===t.start&&e.novaProfile===t.novaProfile)||e.push(t)}var oe=`uniform vec4 skyEvents[4]; // unit world origin and phase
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
`,se=`uniform vec4 meteorData[48];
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
`,ce={minMs:65,maxMs:650,distance:.09,speed:.95,efficiency:.72},le=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],ue=(e,t,n)=>{let r=Math.hypot(e,t,n);return r?[e/r,t/r,n/r]:[0,0,0]};function de(e,t){if(e.length<4||t<=0)return null;let n=e[0],r=e[e.length-1],i=r.t-n.t;if(i<ce.minMs||i>ce.maxMs)return null;let a=r.x-n.x,o=r.y-n.y,s=Math.hypot(a,o);if(s<t*ce.distance)return null;let c=0,l=0,u=0,d=0,f=0;for(let i=1;i<e.length;i++){let p=e[i],m=e[i-1];for(c+=Math.hypot(p.x-m.x,p.y-m.y);u<i-1&&p.t-e[u].t>130;)u++;let h=e[u],g=p.t-h.t;g>=45&&g<=130&&r.t-p.t<=130&&(l=Math.max(l,Math.hypot(p.x-h.x,p.y-h.y)*1e3/(g*t)));let _=((p.x-n.x)*a+(p.y-n.y)*o)/(s*s);_>.22&&_<.78&&(d+=(a*(p.y-n.y)-o*(p.x-n.x))/(s*s),f++)}return s/c<ce.efficiency||l<ce.speed?null:{first:n,last:r,speed:l,bow:Math.max(-.18,Math.min(.18,(f?d/f:0)*1.35))}}function L(e){return .24+.43*(1-Math.exp(-Math.max(0,e-ce.speed)/1.5))}function fe(e,t,n,r){let i=le(e,t),a=ue(t[0]-e[0]*i,t[1]-e[1]*i,t[2]-e[2]*i);if(Math.abs(i)>.99999)return null;let o=Math.max(.1,Math.min(.7,1.22*Math.acos(Math.max(-1,Math.min(1,i)))));return{origin:e,tangent:a,run:o,bow:Math.max(-.18,Math.min(.18,n))*o,duration:Math.max(.18,o/r)}}function R(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0,t/4294967296)}function pe(e,t){let n=e()*Math.PI*2,r=.26+e()*.48,i=.25+e()*.5,a=.13+.1*e(),o=Math.cos(n)*a/Math.max(1,t),s=Math.sin(n)*a;return{x:r-o,y:i-s,endX:r+o,endY:i+s,bow:(e()-.5)*.23,speed:.29+.53*(e()+e())*.5}}function me(e){let t=e()*Math.PI*2,n=2*e()-1,r=Math.sqrt(1-n*n),i=Math.sin(t),a=Math.cos(t),o=[r*i,n,r*a],s=e()*Math.PI*2,c=Math.cos(s),l=Math.sin(s),u=[c*a-l*n*i,l*r,-c*i-l*n*a],d=.13+.17*e(),f=.35+1.7*e()**1.25,p=d*f;return{origin:o,tangent:u,run:p,duration:f,bow:(e()-.5)*.28*p}}function he(e,t,n){let r=0;for(let n=0;n<e.length;n+=2)e[n]<=t&&Number.isFinite(e[n])&&Number.isFinite(e[n+1])&&r++;let i=Math.min(r-1,Math.floor(Math.max(0,n)*r));for(let n=0;n<e.length;n+=2){let r=e[n],a=e[n+1];if(r<=t&&Number.isFinite(r)&&Number.isFinite(a)&&i--===0)return{magnitude:r,colorIndex:a,flux:.32*10**(-.4*(r-6.6))}}return{magnitude:6.6,colorIndex:.65,flux:.32}}function ge(e,t,n){let r=null,i=[],a=()=>{r=null,i=[]},o=e=>{i.length>=192||i.length&&e.timeStamp-i[0].t>ce.maxMs?a():i.at(-1)?.t!==e.timeStamp&&i.push({x:e.clientX,y:e.clientY,t:e.timeStamp})};e.addEventListener(`pointerdown`,e=>{e.isPrimary&&e.button===0&&t()&&(r=e.pointerId,i=[],o(e))}),e.addEventListener(`pointermove`,e=>{if(r===e.pointerId){if(!(e.buttons&1)||!t())a();else{for(let t of e.getCoalescedEvents?.()??[]){if(r===null)break;o(t)}r!==null&&o(e)}}}),e.addEventListener(`pointerup`,s=>{if(r!==s.pointerId||s.button!==0)return;o(s);let c=e.getBoundingClientRect(),l=t()?de(i,Math.min(c.width,c.height)):null;a(),l&&n(l,c)}),e.addEventListener(`pointercancel`,a),e.addEventListener(`pointerleave`,a),window.addEventListener(`blur`,a)}var _e=`uniform vec2 resolution;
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
`,ve=`// Dawn rescales existing near-critical lensed radiance in a small exterior sector.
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
`,ye=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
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
`,be=`struct DawnStyle {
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
`,xe=2*Math.PI,Se=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},Ce={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function z(e){return(e%360+360)%360}function B(e){return Se(.035,.43,e)*(1-Se(.58,.96,e))}function we(e,t,n){let r=z(e)/360,i=B(r),a=Se(.04,.16,r)*(1-Se(.8,.94,r)),o=.62+n.spread*.0092,s=.012+.71*B(r+.067)*o,c=.012+.82*B(r-.058)*o,l=6*Math.sin(xe*(r-.25))+1.15*Math.sin(xe*t/85);return{opening:i,left:s,right:c,fire:n.intensity/100*a*(.22+.78*i),axis:(n.direction+l)*Math.PI/180}}function Te(e,t){let n={...Ce,intensity:100},r=we(156,0,n),i=we(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}function V(e,t,n){let r=Math.imul(e+1,0x5f356495)^Math.imul(t+31,0xe336beb9)^Math.imul(n+7,0x85ebca77);return r=Math.imul(r^r>>>16,0x85ebca77),((r^r>>>13)>>>0)/4294967296}function H(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function Ee(e,t,n,r){let i=t/100*(4+16*n),a=t/100*8*(.35+.65*n);for(let t=0;t<28;t++){let o=t>=20,s=o?t-20:t,c=s/(o?8:20),l=r/((o?4.1:2.65)+(o?4.7:5.45)*V(t,0,0))+V(t,0,1),u=Math.floor(l),d=l-u,f=V(t,u,2),p=V(t,u,3),m=V(t,u,4),h=H(.02,.67,d),g=H(0,.21,d)*(1-H(.53,1,d)),_=H(s,s+.82,o?a:i),v=(o?s%2==0:f>.48)?1:-1,y=(o?.19+.54*f:-.26+.69*f)+(.05+.19*p)*d,b=y+(o?.34+.76*h:.1+(.4+.69*p)*h),x=o?(.016+.068*m)*(.5+.5*n)*(.62+.49*d):(.013+(.044+.12*m)*c+.065*m*m+.048*d)*(.32+.68*n)*(.42+.58*h),S=o?.0016+.002*m:.0022+.0035*m,C=_*g*(o?.38:1.5)*(.53+.87*p)*(1-.4*c),w=8*t;e[w]=v*y,e[w+1]=v*b,e[w+2]=x,e[w+3]=S,e[w+4]=C,e[w+5]=f,e[w+6]=p,e[w+7]=m}}var U=2*Math.PI,W=Math.PI/180,G=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),K=(e,t,n)=>e+(t-e)*n;function De(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function Oe(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*De(a[r])+.7152*De(a[r+1])+.0722*De(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return q(o)}function q(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:G((e-a)/(o*1.08)))}function J(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return K(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function Y(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function ke(e,t,n,r){let i=(n%360+360)%360*W,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=J(t,n-22),l=J(t,n+22),u=.56*J(t,n)+.22*(c+l),d=K(.48,u,o),f=G((l-c)*1.6,-1,1)*o,p=.67*Math.sin(U*r/117)+.33*Math.sin(U*r/173+.7),m=Math.sin(U*r/227+.8),h=Math.sin(U*r/617-.7),g=Math.sin(U*r/2183+.9),_=a*(8*Math.sin(i+.2)+70*f)+6*g*s,v=(e.dawnDirection+_)*W,y=G(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*f)+.12*m*s,-.85,.85),b=G(e.dawnTemperature*.5+.5+a*(.35*(d-.42)+.05*Math.cos(i))+.12*h*s),x=e.dawnIntensity/100*K(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*p*s);return{axis:[Math.cos(v),Math.sin(v)],arc:Math.min(2.25,e.dawnArc*W*.5*K(1,.48+1.24*d,a)),horizontal:e.dawnHorizontal/100*K(1,.6+.62*d+.59*Math.abs(f),a)*(1+.18*m*s),radial:e.dawnRadial/100*K(1,.5+.96*d,a)*(1+.16*p*s),core:e.dawnCore,energy:x,warmth:b,halo:e.dawnHalo/100*K(1,.54+.47*d+.85*Math.abs(f),a),softness:e.dawnSoftness/100,aspect:y,tint:[.64+.36*b,.8+.08*b,1-.31*b]}}function Ae(e,t,n,r){let i=ke(e,t,n,r),a=(n%360+360)%360*W,o=e.dawnMode===0?0:e.dawnObserver/100,s=J(t,n),c=K(1,.15+.85*(.5+.5*Math.cos(a-4.9))**1.55,o),l=K(1,.53+.67*c,o),u=e.dawnMode===2?e.dawnAmplitude/100:0,d=u*Math.sin(U*r/151)*.12;return{axis:i.axis,arc:G(i.arc*(.45+.55*c),.12,1.1),tangent:G(i.horizontal*.35*(.3+.7*c),0,.68),gain:i.energy*c*.8,coreGain:e.dawnCoreIntensity/100*l*(1+d),scatterGain:i.halo*(.2+.65*c)*(1-d),asymmetry:i.aspect,coreWidth:i.core*K(1,.68+.48*c,o),radial:G(i.radial*(.28+.7*c),.012,.27),softness:i.softness,tint:.105*(i.warmth-.5),background:e.dawnBackground/100,detail:e.dawnFilamentDensity/100,phase:u*(Math.sin(U*r/127)+.6*Math.sin(U*r/253+.8))+o*.38*Math.sin(a+s)}}var X={amplitude:50,asymmetry:0,attraction:91,auto:1,bloom:26,bloomThreshold:1.25,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,dawnAmplitude:26,dawnArc:78,dawnAsymmetry:8,dawnBackground:72,dawnCore:.9,dawnCoreIntensity:62,dawnDirection:8,dawnEnabled:1,dawnEvolution:1,dawnFilamentDensity:52,dawnHalo:38,dawnHorizontal:68,dawnIntensity:75,dawnMode:2,dawnObserver:92,dawnRadial:17,dawnRender:2,dawnSoftness:66,dawnSpeed:.7,dawnTemperature:0,dayOffset:-4,debug:0,diagnostic:0,direction:0,distance:25,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.3,galaxyBand:62,galaxyContrast:1.15,galaxyExposure:1.1,haloRadius:4,haloStrength:14,inertia:65,influence:12,latitude:0,layerStars:1,layerDust:1,layerDawn:1,layerDisplacement:0,layerMeteor:1,meteorAuto:0,meteorDrag:1,skyEventsAuto:0,lens:1,longitude:290.69,maxShift:3,mode:3,motion:0,orbitClock:1,period:2,radius:42,rate:1,repulsion:1.1,resistance:5,rim:8,scale:1,sensitivity:50,shockRadius:5,shockStrength:1,source:0,speed:1,starCore:.9,starLimit:5.4,starSize:79,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},je={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyBand:[`银河带宽`,35,100,1,100,`%`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],shockRadius:[`震荡半径`,1,25,.5,5,`°`],shockStrength:[`震荡系数`,0,2,.05,1,`×`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnCoreIntensity:[`核心光强`,0,100,1,62,`%`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},Me={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按震荡`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`,`透镜晨曦`],2],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},Ne={layerStars:[`星场`,!0],layerDust:[`尘带`,!0],layerDawn:[`晨曦光丝`,!0],layerDisplacement:[`位移场`,!1],layerMeteor:[`流星`,!0],meteorAuto:[`随机流星`,!1],meteorDrag:[`快拖召唤`,!0],skyEventsAuto:[`随机尘埃与天象`,!1],auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},Pe=[`layerStars`,`layerDust`,`layerDawn`,`layerDisplacement`,`layerMeteor`],Fe={stars:1,dust:2,dawn:4,displacement:8,meteor:16},Ie=[7,1,2,8,4];function Z(e){return Pe.reduce((t,n,r)=>t|e[n]<<r,0)}var Le=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnCoreIntensity`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function Re(){let e={};for(let[t,n]of Object.entries(je))e[t]=n[4];for(let[t,n]of Object.entries(Me))e[t]=n[2];for(let[t,n]of Object.entries(Ne))e[t]=Number(n[1]);return e}function ze(){return{...Re(),...X}}function Be(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?Re():ze();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0),t.settings.galaxyBand===void 0&&(n.galaxyBand=100);let r=t.settings.layer;if(r!==void 0){if(!Number.isInteger(r)||r<0||r>=Ie.length)throw Error(`预设图层数值越界`);let e=Ie[r];Pe.forEach((t,r)=>{n[t]=e>>r&1})}for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=je[e],a=i?i[2]:(Me[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function Q(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function Ve(e,t,n){let r=null,i=null,a=0,o=0,s=0,c=0,l=0,u=e=>(e%360+360)%360;function d(e,n){t.longitude=u(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function f(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,i=null,c=l=0}return e.addEventListener(`pointerdown`,n=>{n.isPrimary&&n.button===0&&(t.mode===1&&(f(),r=n.pointerId,e.setPointerCapture(r),a=n.clientX,o=n.clientY,s=n.timeStamp),i={id:n.pointerId,x:n.clientX,y:n.clientY})}),e.addEventListener(`pointermove`,n=>{if(i?.id===n.pointerId&&Math.hypot(n.clientX-i.x,n.clientY-i.y)>5&&(i=null),r!==n.pointerId||t.mode!==1)return;let u=t.sensitivity/50*180/e.clientWidth,f=(a-n.clientX)*u,p=(n.clientY-o)*u,m=Math.max(.008,(n.timeStamp-s)/1e3);c=Math.max(-360,Math.min(360,f/m)),l=t.free?Math.max(-360,Math.min(360,p/m)):0,d(f,p),a=n.clientX,o=n.clientY,s=n.timeStamp}),e.addEventListener(`pointerup`,t=>{if(i?.id===t.pointerId&&t.button===0){let r=e.getBoundingClientRect(),a=(i.x-r.left)/r.width,o=(i.y-r.top)/r.height;Math.hypot(t.clientX-i.x,t.clientY-i.y)<=5&&a>=0&&a<=1&&o>=0&&o<=1&&n(a,1-o),i=null}if(r!==t.pointerId)return;r=null;let a=Math.exp(-Math.max(0,t.timeStamp-s)/75);c*=a,l*=a}),e.addEventListener(`pointercancel`,f),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&f(),i?.id===e.pointerId&&(i=null)}),e.addEventListener(`pointerleave`,e=>{i?.id===e.pointerId&&(i=null)}),window.addEventListener(`blur`,f),{stop:f,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(c=l=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,s=Q(t,e,n);d(c*o+s,l*o),c*=a,l*=a}}}function He(e,t,n,i,a){let o=document.querySelector(`#lens-controls`),s=o.querySelector(`.lens-settings`),c=ze(),l=Y(),u=!1,d=0,f=0,p=0,m=0,h=!1,g=c.mode,_=[],v=new Float32Array(16);function y(e=.5,t=.5,n=!0){_.length===4&&_.shift(),_.push({x:e,y:t,start:f,central:n})}let b=Ve(e,c,(e,n)=>{h||c.frozen||c.source!==0||c.mode!==2&&c.mode!==3||t.release(e,1-n)}),x=new Map,S=new Map,C=document.createElement(`p`);C.setAttribute(`role`,`status`);let w=document.querySelector(`#stats`),ee=``;function T(e,t=!1){let n=document.createElement(`details`);n.open=t;let r=document.createElement(`summary`);r.textContent=e,n.append(r);let i=document.createElement(`div`);return i.className=`group-fields`,n.append(i),s.append(n),i}function E(e){let t=x.get(e),n=c[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let r=S.get(e);r&&document.activeElement!==r&&(r.value=D(e))}function D(e){return e===`fps`?Me.fps[1][c.fps]:String(Number(c[e].toFixed(4)))}function k(e,t){c[e]=t,[`mode`,`longitude`,`latitude`,`free`].includes(e)&&b.stop(),e===`latitude`&&c.latitude&&(c.free=1,E(`free`)),e===`free`&&!c.free&&(c.latitude=0,E(`latitude`)),e===`continuous`&&(m=f),E(e)}function A(e,t,n,r,i,a,o,s,c=`any`){let l=document.createElement(`input`);l.id=t+`-value`,l.type=`number`,l.step=c,l.min=String(r),l.max=String(i),l.value=o(),l.setAttribute(`aria-label`,n+`数值`+(a?` · `+a.trim():``));let u=document.createElement(`span`);u.className=`number-entry`;let d=document.createElement(`span`);d.textContent=a,u.append(l,d),e.append(u);let f=!1;function p(){f&&Number.isFinite(l.valueAsNumber)&&s(Math.max(r,Math.min(i,l.valueAsNumber))),f=!1,l.value=o()}return l.addEventListener(`input`,()=>{f=!0}),l.addEventListener(`change`,p),l.addEventListener(`blur`,p),l.addEventListener(`keydown`,e=>{e.key===`Escape`&&(e.stopPropagation(),f=!1,p(),l.blur()),e.key===`Enter`&&(e.preventDefault(),p(),l.blur())}),l}function j(e,t){for(let n of t){let t=je[n],r=Me[n],i=document.createElement(t||n===`fps`?`div`:`label`);i.className=`control-row`;let a=document.createElement(t||n===`fps`?`label`:`span`),o=r?document.createElement(`select`):document.createElement(`input`);o.id=n,i instanceof HTMLLabelElement&&(i.htmlFor=n),a instanceof HTMLLabelElement&&(a.htmlFor=n),i.append(a),t&&o instanceof HTMLInputElement?(a.textContent=t[0],o.type=`range`,o.min=String(t[1]),o.max=String(t[2]),o.step=String(t[3]),S.set(n,A(i,n,t[0],t[1],t[2],t[5],()=>D(n),e=>k(n,n===`count`?Math.round(e):e),String(t[3])))):r&&o instanceof HTMLSelectElement?(a.textContent=r[0],r[1].forEach((e,t)=>o.add(new Option(e,String(t)))),n===`fps`&&S.set(n,A(i,n,r[0],15,120,` FPS`,()=>D(n),e=>{let t=Me.fps[1].indexOf(String(e));t!==-1&&k(n,t)},`1`))):o instanceof HTMLInputElement&&(a.textContent=Ne[n][0],o.type=`checkbox`),n===`fps`?i.insertBefore(o,i.lastElementChild):i.append(o),e.append(i),x.set(n,o),E(n),o.addEventListener(`input`,()=>{k(n,o instanceof HTMLInputElement&&o.type===`checkbox`?Number(o.checked):Number(o.value))})}}function M(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function N(e){b.stop(),Object.assign(c,e),x.forEach((e,t)=>E(t)),_.length=0,t.clear(),m=f,Ee(),ke()}let te=T(`观察者`,!0);j(te,[`source`,`mode`,`longitude`,`inertia`]);let P=document.createElement(`div`);P.className=`entrance-timeline`;let F=document.createElement(`input`);F.type=`range`,F.id=`entrance-progress`,F.min=`0`,F.max=String(r),F.step=`1`;let ne=document.createElement(`label`);ne.htmlFor=F.id,ne.textContent=`入场进度`;let I=document.createElement(`output`);I.setAttribute(`for`,F.id),I.setAttribute(`aria-live`,`off`),P.append(ne,I,F),F.addEventListener(`input`,()=>{a.seek(F.valueAsNumber),se()});let re=M(P,`播放入场动画`,()=>{a.toggle(),se()}),ie=M(P,`上一帧`,()=>{a.step(-1),se()}),ae=M(P,`下一帧`,()=>{a.step(1),se()}),oe=M(P,`跳过入场`,()=>{a.skip(),se()});te.append(P);function se(){let e=a.frame,t=String(e);F.value!==t&&(F.value=t);let n=a.time.toFixed(2)+` / `+24 .toFixed(2)+` 秒`;I.value!==n&&(I.value=n),F.setAttribute(`aria-valuetext`,n),ie.disabled=e===0,ae.disabled=e===r,oe.disabled=!a.active;let i=a.state===`playing`?`暂停入场`:a.state===`paused`&&e<1440?`继续播放`:`播放入场动画`;re.textContent!==i&&(re.textContent=i)}se();let ce=document.createElement(`details`),le=document.createElement(`summary`);le.textContent=`镜头与自动环绕`;let ue=document.createElement(`div`);ue.className=`group-fields`,ce.append(le,ue),te.append(ce),j(ue,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),M(ue,`复位镜头`,()=>{b.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])c[e]=ze()[e],E(e)});let de=T(`空间涟漪`,!0);M(de,`释放涟漪 · Pulse`,()=>y()).id=`pulse`,M(de,`清除波纹`,()=>{_.length=0,t.clear(),c.continuous=0,E(`continuous`)}),j(de,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let L=document.createElement(`input`);L.type=`range`,L.min=`0`,L.max=`100`,L.value=`0`,L.id=`scrub`;let fe=document.createElement(`div`);fe.className=`control-row`;let R=document.createElement(`label`);R.htmlFor=L.id,R.textContent=`单波时间轴`,fe.append(R);let pe=A(fe,L.id,`单波时间轴`,0,100,`%`,()=>L.value,e=>me(Math.round(e)),`1`);fe.append(L),de.append(fe),L.oninput=()=>me(L.valueAsNumber);function me(e){L.value=String(e),document.activeElement!==pe&&(pe.value=L.value),c.frozen=1,c.continuous=0,E(`frozen`),E(`continuous`),_.length=0,t.clear(),y(),_[0].start=f-e/100*c.duration}j(T(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let he=T(`鼠标引力 · 恒星读数`);M(he,`启用逐星引力`,()=>{c.source=0,c.mode=3,b.stop(),E(`source`),E(`mode`)}),j(he,[`attraction`,`influence`,`shockRadius`,`shockStrength`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let ge=document.createElement(`output`);ge.className=`star-info`,he.append(ge);let _e=document.createElement(`a`);_e.href=`./credits.txt`,_e.target=`_blank`,_e.rel=`noopener`,_e.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,he.append(_e);let ve=T(`天文事件`);j(ve,[`meteorAuto`,`meteorDrag`,`skyEventsAuto`]);let ye=document.createElement(`label`);ye.className=`control-row`,ye.textContent=`仅显示本次演示`;let be=document.createElement(`input`);be.type=`checkbox`,be.id=`event-preview-only`,ye.append(be),ve.append(ye);let xe=[[`meteor`,`预览流星`],[`dust`,`预览尘埃漫游`],[`birth`,`预览恒星初生`],[`supernova`,`预览超新星`],[`echo`,`预览光回声`]];function Se(e,t){h||(c.diagnostic=0,E(`diagnostic`),Ee(),d=0,q.value=`0`,J(),e===`meteor`&&(c.layerMeteor=1,E(`layerMeteor`)),Ce.textContent=``,n(e,t))}for(let[e,t]of xe)M(ve,t,()=>Se(e));O.forEach((e,t)=>M(ve,`超新星对照 · ${e}`,()=>Se(`supernova`,t)));let Ce=document.createElement(`output`);Ce.className=`star-info`,Ce.setAttribute(`aria-live`,`polite`),M(ve,`保留最近预览的星点或遗迹`,()=>{Ce.textContent=i()}),ve.append(Ce);let z=document.createElement(`div`);z.className=`star-info`,z.textContent=`左键快划后松开可召唤流星。单次预览可在场景暂停时播放。`,ve.append(z);let B=T(`画面与性能`),we=document.createElement(`fieldset`);we.className=`layer-options`;let Te=document.createElement(`legend`);Te.textContent=`图层`,we.append(Te),B.append(we),j(we,[...Pe]),j(B,[`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let V=document.createElement(`output`);V.className=`star-info`;let H=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function Ee(){V.textContent=H[c.diagnostic],V.hidden=c.diagnostic===0}x.get(`diagnostic`).addEventListener(`input`,Ee),Ee(),B.append(V),M(B,`冻结画质基线`,()=>{a.skip(),N({...c,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),M(B,`前进一帧`,()=>{c.frozen=1,E(`frozen`),p+=1/Number(Me.fps[1][c.fps])}),j(T(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),j(T(`银河尘带`),[`galaxyBand`,`galaxy`,`galaxyExposure`,`galaxyContrast`]);let U=T(`Dawn Rim / 晨曦光影`),W=document.createElement(`output`);W.className=`star-info`,W.setAttribute(`role`,`status`);let G=M(U,`冻结晨曦`,()=>{l.toggle(c),J()});G.id=`freeze-dawn`;let K=M(U,`A/B 对比`,()=>{u=!u,J()});K.id=`compare-dawn`;let De=[`合成画面`,`Dawn Source · 晨曦源`,`Rim Core · 锐核`,`Scattered Glow · 散射`],Oe=document.createElement(`label`);Oe.className=`control-row`,Oe.textContent=`晨曦调试视图`;let q=document.createElement(`select`);q.id=`dawn-view`,De.forEach((e,t)=>q.add(new Option(e,String(t)))),q.addEventListener(`change`,()=>{d=Number(q.value),d!==0&&(c.dawnRender=2,E(`dawnRender`)),J()}),Oe.append(q),U.append(Oe);function J(){G.setAttribute(`aria-pressed`,String(l.frozen)),G.textContent=l.frozen?`恢复晨曦动态`:`冻结晨曦`,K.setAttribute(`aria-pressed`,String(u)),W.textContent=u?`A · 原始边缘`:`B · `+De[d]}function ke(){l.reset(),u=!1,d=0,q.value=`0`,J()}function Ae(e){for(let t of Le)c[t]=e[t],E(t);ke()}M(U,`重置晨曦`,()=>Ae(ze())).id=`reset-dawn`;let X=`aeon:dawn:v1`;M(U,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(Le.map(e=>[e,c[e]]));localStorage.setItem(X,JSON.stringify({version:4,settings:e})),W.textContent=`晨曦预设已保存`}catch{W.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,M(U,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(X);e&&Ae(Be(e)),W.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{W.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,J(),U.append(W),j(U,[...Le]);let Fe=()=>JSON.stringify({version:4,settings:c},null,2);function Ie(e){let t=URL.createObjectURL(new Blob([Fe()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}M(U,`导出晨曦 JSON`,()=>Ie(`aeon-dawn-preset.json`));let Z=T(`书签与预设`),Re=`aeon:observatory:preset:v1:`,Q=document.createElement(`input`);Q.type=`text`,Q.maxLength=64,Q.placeholder=`预设名称`,Q.setAttribute(`aria-label`,`预设名称`),Z.append(Q);let He=document.createElement(`select`);He.setAttribute(`aria-label`,`已保存的预设`),Z.append(He);function Ue(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(Re)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));He.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)He.add(new Option(e,e));He.value=t.includes(e)?e:``}M(Z,`将当前设置保存为预设`,()=>{let e=Q.value.trim();if(!e)C.textContent=`请输入预设名称`,Q.focus();else try{let t=Re+e;if(localStorage.getItem(t)!==null){C.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,Fe()),Ue(e),Q.value=``,C.textContent=`已保存预设 `+e}catch{C.textContent=`本机存储不可用，可导出 JSON。`}}),M(Z,`载入所选预设`,()=>{let e=He.value;if(!e)C.textContent=`请先选择预设`;else try{let t=localStorage.getItem(Re+e);if(t===null){Ue(),C.textContent=`找不到所选预设`;return}N(Be(t)),C.textContent=`已载入预设 `+e}catch{C.textContent=`无法读取预设`}});try{Ue()}catch{C.textContent=`本机存储不可用，可导出 JSON。`}M(Z,`恢复默认预设`,()=>N(ze()));let We=e=>`aeon:observatory:v1:`+e,Ge=`A`;M(Z,`切换 A/B`,()=>{try{let e=localStorage.getItem(We(`A`)),t=localStorage.getItem(We(`B`));if(!e||!t){C.textContent=`请先保存 A 和 B`;return}let n=Ge===`A`?`B`:`A`;N(Be(n===`A`?e:t)),Ge=n,C.textContent=`当前对照 `+n}catch{C.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=We(e);M(Z,`保存 `+t,()=>{try{localStorage.setItem(n,Fe()),C.textContent=`已保存 `+t}catch{C.textContent=`本机存储不可用，可导出 JSON。`}}),M(Z,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(N(Be(r)),(e===`A`||e===`B`)&&(Ge=e)),C.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{C.textContent=`无法读取记录`}})}M(Z,`导出 JSON`,()=>Ie(`aeon-preset.json`));let Ke=document.createElement(`input`);Ke.type=`file`,Ke.accept=`.json`,Ke.hidden=!0,Ke.onchange=async()=>{try{Ke.files?.[0]&&(N(Be(await Ke.files[0].text())),C.textContent=`已载入 JSON`)}catch{C.textContent=`文件不符合 AEON 预设格式`}finally{Ke.value=``}},Z.append(Ke),M(Z,`导入 JSON`,()=>Ke.click());function qe(e){h=e,b.stop(),h?(g=c.mode,c.mode=0):(c.mode=g,E(`mode`)),o.hidden=h,w.hidden=h||!c.debug}M(Z,`静默（Esc 或点按画面返回）`,()=>qe(!0)),e.addEventListener(`click`,()=>{h&&qe(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(h?qe(!1):o.open=!1)}),Z.append(C),o.hidden=!1;let Je=0,$=0;return{s:c,packed:v,starInfo:ge,dawn:l,get eventsOnly(){return be.checked},get silent(){return h},get dawnView(){return u?0:d},get dawnVisible(){return c.dawnEnabled&&!u},setRenderInfo(e){ee=e},get time(){return f},advance(t,n,r=!1){let i=p,a=r?0:c.frozen?i:t*c.rate;p=0,f+=a,se(),r||b.advance(a,c.frozen?i:n),l.advance(a,c);for(let e of[`longitude`,`latitude`]){let t=S.get(e);document.activeElement!==t&&t.value!==D(e)&&E(e)}!r&&c.continuous&&!c.frozen&&f>=m&&(y(),m=f+Math.max(.35,c.duration*.75));for(let e=_.length-1;e>=0;e--)f-_[e].start>=c.duration&&_.splice(e,1);return _.forEach((e,t)=>v.set([e.x,e.y,(f-e.start)/c.duration,Number(e.central)],4*t)),document.activeElement!==L&&document.activeElement!==pe&&(pe.value=L.value=String(Math.round((_.length?v[(_.length-1)*4+2]:0)*100))),w.hidden=!c.debug||h,Je++,$+=n,$>=.5&&(w.textContent=(Je/$).toFixed(1)+` FPS · `+(1e3*$/Je).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+_.length+` 波 · `+ee,Je=0,$=0),_.length}}}var Ue=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,We=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,Ge=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,Ke=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function qe(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var Je=qe(18),$=1e-7;Math.log((Math.PI/2-Je)/$);function Ye(e,t=18){if(e<=qe(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function Xe(e=18){let t=qe(e),n=Math.log((Math.PI/2-t)/$);return Float32Array.from({length:2048},(r,i)=>Ye(t+$*Math.exp(n*i/2047),e))}function Ze(e,t,n=8192){let r=qe(t),i=Math.log((Math.PI/2-r)/$)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=$*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var Qe=Math.PI/180;function $e(e){return Number.isFinite(e)&&e>0?Math.min(1,Math.log1p(e)/Math.log1p(45)):0}function et(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*Qe/2));if(r.lens&&s<=qe(r.distance))return null;let c=r.lens?Ye(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*Qe,m=r.longitude*Qe,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var tt=class{count;base;direction;velocity;photometry;flux;depthWeight;ids;view;moving;shocks=[];nearest=-1;affected=0;constructor(e,t=0){let n=this.view=new DataView(e);if(n.byteLength<12||n.getUint32(0)!==0x47414531||n.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let r=this.count=n.getUint32(4,!0);if(12+r*36!==e.byteLength)throw Error(`星表记录不完整`);let i=r+t;this.base=new Float32Array(i*3),this.velocity=new Float32Array(i*3),this.photometry=new Float32Array(i*2),this.ids=new BigUint64Array(r),this.moving=new Uint8Array(i),this.flux=new Float32Array(i),this.depthWeight=new Float32Array(i);for(let e=0;e<r;e++){let t=12+e*36,r=-n.getFloat32(t+8,!0)*Qe,i=n.getFloat32(t+12,!0)*Qe;this.ids[e]=n.getBigUint64(t,!0),this.depthWeight[e]=$e(n.getFloat32(t+24,!0)),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([n.getFloat32(t+28,!0),n.getFloat32(t+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}setTransient(e,t,n,r){let i=this.count+e;this.clearTransient(e),this.base.set(t,3*i),this.direction.set(t,3*i),this.photometry.set([n,r],2*i)}clearTransient(e){let t=this.count+e;this.moving[t]&&this.affected--,this.moving[t]=0,this.flux[t]=0,this.velocity.fill(0,3*t,3*t+3);for(let e of this.shocks)for(let n=e.impacts.length-1;n>=e.next;n--)e.impacts[n].index===t&&e.impacts.splice(n,1)}describe(e){if(e<0)return``;if(e>=this.count)return`模拟恒星 · 新生星点`;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}clearShocks(){this.shocks.length=0}releaseShock(e,t,n=0){let r=2*Math.sin(t.shockRadius*Qe/2),i=.2625*t.shockStrength;if(!i)return;let a=[],o=this.direction,s=this.base;for(let c=n;c<this.flux.length;c++){if(c>=this.count&&!this.flux[c]&&!this.moving[c]||t.mode===3&&!this.moving[c])continue;let n=3*c,l=o[n]-e[0],u=o[n+1]-e[1],d=o[n+2]-e[2],f=Math.hypot(l,u,d)/r;if(f>=1)continue;let p=l*s[n]+u*s[n+1]+d*s[n+2],m=l-p*s[n],h=u-p*s[n+1],g=d-p*s[n+2],_=Math.hypot(m,h,g);if(_<1e-6)continue;let v=i*(1-f*f)/_;a.push({index:c,delay:.22*f,velocity:[v*m,v*h,v*g]})}a.length&&(a.sort((e,t)=>e.delay-t.delay),this.shocks.length===3&&this.shocks.shift(),this.shocks.push({time:0,next:0,impacts:a}))}advanceShocks(e){let t=this.velocity;for(let n=this.shocks.length-1;n>=0;n--){let r=this.shocks[n];for(r.time+=e;r.next<r.impacts.length&&r.impacts[r.next].delay<=r.time;){let e=r.impacts[r.next++],n=3*e.index,i=t[n]+e.velocity[0],a=t[n+1]+e.velocity[1],o=t[n+2]+e.velocity[2],s=Math.min(1,.5/Math.max(1e-6,Math.hypot(i,a,o)));t[n]=i*s,t[n+1]=a*s,t[n+2]=o*s,this.moving[e.index]||(this.moving[e.index]=1,this.affected++)}r.next===r.impacts.length&&this.shocks.splice(n,1)}}advance(e,t,n,r=0){if((n.source!==0||n.mode!==2&&n.mode!==3)&&this.clearShocks(),e>0&&this.shocks.length&&this.advanceShocks(e),!t&&!this.affected)return this.nearest=-1,!1;let i=2*Math.sin(n.influence*Qe/2),a=Math.min(.95*i,n.repulsion*Qe),o=n.maxShift*Qe,s=n.elasticity,c=n.resistance,l=Math.max(1,Math.ceil(e*120)),u=e/l,d=this.direction,f=this.velocity,p=this.base,m=!1,h=-1,g=i*i,_=0;for(let v=0;v<this.flux.length;v++){if(v>=this.count&&!this.flux[v]&&!this.moving[v])continue;let y=3*v,b=t?t[0]-d[y]:0,x=t?t[1]-d[y+1]:0,S=t?t[2]-d[y+2]:0,C=b*b+x*x+S*S,w=!!t&&v>=r&&C<i*i;if(w&&C<g&&(g=C,h=v),!w&&!this.moving[v])continue;if(e===0){_+=this.moving[v];continue}let ee=Math.sqrt(C),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*v])*.55,E=w?n.attraction*.08*T*(1-ee/i)**2*(ee-a)/Math.max(ee,.001):0,D=b*p[y]+x*p[y+1]+S*p[y+2],O=d[y]-p[y],k=d[y+1]-p[y+1],A=d[y+2]-p[y+2];for(let e=0;e<l;e++)f[y]+=u*((b-D*p[y])*E-s*O-c*f[y]),f[y+1]+=u*((x-D*p[y+1])*E-s*k-c*f[y+1]),f[y+2]+=u*((S-D*p[y+2])*E-s*A-c*f[y+2]),O+=u*f[y],k+=u*f[y+1],A+=u*f[y+2];let j=Math.hypot(O,k,A),M=Math.min(1,o/Math.max(j,1e-10)),N=p[y]+M*O,te=p[y+1]+M*k,P=p[y+2]+M*A,F=Math.hypot(N,te,P);if(!w&&j<1e-5&&Math.hypot(f[y],f[y+1],f[y+2])<1e-4){for(let e=y;e<y+3;e++)d[e]=p[e],f[e]=0;this.moving[v]=0}else d[y]=N/F,d[y+1]=te/F,d[y+2]=P/F,this.moving[v]=1,_++;m=!0}return this.affected=_,this.nearest=h,m}},nt=Math.PI/180,rt=5,it=[1,-1,1,-1];function at(e,t,n,r,i,a,o=0,s){let c=n.longitude*nt,l=n.latitude*nt,u=Math.sin(c),d=Math.cos(c),f=Math.sin(l),p=Math.cos(l),m=Math.tan(n.fov*nt/2),h=(r+60)/i,g=1+60/i,_=m*Math.hypot(h,g),v=a.data.length/2-1,y=v/(a.maximum-a.minimum),b=0;function x(t,n,r,i,a){Math.abs(t)>h||Math.abs(n)>g||a<5e-4||(e[b++]=t,e[b++]=n,e[b++]=r,e[b++]=i,e[b++]=Math.min(a,32))}let{direction:S,photometry:C,flux:w,depthWeight:ee}=t;for(let e=3*o,t=2*o;e<S.length;e+=3,t+=2){let r=C[t],i=C[t+1],o=w[t/2];if(o<=0||r>n.starLimit)continue;let c=s?ee[t/2]:0,l=d*S[e]-u*S[e+2]-(s?.[0]??0)*c,h=d*S[e+2]+u*S[e],g=p*S[e+1]-f*h-(s?.[1]??0)*c,b=p*h+f*S[e+1];if(!n.lens){b>0&&x(l/(b*m),g/(b*m),r,i,o);continue}let T=Math.sqrt(l*l+g*g),E=Math.atan2(T,b),D=Math.max(T,1e-8);for(let e=0;e<it.length;e++){let t=it[e],n=((e<2?Math.PI:3*Math.PI)-t*E-a.minimum)*y;if(n<0||n>v)continue;let s=Math.min(Math.floor(n),v-1),c=n-s,u=2*s,d=a.data[u]+(a.data[u+2]-a.data[u])*c;if(d>_)continue;let f=a.data[u+1]+(a.data[u+3]-a.data[u+1])*c,p=t*d/(D*m);x(l*p,g*p,r,i,o*Math.min(24,f/D))}}return b/rt}var ot=rt*Float32Array.BYTES_PER_ELEMENT,st=it.length;function ct(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var lt=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function ut(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var dt=`#version 300 es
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
`,ft=`#version 300 es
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
`;function pt(e,t){let n=ct(e,dt.replace(`/* SPACE_EFFECTS */`,_e).replace(`/* STELLAR_STYLE */`,C),ft),r=ut(e,n,[...lt,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`,`revealMagnitude`]),i,a=e.createVertexArray();e.bindVertexArray(a);let o=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,o);let s=new Float32Array(t.flux.length*st*(ot/4));e.bufferData(e.ARRAY_BUFFER,s.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,ot,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,ot,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let c={direction:new Float32Array(3),photometry:new Float32Array([0,0]),flux:new Float32Array([1]),depthWeight:new Float32Array(1)},l=new Float32Array(st*ot/4),u=e.createFramebuffer(),d=e.createTexture(),f=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],p=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,d),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let m=0,h=0;return{get bytes(){return m*h*f[p].bytes},get format(){return f[p].label},setOpticalTable(e,t){i=Ze(e,t)},flashPosition(e,t,n,r){c.direction.set(e);let a=at(l,c,r,t,n,i),o=0,s=-1;for(let e=0;e<a;e++){let t=e*ot/4;l[t+4]>o&&(o=l[t+4],s=t)}return s>=0?[l[s],l[s+1]]:null},draw(c,l,g,_,v=!1,y,b=g.starLimit+1){if(e.bindFramebuffer(e.FRAMEBUFFER,u),c!==m||l!==h){for(m=c,h=l,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,d);p<f.length;p++){let t=f[p];if(e.texImage2D(e.TEXTURE_2D,0,t.internal,c,l,0,t.channels,t.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,d,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(p===f.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,c,l),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(n),_(r),e.uniform1f(r.renderScale,g.scale),e.uniform1f(r.haloThreshold,g.bloomThreshold),e.uniform1f(r.revealMagnitude,b),e.uniform3f(r.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(r.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(a);let x=at(s,t,g,c,l,i,v?t.count:0,y);e.bindBuffer(e.ARRAY_BUFFER,o),x>0&&e.bufferSubData(e.ARRAY_BUFFER,0,s,0,ot/4*x),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,x),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var mt=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,ht=12,gt=13;async function _t(r){let i=r.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!i)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let a=i,o=new Image;o.src=Ue;let s=new Image;s.src=We;let c=new Image;c.src=Ge;let[l]=await Promise.all([fetch(Ke).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),o.decode(),s.decode(),c.decode()]),u=new tt(l,gt),d=pt(a,u),f=[Oe(c),Oe(s)],p=ct(a,mt,e.replace(`/* SPACE_EFFECTS */`,_e).replace(`/* DAWN_RIM */`,ye).replace(`/* DAWN_FILAMENTS */`,be).replace(`/* LENSED_DAWN */`,ve).replace(`/* STELLAR_STYLE */`,C).replace(`/* METEOR */`,se).replace(`/* SKY_EVENTS */`,oe).replace(`/* ENTRANCE */`,S));a.useProgram(p);let m=a.createTexture();a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,m),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.NEAREST),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.NEAREST),a.uniform1i(a.getUniformLocation(p,`angles`),0),a.uniform1i(a.getUniformLocation(p,`starField`),3);let h=a.getExtension(`EXT_texture_filter_anisotropic`),g=h?Math.min(8,a.getParameter(h.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,_=a.getParameter(a.MAX_TEXTURE_SIZE),ee=a.getParameter(a.MAX_VIEWPORT_DIMS);a.pixelStorei(a.UNPACK_COLORSPACE_CONVERSION_WEBGL,a.NONE);for(let[e,t,n]of[[1,o,`sky`],[2,s,`galaxyMap`],[4,c,`observedMap`]])a.activeTexture(a.TEXTURE0+e),a.bindTexture(a.TEXTURE_2D,a.createTexture()),a.texImage2D(a.TEXTURE_2D,0,a.SRGB8_ALPHA8,a.RGBA,a.UNSIGNED_BYTE,t),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR_MIPMAP_LINEAR),a.generateMipmap(a.TEXTURE_2D),h&&a.texParameterf(a.TEXTURE_2D,h.TEXTURE_MAX_ANISOTROPY_EXT,g),a.uniform1i(a.getUniformLocation(p,n),e);let E=ut(a,p,[...lt,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layers`,`diagnostic`,`useCatalog`,`entranceLight`,`eventStarOnly`,`novaProfile`,`entranceCamera`,`entranceView`,`entranceLens`,`entranceBeacon`,`entrancePrism`,`entranceOptics`,`entranceDepths[0]`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`,`tracks[0]`,`lensedDawnShape`,`lensedDawnStyle`,`lensedDawnEdge`,`lensedDawnDetail`,`dawnView`,`meteorData[0]`,`meteorCount`,`meteorPixel`,`skyEvents[0]`,`eventPixel`,`eventDemo`,`novaFlare`,`skyStyle[0]`,`skyMemory[0]`,`skyMemoryCount`]),D=new Float32Array(224);a.uniform1f(E.textureAnisotropy,g),a.uniform1fv(E[`entranceDepths[0]`],new Float32Array(t));let[O,k]=crypto.getRandomValues(new Uint32Array(2)),j=R(O),I=R(k),ce=A(T.meteor,R(O^332366683)),le={dust:A(T.dust,R(O^0x4c312bea)),birth:A(T.birth,R(O^0xbb54eca9)),supernova:A(T.supernova,R(O^0x45f50df7))},ue=new Float32Array(192),de=new Float32Array(w.length*4),xe=new Float32Array(w.length*4),Se=new Float32Array(96),Ce=re(null);try{Ce=re(localStorage.getItem(ne))}catch{}let z=Ce.archive,B=new Map,we=u.photometry.subarray(0,2*u.count),V=[],H=new Map(Ce.active.map(e=>[e.kind,e])),U=Ce.time,W=Ce.time,G=0,K=null,De=null;function q(){W=U;try{return localStorage.setItem(ne,ie(U,H.values(),z)),!0}catch{return!1}}window.addEventListener(`pagehide`,()=>{(z.length||H.size)&&q()});let J=x(!matchMedia(`(prefers-reduced-motion: reduce)`).matches&&new URLSearchParams(location.search).get(`intro`)!==`off`,()=>{K=null});r.addEventListener(`pointerdown`,J.skip);let Y=He(r,{release(e,t){let n=et(e,t,innerWidth/innerHeight,X);n&&u.releaseShock(n,X,Y.eventsOnly?u.count:0)},clear(){u.clearShocks()}},Le,Re,J),X=Y.s;function je(){return X.dawnRender===2&&X.lens&&Y.dawnVisible&&Y.dawnView}function Ne(){return X.layerMeteor&&!X.diagnostic&&!je()}function Pe(e,t=!1){if(V.length===12){if(!t)return;V.shift()}V.push({...e,start:t?G:U,demo:t,photometry:he(we,X.starLimit,I())})}function Ie(e,t,n,r,i,a,o,s=!1){if(X.frozen&&!s||!Ne())return;let c={...X,lens:0},l=fe(et(e,t,i,c),et(n,r,i,c),a,o);l&&Pe(l,s)}function Le(e,t){J.skip();let n=r.clientWidth/Math.max(1,r.clientHeight);if(e===`meteor`){K=null;let e=pe(I,n);Ie(e.x,e.y,e.endX,e.endY,n,e.bow,e.speed,!0);return}let i=t===void 0?.15+.17*I():.23,a=t===void 0?e===`dust`?.22+.15*I():e===`supernova`?.33+.1*I():.47+.08*I():.39;K=N(e,et(i,a,n,e===`dust`?{...X,lens:0}:X)??et(i,a,n,{...X,lens:0}),G,!0,t===void 0?Math.floor(I()*4294967296):844951893,t??(e===`supernova`?3:1)),(e===`birth`||e===`supernova`)&&(De=t===0?null:K)}function Re(){let e=De;return e?(z.some(t=>t.kind===e.kind&&t.seed===e.seed&&t.novaProfile===e.novaProfile)||ae(z,N(e.kind,e.origin,U,!1,e.seed,e.novaProfile)),q()?`已记住这颗天体的位置`:`已保留在当前会话，浏览器存档不可用`):`先播放恒星初生、超新星抛射或气体撞击`}function ze(e){let t=e.seed/4294967296,n=R(e.seed);return[t,.78+.46*n(),e.kind===`dust`?(n()-.5)*.92:n()*Math.PI*2,.84+.32*n()]}function Be(e){if(H.has(e))return;let t=r.clientWidth/Math.max(1,r.clientHeight),n=e===`dust`?et(.15+I()*.7,.25+I()*.5,t,{...X,lens:0}):M(I),i=Math.floor(I()*4294967296),a=e===`supernova`?i%5==0?2:3:1,o=N(e,n,U,!1,i,a);H.set(e,o);let s=P(o,j(),j());s&&H.set(`echo`,s),e!==`dust`&&q()}ge(r,()=>!(!X.meteorDrag||X.mode===1||X.frozen||Y.silent||!Ne()),({first:e,last:t,bow:n,speed:r},i)=>{Ie((e.x-i.left)/i.width,(e.y-i.top)/i.height,(t.x-i.left)/i.width,(t.y-i.top)/i.height,i.width/i.height,-n,L(r))});let Q=0,Ve=0,Je=0,Ye=null;r.addEventListener(`pointermove`,e=>{Ye=[e.clientX/r.clientWidth,e.clientY/r.clientHeight]}),r.addEventListener(`pointerleave`,()=>{Ye=null}),window.addEventListener(`blur`,()=>{Ye=null});let Ze=-1/0,Qe=0,$e=0,nt=0,rt=``,it=0,at=(e,t)=>e.kind===t.kind&&e.seed===t.seed&&e.novaProfile===t.novaProfile,ot=e=>[e.seed,...e.origin].join(`/`),st=e=>K?.kind===e?K:Y.eventsOnly||!X.skyEventsAuto?void 0:H.get(e),dt=e=>te(e,e.sample?G:U);function ft(e,t){let n=new Map(t.filter(e=>e.kind===`birth`).map(e=>[ot(e),{event:e,phase:1}]));e&&n.set(ot(e),{event:e,phase:dt(e)});for(let[e,t]of B)n.has(e)||(u.clearTransient(t),B.delete(e),it++);let r=new Set(B.values());for(let[e,{event:t,phase:i}]of n){let n=t.seed/4294967296,a=4.1+1.45*n,o=B.get(e);if(o===void 0){for(o=0;r.has(o);)o++;r.add(o),B.set(e,o),u.setTransient(o,t.origin,a,.47+1.15*n)}let s=u.count+o,c=Math.fround(F(i,.32*10**(-.4*(a-6.6))));u.flux[s]!==c&&(u.flux[s]=c,it++)}}function _t(e){if(!z.length||Y.eventsOnly||X.diagnostic||je())return[];let t=et(.5,.5,e,{...X,lens:0}),n=e=>e.origin[0]*t[0]+e.origin[1]*t[1]+e.origin[2]*t[2];return(z.length>ht?z.slice().sort((e,t)=>n(t)-n(e)):z).filter(e=>!K||!at(e,K)).slice(0,ht)}function vt(e){if(a.isContextLost())return;requestAnimationFrame(vt);let i=1e3/Number(Me.fps[1][X.fps]);if(e+.1<nt)return;let o=$e?(e-$e)/1e3:0;$e=e,nt=nt>0&&e-nt<i?nt+i:e+i;let s=!document.hidden&&o<2?o:0,c=J.active;J.advance(s);let l=Math.tan(X.fov*Math.PI/360),h=J.active?v(J.time,l):null,g=Y.advance(Math.min(o,.1),o,c),x=X.frozen||c?0:s;G+=s,U+=x;for(let e=V.length-1;e>=0;e--){let t=V[e];(t.demo?G:U)-t.start>=1.22*t.duration&&V.splice(e,1)}K&&G>=K.start+K.duration&&(K=null);for(let[e,t]of H)U>=t.start+t.duration&&(ae(z,t),H.delete(e),e!==`dust`&&q());U-W>=15&&(z.length||H.size)&&q(),X.meteorAuto&&Ne()&&!Y.eventsOnly&&ce(x,()=>Pe(me(I))),X.skyEventsAuto&&!Y.eventsOnly&&!X.diagnostic&&!je()&&(le.dust(x,()=>Be(`dust`)),le.birth(x,()=>Be(`birth`)),le.supernova(x,()=>Be(`supernova`)));let S=r.clientWidth/Math.max(1,r.clientHeight),C=h?[]:_t(S),T=h?void 0:st(`birth`);(T||C.length||B.size)&&ft(T,C);let O=!h&&X.source===0&&X.mode===3&&Ye?et(Ye[0],Ye[1],innerWidth/innerHeight,X):null;if(u.advance(Y.time-Qe,O,X,Y.eventsOnly?u.count:0)&&it++,Qe=Y.time,e-Ze>200){let t=X.source===0?u.count.toLocaleString()+` 个 Gaia DR3 源 · `+u.affected+` 个活动源`:`旧版合成贴图仅用于对照`;Y.starInfo.textContent=u.describe(u.nearest)||t,Ze=e}let k=Math.min(X.scale*devicePixelRatio,_/innerWidth,_/innerHeight,ee[0]/innerWidth,ee[1]/innerHeight),A=Math.max(1,Math.round(innerWidth*k)),j=Math.max(1,Math.round(innerHeight*k));if((r.width!==A||r.height!==j)&&(r.width=A,r.height=j),Q!==X.distance){let e=Xe(X.distance);Ve=qe(X.distance),Je=Math.log((Math.PI/2-Ve)/$),a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,m),a.texImage2D(a.TEXTURE_2D,0,a.R32F,e.length,1,0,a.RED,a.FLOAT,e),d.setOpticalTable(e,X.distance),Q=X.distance}let M=X,N=h?-2.1+(X.starLimit+3.1)*h.magnitude:X.starLimit+1,te=M.longitude*Math.PI/180,P=M.latitude*Math.PI/180,F=Y.time*X.driftSpeed*.16,ne=X.drift*X.driftStrength*14e-5;function re(e){a.uniform2f(e.resolution,A,j),a.uniform3f(e.lookup,Ve,$,Je),a.uniform4f(e.orbit,Math.sin(te),Math.cos(te),Math.sin(P),Math.cos(P)),a.uniform1f(e.focal,l),a.uniform1i(e.lensOn,M.lens),a.uniform1f(e.tension,X.tension/100),a.uniform1f(e.driftTime,F),a.uniform4f(e.drift,ne,X.width*.02,X.turbulence/100,X.coherence/100),a.uniform4fv(e[`waves[0]`],Y.packed),a.uniform1i(e.waveCount,g),a.uniform1i(e.waveMode,X.motion),a.uniform4f(e.waveShape,X.radius*.02,X.amplitude*4e-4,X.speed,2*X.wavelength/innerHeight),a.uniform3f(e.waveTrain,X.count,X.damping*.02,X.asymmetry/100)}let ie=Y.eventsOnly&&!h?Fe.meteor:Z(X),oe=!h&&X.dawnRender===2&&X.lens&&Y.dawnVisible?Y.dawnView:0,se=Y.dawnVisible&&M.lens&&(h?h.dawn>0:X.diagnostic===0)&&X.dawnIntensity>0&&((ie&Fe.dawn)!==0||oe!==0),L=se&&X.dawnRender===2&&(ie&(Fe.stars|Fe.dust))===0,fe=Y.eventsOnly&&K?.kind===`birth`&&X.source===0;if(X.source===0&&((ie&Fe.stars)!==0||L||fe)&&(h?h.stars>0||se:X.diagnostic===0)&&X.stars>0){let e=[A,j,X.scale,te,P,M.fov,X.distance,M.lens,it,fe,N,X.starCore,X.starLimit,X.haloRadius,X.haloStrength,X.starSize,X.bloom,X.bloomThreshold,X.tension,ne,X.width,X.turbulence,X.coherence,ne?F:0,g,...g?[...Y.packed,X.motion,X.radius,X.amplitude,X.speed,X.wavelength,X.count,X.damping,X.asymmetry,innerHeight]:[]].join(`/`);e!==rt&&(d.draw(A,j,M,re,fe,void 0,N),rt=e)}if(X.debug&&Y.setRenderInfo((d.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+d.format),a.viewport(0,0,A,j),a.useProgram(p),re(E),a.uniform1i(E.useCatalog,Number(X.source===0)),a.uniform3f(E.entranceLight,h?.dust??1,h?.stars??1,h?.dawn??1),h){let e=y(h,l),r=y(v(Math.max(0,J.time-n),l),l),i=e.depth<t[t.length-1]?h.field:0;a.uniform3f(E.entranceCamera,e.depth,r.depth,i),a.uniform4f(E.entranceView,e.sinPitch,e.cosPitch,r.sinPitch,r.cosPitch),a.uniform4f(E.entranceLens,e.aperture,r.aperture,h.cloud,h.shadowScale),a.uniform4f(E.entranceBeacon,h.beacon,h.flare,h.collapse,h.envelope),a.uniform4f(E.entrancePrism,b(e,l),h.reflections,h.coolGlare,h.sinceEntry),a.uniform3f(E.entranceOptics,h.shadow,h.bending,h.streak)}else a.uniform3f(E.entranceCamera,0,0,0),a.uniform4f(E.entranceView,0,1,0,1),a.uniform4f(E.entranceLens,0,0,0,1),a.uniform4f(E.entranceBeacon,0,0,0,0),a.uniform4f(E.entrancePrism,1,0,0,0),a.uniform3f(E.entranceOptics,1,1,0);if(a.uniform1i(E.eventStarOnly,Number(fe)),a.uniform4f(E.gravityTarget,O?.[0]??0,O?.[1]??0,O?.[2]??0,O?X.influence*Math.PI/180:0),a.uniform1f(E.dustPull,X.dustResponse*X.attraction*3e-5),a.uniform1f(E.cssHeight,innerHeight),a.uniform2f(E.rim,X.rim/100,X.thickness),a.uniform4f(E.grade,2**X.exposure,X.contrast,X.warmth*.0018,X.galaxy),a.uniform3f(E.galaxyStyle,2**X.galaxyExposure,X.galaxyContrast,X.galaxyBand/100),a.uniform3f(E.starStyle,X.stars,X.starSize/100,X.bloom/100),a.uniform1i(E.layers,ie),a.uniform1i(E.diagnostic,h?0:X.diagnostic),a.uniform3f(E.filamentLight,0,0,0),a.uniform4f(E.dawnLight,0,0,0,0),a.uniform1i(E.dawnView,X.diagnostic||h?0:oe),a.uniform4f(E.lensedDawnStyle,0,0,0,0),se){let e=Y.dawn.sample(M),t=f[e.source];if(X.dawnRender===2){let n=Ae(X,t,e.longitude,e.seconds);a.uniform4f(E.lensedDawnShape,...n.axis,n.arc,n.tangent),a.uniform4f(E.lensedDawnStyle,n.gain,n.coreGain,n.scatterGain,n.asymmetry),a.uniform4f(E.lensedDawnEdge,n.coreWidth,n.radial,n.softness,n.tint),a.uniform3f(E.lensedDawnDetail,n.background,n.detail,n.phase)}else if(X.dawnRender===1){let n=ke(X,t,e.longitude,e.seconds),r=Te(e.longitude,X.dawnMode===0?0:X.dawnObserver/100),i=n.arc/.58*(.66+.5*n.horizontal),o=Math.max(.012,r.left*i*(1-.5*n.aspect)),s=Math.max(.012,r.right*i*(1+.5*n.aspect));a.uniform4f(E.filamentShape,...n.axis,o,s);let c=1.7+e.seconds;a.uniform3f(E.filamentLight,n.energy*r.fire,r.opening,n.warmth),a.uniform1f(E.filamentTime,c),Ee(D,X.dawnFilamentDensity,r.opening,c),a.uniform4fv(E[`tracks[0]`],D)}else{let n=ke(X,t,e.longitude,e.seconds);a.uniform4f(E.dawnShape,...n.axis,n.arc,n.horizontal),a.uniform4f(E.dawnLight,n.energy,n.halo,n.softness,n.aspect),a.uniform4f(E.dawnEdge,n.core,n.radial,n.tint[0],n.tint[1]),a.uniform1f(E.dawnBlue,n.tint[2])}}let R=0;if(!h&&Ne()&&(!Y.eventsOnly||!K))for(let e of V){if(Y.eventsOnly&&!e.demo)continue;let{magnitude:t,colorIndex:n,flux:r}=e.photometry;ue.set([...e.origin,0,...e.tangent,0,((e.demo?G:U)-e.start)/e.duration,e.run,e.bow,0,t,n,r,X.starCore],R++*16)}a.uniform1i(E.meteorCount,R);let pe=2*Math.tan(X.fov*Math.PI/360)/innerHeight;R&&(a.uniform4fv(E[`meteorData[0]`],ue,0,R*16),a.uniform1f(E.meteorPixel,pe)),w.forEach((e,t)=>{let n=h?void 0:st(e);if(n){if(de.set([...n.origin,dt(n)],t*4),e===`birth`&&X.source===0){let e=3*(u.count+B.get(ot(n)));de.set(u.direction.subarray(e,e+3),t*4)}xe.set(ze(n),t*4)}else de[t*4+3]=-1}),a.uniform4fv(E[`skyEvents[0]`],de),a.uniform4fv(E[`skyStyle[0]`],xe);let he=h?void 0:st(`supernova`);a.uniform1i(E.novaProfile,he?.novaProfile??1);let ge=de[11];if(he?.novaProfile===3&&ge>.041&&ge<.071){let e=Math.min(1,(ge-.041)/.012),t=Math.max(0,1-(ge-.053)/.018),n=d.flashPosition(he.origin,A,j,M);a.uniform3f(E.novaFlare,n?.[0]??0,n?.[1]??0,n?.47*e*e*t*t:0)}else a.uniform3f(E.novaFlare,0,0,0);let _e=0;for(let e of C)(e.kind!==`birth`||X.source!==0)&&Se.set([...e.origin,e.kind===`birth`?1:2+e.novaProfile,...ze(e)],_e++*8);a.uniform1i(E.skyMemoryCount,_e),_e&&a.uniform4fv(E[`skyMemory[0]`],Se,0,_e*8),a.uniform1f(E.eventPixel,pe),a.uniform1i(E.eventDemo,K?w.indexOf(K.kind)+1:0),a.drawArrays(a.TRIANGLES,0,3)}requestAnimationFrame(vt)}var vt=document.querySelector(`#universe`),yt=document.querySelector(`#startup-status`);async function bt(){try{await _t(vt),yt.hidden=!0}catch(e){console.error(e),yt.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,yt.hidden=!1}}vt.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),yt.hidden=!1,yt.textContent=`正在等待图形设备恢复…`}),vt.addEventListener(`webglcontextrestored`,()=>location.reload()),bt();