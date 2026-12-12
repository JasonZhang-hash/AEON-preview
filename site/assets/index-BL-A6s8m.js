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

vec3 gradeScene(vec3 light) {
  light *= grade.x * vec3(1.0+grade.z,1.0,1.0-grade.z);
  light = pow(max(light,vec3(0)),vec3(grade.y));
  return displayRGB(1.0 - exp(-light));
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
  vec3 rayDx = vec3(0.0), rayDy = vec3(0.0);
  if (meteorCount>0) { rayDx=dFdx(ray); rayDy=dFdy(ray); }
  vec2 uv = skyUV(ray);
  vec3 gasRay = dustDirection(ray);
  vec2 gasUV = skyUV(gasRay);
  vec2 dx = dFdx(gasUV), dy = dFdy(gasUV);
  dx.x -= round(dx.x); dy.x -= round(dy.x);
  vec2 dustStretch = vec2(1.0, 1.0 / galaxyStyle.z);
  float edge = max(fwidth(gap),1e-7);
  float captured=lensOn ? (1.0-smoothstep(-.5*edge,.5*edge,gap)) : 0.0;
  float mask=1.0-captured;
  vec3 foregroundDisplay=vec3(0.0);

  vec3 display;
  if (dawnView != 0) {
    vec3 isolated = lensedDawn(screen,shadowRadius,gap,dx,dy);
    display = displayRGB(1.0 - exp(-3.0*isolated));
  } else if (diagnostic != 0) {
    display = opticalDebug(screen,dx*dustStretch,dy*dustStretch);
  } else {
    vec3 light = vec3(0);
    vec3 foreground = vec3(0);
    vec3 nebulaLight = vec3(0);
    vec3 diffuseSky = vec3(0.0);
    if ((layers & 2) != 0 && entranceLight.x>0.0) {
      diffuseSky = entranceLight.x * diffuseLight(gasRay,sampleScreen,dx,dy);
      light += diffuseSky;
    }
    if (((layers & 1) != 0 || eventStarOnly) && starStyle.x > 0.0 && entranceLight.y>0.0) {
      vec3 stars = useCatalog ? texelFetch(starField,ivec2(gl_FragCoord.xy),0).rgb
                              : legacyStars(uv,dx,dy,length(gl_FragCoord.xy - 0.5 * resolution));
      light += stars * starStyle.x * entranceLight.y;
    }
    if (!lensOn || gap >= 0.0) {
      for (int i=0;i<meteorCount;i++) light += meteorRadiance(ray,i*4,rayDx,rayDy);
      if (skyMemoryCount>0 || skyEvents[0].w>=0.0 || skyEvents[1].w>=0.0 || skyEvents[2].w>=0.0 || skyEvents[3].w>=0.0) {
        light+=skyEventRadiance(ray,diffuseSky);
        if(skyEvents[0].w>=0.0) {
          vec4 dust=skyDust(sceneRay(screen,false),diffuseSky);
          light=light*dust.a+dust.rgb;
        }
      }
    }
    if (lensOn) light *= 1.0 + entranceOptics.y * rim.x * exp(-abs(gap) * cssHeight / (2.0 * rim.y));
    if (lensOn && (layers & 4) != 0 && dawnLight.x > 0.0) light += entranceLight.z * dawnRadiance(screen, shadowRadius, gap, edge);
    if (lensOn && (layers & 4) != 0 && gap >= 0.0 && filamentLight.x > 0.0) {
      DawnStyle style = DawnStyle(filamentShape.xy, filamentShape.zw, filamentLight.x,
        filamentLight.y, filamentLight.z, filamentTime);
      light += entranceLight.z * dawnEffect(screen / shadowRadius, 2.0 / (resolution.y * shadowRadius), style, 0);
    }
    if (lensedDawnStyle.x > 0.0) light += entranceLight.z * lensedDawn(screen,shadowRadius,gap,dx,dy);
    float transmission = 1.0;
    if (entranceCamera.z>0.0 || entranceBeacon.w>0.0) {
      vec3 worldRay=entranceRay(screen,entranceLens.x,entranceView.xy);
      if (entranceBeacon.w>0.0) {
        vec4 nebula=closeEntranceNebula(normalize(worldRay),captured);
        transmission=nebula.a;
        nebulaLight=nebula.rgb;
      }
      if (entranceCamera.z>0.0) foreground+=crossingEntranceStars(screen,worldRay);
    }
    light*=transmission;
    if (entranceCoreVisible && (entranceBeacon.x>0.0 || entranceBeacon.y>0.0 || entrancePrism.y>0.0)) {
      foreground+=entranceStarlight(screen)*sqrt(transmission);
    }
    display=gradeScene(light+(nebulaLight+foreground));
    // The growing shadow removes gas on the covered subsamples only. The
    // uncovered edge retains the live volume and the authored core cutoff.
    if (mask<1.0 && (entranceBeacon.w>0.0 || (entranceCoreVisible && entranceBeacon.x>0.0))) {
      float gasCapture=entranceCaptureNebula ? smoothstep(0.0,.16,entranceOptics.x) : 0.0;
      foregroundDisplay=gradeScene(nebulaLight*(1.0-gasCapture)+foreground);
    }
    if ((layers & 8) != 0) {
      vec3 vectors = clamp(vec3(abs(shift.x),abs(shift.y),length(shift)) * 50.0, 0.0, 1.0);
      float opacity = (layers & 23) == 0 ? 1.0 : .35;
      display += (1.0 - display) * vectors * opacity;
    }
  }
  color = vec4(mix(foregroundDisplay,display,mask),1.0);
}
`,t={absorption:`星云吸收`,focus:`星核聚光`,extinction:`星核熄灭`,shadow:`暗影形成`,dust:`银河尘带`,lens:`透镜形成`,stars:`恒星显现`,retreat:`镜头拉远`},n={balanced:`平滑过渡`,soft:`柔和起止`,early:`前段较快`,late:`后段较快`,linger:`末段加速`,infall:`分段内落`},r=Object.keys(t),i=Object.keys(n),a={pause:.62,tracks:{absorption:{start:12.75,end:21.8,curve:`infall`},focus:{start:16.8,end:19.1,curve:`late`},extinction:{start:19.1,end:19.55,curve:`soft`},shadow:{start:19.25,end:20.3,curve:`early`},dust:{start:17.5,end:23,curve:`soft`},lens:{start:18,end:22.2,curve:`early`},stars:{start:19.8,end:23.5,curve:`balanced`},retreat:{start:20.4,end:25.85,curve:`soft`}}};function o(e){return Math.max(e.tracks.retreat.start,e.tracks.extinction.end+e.pause)}var s=e=>Math.max(0,Math.min(1,e)),c=e=>e*e*(3-2*e),l=(e,t,n)=>s((e-t)/(n-t));function u(e,t){if(t=s(t),t===0||t===1)return t;let n=c(t);switch(e){case`balanced`:return n;case`soft`:return t*t*t*(10-15*t+6*t*t);case`early`:return n*(2-n);case`late`:return n*n;case`linger`:return c(t*t*t);case`infall`:return .13*c(l(t,0,.368))+.34*c(l(t,.276,.785))+.53*u(`linger`,l(t,.765,1))}}function d(e,t,n=e.start){return u(e.curve,l(t,n,e.end))}var f=`aeon:entrance-timing:v1`,p=12.75,m=25.95;function h(e){if(!Number.isFinite(e.pause)||e.pause<0||e.pause>2)return`停顿时长须为 0–2 秒`;for(let n of r){let{start:r,end:a,curve:o}=e.tracks[n];if(!Number.isFinite(r)||!Number.isFinite(a)||r<12.75||a>25.95||a-r<.09999)return t[n]+`须在 12.75–25.95 秒内，且至少持续 0.10 秒`;if(!i.includes(o)||o===`infall`&&n!==`absorption`)return t[n]+`的缓动曲线无效`}return e.tracks.retreat.end-o(e)<.09999?`拉远结束时间须晚于熄灭和停顿结束，并留出至少 0.10 秒`:``}function g(e){return JSON.stringify({version:2,...e},null,2)}function _(e){let n=JSON.parse(e);if(n?.version!==1&&n?.version!==2||!n.tracks||typeof n.pause!=`number`)throw Error(`时序预设格式无效`);let i=structuredClone(a);i.pause=n.pause;for(let e of r){if(n.version===1&&e===`stars`)continue;let r=n.tracks[e];if(!r||typeof r.start!=`number`||typeof r.end!=`number`||typeof r.curve!=`string`)throw Error(`时序预设缺少 `+t[e]);i.tracks[e]={start:r.start,end:r.end,curve:r.curve}}let o=h(i);if(o)throw Error(o);return i}var v=2,y=26,b=[3.2,6.14,9.08,12.02,14.96,17.9],x=1/32,S=y*60,C=1.18,w=18.46,T=27.4,E=.06,D=.45,O=2.7,k=4.7,A=7.38,j=8.27,M=10.27,N=8.37,P=20.7;o(a)+.7;var F=1.12,I=Math.tan(62*Math.PI/360),L=1-2*Math.atan(I*F)/Math.PI,R=.245,z=e=>Math.max(0,Math.min(1,e)),B=(e,t,n)=>{let r=z((n-e)/(t-e));return r*r*(3-2*r)};function ee(e,t,n){let r=z((n-e)/(t-e));return(t-e)*r*r*r*(1-.5*r)+Math.max(0,n-t)}var te=.78,V=C/(ee(E,D,j)-ee(O,j,j));function H(e){let t=Math.min(e,M),n=ee(E,D,t),r=te*ee(O,k,t),i=1.78*ee(k,M,t);return V*(n+r-i)}var U=H(M);function ne(e,t,n,r=a){let i=r?o(r):20,s=i+Math.min(.7,(y-i)*.22),c=y-s,l=z((e-s)/c),d=u(`soft`,l),f=l*l*l*l*(2.5-3*l+l*l),p=n*5.6+.5*t*(s-P),m=t*c;return{offset:(d-1)*p+(f-.5)*m,travel:d*p+f*m}}function W(e){let t=e<A,n=t?k:A,r=(t?A:M)-n,i=z((e-n)/r),a=i*i*(3-2*i);return t?L*a+R*r*i*i*(i-1):L+(1-L)*a+R*r*i*(1-i)*(1-i)}function re(e){if(e===I)return A;let t=1-2*Math.atan(e*F)/Math.PI,n=k,r=M;for(let e=0;e<42;e++){let e=(n+r)*.5;W(e)<t?n=e:r=e}return(n+r)*.5}var G={pause:.45,tracks:{...a.tracks,dust:{...a.tracks.dust,curve:`balanced`},retreat:{...a.tracks.retreat,start:20}}};function K(e,t,n){let{absorption:r,focus:i,extinction:a,shadow:s,dust:c,lens:l,stars:f,retreat:p}=t.tracks,m=d(i,e),h=d(a,e),g=d(s,e),_=.42*d(l,e)+.58*g,v=d(c,e),y=n?u(`early`,v):d(f,e);return{mass:_,shadow:g,collapse:.26*B(14.65,16.8,e)+.62*m+.12*h,envelope:(1-.33*m)*(1-h),coreGain:(1+1.62*m)*(1-h),infall:d(r,e),dust:v,stars:.2*B(16,18.75,e)+.8*(n?u(`soft`,v):y),magnitude:y,retreat:d(p,e,o(t)),rim:d({start:s.start,end:Math.max(22.96,s.end),curve:`soft`},e),dawn:d({start:s.start,end:Math.max(25.9,s.end),curve:`late`},e)}}function ie(e,t=I,n=a){let r=e-v,i=B(N,13.55,r),o=W(e),s=re(t),c=e-s,l=B(-.8,-.16,c),{retreat:u,coreGain:d,infall:f,...p}=K(e,n??G,n===null),m=1+.32*B(11.9,15.6,r)*(1-u),h=.31*(1-B(.02,.36,c))+.69*2**(-Math.max(0,c-.05)/2.08),g=.08+.92*2**(-Math.max(0,c-.06)/.76);return{depth:H(e)+(w-U)*i-5.6*u,pitch:(o-1)*Math.PI/2,focalScale:1+.1200000000000001*(1-i)-.092*Math.sin(Math.PI*i),field:(1-.25*B(-1.7,-.23,c))*(1-.4*B(s-v+.56,9.069999999999999,r))*(1-B(.83,.985,i)),...p,zoom:m,flare:l*(1-B(N,14.9,r)),reflections:B(k,5.0600000000000005,e)*B(-2.98,-1.3,c)*(1-B(8.45,14.6,r)),coolGlare:B(-.38,-.145,c)*(1-B(-.065,.065,c)),whiteHalo:B(-.12,.015,c)*h,sinceEntry:c,streak:B(.013,.111,c)*g*(1-B(8.42,12.75,r)),beacon:l*d,push:i,infall:f,nebula:f<1?B(.08,.88,i):0}}function ae(e,t){let n=Math.min(1.9,t+.18);return n+(t+1-n)*e}function oe(e,t){let n=t*e.focalScale/e.zoom,r=e.pitch;return{aperture:n,depth:e.depth,sinPitch:Math.sin(r),cosPitch:Math.cos(r)}}function se(e,t){return T/(T-e.depth)*(t/e.aperture)}function ce(e,t){let n=e?0:y,r=e?`playing`:`idle`;function i(e){Number.isFinite(e)&&(n=Math.min(S,Math.max(0,Math.round(e)))/60,r=`paused`,t())}return{get time(){return n},get frame(){return Math.round(n*60)},get state(){return r},get active(){return r!==`idle`},seek:i,step(e){i(Math.round(n*60)+e)},toggle(){r===`playing`?r=`paused`:((r===`idle`||n===y)&&(n=0),r=`playing`,t())},skip(){n=y,r=`idle`},advance(e){if(r===`idle`)return e;if(r===`paused`)return 0;let t=Math.min(e,y-n);return n+=t,n===y&&(r=`idle`),e-t}}}var le=`uniform vec3 entranceCamera; // travel, previous travel, foreground gain
uniform vec4 entranceView; // pitch sine and cosine at the current and previous exposure
uniform vec2 entranceLens; // current and previous field slope
uniform vec2 entranceOrbit; // sine and cosine of the closing horizontal camera arc
uniform vec4 entranceBeacon; // core gain, wide scatter, collapse progress, close nebula gain
uniform vec3 entranceTransport; // infall, forward approach, luminous stellar envelope
uniform vec4 entrancePrism; // magnification, reflections, cool exposure, seconds from image entry
uniform float entranceDepths[6];
uniform float entranceSubjectDepth;
uniform vec4 entranceOptics; // capture cue, rim gain, streak, white halo
uniform bool entranceCoreVisible;
uniform bool entranceCaptureNebula;

vec2 introHash(vec2 cell) {
  vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xx+p.yz)*p.zy);
}
vec3 entranceRay(vec2 p, float slope, vec2 pitch) {
  vec2 vertical=vec2(p.y*slope,1.0);
  return vec3(p.x*slope,pitch.y*vertical.x+pitch.x,pitch.y-pitch.x*vertical.x);
}

vec4 nebulaHash(vec4 lattice) {
  vec4 p=fract(lattice*.1031);
  p*=p+33.33;
  return fract(p*(p+p));
}

float nebulaNoise(vec3 p) {
  vec3 cell=floor(p);
  vec3 f=fract(p);
  f=f*f*(3.0-2.0*f);
  float seed=dot(cell,vec3(1.0,157.0,113.0));
  vec4 face=seed+vec4(0.0,1.0,157.0,158.0);
  vec4 corners=mix(nebulaHash(face),nebulaHash(face+113.0),f.z);
  return mix(mix(corners.x,corners.y,f.x),mix(corners.z,corners.w,f.x),f.y);
}

// Accumulate emission and extinction along the sightline through a bounded
// cloud in world space. Camera travel changes the rays through the same gas.
vec4 closeEntranceNebula(vec3 ray,float occultation) {
  const vec3 axes=vec3(3.54,2.92,3.94);
  const vec3 offset=vec3(.17,.10,.34);
  const mat2 rotation=mat2(.91,.414,-.414,.91);
  // Turn the sightline and the observation point around the same subject.
  // The central object stays fixed while the nearby gas shows orbital parallax.
  mat2 turn=mat2(entranceOrbit.y,-entranceOrbit.x,entranceOrbit.x,entranceOrbit.y);
  vec3 eye=vec3(0.0,0.0,entranceCamera.x-entranceSubjectDepth);
  eye.xz=turn*eye.xz;
  ray.xz=turn*ray.xz;
  vec3 origin=(eye-offset)/axes;
  vec3 direction=ray/axes;
  float a=dot(direction,direction);
  float b=dot(origin,direction);
  float c=dot(origin,origin)-1.0;
  float discriminant=b*b-a*c;
  if (discriminant<=0.0 || b>=0.0) return vec4(0.0,0.0,0.0,1.0);

  float root=sqrt(discriminant);
  float nearHit=max(0.0,(-b-root)/a);
  float farHit=(-b+root)/a;
  const int steps=22;
  float stepLength=(farHit-nearHit)/float(steps);
  vec3 p=origin+direction*(nearHit+.5*stepLength);
  vec3 stepVector=direction*stepLength;
  vec3 sum=vec3(0.0);
  float transmission=1.0;
  float travel=entranceTransport.x;
  float fallDistance=travel*(10.0+1.8*travel*travel*travel);
  float starLight=entranceTransport.z;
  float captureRadius= lensOn ? tan(lookup.x)*(entranceSubjectDepth-entranceCamera.x)*.88 : 0.0;
  // Once the source is lost, gas on almost radial sightlines is strongly
  // dimmed. Oblique foreground filaments can still graze the growing limb.
  float axialFall=length(cross(eye,ray))/max(.001,captureRadius);
  float escapeGain=mix(1.0,smoothstep(.21,.92,axialFall),
    occultation*smoothstep(.19,.32,entranceOptics.x));
  float pinch=smoothstep(.08,.53,entranceBeacon.z);
  for (int i=0;i<steps;i++,p+=stepVector) {
    vec3 fromStar=p*axes+offset;
    float radius2=dot(fromStar,fromStar);
    float proximity=1.0/(1.0+.43*radius2);

    // Integrate dr/dt proportional to -1/sqrt(r). Broad angular sectors fall
    // at different rates, while the weak inherited angular motion trails behind.
    float radius=sqrt(radius2);
    vec3 folded=p;
    float compression=1.0;
    if (travel>0.0) {
      vec3 radial=fromStar/max(.08,radius);
      float sector=nebulaNoise(radial*1.64+vec3(3.4,6.2,1.9));
      float originalRadius=pow(radius*sqrt(radius)+fallDistance*(.79+.33*sector),2.0/3.0);
      float twist=-.73*(inversesqrt(radius+.23)-inversesqrt(originalRadius+.23));
      twist*=1.0-.24*radial.z;
      float s=sin(twist), c=cos(twist);
      vec3 earlier=radial*originalRadius;
      earlier.xy=mat2(c,s,-s,c)*earlier.xy;
      folded=(earlier-offset)/axes;
      float squeeze=originalRadius/max(.23,radius);
      compression=clamp(squeeze*sqrt(squeeze),1.0,4.4);
    }
    float edge=1.0-smoothstep(.53,1.0,dot(folded,folded));
    if (edge<=0.0) continue;
    vec3 q=vec3(rotation*folded.xy,folded.z);
    // Broad curls fold the dense knots and fine wisps together.
    vec3 warp=vec3(nebulaNoise(q*2.7+vec3(4.2,7.3,.7)),
                   nebulaNoise(q*2.4+vec3(1.7,3.5,8.4)),
                   nebulaNoise(q*3.1+vec3(9.4,1.8,5.1)))-.5;
    vec3 gas=q+vec3(.62,.57,.45)*warp;
    vec3 inner=(gas-vec3(-.10,-.04,-.07))*vec3(1.45,1.84,1.13);
    float body=1.0-smoothstep(.12,.95,dot(inner,inner));
    vec3 plume=(gas-vec3(.49,.20,.18))*vec3(1.65,2.15,1.39);
    float wing=1.0-smoothstep(.06,.88,dot(plume,plume));
    vec3 tail=(gas-vec3(.11,-.39,-.34))*vec3(1.84,2.61,1.62);
    float spray=1.0-smoothstep(.04,.84,dot(tail,tail));

    float folds=nebulaNoise(gas*vec3(6.0,8.2,5.1)+vec3(1.7,6.4,8.5));
    float grains=nebulaNoise(gas*vec3(13.6,18.3,10.9)+vec3(.1,5.9,11.3));
    float knots=smoothstep(.41,.81,.68*folds+.32*grains);
    float ridge=1.0-abs(2.0*nebulaNoise(gas*vec3(5.5,15.0,8.0)+vec3(8.0,4.1,3.5))-1.0);
    float fibers=ridge*ridge*ridge*ridge*smoothstep(.39,.68,folds);
    // A thin foreground fold is picked up before the deeper strands. Both
    // are sampled in the gas's rest coordinates so perspective and infall
    // carry the same features through the entire shot.
    float front=1.0-smoothstep(-.63,-.20,folded.z);
    float foldLine=gas.y+.19+.42*gas.x+.38*(folded.z+.48);
    float frontStrand=front*exp2(-48.0*foldLine*foldLine)*(.24+.76*fibers);
    float bodyDensity=(.76*body+.58*wing+.37*spray)*(.015+.87*knots+.53*fibers)
                      +.64*frontStrand;
    float density=edge*bodyDensity*mix(1.0,compression,.38+.37*pinch);
    float early=smoothstep(.10,.43,entranceTransport.y);
    float deep=smoothstep(.27,.88,entranceTransport.y);
    float reveal=mix(deep,early,smoothstep(.08,.83,front));

    // A cold, recessed dust lane cuts into the illuminated face.
    float lane=gas.y+.27*gas.x+.15*sin(5.2*gas.x+2.8*gas.z)+.16*warp.x;
    float dust=exp2(-36.0*lane*lane)*smoothstep(-.11,.36,-gas.x+.28*gas.z);
    float fade=1.0-.88*dust;
    // Foreground strands remain luminous while rear rays are captured.
    float behind=smoothstep(-.30,.15,fromStar.z+.64*captureRadius);
    float sink=smoothstep(max(0.0,captureRadius-.12),captureRadius+.12,radius);
    float visible=(1.0-occultation*behind)*mix(1.0,sink,smoothstep(.025,.175,captureRadius));
    float tau=density*visible*(.76+.91*dust)*stepLength;
    float opacity=1.0-exp(-tau);
    float hue=smoothstep(-.49,.62,gas.x+.25*gas.y+.23*gas.z+.46*warp.z);
    vec3 tint=mix(vec3(.91,.55,.31),vec3(.50,.44,.59),hue);
    float illumination=1.0/(1.0+.59*radius2);
    tint=mix(tint,vec3(.95,.86,.74),.55*illumination*starLight);
    tint=mix(tint,vec3(.67,.53,.38),.64*entranceOptics.x);
    float glow=(.086+illumination*(.39+.18*min(2.5,entranceBeacon.x))*starLight)*fade;
    glow+=.29*frontStrand*starLight*(1.0-.66*travel);
    glow*=.53+.64*fibers+.35*knots;
    float approachEdge=1.0-smoothstep(.04,.89,max(0.0,radius-captureRadius));
    glow+=.32*pinch*(compression-1.0)*proximity*(.22+.78*fibers)*fade*starLight;
    glow+=.32*entranceOptics.x*approachEdge*(.12+.88*fibers)*fade;
    sum+=transmission*opacity*tint*glow*reveal;
    transmission*=1.0-opacity;
    if (transmission<.035) break;
  }
  float gain=entranceBeacon.w;
  return vec4(sum*(gain*escapeGain),mix(1.0,transmission,gain));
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
    // Thin the distant sheets, whose projection otherwise makes the lower
    // frame read as a flat carpet during the initial rise.
    float population=mix(.267,.032,band/5.0)*(1.0-.53*smoothstep(.75,4.6,band));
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

// An aperture image has a translucent face and a softer edge.
float entranceGhostDisc(vec2 offset,float radius,float edgeWidth) {
  float r=length(offset)/radius;
  float face=1.0-smoothstep(.47,1.05,r);
  float edge=(r-.84)/edgeWidth;
  return .68*face+.32*exp2(-edge*edge);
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
  float capReveal=smoothstep(-2.49,-1.81,sinceEntry);
  float x=screen.x;
  float y=screen.y;
  float capY=-.61+.115*smoothstep(-1.89,-1.28,sinceEntry)
                  -.20*smoothstep(-1.16,-.36,sinceEntry)-.31*x*x;
  float fromCap=y-capY;
  float cap=fromCap/mix(.39,.085,smoothstep(-.06,.07,fromCap));
  float capLight=exp2(-cap*cap-1.88*x*x);
  vec3 light=vec3(.49,.48,.45)*capLight*.040*pre*capReveal;

  // A soft patch near the upper edge is an independent reflection.
  vec2 teal=vec2(x/.31,(y-.20-.16*smoothstep(-2.80,-1.90,sinceEntry)
                              +.12*smoothstep(-1.65,-.70,sinceEntry))/.14);
  light+=vec3(.13,.38,.36)*exp2(-dot(teal,teal))*.025*pre;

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

  // A diffuse rose reflection appears under the blue flash.
  float rose=smoothstep(-.29,-.125,sinceEntry)*(1.0-smoothstep(.035,.23,sinceEntry));
  vec2 rosy=vec2(x/.39,(y+.91-.075*warm)/.21);
  light+=vec3(.67,.35,.39)*exp2(-dot(rosy,rosy))*.061*rose;
  // Three overlapping aperture images travel along the vertical optical axis.
  if (sinceEntry>.042 && sinceEntry<1.08) {
    float slip=1.0-offAxis;
    vec2 upperGhost=vec2(x,y-(-.145+.39*slip));
    vec2 middleGhost=vec2(x,y-(-.37+.56*slip));
    vec2 lowerGhost=vec2(x,y-(-.72+.75*slip));
    float upper=smoothstep(.085,.27,sinceEntry)*(1.0-smoothstep(.49,1.08,sinceEntry));
    float middle=smoothstep(.052,.20,sinceEntry)*(1.0-smoothstep(.40,.89,sinceEntry));
    float lower=smoothstep(.042,.23,sinceEntry)*(1.0-smoothstep(.36,.74,sinceEntry));
    light+=vec3(.52,.24,.22)*upper*.033*entranceGhostDisc(upperGhost,.112+.015*slip,.28);
    light+=vec3(.47,.41,.18)*middle*.039*entranceGhostDisc(middleGhost,.160+.027*slip,.24);
    light+=vec3(.70,.31,.15)*lower*.043*entranceGhostDisc(lowerGhost,.227+.034*slip,.22);
  }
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
  float sinceEntry=entrancePrism.w;
  float whiteHalo=entranceOptics.w;
  float haloRadiance=whiteHalo*whiteHalo*shine;
  float resolvedStar=.0067+.0036*whiteHalo+.0175*approach*approach;
  float coreRadius=max(.73*pixel,mix(resolvedStar,.0021,collapse));
  float core=entranceMoffat(r2,coreRadius,2.35);
  float haloRadius=mix(.087,.065,smoothstep(.16,1.90,sinceEntry))+.024*focusWake;
  float skirt=2.0*entranceMoffat(r2,haloRadius,1.73)
             +.29*entranceMoffat(r2,.169+.044*approach,2.20);
  float coolExposure=entrancePrism.z;
  vec3 color=mix(vec3(1.0,.955,.875),vec3(.65,.83,1.0),coolExposure);
  float redshift=smoothstep(.61,1.0,collapse)*smoothstep(.09,.32,entranceOptics.x);
  color=mix(color,vec3(1.0,.38,.14),redshift*.86);
  vec3 light=color*core*10.2*entranceBeacon.x*(1.0-.28*redshift);
  // The existing stellar light tightens before the center loses visibility.
  float pinch=smoothstep(.08,.42,collapse)*(1.0-smoothstep(.53,.91,collapse));
  float compressed=entranceMoffat(r2,mix(.065,.011,collapse),1.86);
  light+=vec3(1.0,.68,.50)*compressed*.32*pinch*entranceBeacon.x;
  light+=mix(vec3(1.0,.94,.89),vec3(.75,.88,1.0),coolExposure)*skirt*haloRadiance;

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
  light+=vec3(.85,.93,1.0)*smear*.21*haloRadiance*(1.0-.66*approach);
  float veil=.058*entranceMoffat(r2,.52,2.25)+.027*entranceMoffat(r2,1.10,2.35);
  light+=mix(vec3(.90,.85,.78),vec3(.56,.72,1.0),coolExposure)*veil*shine*(.07+.93*whiteHalo*whiteHalo);
  // A wide pale reflection peaks first, then gives way to a more localized blue wash.
  float pale=smoothstep(-.70,-.305,sinceEntry)*(1.0-smoothstep(-.220,-.127,sinceEntry));
  vec2 paleXY=d*vec2(1.10,.82);
  float paleDistance=dot(paleXY,paleXY);
  float wideSpill=entranceMoffat(paleDistance,.79,2.03);
  float grazingHead=entranceMoffat(paleDistance,.43,1.80);
  light+=vec3(.68,.76,.83)*(.064*wideSpill+.184*grazingHead)*pale;
  vec2 blueXY=d*vec2(1.05,.83);
  float blueSpill=entranceMoffat(dot(blueXY,blueXY),.66,1.87);
  light+=vec3(.30,.54,.95)*blueSpill*.112*coolExposure;
  vec2 hot=d+vec2(.027,-.021)*clamp(fieldRadius+.28,0.0,1.0);
  vec2 cool=d-vec2(.033,.012)*clamp(fieldRadius+.32,0.0,1.0);
  light+=haloRadiance*(vec3(.84,.49,.29)*.051*entranceMoffat(dot(hot,hot),.065,2.4)
              +vec3(.27,.56,.80)*.038*entranceMoffat(dot(cool,cool),.142,2.3));

  return light+entrancePrismLight(screen,source,approach);
}
`,ue=`vec3 stellarTint(float colorIndex) {
  return mix(vec3(.69,.82,1.0), vec3(1.0,.78,.57), clamp((colorIndex+.35)/2.2,0.0,1.0));
}
float stellarCore(float magnitude, float scale) {
  return mix(.72,2.28,smoothstep(0.0,4.8,6.6-magnitude))*scale;
}
`,de=[`dust`,`birth`,`supernova`,`echo`],q=518400,fe={meteor:.7,dust:60,birth:q/2.4,supernova:q},pe={dust:17,birth:4500,supernova:7200,echo:3300},me={dust:16,birth:18,supernova:30,echo:21},J=[`远观光变`,`不对称抛射`,`撞击周围气体`,`流体抛射`];function Y(e,t){return-t*Math.log1p(-Math.max(2**-52,Math.min(1-2**-52,e)))}function he(e,t){let n=Y(t(),e);return(r,i)=>{for(n-=r;n<=0;)i(),n+=Y(t(),e)}}function ge(e,t){let n=Math.sqrt(Math.max(0,1-t*t));return[n*Math.sin(e),t,n*Math.cos(e)]}function _e(e){return ge(e()*2*Math.PI,(e()-e())*.16)}function ve(e,t,n,r=!1,i=0,a=1){return{kind:e,origin:t,start:n,duration:(r?me:pe)[e],sample:r,seed:i>>>0,novaProfile:a}}function X(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function ye(e,t){let n=(t-e.start)/e.duration;if(n<0||n>=1)return-1;if(e.kind===`supernova`){let n=t-e.start,r=e.sample?2.55:1.85,i=e.sample?12.5:35,a=e.sample?26.5:310;return .07*X(0,r,n)+.48*X(.7*r,i,n)+.35*X(.63*i,a,n)+.1*X(.85*a,e.duration,n)}return n}function be(e,t,n){return e.sample||e.kind!==`supernova`||Math.abs(e.origin[1])>.11||t>=.35?null:{...ve(`echo`,e.origin,e.start+900+n*40*60,!1,e.seed),parentStart:e.start}}function xe(e,t){return .28+.72*2**(-Math.max(0,t-e.start-e.duration)/129600)}function Se(e,t){return t*X(.18,.7,e)}var Ce=`aeon:sky-memory:v1`,we=e=>typeof e==`number`&&Number.isFinite(e);function Te(e){let t={time:0,active:[],archive:[]};if(!e)return t;try{let n=JSON.parse(e);if(n?.version!==1||!we(n.time)||n.time<0)return t;function r(e,t){let r=[],i=new Set;if(!Array.isArray(e))return r;for(let a of e){if(!a||a.kind!==`birth`&&a.kind!==`supernova`&&a.kind!==`echo`||!Array.isArray(a.origin)||a.origin.length!==3||!a.origin.every(we)||Math.abs(Math.hypot(...a.origin)-1)>.002||!we(a.start)||a.start<0||a.start>n.time+3600||!Number.isInteger(a.seed)||a.seed<0||a.seed>0xffffffff)continue;let e=a.novaProfile===0||a.novaProfile===2||a.novaProfile===3?a.novaProfile:1,o=ve(a.kind,a.origin,a.start,!1,a.seed,e);o.kind===`echo`&&we(a.parentStart)&&a.parentStart>=0&&a.parentStart<=o.start&&(o.parentStart=a.parentStart);let s=o.start+o.duration<=n.time,c=Z(o);!t&&s||i.has(c)||(i.add(c),r.push(o))}return r}return{time:n.time,active:r(n.active,!1),archive:r(n.archive,!0)}}catch{return t}}function Ee(e,t,n){return JSON.stringify({version:1,time:e,active:[...t].filter(e=>!e.sample&&e.kind!==`dust`),archive:n.filter(e=>!e.sample)})}function Z(e){return[e.kind,e.start,e.seed,e.novaProfile,e.parentStart,...e.origin].join(`:`)}function De(e,t){if(t.sample||t.kind===`dust`)return;let n=Z(t);e.some(e=>Z(e)===n)||e.push(t)}var Oe=`uniform vec4 skyEvents[4]; // unit world origin and phase
uniform vec4 skyStyle[4];  // seed, extent, rotation, radiance
uniform vec4 skyMemory[24]; // direction/type and style pairs
uniform int skyMemoryCount;
uniform float eventPixel;
uniform int novaProfile;

float skyHash(float k,float seed) {
  return fract(sin(k*127.1+seed*231.73)*43758.5453);
}

float eventStripe(float p,float width) {
  float q=p/max(width,1e-5);
  return exp2(-2.2*q*q);
}

vec2 eventCoordinates(vec3 ray,vec3 origin,float theta) {
  vec3 up=abs(origin.y)<.96 ? vec3(0,1,0) : vec3(0,0,1);
  vec3 right=normalize(cross(up,origin));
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
  vec4 offsets=vec4(0,1,157,158);
  vec4 samples=mix(eventHash4(cell+offsets),eventHash4(cell+113.0+offsets),f.z);
  vec2 rows=mix(samples.xz,samples.yw,f.x);
  return mix(rows.x,rows.y,f.y);
}

float detailRidge(vec3 p,float width) {
  return eventStripe(eventValue(p)-.51,width);
}

// Each foreground fold has its own drift, crest and gaps.
vec4 skyDust(vec3 ray,vec3 illumination) {
  vec4 dust=skyEvents[0],style=skyStyle[0];
  if(dust.w<0.0 || dot(ray,dust.xyz)<.958) return vec4(0,0,0,1);
  vec2 p=eventCoordinates(ray,dust.xyz,style.z)/(.128*style.y);
  float exposure=smoothstep(.02,.26,dust.w)*(1.0-smoothstep(.65,1.0,dust.w));
  vec3 light=vec3(0);
  float transmission=1.0;
  for(int i=0;i<3;i++) {
    float j=float(i);
    float speed=mix(.96,.35,j*.5);
    vec2 q=p-vec2(speed,.10+.04*j)*(dust.w-.48);
    vec3 n=vec3(q,style.x*31.9+j*8.2);
    float coarse=eventValue(n*vec3(2.5,3.4,1.3));
    float pockets=eventValue(n*vec3(5.5,2.8,2.1)+coarse);
    float curl=q.y+.27*q.x+.16*sin(3.7*q.x+j*2.1)
      +.31*(coarse-.5)+.23*(j-1.0);
    float ends=1.0-smoothstep(.24,1.30,length(q*vec2(.98,1.22)));
    float gaps=smoothstep(.22,.67,.7*pockets+.3*coarse);
    float grain=detailRidge(n*vec3(8.2,15.8,2.7)+1.7*coarse,.19);
    float density=eventStripe(curl,.135+.026*j)*gaps*ends;
    float crest=eventStripe(curl+.052+.06*pockets,.030+.022*coarse);
    float shoulder=eventStripe(curl-.017,.18)*(.30+.70*grain);
    float tau=exposure*density*style.w*(.56-.09*j);
    vec3 tint=mix(vec3(.47,.56,.70),vec3(.91,.74,.57),.22+.29*j);
    vec3 ambient=vec3(.038)+.21*min(illumination,vec3(.32));
    light+=transmission*exposure*style.w*tint*ambient*ends*gaps
      *(.69*crest*(.24+.76*grain)+.27*shoulder);
    // Sparse grains share each fold's drift. Nearer layers have a softer
    // footprint and a slightly wider spread from the bulk of the dust.
    float spacing=11.0+3.0*j;
    vec2 grid=q*spacing+vec2(.23,.11)*j;
    vec2 key=floor(grid);
    vec4 particle=eventHash4(vec4(1.3,7.1,13.7,27.1)+dot(key,vec2(7,43))+j*19.2+style.x*15.9);
    vec2 offset=fract(grid)-(.19+.62*particle.xy);
    float width=max(.064-.010*j, min(.16,.43*eventPixel*spacing/(.128*style.y)));
    float grainLight=eventStripe(length(offset),width)*smoothstep(.89,.99,particle.z);
    float inFold=eventStripe(curl,.30+.045*j)*ends;
    light+=transmission*exposure*inFold*grainLight*tint*(.012-.002*j)*(.44+.56*particle.w);
    transmission*=exp(-tau);
  }
  return vec4(light,transmission);
}

// Backtrace the dusty envelope toward a compact center, then let it clear
// around the point source already managed by the star catalogue.
vec3 newbornLight(vec2 p,vec4 style,float phase) {
  vec2 q=p/.053;
  float support=1.0-smoothstep(1.05,1.59,length(q));
  if(support<=0.0) return vec3(0);
  float wake=smoothstep(.015,.15,phase);
  float collapse=smoothstep(.045,.56,phase);
  float clear=1.0-smoothstep(.48,.96,phase);
  float reveal=smoothstep(.18,.70,phase);
  vec3 light=vec3(0);
  if(wake*clear>0.0) {
    vec3 seed=vec3(14.1,32.7,8.9)*style.x;
    float transmission=1.0;
    for(int i=0;i<9;i++) {
      vec3 pos=vec3(q,(float(i)-4.0)*.255);
      pos.x-=.16*pos.z;
      float radius=length(pos*vec3(1.0,1.14,.83));
      vec3 direction=pos/max(.09,radius);
      float sector=eventValue(direction*2.12+seed);
      float initialRadius=pow(radius*sqrt(radius)+.75*collapse*(.77+.44*sector),2.0/3.0);
      vec3 rest=direction*initialRadius;
      float outer=1.0-smoothstep(.75,1.51,initialRadius);
      float broad=eventValue(rest*3.65+seed+2.3);
      float ridged=eventValue(rest*vec3(7.3,10.1,6.7)+seed+2.5*broad);
      float grains=eventValue(rest*19.4+seed+ridged);
      float thread=eventStripe(ridged+.26*(broad-.5)-.49,.115);
      float clump=smoothstep(.29,.78,.61*broad+.39*grains);
      float density=outer*(.08+.62*clump+.29*thread*clump);
      float compression=clamp(initialRadius/max(.16,radius),1.0,2.6);
      float opacity=1.0-exp(-density*.49*compression*clear);
      float skin=1.0/(1.0+12.5*radius*radius);
      float lightFront=smoothstep(.48,.85,phase)*eventStripe(radius-.31-.63*phase,.24);
      vec3 tint=mix(vec3(.75,.40,.20),vec3(.90,.76,.62),smoothstep(.35,.80,sector));
      float heat=(.048+.54*skin)*(1.0+.83*reveal)+.18*lightFront;
      light+=transmission*opacity*tint*heat*(.33+.39*clump+.40*thread);
      transmission*=1.0-opacity;
    }
    float warmKnot=eventStripe(length(q),mix(.18,.067,collapse));
    light+=vec3(1.0,.58,.28)*warmKnot*.10*(.38+.62*collapse)*clear;
  }
  light*=support*wake*style.w;
  if(!useCatalog) {
    float core=eventStripe(length(p),eventPixel*1.42);
    light+=vec3(.96,.89,.76)*core*reveal*.66;
  }
  return light;
}

// One continuous, expanding volume. Inverse deformation gives the gas
// fixed material coordinates while the shock and thinning front evolve.
vec3 novaDebris(vec2 p,float phase,vec4 style,int profile) {
  float lit=smoothstep(.076,.136,phase);
  if(lit<=0.0) return vec3(0);
  float expansion=pow(smoothstep(.075,.91,phase),.70);
  float extent=mix(.013,.102,expansion);
  vec2 q=p/extent;
  float support=1.0-smoothstep(1.36,1.74,length(q));
  if(support<=0.0) return vec3(0);
  vec3 seed=vec3(17.2,31.8,8.5)*style.x;
  float asymmetric=profile==1 ? .50 : .24;
  float mixing=smoothstep(.15,.61,phase);
  float cool=smoothstep(.21,1.0,phase);
  float transmission=1.0;
  vec3 light=vec3(0);
  for(int i=0;i<14;i++){
    vec3 cell=vec3(q,(float(i)-6.5)*.219);
    cell.x-=.18*cell.y+.23*cell.z;
    vec3 heading=cell/max(.095,length(cell));
    float broad=eventValue(heading*2.38+seed);
    float advance=1.0+expansion*(.45*(broad-.48)+asymmetric*max(0.0,dot(heading,vec3(.72,.57,.36))));
    vec3 gas=cell/advance;
    gas.y*=mix(1.18,.90,broad);
    vec3 samplePoint=gas*3.1+seed;
    float fold=eventValue(samplePoint);
    vec3 warp=vec3(fold,eventValue(samplePoint+7.3),eventValue(samplePoint+19.7))-.5;
    gas+=warp*(.17+.16*mixing);
    float radius=length(gas);
    if(radius>=1.48) continue;
    float eddy=eventValue(gas*vec3(7.6,6.1,8.2)+seed+1.7*fold);
    float grain=eventValue(gas*17.5+seed+1.6*eddy);
    float distance=radius-(.80+.28*(broad-.5)+.22*(fold-.5));
    float shock=eventStripe(distance,.10+.07*fold);
    float rim=eventStripe(distance+.012,.031+.027*fold);
    float clump=smoothstep(.30,.79,.43*fold+.40*eddy+.17*grain);
    float fingers=eventStripe(eddy+.15*(fold-.5)-.49,.085+.055*grain);
    float empty=smoothstep(.26,.65,eventValue(gas*3.5+seed+11.6));
    float contact=eventStripe(distance+.22,.24);
    float diffuse=(1.0-smoothstep(.94,1.46,radius))*empty;
    float dense=shock*(.14+.86*clump)+diffuse*contact*(.04+.54*clump);
    float filament=diffuse*(.50*shock+.50*contact)*fingers*clump;
    float knots=smoothstep(.59,.83,.48*eddy+.52*grain)*shock*diffuse;
    float temperature=clamp(.33+.40*rim+.48*grain-.43*cool,0.0,1.0);
    vec3 warm=mix(vec3(.49,.24,.20),vec3(1.0,.65,.34),fold);
    vec3 cold=mix(vec3(.33,.46,.69),vec3(.82,.89,1.0),temperature);
    vec3 color=mix(warm,cold,temperature);
    float loss=1.0-exp(-(dense*.30+diffuse*.04));
    light+=transmission*color*(loss*(.40-.25*cool) + rim*clump*.19
      + filament*(.29+.51*mixing) + knots*.29);
    transmission*=1.0-loss;
  }
  float dilution=exp2(-4.04*smoothstep(.26,.98,phase));
  return light*lit*support*dilution*style.w;
}


// Fixed gas on one side of the star lights up along the advancing shock.
vec3 novaInteraction(vec2 p,float phase,vec4 style) {
  vec2 q=p/.102;
  float arrival=smoothstep(.19,.76,phase);
  float support=1.0-smoothstep(1.03,1.60,length(q));
  if(support<=0.0 || arrival<=0.0) return vec3(0);
  vec3 emission=vec3(0);
  for(int i=0;i<7;i++){
    float z=(float(i)-3.0)*.30;
    vec3 x=vec3(q.x,.74*q.y+.67*z,-.67*q.y+.74*z);
    vec3 location=x*vec3(3.8,6.8,4.3)+style.x*38.0;
    float cloud=eventValue(location);
    float knots=smoothstep(.27,.81,.56*cloud+.44*eventValue(location*2.6+9.3));
    float bank=smoothstep(.04,.72,-x.x+.34*x.z+.28*(cloud-.5));
    float strip=eventStripe(x.y+.20*x.x+.28*(cloud-.5),.155+.09*cloud);
    float separation=length(x*vec3(.95,1.23,.92));
    float flash=eventStripe(separation-(.43+.66*arrival),.15+.12*cloud);
    float cooling=(1.0-smoothstep(.62,1.0,phase))+.09;
    emission+=vec3(.98,.58+.13*cloud,.29+.13*cloud)*strip*bank*knots*flash*cooling;
  }
  return emission*style.w*.48*support;
}


vec3 novaLight(vec2 p,vec4 style,float phase,int profile) {
  float r=length(p),pixel=max(eventPixel,.00006);
  float ignition=smoothstep(.036,.055,phase);
  float flash=ignition*exp2(-49.0*max(0.0,phase-.056));
  float warm=smoothstep(.093,.42,phase);
  float after=smoothstep(.057,.105,phase)*exp2(-5.8*max(0.0,phase-.105));
  float psf=pow(1.0+(r/(pixel*(1.01+.70*flash)))*(r/(pixel*(1.01+.70*flash))),-2.24);
  float spill=pow(1.0+r*r/max(5.0*pixel*pixel,1e-7),-2.35);
  vec3 color=mix(vec3(.69,.85,1.0),vec3(1.0,.78,.59),warm);
  float precursor=mix(.17,2.1,smoothstep(.004,.045,phase));
  float core=precursor*(1.0-ignition)+16.5*flash+2.0*after;
  float halo=profile==0 ? .61 : .34;
  vec3 direct=color*(psf*core+halo*spill*flash)*style.w*(1.0-smoothstep(.65,1.0,phase));
  if(profile==0) return direct;
  vec3 light=direct+novaDebris(p,phase,style,profile);
  if(profile==2) light+=novaInteraction(p,phase,style);
  return light;
}

// Geometry and dust density are evaluated at fixed world coordinates.
// Only the excess-path illumination pulse travels through the sheets.
vec3 echoLight(vec2 p,vec4 style,float phase,vec3 diffuse) {
  float exposure=smoothstep(0.0,.10,phase)*(1.0-smoothstep(.76,1.0,phase))*exp2(-.83*phase);
  float delay=mix(.001,.104,phase);
  vec2 q=p/.139;
  float support=1.0-smoothstep(1.15,1.61,length(q));
  if(exposure<=0.0 || support<=0.0) return vec3(0);
  vec3 light=vec3(0);
  for(int i=0;i<3;i++){
    float j=float(i);
    vec2 xy=q+vec2(.17*j,-.32*j);
    vec3 x=vec3(xy,style.x*37.0+j*6.2);
    float broad=eventValue(x*2.76);
    float cells=eventValue(x*vec3(6.9,5.7,4.1)+broad*1.4);
    float fine=eventValue(x*vec3(13.5,15.2,6.3)+cells*2.1);
    float z=.030+.030*j+.018*skyHash(j+22.4,style.x)
            +.016*(broad-.5)+p.x*(.32-.18*j)+p.y*(.24-.11*j);
    z=max(.008,z);
    float travelled=dot(p,p)/(length(vec3(p,z))+z);
    float sheet=xy.y+(.32+.17*j)*xy.x+.21*sin(2.6*xy.x+2.0*j)+.43*(broad-.50)+.08;
    float filigree=smoothstep(.33,.77,.54*broad+.33*cells+.13*fine);
    float cloud=eventStripe(sheet,.235+.18*cells)*filigree;
    float pass=travelled-delay;
    float lightPulse=eventStripe(pass,.006+.0025*j)
      +.15*eventStripe(pass+.015,.023)*(1.0-smoothstep(.0,.019,pass));
    vec3 tint=mix(vec3(.51,.65,.85),vec3(.90,.78,.62),.37*j);
    vec3 environment=vec3(.89)+.16*min(diffuse,vec3(.55));
    light+=tint*environment*cloud*(.44+.56*fine)*lightPulse/(1.0+.28*j);
  }
  return light*style.w*exposure*support*.81;
}


vec3 skyEventRadiance(vec3 ray,vec3 diffuse) {
  vec3 light=vec3(0);
  vec4 birth=skyEvents[1],burst=skyEvents[2],echo=skyEvents[3];
  if(birth.w>=0.0 && dot(ray,birth.xyz)>.991) {
    vec4 style=skyStyle[1];
    light+=newbornLight(eventCoordinates(ray,birth.xyz,style.z)/style.y,style,birth.w);
  }
  if(burst.w>=0.0 && dot(ray,burst.xyz)>.960) {
    vec4 style=skyStyle[2];
    light+=novaLight(eventCoordinates(ray,burst.xyz,style.z)/style.y,style,burst.w,novaProfile);
  }
  if(echo.w>=0.0 && dot(ray,echo.xyz)>.952) {
    vec4 style=skyStyle[3];
    light+=echoLight(eventCoordinates(ray,echo.xyz,style.z)/style.y,style,echo.w,diffuse);
  }
  for(int i=0;i<skyMemoryCount;i++){
    vec4 saved=skyMemory[i*2],style=skyMemory[i*2+1];
    if(dot(ray,saved.xyz)<(saved.w<1.5 ? .996 : .960)) continue;
    vec2 p=eventCoordinates(ray,saved.xyz,style.z)/style.y;
    light+=saved.w<1.5 ? newbornLight(p,style,1.0) : novaLight(p,style,1.0,int(saved.w)-2);
  }
  return light;
}
`,ke=`uniform vec4 meteorData[48];
uniform int meteorCount;
uniform float meteorPixel;
vec3 meteorRadiance(vec3 ray, int index, vec3 rayDx, vec3 rayDy) {
  vec3 meteorOrigin=meteorData[index].xyz, meteorTangent=meteorData[index+1].xyz;
  vec4 meteorShape=meteorData[index+2], meteorPhotometry=meteorData[index+3];
  float phase=meteorShape.x;
  if (phase<0.0) return vec3(0.0);
  float facing=dot(ray,meteorOrigin);
  if (facing<.69) return vec3(0.0);
  float run=meteorShape.y;
  float along=dot(ray,meteorTangent);
  float u=atan(along,facing)/run;
  float back=phase-u;
  if (u<-.012 || u>1.012 || back<-.016 || back>.22) return vec3(0.0);
  vec3 normal=cross(meteorOrigin,meteorTangent);
  float bend=meteorShape.z*sin(3.14159265*clamp(u,0.0,1.0));
  float crossDistance=dot(ray,normal)-bend;
  float lengthEnvelope=smoothstep(-.008,.045,u)*(1.0-smoothstep(.91,1.005,u));
  float core=meteorPixel*1.04*stellarCore(meteorPhotometry.x,meteorPhotometry.w);
  // Approximate pixel coverage on the curved sky before evaluating the PSF.
  vec3 crossGradient=normal-meteorTangent*(3.14159265*meteorShape.z/run)*cos(3.14159265*u);
  vec2 crossFootprint=vec2(dot(rayDx,crossGradient),dot(rayDy,crossGradient));
  vec3 alongGradient=(meteorTangent*facing-meteorOrigin*along)/max(facing*facing+along*along,.1);
  vec2 alongFootprint=vec2(dot(rayDx,alongGradient),dot(rayDy,alongGradient));
  vec2 width=sqrt(core*core+.29*vec2(dot(alongFootprint,alongFootprint),dot(crossFootprint,crossFootprint)));
  vec2 distance=vec2(back*run,crossDistance)/width;
  float head=exp2(-2.5*dot(distance,distance))*core*core/(width.x*width.y);
  float trailAge=max(back,0.0);
  float taper=mix(.85,.35,smoothstep(.015,.17,trailAge));
  float wake=exp2(-20.0*trailAge)*smoothstep(-.014,.003,back)*(1.0-smoothstep(.13,.22,back));
  float streak=exp2(-2.3*distance.y*distance.y/(taper*taper))*core/width.y;
  float brightness=min(1.70,.28+.34*log(1.0+2.8*meteorPhotometry.z));
  vec3 tint=vec3(meteorData[index].w,meteorData[index+1].w,meteorShape.w);
  vec3 star=stellarTint(meteorPhotometry.y);
  vec3 ember=mix(star,star*tint,.64);
  vec3 white=mix(star,vec3(1.0,.96,.90),.61);
  return brightness*lengthEnvelope*(.51*wake*streak*ember+1.42*head*white);
}
`,Ae={minMs:65,maxMs:650,distance:.09,speed:.95,efficiency:.72},je=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],Me=(e,t,n)=>{let r=Math.hypot(e,t,n);return r?[e/r,t/r,n/r]:[0,0,0]};function Q(e,t){if(e.length<4||t<=0)return null;let n=e[0],r=e[e.length-1],i=r.t-n.t;if(i<Ae.minMs||i>Ae.maxMs)return null;let a=r.x-n.x,o=r.y-n.y,s=Math.hypot(a,o);if(s<t*Ae.distance)return null;let c=0,l=0,u=0,d=0,f=0;for(let i=1;i<e.length;i++){let p=e[i],m=e[i-1];for(c+=Math.hypot(p.x-m.x,p.y-m.y);u<i-1&&p.t-e[u].t>130;)u++;let h=e[u],g=p.t-h.t;g>=45&&g<=130&&r.t-p.t<=130&&(l=Math.max(l,Math.hypot(p.x-h.x,p.y-h.y)*1e3/(g*t)));let _=((p.x-n.x)*a+(p.y-n.y)*o)/(s*s);_>.22&&_<.78&&(d+=(a*(p.y-n.y)-o*(p.x-n.x))/(s*s),f++)}return s/c<Ae.efficiency||l<Ae.speed?null:{first:n,last:r,speed:l,bow:Math.max(-.18,Math.min(.18,(f?d/f:0)*1.35))}}function Ne(e){return .24+.43*(1-Math.exp(-Math.max(0,e-Ae.speed)/1.5))}function Pe(e,t,n,r){let i=je(e,t),a=Me(t[0]-e[0]*i,t[1]-e[1]*i,t[2]-e[2]*i);if(Math.abs(i)>.99999)return null;let o=Math.max(.1,Math.min(.7,1.22*Math.acos(Math.max(-1,Math.min(1,i)))));return{origin:e,tangent:a,run:o,bow:Math.max(-.18,Math.min(.18,n))*o,duration:Math.max(.18,o/r)}}function $(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0,t/4294967296)}function Fe(e,t){let n=e()*Math.PI*2,r=.26+e()*.48,i=.25+e()*.5,a=.13+.1*e(),o=Math.cos(n)*a/Math.max(1,t),s=Math.sin(n)*a;return{x:r-o,y:i-s,endX:r+o,endY:i+s,bow:(e()-.5)*.23,speed:.29+.53*(e()+e())*.5}}function Ie(e){let t=e()*Math.PI*2,n=2*e()-1,r=Math.sqrt(1-n*n),i=Math.sin(t),a=Math.cos(t),o=[r*i,n,r*a],s=e()*Math.PI*2,c=Math.cos(s),l=Math.sin(s),u=[c*a-l*n*i,l*r,-c*i-l*n*a],d=.13+.17*e(),f=.35+1.7*e()**1.25,p=d*f;return{origin:o,tangent:u,run:p,duration:f,bow:(e()-.5)*.28*p}}var Le=[{weight:150,speed:35,tint:[1.32,.91,.54]},{weight:100,speed:59,tint:[.52,.87,1.4]},{weight:18,speed:49,tint:[1.12,.62,1.38]},{weight:10,speed:71,tint:[.56,1.25,.82]}],Re=Le.reduce((e,t)=>e+t.weight,0);function ze(e,t,n=!1){let r=t()*Re,i=0,a=Le.find(e=>r<(i+=e.weight))??Le[0],o=(n?.13:.25)+.18*t(),s=Math.cos(o),c=Math.sin(o),l=Me(e.origin[0]*s-e.tangent[0]*c,e.origin[1]*s-e.tangent[1]*c,e.origin[2]*s-e.tangent[2]*c),u=Me(e.origin[0]*c+e.tangent[0]*s,e.origin[1]*c+e.tangent[1]*s,e.origin[2]*c+e.tangent[2]*s),d=[l[1]*u[2]-l[2]*u[1],l[2]*u[0]-l[0]*u[2],l[0]*u[1]-l[1]*u[0]],f=8+Math.floor(6*t()),p=3.82+.76*t();return Array.from({length:f},(e,r)=>{let i=(t()-.5)*(n?1.43:2.25),o=Math.cos(i),s=Math.sin(i),c=[u[0]*o+d[0]*s,u[1]*o+d[1]*s,u[2]*o+d[2]*s],m=.06+(n?.36:.47)*t(),h=Math.sin(m),g=Math.cos(m),_=[l[0]*g+c[0]*h,l[1]*g+c[1]*h,l[2]*g+c[2]*h],v=[c[0]*g-l[0]*h,c[1]*g-l[1]*h,c[2]*g-l[2]*h],y=.135+(n?.14:.22)*t(),b=(.27+.13*t())*(.73+.47*a.speed/59),x=t()<.13?0:.53+.43*t(),S=[1+(a.tint[0]-1)*x,1+(a.tint[1]-1)*x,1+(a.tint[2]-1)*x],C=t(),w=r<2?.84+r*1.11+.26*C:r>=f-2?6.63+(r-(f-2))*1.93+.41*C:p+.96*((r-2+.8*C)/(f-4));return{path:{origin:_,tangent:v,run:y,bow:(t()-.5)*.053*y,duration:y/b},at:w,tint:S}}).sort((e,t)=>e.at-t.at)}function Be(e,t,n){let r=0;for(let n=0;n<e.length;n+=2)e[n]<=t&&Number.isFinite(e[n])&&Number.isFinite(e[n+1])&&r++;let i=Math.min(r-1,Math.floor(Math.max(0,n)*r));for(let n=0;n<e.length;n+=2){let r=e[n],a=e[n+1];if(r<=t&&Number.isFinite(r)&&Number.isFinite(a)&&i--===0)return{magnitude:r,colorIndex:a,flux:.32*10**(-.4*(r-6.6))}}return{magnitude:6.6,colorIndex:.65,flux:.32}}function Ve(e,t,n){let r=null,i=[],a=()=>{r=null,i=[]},o=e=>{i.length>=192||i.length&&e.timeStamp-i[0].t>Ae.maxMs?a():i.at(-1)?.t!==e.timeStamp&&i.push({x:e.clientX,y:e.clientY,t:e.timeStamp})};e.addEventListener(`pointerdown`,e=>{e.isPrimary&&e.button===0&&t()&&(r=e.pointerId,i=[],o(e))}),e.addEventListener(`pointermove`,e=>{if(r===e.pointerId){if(!(e.buttons&1)||!t())a();else{for(let t of e.getCoalescedEvents?.()??[]){if(r===null)break;o(t)}r!==null&&o(e)}}}),e.addEventListener(`pointerup`,s=>{if(r!==s.pointerId||s.button!==0)return;o(s);let c=e.getBoundingClientRect(),l=t()?Q(i,Math.min(c.width,c.height)):null;a(),l&&n(l,c)}),e.addEventListener(`pointercancel`,a),e.addEventListener(`pointerleave`,a),window.addEventListener(`blur`,a)}var He=`uniform vec2 resolution;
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
`,Ue=`// Dawn rescales existing near-critical lensed radiance in a small exterior sector.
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
`,We=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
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
`,Ge=`struct DawnStyle {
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
`,Ke=2*Math.PI,qe=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},Je={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function Ye(e){return(e%360+360)%360}function Xe(e){return qe(.035,.43,e)*(1-qe(.58,.96,e))}function Ze(e,t,n){let r=Ye(e)/360,i=Xe(r),a=qe(.04,.16,r)*(1-qe(.8,.94,r)),o=.62+n.spread*.0092,s=.012+.71*Xe(r+.067)*o,c=.012+.82*Xe(r-.058)*o,l=6*Math.sin(Ke*(r-.25))+1.15*Math.sin(Ke*t/85);return{opening:i,left:s,right:c,fire:n.intensity/100*a*(.22+.78*i),axis:(n.direction+l)*Math.PI/180}}function Qe(e,t){let n={...Je,intensity:100},r=Ze(156,0,n),i=Ze(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}function $e(e,t,n){let r=Math.imul(e+1,0x5f356495)^Math.imul(t+31,0xe336beb9)^Math.imul(n+7,0x85ebca77);return r=Math.imul(r^r>>>16,0x85ebca77),((r^r>>>13)>>>0)/4294967296}function et(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function tt(e,t,n,r){let i=t/100*(4+16*n),a=t/100*8*(.35+.65*n);for(let t=0;t<28;t++){let o=t>=20,s=o?t-20:t,c=s/(o?8:20),l=r/((o?4.1:2.65)+(o?4.7:5.45)*$e(t,0,0))+$e(t,0,1),u=Math.floor(l),d=l-u,f=$e(t,u,2),p=$e(t,u,3),m=$e(t,u,4),h=et(.02,.67,d),g=et(0,.21,d)*(1-et(.53,1,d)),_=et(s,s+.82,o?a:i),v=(o?s%2==0:f>.48)?1:-1,y=(o?.19+.54*f:-.26+.69*f)+(.05+.19*p)*d,b=y+(o?.34+.76*h:.1+(.4+.69*p)*h),x=o?(.016+.068*m)*(.5+.5*n)*(.62+.49*d):(.013+(.044+.12*m)*c+.065*m*m+.048*d)*(.32+.68*n)*(.42+.58*h),S=o?.0016+.002*m:.0022+.0035*m,C=_*g*(o?.38:1.5)*(.53+.87*p)*(1-.4*c),w=8*t;e[w]=v*y,e[w+1]=v*b,e[w+2]=x,e[w+3]=S,e[w+4]=C,e[w+5]=f,e[w+6]=p,e[w+7]=m}}var nt=2*Math.PI,rt=Math.PI/180,it=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),at=(e,t,n)=>e+(t-e)*n;function ot(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function st(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*ot(a[r])+.7152*ot(a[r+1])+.0722*ot(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return ct(o)}function ct(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:it((e-a)/(o*1.08)))}function lt(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return at(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function ut(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function dt(e,t,n,r){let i=(n%360+360)%360*rt,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=lt(t,n-22),l=lt(t,n+22),u=.56*lt(t,n)+.22*(c+l),d=at(.48,u,o),f=it((l-c)*1.6,-1,1)*o,p=.67*Math.sin(nt*r/117)+.33*Math.sin(nt*r/173+.7),m=Math.sin(nt*r/227+.8),h=Math.sin(nt*r/617-.7),g=Math.sin(nt*r/2183+.9),_=a*(8*Math.sin(i+.2)+70*f)+6*g*s,v=(e.dawnDirection+_)*rt,y=it(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*f)+.12*m*s,-.85,.85),b=it(e.dawnTemperature*.5+.5+a*(.35*(d-.42)+.05*Math.cos(i))+.12*h*s),x=e.dawnIntensity/100*at(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*p*s);return{axis:[Math.cos(v),Math.sin(v)],arc:Math.min(2.25,e.dawnArc*rt*.5*at(1,.48+1.24*d,a)),horizontal:e.dawnHorizontal/100*at(1,.6+.62*d+.59*Math.abs(f),a)*(1+.18*m*s),radial:e.dawnRadial/100*at(1,.5+.96*d,a)*(1+.16*p*s),core:e.dawnCore,energy:x,warmth:b,halo:e.dawnHalo/100*at(1,.54+.47*d+.85*Math.abs(f),a),softness:e.dawnSoftness/100,aspect:y,tint:[.64+.36*b,.8+.08*b,1-.31*b]}}function ft(e,t,n,r){let i=dt(e,t,n,r),a=(n%360+360)%360*rt,o=e.dawnMode===0?0:e.dawnObserver/100,s=lt(t,n),c=at(1,.15+.85*(.5+.5*Math.cos(a-4.9))**1.55,o),l=at(1,.53+.67*c,o),u=e.dawnMode===2?e.dawnAmplitude/100:0,d=u*Math.sin(nt*r/151)*.12;return{axis:i.axis,arc:it(i.arc*(.45+.55*c),.12,1.1),tangent:it(i.horizontal*.35*(.3+.7*c),0,.68),gain:i.energy*c*.8,coreGain:e.dawnCoreIntensity/100*l*(1+d),scatterGain:i.halo*(.2+.65*c)*(1-d),asymmetry:i.aspect,coreWidth:i.core*at(1,.68+.48*c,o),radial:it(i.radial*(.28+.7*c),.012,.27),softness:i.softness,tint:.105*(i.warmth-.5),background:e.dawnBackground/100,detail:e.dawnFilamentDensity/100,phase:u*(Math.sin(nt*r/127)+.6*Math.sin(nt*r/253+.8))+o*.38*Math.sin(a+s)}}var pt={amplitude:50,asymmetry:0,attraction:91,auto:1,bloom:26,bloomThreshold:1.25,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,dawnAmplitude:26,dawnArc:78,dawnAsymmetry:8,dawnBackground:72,dawnCore:.9,dawnCoreIntensity:62,dawnDirection:8,dawnEnabled:1,dawnEvolution:1,dawnFilamentDensity:52,dawnHalo:38,dawnHorizontal:68,dawnIntensity:75,dawnMode:2,dawnObserver:92,dawnRadial:17,dawnRender:2,dawnSoftness:66,dawnSpeed:.7,dawnTemperature:0,dayOffset:-4,debug:0,diagnostic:0,direction:0,distance:25,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.3,galaxyBand:62,galaxyContrast:1.15,galaxyExposure:1.1,haloRadius:4,haloStrength:14,inertia:65,influence:12,latitude:0,layerStars:1,layerDust:1,layerDawn:1,layerDisplacement:0,layerMeteor:1,meteorAuto:0,meteorDrag:1,skyEventsAuto:0,lens:1,longitude:290.69,maxShift:3,mode:3,motion:0,orbitClock:1,period:2,radius:42,rate:1,repulsion:1.1,resistance:5,rim:8,scale:1,sensitivity:50,shockRadius:5,shockStrength:1,source:0,speed:1,starCore:.9,starLimit:5.4,starSize:79,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},mt={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyBand:[`银河带宽`,35,100,1,100,`%`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],shockRadius:[`震荡半径`,1,25,.5,5,`°`],shockStrength:[`震荡系数`,0,2,.05,1,`×`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnCoreIntensity:[`核心光强`,0,100,1,62,`%`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},ht={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按震荡`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`,`透镜晨曦`],2],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},gt={layerStars:[`星场`,!0],layerDust:[`尘带`,!0],layerDawn:[`晨曦光丝`,!0],layerDisplacement:[`位移场`,!1],layerMeteor:[`流星`,!0],meteorAuto:[`随机流星`,!1],meteorDrag:[`快拖召唤`,!0],skyEventsAuto:[`随机尘埃与天象`,!1],auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},_t=[`layerStars`,`layerDust`,`layerDawn`,`layerDisplacement`,`layerMeteor`],vt={stars:1,dust:2,dawn:4,displacement:8,meteor:16},yt=[7,1,2,8,4];function bt(e){return _t.reduce((t,n,r)=>t|e[n]<<r,0)}var xt=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnCoreIntensity`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function St(){let e={};for(let[t,n]of Object.entries(mt))e[t]=n[4];for(let[t,n]of Object.entries(ht))e[t]=n[2];for(let[t,n]of Object.entries(gt))e[t]=Number(n[1]);return e}function Ct(){return{...St(),...pt}}function wt(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?St():Ct();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0),t.settings.galaxyBand===void 0&&(n.galaxyBand=100);let r=t.settings.layer;if(r!==void 0){if(!Number.isInteger(r)||r<0||r>=yt.length)throw Error(`预设图层数值越界`);let e=yt[r];_t.forEach((t,r)=>{n[t]=e>>r&1})}for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=mt[e],a=i?i[2]:(ht[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function Tt(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function Et(e,t,n){let r=null,i=null,a=0,o=0,s=0,c=0,l=0,u=e=>(e%360+360)%360;function d(e,n){t.longitude=u(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function f(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,i=null,c=l=0}return e.addEventListener(`pointerdown`,n=>{n.isPrimary&&n.button===0&&(t.mode===1&&(f(),r=n.pointerId,e.setPointerCapture(r),a=n.clientX,o=n.clientY,s=n.timeStamp),i={id:n.pointerId,x:n.clientX,y:n.clientY})}),e.addEventListener(`pointermove`,n=>{if(i?.id===n.pointerId&&Math.hypot(n.clientX-i.x,n.clientY-i.y)>5&&(i=null),r!==n.pointerId||t.mode!==1)return;let u=t.sensitivity/50*180/e.clientWidth,f=(a-n.clientX)*u,p=(n.clientY-o)*u,m=Math.max(.008,(n.timeStamp-s)/1e3);c=Math.max(-360,Math.min(360,f/m)),l=t.free?Math.max(-360,Math.min(360,p/m)):0,d(f,p),a=n.clientX,o=n.clientY,s=n.timeStamp}),e.addEventListener(`pointerup`,t=>{if(i?.id===t.pointerId&&t.button===0){let r=e.getBoundingClientRect(),a=(i.x-r.left)/r.width,o=(i.y-r.top)/r.height;Math.hypot(t.clientX-i.x,t.clientY-i.y)<=5&&a>=0&&a<=1&&o>=0&&o<=1&&n(a,1-o),i=null}if(r!==t.pointerId)return;r=null;let a=Math.exp(-Math.max(0,t.timeStamp-s)/75);c*=a,l*=a}),e.addEventListener(`pointercancel`,f),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&f(),i?.id===e.pointerId&&(i=null)}),e.addEventListener(`pointerleave`,e=>{i?.id===e.pointerId&&(i=null)}),window.addEventListener(`blur`,f),{stop:f,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(c=l=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,s=Tt(t,e,n);d(c*o+s,l*o),c*=a,l*=a}}}var Dt={all:`完整画面`,nebula:`近处星云`,core:`中心星核`,dust:`银河尘带`,stars:`背景恒星`,optics:`暗影与透镜`};function Ot(e,s){let c=structuredClone(a),l=!1,u=`all`;try{let e=localStorage.getItem(f);e&&(c=_(e))}catch{}let d=document.createElement(`details`),v=document.createElement(`summary`);v.textContent=`入场时序编辑器`;let y=document.createElement(`div`);y.className=`entrance-editor`,d.append(v,y),e.append(d);let b=document.createElement(`output`);b.setAttribute(`role`,`status`);let x=document.createElement(`select`);x.id=`entrance-preview-layer`,x.setAttribute(`aria-label`,`入场预览图层`);for(let[e,t]of Object.entries(Dt))x.add(new Option(t,e));x.addEventListener(`change`,()=>{u=x.value,s()});let S=document.createElement(`output`),C=(e,t)=>{let n=document.createElement(`button`);return n.type=`button`,n.textContent=e,n.addEventListener(`click`,t),n},w=C(`对照 A · 上版`,()=>{l=!l,A(),s()});w.id=`entrance-compare`,w.setAttribute(`aria-pressed`,`false`),y.append(x,w,S);let T=document.createElement(`div`);T.className=`entrance-track entrance-track-columns`;for(let e of[`起点（秒）`,`终点（秒）`,`缓动曲线`]){let t=document.createElement(`span`);t.textContent=e,T.append(t)}y.append(T);function E(e,t,n,r){let i=document.createElement(`input`);return i.type=`number`,i.id=e,i.min=String(n),i.max=String(r),i.step=`.01`,i.setAttribute(`aria-label`,t),i}let D=new Map;for(let e of r){let r=t[e],a=document.createElement(`div`);a.className=`entrance-track`;let o=document.createElement(`span`);o.textContent=r;let s=document.createElement(`span`);s.className=`entrance-track-lane`,s.setAttribute(`aria-hidden`,`true`);let l=document.createElement(`span`);s.append(l);let u=E(`entrance-`+e+`-start`,r+`开始时间（秒）`,p,m),d=E(`entrance-`+e+`-end`,r+`结束时间（秒）`,p,m),f=document.createElement(`select`);f.id=`entrance-`+e+`-curve`,f.setAttribute(`aria-label`,r+`缓动曲线`);for(let t of i)(t!==`infall`||e===`absorption`)&&f.add(new Option(n[t],t));D.set(e,{start:u,end:d,curve:f,band:l});for(let[t,n]of[[`start`,u],[`end`,d]])n.addEventListener(`input`,()=>{let r={...c.tracks[e],[t]:n.valueAsNumber};M({...c,tracks:{...c.tracks,[e]:r}})}),n.addEventListener(`blur`,()=>{n.value=c.tracks[e][t].toFixed(2)});f.addEventListener(`change`,()=>{let t={...c.tracks[e],curve:f.value};M({...c,tracks:{...c.tracks,[e]:t}})}),a.append(o,s,u,d,f),y.append(a)}let O=document.createElement(`label`);O.textContent=`熄灭后停顿（秒）`;let k=E(`entrance-pause`,`熄灭后停顿（秒）`,0,2);O.append(k),k.addEventListener(`input`,()=>M({...c,pause:k.valueAsNumber})),k.addEventListener(`blur`,()=>{k.value=c.pause.toFixed(2)}),y.append(O);function A(){w.textContent=l?`返回 B · 当前时序`:`对照 A · 上版`,w.setAttribute(`aria-pressed`,String(l));let e=o(c);S.textContent=l?`A · 上版时序`:`B · 当前时序 · 实际拉远 `+e.toFixed(2)+` 秒`;for(let[t,{band:n}]of D){let r=c.tracks[t],i=t===`retreat`?e:r.start,a=26-p;n.style.left=(i-p)/a*100+`%`,n.style.right=(26-r.end)/a*100+`%`}}function j(){for(let[e,{start:t,end:n,curve:r}]of D){let i=c.tracks[e];t.value=i.start.toFixed(2),n.value=i.end.toFixed(2),r.value=i.curve}k.value=c.pause.toFixed(2),A()}function M(e,t=!1){let n=h(e);n?b.textContent=n:(c=e,l=!1,b.textContent=``,t?j():A(),s())}let N=document.createElement(`div`);N.className=`entrance-editor-actions`;let P=document.createElement(`input`);return P.type=`file`,P.accept=`.json,application/json`,P.hidden=!0,P.id=`entrance-timing-file`,P.addEventListener(`change`,async()=>{try{if(!P.files?.[0])return;M(_(await P.files[0].text()),!0),b.textContent=`已载入时序 JSON`}catch(e){b.textContent=e instanceof Error?e.message:`无法读取时序`}finally{P.value=``}}),N.append(C(`恢复推荐时序`,()=>M(structuredClone(a),!0)),C(`保存时序预设`,()=>{try{localStorage.setItem(f,g(c)),b.textContent=`已保存，下次打开会使用这套时序`}catch{b.textContent=`本机存储不可用，可导出 JSON`}}),C(`载入已保存时序`,()=>{try{let e=localStorage.getItem(f);e&&M(_(e),!0),b.textContent=e?`已载入保存的时序`:`还没有保存的时序`}catch{b.textContent=`已保存的时序无法读取`}}),C(`导出时序 JSON`,()=>{let e=URL.createObjectURL(new Blob([g(c)],{type:`application/json`})),t=document.createElement(`a`);t.download=`aeon-entrance-timing.json`,t.href=e,t.click(),setTimeout(()=>URL.revokeObjectURL(e),1e3)}),C(`导入时序 JSON`,()=>P.click())),y.append(N,P,b),j(),{get timing(){return l?null:c},get layer(){return u},setPlayhead(e){let t=(e-p)/(26-p),n=Math.max(0,Math.min(1,t))*100+`%`;y.style.getPropertyValue(`--entrance-playhead`)!==n&&y.style.setProperty(`--entrance-playhead`,n)}}}function kt(e,t,n,r,i){let a=document.querySelector(`#lens-controls`),o=a.querySelector(`.lens-settings`),s=Ct(),c=ut(),l=!1,u=0,d=0,f=0,p=0,m=!1,h=s.mode,g=[],_=new Float32Array(16);function v(e=.5,t=.5,n=!0){g.length===4&&g.shift(),g.push({x:e,y:t,start:d,central:n})}let b=Et(e,s,(e,n)=>{m||s.frozen||s.source!==0||s.mode!==2&&s.mode!==3||t.release(e,1-n)}),x=new Map,C=new Map,w=document.createElement(`p`);w.setAttribute(`role`,`status`);let T=document.querySelector(`#stats`),E=``;function D(e,t=!1){let n=document.createElement(`details`);n.open=t;let r=document.createElement(`summary`);r.textContent=e,n.append(r);let i=document.createElement(`div`);return i.className=`group-fields`,n.append(i),o.append(n),i}function O(e){let t=x.get(e),n=s[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let r=C.get(e);r&&document.activeElement!==r&&(r.value=k(e))}function k(e){return e===`fps`?ht.fps[1][s.fps]:String(Number(s[e].toFixed(4)))}function A(e,t){s[e]=t,[`mode`,`longitude`,`latitude`,`free`].includes(e)&&b.stop(),e===`latitude`&&s.latitude&&(s.free=1,O(`free`)),e===`free`&&!s.free&&(s.latitude=0,O(`latitude`)),e===`continuous`&&(p=d),O(e)}function j(e,t,n,r,i,a,o,s,c=`any`){let l=document.createElement(`input`);l.id=t+`-value`,l.type=`number`,l.step=c,l.min=String(r),l.max=String(i),l.value=o(),l.setAttribute(`aria-label`,n+`数值`+(a?` · `+a.trim():``));let u=document.createElement(`span`);u.className=`number-entry`;let d=document.createElement(`span`);d.textContent=a,u.append(l,d),e.append(u);let f=!1;function p(){f&&Number.isFinite(l.valueAsNumber)&&s(Math.max(r,Math.min(i,l.valueAsNumber))),f=!1,l.value=o()}return l.addEventListener(`input`,()=>{f=!0}),l.addEventListener(`change`,p),l.addEventListener(`blur`,p),l.addEventListener(`keydown`,e=>{e.key===`Escape`&&(e.stopPropagation(),f=!1,p(),l.blur()),e.key===`Enter`&&(e.preventDefault(),p(),l.blur())}),l}function M(e,t){for(let n of t){let t=mt[n],r=ht[n],i=document.createElement(t||n===`fps`?`div`:`label`);i.className=`control-row`;let a=document.createElement(t||n===`fps`?`label`:`span`),o=r?document.createElement(`select`):document.createElement(`input`);o.id=n,i instanceof HTMLLabelElement&&(i.htmlFor=n),a instanceof HTMLLabelElement&&(a.htmlFor=n),i.append(a),t&&o instanceof HTMLInputElement?(a.textContent=t[0],o.type=`range`,o.min=String(t[1]),o.max=String(t[2]),o.step=String(t[3]),C.set(n,j(i,n,t[0],t[1],t[2],t[5],()=>k(n),e=>A(n,n===`count`?Math.round(e):e),String(t[3])))):r&&o instanceof HTMLSelectElement?(a.textContent=r[0],r[1].forEach((e,t)=>o.add(new Option(e,String(t)))),n===`fps`&&C.set(n,j(i,n,r[0],15,120,` FPS`,()=>k(n),e=>{let t=ht.fps[1].indexOf(String(e));t!==-1&&A(n,t)},`1`))):o instanceof HTMLInputElement&&(a.textContent=gt[n][0],o.type=`checkbox`),n===`fps`?i.insertBefore(o,i.lastElementChild):i.append(o),e.append(i),x.set(n,o),O(n),o.addEventListener(`input`,()=>{A(n,o instanceof HTMLInputElement&&o.type===`checkbox`?Number(o.checked):Number(o.value))})}}function N(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function P(e){b.stop(),Object.assign(s,e),x.forEach((e,t)=>O(t)),g.length=0,t.clear(),p=d,be(),Oe()}let F=D(`观察者`,!0);M(F,[`source`,`mode`,`longitude`,`inertia`]);let I=document.createElement(`div`);I.className=`entrance-timeline`;let L=document.createElement(`input`);L.type=`range`,L.id=`entrance-progress`,L.min=`0`,L.max=String(S),L.step=`1`;let R=document.createElement(`label`);R.htmlFor=L.id,R.textContent=`入场进度`;let z=document.createElement(`output`);z.setAttribute(`for`,L.id),z.setAttribute(`aria-live`,`off`),I.append(R,z,L),L.addEventListener(`input`,()=>{i.seek(L.valueAsNumber),U()});let B=N(I,`播放入场动画`,()=>{i.toggle(),U()}),ee=N(I,`上一帧`,()=>{i.step(-1),U()}),te=N(I,`下一帧`,()=>{i.step(1),U()}),V=N(I,`跳过入场`,()=>{i.skip(),U()});F.append(I);let H=Ot(F,()=>{i.active||i.seek(1170),U()});function U(){let e=i.frame;H.setPlayhead(i.time);let t=String(e);L.value!==t&&(L.value=t);let n=i.time.toFixed(2)+` / `+y.toFixed(2)+` 秒`;z.value!==n&&(z.value=n),L.setAttribute(`aria-valuetext`,n),ee.disabled=e===0,te.disabled=e===S,V.disabled=!i.active;let r=i.state===`playing`?`暂停入场`:i.state===`paused`&&e<S?`继续播放`:`播放入场动画`;B.textContent!==r&&(B.textContent=r)}U();let ne=document.createElement(`details`),W=document.createElement(`summary`);W.textContent=`镜头与自动环绕`;let re=document.createElement(`div`);re.className=`group-fields`,ne.append(W,re),F.append(ne),M(re,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),N(re,`复位镜头`,()=>{b.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])s[e]=Ct()[e],O(e)});let G=D(`空间涟漪`,!0);N(G,`释放涟漪 · Pulse`,()=>v()).id=`pulse`,N(G,`清除波纹`,()=>{g.length=0,t.clear(),s.continuous=0,O(`continuous`)}),M(G,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let K=document.createElement(`input`);K.type=`range`,K.min=`0`,K.max=`100`,K.value=`0`,K.id=`scrub`;let ie=document.createElement(`div`);ie.className=`control-row`;let ae=document.createElement(`label`);ae.htmlFor=K.id,ae.textContent=`单波时间轴`,ie.append(ae);let oe=j(ie,K.id,`单波时间轴`,0,100,`%`,()=>K.value,e=>se(Math.round(e)),`1`);ie.append(K),G.append(ie),K.oninput=()=>se(K.valueAsNumber);function se(e){K.value=String(e),document.activeElement!==oe&&(oe.value=K.value),s.frozen=1,s.continuous=0,O(`frozen`),O(`continuous`),g.length=0,t.clear(),v(),g[0].start=d-e/100*s.duration}M(D(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let ce=D(`鼠标引力 · 恒星读数`);N(ce,`启用逐星引力`,()=>{s.source=0,s.mode=3,b.stop(),O(`source`),O(`mode`)}),M(ce,[`attraction`,`influence`,`shockRadius`,`shockStrength`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let le=document.createElement(`output`);le.className=`star-info`,ce.append(le);let ue=document.createElement(`a`);ue.href=`./credits.txt`,ue.target=`_blank`,ue.rel=`noopener`,ue.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,ce.append(ue);let de=D(`天文事件`);M(de,[`meteorAuto`,`meteorDrag`,`skyEventsAuto`]);let q=document.createElement(`label`);q.className=`control-row`,q.textContent=`仅显示本次演示`;let fe=document.createElement(`input`);fe.type=`checkbox`,fe.id=`event-preview-only`,q.append(fe),de.append(q);let pe=[[`meteor`,`预览流星`],[`meteor-shower`,`预览流星雨`],[`dust`,`预览尘埃漫游`],[`birth`,`预览恒星初生`],[`supernova`,`预览超新星`],[`echo`,`预览光回声`]];function me(e,t){m||(s.diagnostic=0,O(`diagnostic`),be(),u=0,Z.value=`0`,De(),(e===`meteor`||e===`meteor-shower`)&&(s.layerMeteor=1,O(`layerMeteor`)),Y.textContent=``,n(e,t))}for(let[e,t]of pe)N(de,t,()=>me(e));J.forEach((e,t)=>N(de,`超新星对照 · ${e}`,()=>me(`supernova`,t)));let Y=document.createElement(`output`);Y.className=`star-info`,Y.setAttribute(`aria-live`,`polite`),N(de,`保留最近预览的星点或遗迹`,()=>{Y.textContent=r()}),de.append(Y);let he=document.createElement(`div`);he.className=`star-info`,he.textContent=`左键快划后松开可召唤流星。单次预览可在场景暂停时播放。`,de.append(he);let ge=D(`画面与性能`),_e=document.createElement(`fieldset`);_e.className=`layer-options`;let ve=document.createElement(`legend`);ve.textContent=`图层`,_e.append(ve),ge.append(_e),M(_e,[..._t]),M(ge,[`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let X=document.createElement(`output`);X.className=`star-info`;let ye=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function be(){X.textContent=ye[s.diagnostic],X.hidden=s.diagnostic===0}x.get(`diagnostic`).addEventListener(`input`,be),be(),ge.append(X),N(ge,`冻结画质基线`,()=>{i.skip(),P({...s,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),N(ge,`前进一帧`,()=>{s.frozen=1,O(`frozen`),f+=1/Number(ht.fps[1][s.fps])}),M(D(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),M(D(`银河尘带`),[`galaxyBand`,`galaxy`,`galaxyExposure`,`galaxyContrast`]);let xe=D(`Dawn Rim / 晨曦光影`),Se=document.createElement(`output`);Se.className=`star-info`,Se.setAttribute(`role`,`status`);let Ce=N(xe,`冻结晨曦`,()=>{c.toggle(s),De()});Ce.id=`freeze-dawn`;let we=N(xe,`A/B 对比`,()=>{l=!l,De()});we.id=`compare-dawn`;let Te=[`合成画面`,`Dawn Source · 晨曦源`,`Rim Core · 锐核`,`Scattered Glow · 散射`],Ee=document.createElement(`label`);Ee.className=`control-row`,Ee.textContent=`晨曦调试视图`;let Z=document.createElement(`select`);Z.id=`dawn-view`,Te.forEach((e,t)=>Z.add(new Option(e,String(t)))),Z.addEventListener(`change`,()=>{u=Number(Z.value),u!==0&&(s.dawnRender=2,O(`dawnRender`)),De()}),Ee.append(Z),xe.append(Ee);function De(){Ce.setAttribute(`aria-pressed`,String(c.frozen)),Ce.textContent=c.frozen?`恢复晨曦动态`:`冻结晨曦`,we.setAttribute(`aria-pressed`,String(l)),Se.textContent=l?`A · 原始边缘`:`B · `+Te[u]}function Oe(){c.reset(),l=!1,u=0,Z.value=`0`,De()}function ke(e){for(let t of xt)s[t]=e[t],O(t);Oe()}N(xe,`重置晨曦`,()=>ke(Ct())).id=`reset-dawn`;let Ae=`aeon:dawn:v1`;N(xe,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(xt.map(e=>[e,s[e]]));localStorage.setItem(Ae,JSON.stringify({version:4,settings:e})),Se.textContent=`晨曦预设已保存`}catch{Se.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,N(xe,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(Ae);e&&ke(wt(e)),Se.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{Se.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,De(),xe.append(Se),M(xe,[...xt]);let je=()=>JSON.stringify({version:4,settings:s},null,2);function Me(e){let t=URL.createObjectURL(new Blob([je()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}N(xe,`导出晨曦 JSON`,()=>Me(`aeon-dawn-preset.json`));let Q=D(`书签与预设`),Ne=`aeon:observatory:preset:v1:`,Pe=document.createElement(`input`);Pe.type=`text`,Pe.maxLength=64,Pe.placeholder=`预设名称`,Pe.setAttribute(`aria-label`,`预设名称`),Q.append(Pe);let $=document.createElement(`select`);$.setAttribute(`aria-label`,`已保存的预设`),Q.append($);function Fe(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(Ne)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));$.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)$.add(new Option(e,e));$.value=t.includes(e)?e:``}N(Q,`将当前设置保存为预设`,()=>{let e=Pe.value.trim();if(!e)w.textContent=`请输入预设名称`,Pe.focus();else try{let t=Ne+e;if(localStorage.getItem(t)!==null){w.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,je()),Fe(e),Pe.value=``,w.textContent=`已保存预设 `+e}catch{w.textContent=`本机存储不可用，可导出 JSON。`}}),N(Q,`载入所选预设`,()=>{let e=$.value;if(!e)w.textContent=`请先选择预设`;else try{let t=localStorage.getItem(Ne+e);if(t===null){Fe(),w.textContent=`找不到所选预设`;return}P(wt(t)),w.textContent=`已载入预设 `+e}catch{w.textContent=`无法读取预设`}});try{Fe()}catch{w.textContent=`本机存储不可用，可导出 JSON。`}N(Q,`恢复默认预设`,()=>P(Ct()));let Ie=e=>`aeon:observatory:v1:`+e,Le=`A`;N(Q,`切换 A/B`,()=>{try{let e=localStorage.getItem(Ie(`A`)),t=localStorage.getItem(Ie(`B`));if(!e||!t){w.textContent=`请先保存 A 和 B`;return}let n=Le===`A`?`B`:`A`;P(wt(n===`A`?e:t)),Le=n,w.textContent=`当前对照 `+n}catch{w.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=Ie(e);N(Q,`保存 `+t,()=>{try{localStorage.setItem(n,je()),w.textContent=`已保存 `+t}catch{w.textContent=`本机存储不可用，可导出 JSON。`}}),N(Q,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(P(wt(r)),(e===`A`||e===`B`)&&(Le=e)),w.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{w.textContent=`无法读取记录`}})}N(Q,`导出 JSON`,()=>Me(`aeon-preset.json`));let Re=document.createElement(`input`);Re.type=`file`,Re.accept=`.json`,Re.hidden=!0,Re.onchange=async()=>{try{Re.files?.[0]&&(P(wt(await Re.files[0].text())),w.textContent=`已载入 JSON`)}catch{w.textContent=`文件不符合 AEON 预设格式`}finally{Re.value=``}},Q.append(Re),N(Q,`导入 JSON`,()=>Re.click());function ze(e){m=e,b.stop(),m?(h=s.mode,s.mode=0):(s.mode=h,O(`mode`)),a.hidden=m,T.hidden=m||!s.debug}N(Q,`静默（Esc 或点按画面返回）`,()=>ze(!0)),e.addEventListener(`click`,()=>{m&&ze(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(m?ze(!1):a.open=!1)}),Q.append(w),a.hidden=!1;let Be=0,Ve=0;return{s,packed:_,starInfo:le,dawn:c,entranceEditor:H,get eventsOnly(){return fe.checked},get silent(){return m},get dawnView(){return l?0:u},get dawnVisible(){return s.dawnEnabled&&!l},setRenderInfo(e){E=e},get time(){return d},advance(t,n,r=!1){let i=f,a=r?0:s.frozen?i:t*s.rate;f=0,d+=a,U(),r||b.advance(a,s.frozen?i:n),c.advance(a,s);for(let e of[`longitude`,`latitude`]){let t=C.get(e);document.activeElement!==t&&t.value!==k(e)&&O(e)}!r&&s.continuous&&!s.frozen&&d>=p&&(v(),p=d+Math.max(.35,s.duration*.75));for(let e=g.length-1;e>=0;e--)d-g[e].start>=s.duration&&g.splice(e,1);return g.forEach((e,t)=>_.set([e.x,e.y,(d-e.start)/s.duration,Number(e.central)],4*t)),document.activeElement!==K&&document.activeElement!==oe&&(oe.value=K.value=String(Math.round((g.length?_[(g.length-1)*4+2]:0)*100))),T.hidden=!s.debug||m,Be++,Ve+=n,Ve>=.5&&(T.textContent=(Be/Ve).toFixed(1)+` FPS · `+(1e3*Ve/Be).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+g.length+` 波 · `+E,Be=0,Ve=0),g.length}}}var At=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,jt=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,Mt=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,Nt=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function Pt(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var Ft=Pt(18),It=1e-7;Math.log((Math.PI/2-Ft)/It);function Lt(e,t=18){if(e<=Pt(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function Rt(e=18){let t=Pt(e),n=Math.log((Math.PI/2-t)/It);return Float32Array.from({length:2048},(r,i)=>Lt(t+It*Math.exp(n*i/2047),e))}var zt=.002;function Bt(e,t){let n=[zt,.004,.008,.016,.028,.045,.072,.11,.16,.23,.32,.43,.56,.7,.83,.92,1],r=Array(n.length);r[n.length-1]=t;let i=new Float32Array(t.length),a=t=>r[t]??=Rt(e/n[t]);return e=>{if(e>=1)return t;let r=Math.max(zt,e),o=n.findIndex(e=>e>r),s=a(o-1),c=a(o),l=Math.log(r/n[o-1])/Math.log(n[o]/n[o-1]);for(let e=0;e<i.length;e++)i[e]=s[e]+l*(c[e]-s[e]);return i}}function Vt(e,t,n=8192){let r=Pt(t),i=Math.log((Math.PI/2-r)/It)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=It*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var Ht=Math.PI/180;function Ut(e){return Number.isFinite(e)&&e>0?Math.min(1,Math.log1p(e)/Math.log1p(45)):0}function Wt(e,t){if(!(e>0))return 0;let n=Number(t&4294967295n)^Number(t>>32n),r=Math.imul(n^n>>>16,569420461);return r=Math.imul(r^r>>>15,0x735a2d97),.18/(1+2.4*2**(((r^r>>>15)>>>0)/4294967296-.5)/e)}var Gt=[0,0,0];function Kt(e,t){let n=t.longitude*Ht,r=t.latitude*Ht,i=Math.cos(r),a=[i*Math.sin(n),Math.sin(r),i*Math.cos(n)],o=e[0]*a[0]+e[1]*a[1]+e[2]*a[2];return{axis:a,along:o,acrossSquared:Math.max(0,1-o*o)}}function qt(e,t){return Math.sqrt(1-e*e*t.acrossSquared)-e*t.along}function Jt(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*Ht/2));if(r.lens&&s<=Pt(r.distance))return null;let c=r.lens?Lt(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*Ht,m=r.longitude*Ht,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var Yt=class{count;base;direction;velocity;photometry;flux;depthWeight;orbitDepth;ids;view;moving;shocks=[];nearest=-1;affected=0;constructor(e,t=0){let n=this.view=new DataView(e);if(n.byteLength<12||n.getUint32(0)!==0x47414531||n.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let r=this.count=n.getUint32(4,!0);if(12+r*36!==e.byteLength)throw Error(`星表记录不完整`);let i=r+t;this.base=new Float32Array(i*3),this.velocity=new Float32Array(i*3),this.photometry=new Float32Array(i*2),this.ids=new BigUint64Array(r),this.moving=new Uint8Array(i),this.flux=new Float32Array(i),this.depthWeight=new Float32Array(i),this.orbitDepth=new Float32Array(i);for(let e=0;e<r;e++){let t=12+e*36,r=-n.getFloat32(t+8,!0)*Ht,i=n.getFloat32(t+12,!0)*Ht;this.ids[e]=n.getBigUint64(t,!0),this.depthWeight[e]=Ut(n.getFloat32(t+24,!0)),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([n.getFloat32(t+28,!0),n.getFloat32(t+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6)),this.orbitDepth[e]=Wt(this.flux[e],this.ids[e])}this.direction=this.base.slice()}setTransient(e,t,n,r){let i=this.count+e;this.clearTransient(e),this.base.set(t,3*i),this.direction.set(t,3*i),this.photometry.set([n,r],2*i)}clearTransient(e){let t=this.count+e;this.moving[t]&&this.affected--,this.moving[t]=0,this.flux[t]=0,this.velocity.fill(0,3*t,3*t+3);for(let e of this.shocks)for(let n=e.impacts.length-1;n>=e.next;n--)e.impacts[n].index===t&&e.impacts.splice(n,1)}describe(e){if(e<0)return``;if(e>=this.count)return`模拟恒星 · 新生星点`;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}clearShocks(){this.shocks.length=0}releaseShock(e,t,n=0,r=!1){let i=2*Math.sin(t.shockRadius*Ht/2),a=.2625*t.shockStrength;if(!a)return;let o=[],s=this.direction,c=this.base,l=r?Kt(e,t):null,u=l?.axis??Gt;for(let r=n;r<this.flux.length;r++){if(r>=this.count&&!this.flux[r]&&!this.moving[r]||t.mode===3&&!this.moving[r])continue;let n=3*r,d=l?this.orbitDepth[r]:0,f=l?qt(d,l):1,p=s[n]-(e[0]*f+u[0]*d),m=s[n+1]-(e[1]*f+u[1]*d),h=s[n+2]-(e[2]*f+u[2]*d),g=Math.hypot(p,m,h)/i;if(g>=1)continue;let _=p*c[n]+m*c[n+1]+h*c[n+2],v=p-_*c[n],y=m-_*c[n+1],b=h-_*c[n+2],x=Math.hypot(v,y,b);if(x<1e-6)continue;let S=a*(1-g*g)/x;o.push({index:r,delay:.22*g,velocity:[S*v,S*y,S*b]})}o.length&&(o.sort((e,t)=>e.delay-t.delay),this.shocks.length===3&&this.shocks.shift(),this.shocks.push({time:0,next:0,impacts:o}))}advanceShocks(e){let t=this.velocity;for(let n=this.shocks.length-1;n>=0;n--){let r=this.shocks[n];for(r.time+=e;r.next<r.impacts.length&&r.impacts[r.next].delay<=r.time;){let e=r.impacts[r.next++],n=3*e.index,i=t[n]+e.velocity[0],a=t[n+1]+e.velocity[1],o=t[n+2]+e.velocity[2],s=Math.min(1,.5/Math.max(1e-6,Math.hypot(i,a,o)));t[n]=i*s,t[n+1]=a*s,t[n+2]=o*s,this.moving[e.index]||(this.moving[e.index]=1,this.affected++)}r.next===r.impacts.length&&this.shocks.splice(n,1)}}advance(e,t,n,r=0,i=!1){if((n.source!==0||n.mode!==2&&n.mode!==3)&&this.clearShocks(),e>0&&this.shocks.length&&this.advanceShocks(e),!t&&!this.affected)return this.nearest=-1,!1;let a=2*Math.sin(n.influence*Ht/2),o=Math.min(.95*a,n.repulsion*Ht),s=n.maxShift*Ht,c=n.elasticity,l=n.resistance,u=Math.max(1,Math.ceil(e*120)),d=e/u,f=this.direction,p=this.velocity,m=this.base,h=t&&i?Kt(t,n):null,g=h?.axis??Gt,_=!1,v=-1,y=a*a,b=0;for(let i=0;i<this.flux.length;i++){if(i>=this.count&&!this.flux[i]&&!this.moving[i])continue;let x=3*i,S=h?this.orbitDepth[i]:0,C=h?qt(S,h):1,w=t?t[0]*C+g[0]*S-f[x]:0,T=t?t[1]*C+g[1]*S-f[x+1]:0,E=t?t[2]*C+g[2]*S-f[x+2]:0,D=w*w+T*T+E*E,O=!!t&&i>=r&&D<a*a;if(O&&D<y&&(y=D,v=i),!O&&!this.moving[i])continue;if(e===0){b+=this.moving[i];continue}let k=Math.sqrt(D),A=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*i])*.55,j=O?n.attraction*.08*A*(1-k/a)**2*(k-o)/Math.max(k,.001):0,M=w*m[x]+T*m[x+1]+E*m[x+2],N=f[x]-m[x],P=f[x+1]-m[x+1],F=f[x+2]-m[x+2];for(let e=0;e<u;e++)p[x]+=d*((w-M*m[x])*j-c*N-l*p[x]),p[x+1]+=d*((T-M*m[x+1])*j-c*P-l*p[x+1]),p[x+2]+=d*((E-M*m[x+2])*j-c*F-l*p[x+2]),N+=d*p[x],P+=d*p[x+1],F+=d*p[x+2];let I=Math.hypot(N,P,F),L=Math.min(1,s/Math.max(I,1e-10)),R=m[x]+L*N,z=m[x+1]+L*P,B=m[x+2]+L*F,ee=Math.hypot(R,z,B);if(!O&&I<1e-5&&Math.hypot(p[x],p[x+1],p[x+2])<1e-4){for(let e=x;e<x+3;e++)f[e]=m[e],p[e]=0;this.moving[i]=0}else f[x]=R/ee,f[x+1]=z/ee,f[x+2]=B/ee,this.moving[i]=1,b++;_=!0}return this.affected=b,this.nearest=v,_}},Xt=Math.PI/180,Zt=5,Qt=[1,-1,1,-1];function $t(e,t,n,r,i,a,o=0,s){let c=n.longitude*Xt,l=n.latitude*Xt,u=Math.sin(c),d=Math.cos(c),f=Math.sin(l),p=Math.cos(l),m=Math.tan(n.fov*Xt/2),h=(r+60)/i,g=1+60/i,_=m*Math.hypot(h,g),v=a.data.length/2-1,y=v/(a.maximum-a.minimum),b=0;function x(t,n,r,i,a){Math.abs(t)>h||Math.abs(n)>g||a<5e-4||(e[b++]=t,e[b++]=n,e[b++]=r,e[b++]=i,e[b++]=Math.min(a,32))}let{direction:S,photometry:C,flux:w,depthWeight:T,orbitDepth:E}=t;for(let e=3*o,t=2*o;e<S.length;e+=3,t+=2){let r=C[t],i=C[t+1],o=w[t/2];if(o<=0||r>n.starLimit)continue;let c=s?T[t/2]:0,l=d*S[e]-u*S[e+2]-(s?.[0]??0)*c,h=d*S[e+2]+u*S[e],g=p*S[e+1]-f*h-(s?.[1]??0)*c,b=p*h+f*S[e+1]-(E?.[t/2]??0);if(!n.lens){b>0&&x(l/(b*m),g/(b*m),r,i,o);continue}let D=Math.sqrt(l*l+g*g),O=Math.atan2(D,b),k=Math.max(D,1e-8);for(let e=0;e<Qt.length;e++){let t=Qt[e],n=((e<2?Math.PI:3*Math.PI)-t*O-a.minimum)*y;if(n<0||n>v)continue;let s=Math.min(Math.floor(n),v-1),c=n-s,u=2*s,d=a.data[u]+(a.data[u+2]-a.data[u])*c;if(d>_)continue;let f=a.data[u+1]+(a.data[u+3]-a.data[u+1])*c,p=t*d/(k*m);x(l*p,g*p,r,i,o*Math.min(24,f/k))}}return b/Zt}var en=Zt*Float32Array.BYTES_PER_ELEMENT,tn=Qt.length;function nn(e,t,n){let r=e.createProgram(),i=[];for(let[a,o]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(a);e.shaderSource(t,o),e.compileShader(t),e.attachShader(r,t),i.push(t)}return e.linkProgram(r),{program:r,shaders:i}}function rn(e,t){let{program:n,shaders:r}=t,i=e.getProgramParameter(n,e.LINK_STATUS),a=i?``:r.map(t=>e.getShaderInfoLog(t)).filter(Boolean).join(`
`)||e.getProgramInfoLog(n)||`Shader link failed`;for(let t of r)e.detachShader(n,t),e.deleteShader(t);if(!i)throw e.deleteProgram(n),Error(a);return n}async function an(e,t,n){let r=e.getExtension(`KHR_parallel_shader_compile`),i=nn(e,t,n);if(r)for(;!e.getProgramParameter(i.program,r.COMPLETION_STATUS_KHR);){if(e.isContextLost())throw Error(`图形设备在准备星空时断开`);await new Promise(e=>setTimeout(e,16))}return rn(e,i)}var on=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function sn(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var cn=`#version 300 es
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
`,ln=`#version 300 es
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
`;function un(e){return an(e,cn.replace(`/* SPACE_EFFECTS */`,He).replace(`/* STELLAR_STYLE */`,ue),ln)}function dn(e,t,n){let r=sn(e,n,[...on,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`,`revealMagnitude`]),i,a=e.createVertexArray();e.bindVertexArray(a);let o=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,o);let s=new Float32Array(t.flux.length*tn*(en/4));e.bufferData(e.ARRAY_BUFFER,s.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,en,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,en,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let c=e.createFramebuffer(),l=e.createTexture(),u=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],d=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,l),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let f=0,p=0;return{get bytes(){return f*p*u[d].bytes},get format(){return u[d].label},setOpticalTable(e,t){i=Vt(e,t)},draw(m,h,g,_,v=!1,y,b=g.starLimit+1){if(e.bindFramebuffer(e.FRAMEBUFFER,c),m!==f||h!==p){for(f=m,p=h,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,l);d<u.length;d++){let t=u[d];if(e.texImage2D(e.TEXTURE_2D,0,t.internal,m,h,0,t.channels,t.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,l,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(d===u.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,m,h),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(n),_(r),e.uniform1f(r.renderScale,g.scale),e.uniform1f(r.haloThreshold,g.bloomThreshold),e.uniform1f(r.revealMagnitude,b),e.uniform3f(r.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(r.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(a);let x=Math.min(g.starLimit,b+.38),S=x<g.starLimit?{...g,starLimit:x}:g,C=$t(s,t,S,m,h,i,v?t.count:0,y);e.bindBuffer(e.ARRAY_BUFFER,o),C>0&&e.bufferSubData(e.ARRAY_BUFFER,0,s,0,en/4*C),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,C),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var fn=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,pn=12,mn=13;async function hn(t){let n=t.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!n)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let r=n;performance.mark(`aeon:startup`);async function i(e){let t=new Image;return t.src=e,await t.decode(),t}let a=Promise.all([fetch(Nt).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),i(Mt)]).then(e=>(performance.mark(`aeon:catalog-and-panorama`),e)),o=Promise.all([an(r,fn,e.replace(`/* SPACE_EFFECTS */`,He).replace(`/* DAWN_RIM */`,We).replace(`/* DAWN_FILAMENTS */`,Ge).replace(`/* LENSED_DAWN */`,Ue).replace(`/* STELLAR_STYLE */`,ue).replace(`/* METEOR */`,ke).replace(`/* SKY_EVENTS */`,Oe).replace(`/* ENTRANCE */`,le)),un(r)]).then(e=>(performance.mark(`aeon:programs`),e)),[[s,c],[l,u]]=await Promise.all([a,o]),d=new Yt(s,mn),f=dn(r,d,u),p=[st(c)];r.useProgram(l);let m=r.createTexture();r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,m),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.NEAREST),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MAG_FILTER,r.NEAREST),r.uniform1i(r.getUniformLocation(l,`angles`),0),r.uniform1i(r.getUniformLocation(l,`starField`),3);let h=r.getExtension(`EXT_texture_filter_anisotropic`),g=h?Math.min(8,r.getParameter(h.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,_=r.getParameter(r.MAX_TEXTURE_SIZE),v=r.getParameter(r.MAX_VIEWPORT_DIMS);r.pixelStorei(r.UNPACK_COLORSPACE_CONVERSION_WEBGL,r.NONE);function y(e,t,n){r.activeTexture(r.TEXTURE0+e),r.bindTexture(r.TEXTURE_2D,t),r.texImage2D(r.TEXTURE_2D,0,r.SRGB8_ALPHA8,r.RGBA,r.UNSIGNED_BYTE,n),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.LINEAR_MIPMAP_LINEAR),r.generateMipmap(r.TEXTURE_2D),h&&r.texParameterf(r.TEXTURE_2D,h.TEXTURE_MAX_ANISOTROPY_EXT,g)}let S=new Map;for(let[e,t]of[[1,`sky`],[2,`galaxyMap`],[4,`observedMap`]]){let n=r.createTexture();S.set(e,n),r.activeTexture(r.TEXTURE0+e),r.bindTexture(r.TEXTURE_2D,n),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_S,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_WRAP_T,r.CLAMP_TO_EDGE),r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MAG_FILTER,r.LINEAR),e===4?y(e,n,c):(r.texParameteri(r.TEXTURE_2D,r.TEXTURE_MIN_FILTER,r.LINEAR),r.texImage2D(r.TEXTURE_2D,0,r.SRGB8_ALPHA8,1,1,0,r.RGBA,r.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]))),r.uniform1i(r.getUniformLocation(l,t),e)}performance.mark(`aeon:scene-textures`);let C=`idle`;function w(){C=`loading`,Promise.all([i(At),i(jt)]).then(([e,t])=>{r.isContextLost()||(p[1]=st(t),y(1,S.get(1),e),y(2,S.get(2),t),C=`ready`)}).catch(e=>{C=`failed`,console.warn(`旧版星空加载失败`,e)})}let E=sn(r,l,[...on,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layers`,`diagnostic`,`useCatalog`,`entranceLight`,`eventStarOnly`,`novaProfile`,`entranceCamera`,`entranceView`,`entranceLens`,`entranceOrbit`,`entranceBeacon`,`entranceCoreVisible`,`entranceCaptureNebula`,`entranceTransport`,`entrancePrism`,`entranceOptics`,`entranceDepths[0]`,`entranceSubjectDepth`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`,`tracks[0]`,`lensedDawnShape`,`lensedDawnStyle`,`lensedDawnEdge`,`lensedDawnDetail`,`dawnView`,`meteorData[0]`,`meteorCount`,`meteorPixel`,`skyEvents[0]`,`eventPixel`,`skyStyle[0]`,`skyMemory[0]`,`skyMemoryCount`]),D=new Float32Array(224);r.uniform1f(E.textureAnisotropy,g),r.uniform1fv(E[`entranceDepths[0]`],new Float32Array(b)),r.uniform1f(E.entranceSubjectDepth,T);let[O,k]=crypto.getRandomValues(new Uint32Array(2)),A=$(O),j=$(k),M=he(fe.meteor,$(O^332366683)),N={dust:he(fe.dust,$(O^0x4c312bea)),birth:he(fe.birth,$(O^0xbb54eca9)),supernova:he(fe.supernova,$(O^0x45f50df7))},P=new Float32Array(192),F=new Float32Array(de.length*4),I=new Float32Array(de.length*4),L=new Float32Array(96),R=Te(null);try{R=Te(localStorage.getItem(Ce))}catch{}let z=R.archive,B=new Map,ee=d.photometry.subarray(0,2*d.count),te=[],V=$(Date.now()^0x51ec6f21),H=null,U=new Map(R.active.map(e=>[e.kind,e])),W=R.time,re=R.time,G=0,K=null,q=null;function pe(){re=W;try{return localStorage.setItem(Ce,Ee(W,U.values(),z)),!0}catch{return!1}}window.addEventListener(`pagehide`,()=>{(z.length||U.size)&&pe()});let me=ce(!matchMedia(`(prefers-reduced-motion: reduce)`).matches&&new URLSearchParams(location.search).get(`intro`)!==`off`,()=>{K=null,H=null});t.addEventListener(`pointerdown`,me.skip);let J=kt(t,{release(e,t){let n=Jt(e,t,innerWidth/innerHeight,Y);n&&d.releaseShock(n,Y,J.eventsOnly?d.count:0,!0)},clear(){d.clearShocks()}},Me,Q,me),Y=J.s;function ge(){return Y.dawnRender===2&&Y.lens&&J.dawnVisible&&J.dawnView}function X(){return Y.layerMeteor&&!Y.diagnostic&&!ge()}function we(e,t=!1,n=[1,1,1],r=t?G:W){if(te.length===12){if(!t)return!1;te.shift()}let{magnitude:i,colorIndex:a,flux:o}=Be(ee,Y.starLimit,j()),s=new Float32Array([...e.origin,n[0],...e.tangent,n[1],0,e.run,e.bow,n[2],i,a,o,0]);return te.push({start:r,duration:e.duration,demo:t,packet:s}),!0}function Z(e,t){H={hits:ze(e,V,t),next:0,start:t?G:W,demo:t}}function Ae(){if(!H)return;let e=(H.demo?G:W)-H.start;for(;H.next<H.hits.length&&H.hits[H.next].at<=e;){let t=H.hits[H.next++];X()&&(H.demo||!J.eventsOnly)&&e-t.at<t.path.duration&&we(t.path,H.demo,t.tint,H.start+t.at)}H.next===H.hits.length&&e>H.hits[H.hits.length-1].at+1.6&&(H=null)}function je(e,t,n,r,i,a,o,s=!1){if(Y.frozen&&!s||!X())return;let c={...Y,lens:0},l=Pe(Jt(e,t,i,c),Jt(n,r,i,c),a,o);return l&&we(l,s)?l:void 0}function Me(e,n){me.skip();let r=t.clientWidth/Math.max(1,t.clientHeight);H?.demo&&(H=null);for(let e=te.length-1;e>=0;e--)te[e].demo&&te.splice(e,1);if(e===`meteor`||e===`meteor-shower`){K=null;let t=Fe(j,r),n=e===`meteor-shower`?je(.24,.19,.48,.3,r,t.bow,t.speed,!0):je(t.x,t.y,t.endX,t.endY,r,t.bow,t.speed,!0);e===`meteor-shower`&&n&&Z(n,!0);return}let i=e===`supernova`?n===void 0?.14+.055*j():.17:(e===`birth`?.12:.16)+(e===`dust`?.14:.072)*j(),a=e===`supernova`?n===void 0?.27+.09*j():.3:e===`dust`?.31+.23*j():(e===`birth`?.29:.33)+.064*j();K=ve(e,Jt(i,a,r,e===`dust`?{...Y,lens:0}:Y)??Jt(i,a,r,{...Y,lens:0}),G,!0,n===void 0?Math.floor(j()*4294967296):844951893,n??(e===`supernova`?3:1)),(e===`birth`||e===`supernova`)&&(q=n===0?null:K)}function Q(){let e=q;return e?(z.some(t=>ct(t,e))||De(z,ve(e.kind,e.origin,W,!1,e.seed,e.novaProfile)),pe()?`已记住这颗天体的位置`:`已保留在当前会话，浏览器存档不可用`):`先播放恒星初生、超新星抛射或气体撞击`}function Le(e){let t=e.seed/4294967296,n=$(e.seed);return[t,.78+.46*n(),e.kind===`dust`?(n()-.5)*.92:n()*Math.PI*2,.84+.32*n()]}function Re(e){if(U.has(e))return;let n=t.clientWidth/Math.max(1,t.clientHeight),r=e===`dust`?Jt(.15+j()*.7,.25+j()*.5,n,{...Y,lens:0}):_e(j),i=Math.floor(j()*4294967296),a=e===`supernova`?i%5==0?2:3:1,o=ve(e,r,W,!1,i,a);U.set(e,o);let s=be(o,A(),A());s&&U.set(`echo`,s),e!==`dust`&&pe()}Ve(t,()=>!(!Y.meteorDrag||Y.mode===1||Y.frozen||J.silent||J.eventsOnly||!X()),({first:e,last:t,bow:n,speed:r},i)=>{let a=je((e.x-i.left)/i.width,(e.y-i.top)/i.height,(t.x-i.left)/i.width,(t.y-i.top)/i.height,i.width/i.height,-n,Ne(r));a&&!H&&V()<.02&&Z(a,!1)});let Ke=0,qe=0,Je,Ye,Xe=0,Ze=0,$e=null;t.addEventListener(`pointermove`,e=>{$e=[e.clientX/t.clientWidth,e.clientY/t.clientHeight]}),t.addEventListener(`pointerleave`,()=>{$e=null}),window.addEventListener(`blur`,()=>{$e=null});let et=-1/0,nt=0,rt=0,it=0,at=``,ot=0,ct=(e,t)=>e.kind===t.kind&&e.seed===t.seed&&e.novaProfile===t.novaProfile&&e.origin.every((e,n)=>e===t.origin[n]),lt=e=>[e.seed,...e.origin].join(`/`),ut=e=>K?.kind===e?K:J.eventsOnly||!Y.skyEventsAuto?void 0:U.get(e),pt=e=>ye(e,e.sample?G:W);function mt(e,t){let n=new Map(t.filter(e=>e.kind===`birth`).map(e=>[lt(e),{event:e,phase:1}]));e&&n.set(lt(e),{event:e,phase:pt(e)});for(let[e,t]of B)n.has(e)||(d.clearTransient(t),B.delete(e),ot++);let r=new Set(B.values());for(let[e,{event:t,phase:i}]of n){let n=t.seed/4294967296,a=3.7+1.28*n,o=B.get(e);if(o===void 0){for(o=0;r.has(o);)o++;r.add(o),B.set(e,o),d.setTransient(o,t.origin,a,.47+1.15*n)}let s=d.count+o,c=Math.fround(Se(i,.32*10**(-.4*(a-6.6))));d.flux[s]!==c&&(d.flux[s]=c,ot++)}}function gt(e){if(!z.length||J.eventsOnly||Y.diagnostic||ge())return[];let t=Jt(.5,.5,e,{...Y,lens:0}),n=e=>e.origin[0]*t[0]+e.origin[1]*t[1]+e.origin[2]*t[2],r=z.filter(e=>e.kind!==`echo`&&(!K||!ct(e,K)));return r.length>pn&&r.sort((e,t)=>n(t)-n(e)),r.slice(0,pn)}function _t(e){let n=1e3/Number(ht.fps[1][Y.fps]);if(e+.1<it)return;let i=rt?(e-rt)/1e3:0;rt=e,it=it>0&&e-it<n?it+n:e+n;let a=!document.hidden&&i<2?i:0,o=me.active,s=me.advance(a),c=o?s:i;Y.source===1&&C===`idle`&&w(),Y.source===0&&C===`failed`&&(C=`idle`);let u=Math.tan(Y.fov*Math.PI/360),h=J.entranceEditor.timing,g=me.active?ie(me.time,u,h):null,y=g?J.entranceEditor.layer:`all`,S=J.advance(Math.min(c,.1),c,me.active),T=g?0:S,O=g&&Y.auto&&!Y.frozen?ne(me.time,Tt(Y,Y.rate,1),Y.direction?-1:1,h):{offset:0,travel:0},k=Y.source===1&&C!==`ready`?0:Y.source,A=g&&g.mass<.002?0:y===`optics`?1:Y.lens,R=g&&A?g.mass:1,ee=u/(g?.zoom??1),V=g||k!==Y.source?{...Y,longitude:O.offset===0?Y.longitude:(Y.longitude+O.offset+360)%360,source:k,lens:A,fov:g&&g.zoom!==1?360*Math.atan(ee)/Math.PI:Y.fov}:Y,H=Y.frozen?0:s;G+=a,W+=H;for(let e=te.length-1;e>=0;e--){let t=te[e];(t.demo?G:W)-t.start>=1.22*t.duration&&te.splice(e,1)}K&&G>=K.start+K.duration&&(K=null);for(let[e,t]of U)W>=t.start+t.duration&&(De(z,t),U.delete(e),e!==`dust`&&pe());W-re>=15&&(z.length||U.size)&&pe(),g||Ae(),Y.meteorAuto&&X()&&!J.eventsOnly&&M(H,()=>we(Ie(j))),Y.skyEventsAuto&&!J.eventsOnly&&!Y.diagnostic&&!ge()&&(N.dust(H,()=>Re(`dust`)),N.birth(H,()=>Re(`birth`)),N.supernova(H,()=>Re(`supernova`)));let ce=t.clientWidth/Math.max(1,t.clientHeight),le=g?[]:gt(ce),ue=g?void 0:ut(`birth`);(ue||le.length||B.size)&&mt(ue,le);let q=!g&&V.source===0&&Y.mode===3&&$e?Jt($e[0],$e[1],innerWidth/innerHeight,Y):null;if(d.advance(J.time-nt,q,Y,J.eventsOnly?d.count:0,!0)&&ot++,nt=J.time,e-et>200){let t=V.source===0?d.count.toLocaleString()+` 个 Gaia DR3 源 · `+d.affected+` 个活动源`:`旧版合成贴图仅用于对照`;J.starInfo.textContent=Y.source===V.source?d.describe(d.nearest)||t:C===`failed`?`旧版星空加载失败 · 正在显示观测星图`:`正在准备旧版星空…`,et=e}let fe=Math.min(Y.scale*devicePixelRatio,_/innerWidth,_/innerHeight,v[0]/innerWidth,v[1]/innerHeight),he=Math.max(1,Math.round(innerWidth*fe)),_e=Math.max(1,Math.round(innerHeight*fe));(t.width!==he||t.height!==_e)&&(t.width=he,t.height=_e);let ve=Ke!==Y.distance;if(ve&&(Je=Rt(Y.distance),Ye=Bt(Y.distance,Je)),ve||qe!==R){let e=Y.distance/R,t=R===1?Je:Ye(R);Xe=Pt(e),Ze=Math.log((Math.PI/2-Xe)/It),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,m),ve?r.texImage2D(r.TEXTURE_2D,0,r.R32F,t.length,1,0,r.RED,r.FLOAT,t):r.texSubImage2D(r.TEXTURE_2D,0,0,0,t.length,1,r.RED,r.FLOAT,t),f.setOpticalTable(t,e),Ke=Y.distance,qe=R}let ye=g?ae(g.magnitude,Y.starLimit):Y.starLimit+1,be=V.longitude*Math.PI/180,Se=V.latitude*Math.PI/180,Ce=J.time*Y.driftSpeed*.16,Te=Y.drift*Y.driftStrength*14e-5*(g?.dawn??1);function Ee(e){r.uniform2f(e.resolution,he,_e),r.uniform3f(e.lookup,Xe,It,Ze),r.uniform4f(e.orbit,Math.sin(be),Math.cos(be),Math.sin(Se),Math.cos(Se)),r.uniform1f(e.focal,ee),r.uniform1i(e.lensOn,V.lens),r.uniform1f(e.tension,Y.tension/100),r.uniform1f(e.driftTime,Ce),r.uniform4f(e.drift,Te,Y.width*.02,Y.turbulence/100,Y.coherence/100),r.uniform4fv(e[`waves[0]`],J.packed),r.uniform1i(e.waveCount,T),r.uniform1i(e.waveMode,Y.motion),r.uniform4f(e.waveShape,Y.radius*.02,Y.amplitude*4e-4,Y.speed,2*Y.wavelength/innerHeight),r.uniform3f(e.waveTrain,Y.count,Y.damping*.02,Y.asymmetry/100)}let Z=y===`all`?J.eventsOnly&&!g?vt.meteor:bt(Y):y===`dust`?vt.dust:y===`stars`?vt.stars:y===`optics`?vt.dust|vt.stars:0,Oe=!g&&Y.dawnRender===2&&Y.lens&&J.dawnVisible?J.dawnView:0,ke=J.dawnVisible&&V.lens&&(g?g.dawn>0:Y.diagnostic===0)&&Y.dawnIntensity>0&&((Z&vt.dawn)!==0||Oe!==0),je=ke&&Y.dawnRender===2&&(Z&(vt.stars|vt.dust))===0,Me=J.eventsOnly&&K?.kind===`birth`&&V.source===0;if(V.source===0&&((Z&vt.stars)!==0||je||Me)&&(g?g.stars>0||ke:Y.diagnostic===0)&&Y.stars>0){let e=[he,_e,Y.scale,be,Se,V.fov,Y.distance,R,V.lens,ot,Me,ye,Y.starCore,Y.starLimit,Y.haloRadius,Y.haloStrength,Y.starSize,Y.bloom,Y.bloomThreshold,Y.tension,Te,Y.width,Y.turbulence,Y.coherence,Te?Ce:0,T,...T?[...J.packed,Y.motion,Y.radius,Y.amplitude,Y.speed,Y.wavelength,Y.count,Y.damping,Y.asymmetry,innerHeight]:[]].join(`/`);e!==at&&(f.draw(he,_e,V,Ee,Me,void 0,ye),at=e)}if(Y.debug&&J.setRenderInfo((f.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+f.format),r.viewport(0,0,he,_e),r.useProgram(l),Ee(E),r.uniform1i(E.useCatalog,Number(V.source===0)),r.uniform3f(E.entranceLight,g?.dust??1,g?.stars??1,g?.dawn??1),r.uniform1i(E.entranceCoreVisible,Number(!!g&&(y===`all`||y===`core`))),r.uniform1i(E.entranceCaptureNebula,Number(!!g&&h!==null)),g){let e=oe(g,u),t=oe(ie(Math.max(0,me.time-x),u,h),u),n=y===`all`&&e.depth<b[b.length-1]?g.field:0,i=y===`all`||y===`nebula`;r.uniform3f(E.entranceCamera,e.depth,t.depth,n),r.uniform4f(E.entranceView,e.sinPitch,e.cosPitch,t.sinPitch,t.cosPitch),r.uniform2f(E.entranceLens,e.aperture,t.aperture);let a=O.travel*Math.PI/180;r.uniform2f(E.entranceOrbit,Math.sin(a),Math.cos(a)),r.uniform4f(E.entranceBeacon,g.beacon,g.flare,g.collapse,i?g.nebula:0),r.uniform3f(E.entranceTransport,g.infall,g.push,g.envelope),r.uniform4f(E.entrancePrism,se(e,u),g.reflections,g.coolGlare,g.sinceEntry),r.uniform4f(E.entranceOptics,g.shadow,g.rim,g.streak,g.whiteHalo)}else r.uniform3f(E.entranceCamera,0,0,0),r.uniform4f(E.entranceView,0,1,0,1),r.uniform2f(E.entranceLens,0,0),r.uniform2f(E.entranceOrbit,0,1),r.uniform4f(E.entranceBeacon,0,0,0,0),r.uniform3f(E.entranceTransport,0,0,0),r.uniform4f(E.entrancePrism,1,0,0,0),r.uniform4f(E.entranceOptics,1,1,0,0);if(r.uniform1i(E.eventStarOnly,Number(Me)),r.uniform4f(E.gravityTarget,q?.[0]??0,q?.[1]??0,q?.[2]??0,q?Y.influence*Math.PI/180:0),r.uniform1f(E.dustPull,Y.dustResponse*Y.attraction*3e-5),r.uniform1f(E.cssHeight,innerHeight),r.uniform2f(E.rim,Y.rim/100,Y.thickness),r.uniform4f(E.grade,2**Y.exposure,Y.contrast,Y.warmth*.0018,Y.galaxy),r.uniform3f(E.galaxyStyle,2**Y.galaxyExposure,Y.galaxyContrast,Y.galaxyBand/100),r.uniform3f(E.starStyle,Y.stars,Y.starSize/100,Y.bloom/100),r.uniform1i(E.layers,Z),r.uniform1i(E.diagnostic,g?0:Y.diagnostic),r.uniform3f(E.filamentLight,0,0,0),r.uniform4f(E.dawnLight,0,0,0,0),r.uniform1i(E.dawnView,Y.diagnostic||g?0:Oe),r.uniform4f(E.lensedDawnStyle,0,0,0,0),ke){let e=J.dawn.sample(V),t=p[e.source]??p[0];if(Y.dawnRender===2){let n=ft(Y,t,e.longitude,e.seconds);r.uniform4f(E.lensedDawnShape,...n.axis,n.arc,n.tangent),r.uniform4f(E.lensedDawnStyle,n.gain,n.coreGain,n.scatterGain,n.asymmetry),r.uniform4f(E.lensedDawnEdge,n.coreWidth,n.radial,n.softness,n.tint),r.uniform3f(E.lensedDawnDetail,n.background,n.detail,n.phase)}else if(Y.dawnRender===1){let n=dt(Y,t,e.longitude,e.seconds),i=Qe(e.longitude,Y.dawnMode===0?0:Y.dawnObserver/100),a=n.arc/.58*(.66+.5*n.horizontal),o=Math.max(.012,i.left*a*(1-.5*n.aspect)),s=Math.max(.012,i.right*a*(1+.5*n.aspect));r.uniform4f(E.filamentShape,...n.axis,o,s);let c=1.7+e.seconds;r.uniform3f(E.filamentLight,n.energy*i.fire,i.opening,n.warmth),r.uniform1f(E.filamentTime,c),tt(D,Y.dawnFilamentDensity,i.opening,c),r.uniform4fv(E[`tracks[0]`],D)}else{let n=dt(Y,t,e.longitude,e.seconds);r.uniform4f(E.dawnShape,...n.axis,n.arc,n.horizontal),r.uniform4f(E.dawnLight,n.energy,n.halo,n.softness,n.aspect),r.uniform4f(E.dawnEdge,n.core,n.radial,n.tint[0],n.tint[1]),r.uniform1f(E.dawnBlue,n.tint[2])}}let Q=0;if(!g&&X()&&(!J.eventsOnly||!K))for(let e of te)(!J.eventsOnly||e.demo)&&(e.packet[8]=((e.demo?G:W)-e.start)/e.duration,e.packet[15]=Y.starCore,P.set(e.packet,Q++*16));r.uniform1i(E.meteorCount,Q);let Ne=2*Math.tan(Y.fov*Math.PI/360)/innerHeight;Q&&(r.uniform4fv(E[`meteorData[0]`],P,0,Q*16),r.uniform1f(E.meteorPixel,Ne)),de.forEach((e,t)=>{let n=g?void 0:ut(e);if(n){if(F.set([...n.origin,pt(n)],t*4),e===`birth`&&V.source===0){let e=3*(d.count+B.get(lt(n)));F.set(d.direction.subarray(e,e+3),t*4)}I.set(Le(n),t*4)}else F[t*4+3]=-1}),r.uniform4fv(E[`skyEvents[0]`],F),r.uniform4fv(E[`skyStyle[0]`],I);let Pe=g?void 0:ut(`supernova`);r.uniform1i(E.novaProfile,Pe?.novaProfile??1);let $=0;for(let e of le){if(e.kind===`birth`&&V.source===0)continue;let t=Le(e);e.kind===`supernova`&&(t[3]*=xe(e,W)),L.set([...e.origin,e.kind===`birth`?1:2+e.novaProfile,...t],$++*8)}r.uniform1i(E.skyMemoryCount,$),$&&r.uniform4fv(E[`skyMemory[0]`],L,0,$*8),r.uniform1f(E.eventPixel,Ne),r.drawArrays(r.TRIANGLES,0,3)}function yt(e){r.isContextLost()||(_t(e),requestAnimationFrame(yt))}await new Promise((e,t)=>requestAnimationFrame(n=>{try{if(r.isContextLost())throw Error(`图形设备在第一帧前断开`);yt(n),performance.mark(`aeon:first-draw`),performance.measure(`AEON first draw`,`aeon:startup`,`aeon:first-draw`),e()}catch(e){t(e)}}))}var gn=document.querySelector(`#universe`),_n=document.querySelector(`#startup-status`);async function vn(){try{await hn(gn),_n.hidden=!0}catch(e){console.error(e),_n.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,_n.hidden=!1}}gn.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),_n.hidden=!1,_n.textContent=`正在等待图形设备恢复…`}),gn.addEventListener(`webglcontextrestored`,()=>location.reload()),vn();