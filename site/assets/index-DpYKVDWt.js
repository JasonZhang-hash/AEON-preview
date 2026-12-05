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
uniform int layers, diagnostic;
uniform vec4 grade; // exposure factor, contrast, warmth, galaxy gain
uniform vec3 galaxyStyle; // exposure, contrast, galactic band width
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
  float mask = lensOn ? smoothstep(-0.5*edge,0.5*edge,gap) : 1.0;

  vec3 display;
  if (dawnView != 0) {
    vec3 isolated = lensedDawn(screen,shadowRadius,gap,dx,dy);
    display = displayRGB(1.0 - exp(-3.0*isolated));
  } else if (diagnostic != 0) {
    display = opticalDebug(screen,dx*dustStretch,dy*dustStretch);
  } else {
    vec3 light = vec3(0);
    if ((layers & 2) != 0) light += diffuseLight(gasRay, sampleScreen, dx, dy);
    if ((layers & 1) != 0 && starStyle.x > 0.0) {
      vec3 stars = useCatalog ? texelFetch(starField,ivec2(gl_FragCoord.xy),0).rgb
                              : legacyStars(uv,dx,dy,length(gl_FragCoord.xy - 0.5 * resolution));
      light += stars * starStyle.x;
    }
    if (lensOn) light *= 1.0 + rim.x * exp(-abs(gap) * cssHeight / (2.0 * rim.y));
    if (lensOn && (layers & 4) != 0 && dawnLight.x > 0.0) light += dawnRadiance(screen, shadowRadius, gap, edge);
    if (lensOn && (layers & 4) != 0 && gap >= 0.0 && filamentLight.x > 0.0) {
      DawnStyle style = DawnStyle(filamentShape.xy, filamentShape.zw, filamentLight.x,
        filamentLight.y, filamentLight.z, filamentTime);
      light += dawnEffect(screen / shadowRadius, 2.0 / (resolution.y * shadowRadius), style, 0);
    }
    if (lensedDawnStyle.x > 0.0) light += lensedDawn(screen,shadowRadius,gap,dx,dy);
    if ((layers & 16) != 0 && meteorShape.x >= 0.0 && (!lensOn || gap >= 0.0)) light += meteorRadiance(ray);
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
`,t=`vec3 stellarTint(float colorIndex) {
  return mix(vec3(.69,.82,1.0), vec3(1.0,.78,.57), clamp((colorIndex+.35)/2.2,0.0,1.0));
}
float stellarCore(float magnitude, float scale) {
  return mix(.72,2.28,smoothstep(0.0,4.8,6.6-magnitude))*scale;
}
`,n=`uniform vec3 meteorOrigin, meteorTangent;
uniform vec4 meteorShape; // head phase, angular length, bow, radians per CSS pixel
uniform vec4 meteorPhotometry; // Gaia G, BP-RP, linear flux, star core scale
vec3 meteorRadiance(vec3 ray) {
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
  float width=meteorShape.w*1.35*stellarCore(meteorPhotometry.x,meteorPhotometry.w);
  float tail=exp2(-23.0*max(back,0.0))*(1.0-smoothstep(.15,.21,back))*smoothstep(-.014,0.0,back);
  float head=exp2(-26000.0*back*back);
  float crossDistance=(actual-bend)/width;
  float streak=exp2(-2.6*crossDistance*crossDistance);
  float headGlow=exp2(-.84*crossDistance*crossDistance);
  // Compress only the motion streak highlight, keeping ordinary stars more frequent than bright ones.
  float intensity = min(1.45,.22+.30*log(1.0+2.8*meteorPhotometry.z));
  return stellarTint(meteorPhotometry.y) * intensity * (tail*.44*streak+head*.78*headGlow) * lengthEnvelope;
}
`,r={minMs:65,maxMs:650,distance:.09,speed:.95,efficiency:.72},i=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],a=(e,t,n)=>{let r=Math.hypot(e,t,n);return r?[e/r,t/r,n/r]:[0,0,0]};function o(e,t){if(e.length<4||t<=0)return null;let n=e[0],i=e[e.length-1],a=i.t-n.t;if(a<r.minMs||a>r.maxMs)return null;let o=i.x-n.x,s=i.y-n.y,c=Math.hypot(o,s);if(c<t*r.distance)return null;let l=0,u=0,d=0,f=0,p=0;for(let r=1;r<e.length;r++){let a=e[r],m=e[r-1];for(l+=Math.hypot(a.x-m.x,a.y-m.y);d<r-1&&a.t-e[d].t>130;)d++;let h=e[d],g=a.t-h.t;g>=45&&g<=130&&i.t-a.t<=130&&(u=Math.max(u,Math.hypot(a.x-h.x,a.y-h.y)*1e3/(g*t)));let _=((a.x-n.x)*o+(a.y-n.y)*s)/(c*c);_>.22&&_<.78&&(f+=(o*(a.y-n.y)-s*(a.x-n.x))/(c*c),p++)}return c/l<r.efficiency||u<r.speed?null:{first:n,last:i,speed:u,bow:Math.max(-.18,Math.min(.18,(p?f/p:0)*1.35))}}function s(e){return .24+.43*(1-Math.exp(-Math.max(0,e-r.speed)/1.5))}function c(e,t,n,r){let o=i(e,t),s=a(t[0]-e[0]*o,t[1]-e[1]*o,t[2]-e[2]*o);if(Math.abs(o)>.99999)return null;let c=Math.max(.1,Math.min(.7,1.22*Math.acos(Math.max(-1,Math.min(1,o)))));return{origin:e,tangent:s,run:c,bow:Math.max(-.18,Math.min(.18,n))*c,duration:Math.max(.18,c/r)}}function l(e){return 45-225*Math.log1p(-Math.min(1-2**-52,Math.max(0,e)))}function u(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0,t/4294967296)}function d(e){let t=u(e),n=l(t()),r=0,i=0;return{get seconds(){return i},advance(e,t){i+=e,t&&(r+=e,n=Math.max(0,n-e))},state(e,t,i){return e?i?t?`active`:n===0?`ready`:r<45?`cooldown`:`waiting`:`paused`:`off`},launched(){n=l(t()),r=0}}}function f(e,t){let n=e()*Math.PI*2,r=.26+e()*.48,i=.25+e()*.5,a=.13+.1*e(),o=Math.cos(n)*a/Math.max(1,t),s=Math.sin(n)*a;return{x:r-o,y:i-s,endX:r+o,endY:i+s,bow:(e()-.5)*.23,speed:.29+.53*(e()+e())*.5}}function p(e,t,n){let r=0;for(let n=0;n<e.length;n+=2)e[n]<=t&&Number.isFinite(e[n])&&Number.isFinite(e[n+1])&&r++;let i=Math.min(r-1,Math.floor(Math.max(0,n)*r));for(let n=0;n<e.length;n+=2){let r=e[n],a=e[n+1];if(r<=t&&Number.isFinite(r)&&Number.isFinite(a)&&i--===0)return{magnitude:r,colorIndex:a,flux:.32*10**(-.4*(r-6.6))}}return{magnitude:6.6,colorIndex:.65,flux:.32}}function m(e,t,n){let i=null,a=[],s=()=>{i=null,a=[]},c=e=>{a.length>=192||a.length&&e.timeStamp-a[0].t>r.maxMs?s():a.at(-1)?.t!==e.timeStamp&&a.push({x:e.clientX,y:e.clientY,t:e.timeStamp})};e.addEventListener(`pointerdown`,e=>{e.isPrimary&&e.button===0&&t()&&(i=e.pointerId,a=[],c(e))}),e.addEventListener(`pointermove`,e=>{if(i===e.pointerId){if(!(e.buttons&1)||!t())s();else{for(let t of e.getCoalescedEvents?.()??[]){if(i===null)break;c(t)}i!==null&&c(e)}}}),e.addEventListener(`pointerup`,r=>{if(i!==r.pointerId||r.button!==0)return;c(r);let l=e.getBoundingClientRect(),u=t()?o(a,Math.min(l.width,l.height)):null;s(),u&&n(u,l)}),e.addEventListener(`pointercancel`,s),e.addEventListener(`pointerleave`,s),window.addEventListener(`blur`,s)}var h=`uniform vec2 resolution;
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
`,g=`// Dawn rescales existing near-critical lensed radiance in a small exterior sector.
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
`,_=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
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
`,v=`struct DawnStyle {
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
`,y=2*Math.PI,b=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},x={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function S(e){return(e%360+360)%360}function C(e){return b(.035,.43,e)*(1-b(.58,.96,e))}function w(e,t,n){let r=S(e)/360,i=C(r),a=b(.04,.16,r)*(1-b(.8,.94,r)),o=.62+n.spread*.0092,s=.012+.71*C(r+.067)*o,c=.012+.82*C(r-.058)*o,l=6*Math.sin(y*(r-.25))+1.15*Math.sin(y*t/85);return{opening:i,left:s,right:c,fire:n.intensity/100*a*(.22+.78*i),axis:(n.direction+l)*Math.PI/180}}function T(e,t){let n={...x,intensity:100},r=w(156,0,n),i=w(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}function E(e,t,n){let r=Math.imul(e+1,0x5f356495)^Math.imul(t+31,0xe336beb9)^Math.imul(n+7,0x85ebca77);return r=Math.imul(r^r>>>16,0x85ebca77),((r^r>>>13)>>>0)/4294967296}function D(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function O(e,t,n,r){let i=t/100*(4+16*n),a=t/100*8*(.35+.65*n);for(let t=0;t<28;t++){let o=t>=20,s=o?t-20:t,c=s/(o?8:20),l=r/((o?4.1:2.65)+(o?4.7:5.45)*E(t,0,0))+E(t,0,1),u=Math.floor(l),d=l-u,f=E(t,u,2),p=E(t,u,3),m=E(t,u,4),h=D(.02,.67,d),g=D(0,.21,d)*(1-D(.53,1,d)),_=D(s,s+.82,o?a:i),v=(o?s%2==0:f>.48)?1:-1,y=(o?.19+.54*f:-.26+.69*f)+(.05+.19*p)*d,b=y+(o?.34+.76*h:.1+(.4+.69*p)*h),x=o?(.016+.068*m)*(.5+.5*n)*(.62+.49*d):(.013+(.044+.12*m)*c+.065*m*m+.048*d)*(.32+.68*n)*(.42+.58*h),S=o?.0016+.002*m:.0022+.0035*m,C=_*g*(o?.38:1.5)*(.53+.87*p)*(1-.4*c),w=8*t;e[w]=v*y,e[w+1]=v*b,e[w+2]=x,e[w+3]=S,e[w+4]=C,e[w+5]=f,e[w+6]=p,e[w+7]=m}}var k=2*Math.PI,A=Math.PI/180,j=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),M=(e,t,n)=>e+(t-e)*n;function N(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function P(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*N(a[r])+.7152*N(a[r+1])+.0722*N(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return F(o)}function F(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:j((e-a)/(o*1.08)))}function I(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return M(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function L(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function R(e,t,n,r){let i=(n%360+360)%360*A,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=I(t,n-22),l=I(t,n+22),u=.56*I(t,n)+.22*(c+l),d=M(.48,u,o),f=j((l-c)*1.6,-1,1)*o,p=.67*Math.sin(k*r/117)+.33*Math.sin(k*r/173+.7),m=Math.sin(k*r/227+.8),h=Math.sin(k*r/617-.7),g=Math.sin(k*r/2183+.9),_=a*(8*Math.sin(i+.2)+70*f)+6*g*s,v=(e.dawnDirection+_)*A,y=j(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*f)+.12*m*s,-.85,.85),b=j(e.dawnTemperature*.5+.5+a*(.35*(d-.42)+.05*Math.cos(i))+.12*h*s),x=e.dawnIntensity/100*M(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*p*s);return{axis:[Math.cos(v),Math.sin(v)],arc:Math.min(2.25,e.dawnArc*A*.5*M(1,.48+1.24*d,a)),horizontal:e.dawnHorizontal/100*M(1,.6+.62*d+.59*Math.abs(f),a)*(1+.18*m*s),radial:e.dawnRadial/100*M(1,.5+.96*d,a)*(1+.16*p*s),core:e.dawnCore,energy:x,warmth:b,halo:e.dawnHalo/100*M(1,.54+.47*d+.85*Math.abs(f),a),softness:e.dawnSoftness/100,aspect:y,tint:[.64+.36*b,.8+.08*b,1-.31*b]}}function ee(e,t,n,r){let i=R(e,t,n,r),a=(n%360+360)%360*A,o=e.dawnMode===0?0:e.dawnObserver/100,s=I(t,n),c=M(1,.15+.85*(.5+.5*Math.cos(a-4.9))**1.55,o),l=M(1,.53+.67*c,o),u=e.dawnMode===2?e.dawnAmplitude/100:0,d=u*Math.sin(k*r/151)*.12;return{axis:i.axis,arc:j(i.arc*(.45+.55*c),.12,1.1),tangent:j(i.horizontal*.35*(.3+.7*c),0,.68),gain:i.energy*c*.8,coreGain:e.dawnCoreIntensity/100*l*(1+d),scatterGain:i.halo*(.2+.65*c)*(1-d),asymmetry:i.aspect,coreWidth:i.core*M(1,.68+.48*c,o),radial:j(i.radial*(.28+.7*c),.012,.27),softness:i.softness,tint:.105*(i.warmth-.5),background:e.dawnBackground/100,detail:e.dawnFilamentDensity/100,phase:u*(Math.sin(k*r/127)+.6*Math.sin(k*r/253+.8))+o*.38*Math.sin(a+s)}}var te={amplitude:50,asymmetry:0,attraction:91,auto:1,bloom:26,bloomThreshold:1.25,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,dawnAmplitude:26,dawnArc:78,dawnAsymmetry:8,dawnBackground:72,dawnCore:.9,dawnCoreIntensity:62,dawnDirection:8,dawnEnabled:1,dawnEvolution:1,dawnFilamentDensity:52,dawnHalo:38,dawnHorizontal:68,dawnIntensity:75,dawnMode:2,dawnObserver:92,dawnRadial:17,dawnRender:2,dawnSoftness:66,dawnSpeed:.7,dawnTemperature:0,dayOffset:-4,debug:0,diagnostic:0,direction:0,distance:25,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.3,galaxyBand:62,galaxyContrast:1.15,galaxyExposure:1.1,haloRadius:4,haloStrength:14,inertia:65,influence:12,latitude:0,layerStars:1,layerDust:1,layerDawn:1,layerDisplacement:0,layerMeteor:1,meteorAuto:0,meteorDrag:1,lens:1,longitude:290.69,maxShift:3,mode:3,motion:0,orbitClock:1,period:2,radius:42,rate:1,repulsion:1.1,resistance:5,rim:8,scale:1,sensitivity:50,shockRadius:5,shockStrength:1,source:0,speed:1,starCore:.9,starLimit:5.4,starSize:79,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},z={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyBand:[`银河带宽`,35,100,1,100,`%`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],shockRadius:[`震荡半径`,1,25,.5,5,`°`],shockStrength:[`震荡系数`,0,2,.05,1,`×`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnCoreIntensity:[`核心光强`,0,100,1,62,`%`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},ne={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按震荡`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`,`透镜晨曦`],2],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},re={layerStars:[`星场`,!0],layerDust:[`尘带`,!0],layerDawn:[`晨曦光丝`,!0],layerDisplacement:[`位移场`,!1],layerMeteor:[`流星`,!0],meteorAuto:[`随机流星`,!1],meteorDrag:[`快拖召唤`,!0],auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},B=[`layerStars`,`layerDust`,`layerDawn`,`layerDisplacement`,`layerMeteor`],ie={stars:1,dust:2,dawn:4,displacement:8,meteor:16},V=[7,1,2,8,4];function ae(e){return B.reduce((t,n,r)=>t|e[n]<<r,0)}var oe=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnCoreIntensity`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function H(){let e={};for(let[t,n]of Object.entries(z))e[t]=n[4];for(let[t,n]of Object.entries(ne))e[t]=n[2];for(let[t,n]of Object.entries(re))e[t]=Number(n[1]);return e}function se(){return{...H(),...te}}function ce(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?H():se();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0),t.settings.galaxyBand===void 0&&(n.galaxyBand=100);let r=t.settings.layer;if(r!==void 0){if(!Number.isInteger(r)||r<0||r>=V.length)throw Error(`预设图层数值越界`);let e=V[r];B.forEach((t,r)=>{n[t]=e>>r&1})}for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=z[e],a=i?i[2]:(ne[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function le(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function ue(e,t,n){let r=null,i=null,a=0,o=0,s=0,c=0,l=0,u=e=>(e%360+360)%360;function d(e,n){t.longitude=u(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function f(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,i=null,c=l=0}return e.addEventListener(`pointerdown`,n=>{n.isPrimary&&n.button===0&&(t.mode===1&&(f(),r=n.pointerId,e.setPointerCapture(r),a=n.clientX,o=n.clientY,s=n.timeStamp),i={id:n.pointerId,x:n.clientX,y:n.clientY})}),e.addEventListener(`pointermove`,n=>{if(i?.id===n.pointerId&&Math.hypot(n.clientX-i.x,n.clientY-i.y)>5&&(i=null),r!==n.pointerId||t.mode!==1)return;let u=t.sensitivity/50*180/e.clientWidth,f=(a-n.clientX)*u,p=(n.clientY-o)*u,m=Math.max(.008,(n.timeStamp-s)/1e3);c=Math.max(-360,Math.min(360,f/m)),l=t.free?Math.max(-360,Math.min(360,p/m)):0,d(f,p),a=n.clientX,o=n.clientY,s=n.timeStamp}),e.addEventListener(`pointerup`,t=>{if(i?.id===t.pointerId&&t.button===0){let r=e.getBoundingClientRect(),a=(i.x-r.left)/r.width,o=(i.y-r.top)/r.height;Math.hypot(t.clientX-i.x,t.clientY-i.y)<=5&&a>=0&&a<=1&&o>=0&&o<=1&&n(a,1-o),i=null}if(r!==t.pointerId)return;r=null;let a=Math.exp(-Math.max(0,t.timeStamp-s)/75);c*=a,l*=a}),e.addEventListener(`pointercancel`,f),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&f(),i?.id===e.pointerId&&(i=null)}),e.addEventListener(`pointerleave`,e=>{i?.id===e.pointerId&&(i=null)}),window.addEventListener(`blur`,f),{stop:f,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(c=l=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,s=le(t,e,n);d(c*o+s,l*o),c*=a,l*=a}}}function de(e,t,n){let r=document.querySelector(`#lens-controls`),i=r.querySelector(`.lens-settings`),a=se(),o=L(),s=!1,c=0,l=0,u=0,d=0,f=!1,p=a.mode,m=[],h=new Float32Array(16);function g(e=.5,t=.5,n=!0){m.length===4&&m.shift(),m.push({x:e,y:t,start:l,central:n})}let _=ue(e,a,(e,n)=>{f||a.frozen||a.source!==0||a.mode!==2&&a.mode!==3||t.release(e,1-n)}),v=new Map,y=new Map,b=document.createElement(`p`);b.setAttribute(`role`,`status`);let x=document.querySelector(`#stats`),S=``;function C(e,t=!1){let n=document.createElement(`details`);n.open=t;let r=document.createElement(`summary`);r.textContent=e,n.append(r);let a=document.createElement(`div`);return a.className=`group-fields`,n.append(a),i.append(n),a}function w(e){let t=v.get(e),n=a[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let r=y.get(e);r&&document.activeElement!==r&&(r.value=T(e))}function T(e){return e===`fps`?ne.fps[1][a.fps]:String(Number(a[e].toFixed(4)))}function E(e,t){a[e]=t,[`mode`,`longitude`,`latitude`,`free`].includes(e)&&_.stop(),e===`latitude`&&a.latitude&&(a.free=1,w(`free`)),e===`free`&&!a.free&&(a.latitude=0,w(`latitude`)),e===`continuous`&&(d=l),w(e)}function D(e,t,n,r,i,a,o,s,c=`any`){let l=document.createElement(`input`);l.id=t+`-value`,l.type=`number`,l.step=c,l.min=String(r),l.max=String(i),l.value=o(),l.setAttribute(`aria-label`,n+`数值`+(a?` · `+a.trim():``));let u=document.createElement(`span`);u.className=`number-entry`;let d=document.createElement(`span`);d.textContent=a,u.append(l,d),e.append(u);let f=!1;function p(){f&&Number.isFinite(l.valueAsNumber)&&s(Math.max(r,Math.min(i,l.valueAsNumber))),f=!1,l.value=o()}return l.addEventListener(`input`,()=>{f=!0}),l.addEventListener(`change`,p),l.addEventListener(`blur`,p),l.addEventListener(`keydown`,e=>{e.key===`Escape`&&(e.stopPropagation(),f=!1,p(),l.blur()),e.key===`Enter`&&(e.preventDefault(),p(),l.blur())}),l}function O(e,t){for(let n of t){let t=z[n],r=ne[n],i=document.createElement(t||n===`fps`?`div`:`label`);i.className=`control-row`;let a=document.createElement(t||n===`fps`?`label`:`span`),o=r?document.createElement(`select`):document.createElement(`input`);o.id=n,i instanceof HTMLLabelElement&&(i.htmlFor=n),a instanceof HTMLLabelElement&&(a.htmlFor=n),i.append(a),t&&o instanceof HTMLInputElement?(a.textContent=t[0],o.type=`range`,o.min=String(t[1]),o.max=String(t[2]),o.step=String(t[3]),y.set(n,D(i,n,t[0],t[1],t[2],t[5],()=>T(n),e=>E(n,n===`count`?Math.round(e):e),String(t[3])))):r&&o instanceof HTMLSelectElement?(a.textContent=r[0],r[1].forEach((e,t)=>o.add(new Option(e,String(t)))),n===`fps`&&y.set(n,D(i,n,r[0],15,120,` FPS`,()=>T(n),e=>{let t=ne.fps[1].indexOf(String(e));t!==-1&&E(n,t)},`1`))):o instanceof HTMLInputElement&&(a.textContent=re[n][0],o.type=`checkbox`),n===`fps`?i.insertBefore(o,i.lastElementChild):i.append(o),e.append(i),v.set(n,o),w(n),o.addEventListener(`input`,()=>{E(n,o instanceof HTMLInputElement&&o.type===`checkbox`?Number(o.checked):Number(o.value))})}}function k(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function A(e){_.stop(),Object.assign(a,e),v.forEach((e,t)=>w(t)),m.length=0,t.clear(),d=l,_e(),xe()}let j=C(`观察者`,!0);O(j,[`source`,`mode`,`longitude`,`inertia`]);let M=document.createElement(`details`),N=document.createElement(`summary`);N.textContent=`镜头与自动环绕`;let P=document.createElement(`div`);P.className=`group-fields`,M.append(N,P),j.append(M),O(P,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),k(P,`复位镜头`,()=>{_.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])a[e]=se()[e],w(e)});let F=C(`空间涟漪`,!0);k(F,`释放涟漪 · Pulse`,()=>g()).id=`pulse`,k(F,`清除波纹`,()=>{m.length=0,t.clear(),a.continuous=0,w(`continuous`)}),O(F,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let I=document.createElement(`input`);I.type=`range`,I.min=`0`,I.max=`100`,I.value=`0`,I.id=`scrub`;let R=document.createElement(`div`);R.className=`control-row`;let ee=document.createElement(`label`);ee.htmlFor=I.id,ee.textContent=`单波时间轴`,R.append(ee);let te=D(R,I.id,`单波时间轴`,0,100,`%`,()=>I.value,e=>ie(Math.round(e)),`1`);R.append(I),F.append(R),I.oninput=()=>ie(I.valueAsNumber);function ie(e){I.value=String(e),document.activeElement!==te&&(te.value=I.value),a.frozen=1,a.continuous=0,w(`frozen`),w(`continuous`),m.length=0,t.clear(),g(),m[0].start=l-e/100*a.duration}O(C(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let V=C(`鼠标引力 · 恒星读数`);k(V,`启用逐星引力`,()=>{a.source=0,a.mode=3,_.stop(),w(`source`),w(`mode`)}),O(V,[`attraction`,`influence`,`shockRadius`,`shockStrength`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let ae=document.createElement(`output`);ae.className=`star-info`,V.append(ae);let H=document.createElement(`a`);H.href=`./credits.txt`,H.target=`_blank`,H.rel=`noopener`,H.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,V.append(H);let le=C(`天文事件`);O(le,[`meteorAuto`,`meteorDrag`]),k(le,`预览流星`,()=>{!f&&!a.frozen&&n()});let de=document.createElement(`div`);de.className=`star-info`,de.textContent=`按住左键，在画面上快速划过一段后松开，划得越快，流星飞得越快。拖动环绕模式保留给镜头操作。`,le.append(de);let fe={off:``,paused:`随机计时已暂停`,active:`流星掠过中`,ready:`等待下一次发射机会`,cooldown:`冷却中`,waiting:`等待随机流星`},pe=document.createElement(`output`);pe.className=`star-info`,pe.hidden=!0;let me=`off`;le.append(pe);let he=C(`画面与性能`),U=document.createElement(`fieldset`);U.className=`layer-options`;let ge=document.createElement(`legend`);ge.textContent=`图层`,U.append(ge),he.append(U),O(U,[...B]),O(he,[`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let W=document.createElement(`output`);W.className=`star-info`;let G=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function _e(){W.textContent=G[a.diagnostic],W.hidden=a.diagnostic===0}v.get(`diagnostic`).addEventListener(`input`,_e),_e(),he.append(W),k(he,`冻结画质基线`,()=>{A({...a,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),k(he,`前进一帧`,()=>{a.frozen=1,w(`frozen`),u+=1/Number(ne.fps[1][a.fps])}),O(C(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),O(C(`银河尘带`),[`galaxyBand`,`galaxy`,`galaxyExposure`,`galaxyContrast`]);let K=C(`Dawn Rim / 晨曦光影`),q=document.createElement(`output`);q.className=`star-info`,q.setAttribute(`role`,`status`);let ve=k(K,`冻结晨曦`,()=>{o.toggle(a),be()});ve.id=`freeze-dawn`;let ye=k(K,`A/B 对比`,()=>{s=!s,be()});ye.id=`compare-dawn`;let J=[`合成画面`,`Dawn Source · 晨曦源`,`Rim Core · 锐核`,`Scattered Glow · 散射`],Y=document.createElement(`label`);Y.className=`control-row`,Y.textContent=`晨曦调试视图`;let X=document.createElement(`select`);X.id=`dawn-view`,J.forEach((e,t)=>X.add(new Option(e,String(t)))),X.addEventListener(`change`,()=>{c=Number(X.value),c!==0&&(a.dawnRender=2,w(`dawnRender`)),be()}),Y.append(X),K.append(Y);function be(){ve.setAttribute(`aria-pressed`,String(o.frozen)),ve.textContent=o.frozen?`恢复晨曦动态`:`冻结晨曦`,ye.setAttribute(`aria-pressed`,String(s)),q.textContent=s?`A · 原始边缘`:`B · `+J[c]}function xe(){o.reset(),s=!1,c=0,X.value=`0`,be()}function Se(e){for(let t of oe)a[t]=e[t],w(t);xe()}k(K,`重置晨曦`,()=>Se(se())).id=`reset-dawn`;let Ce=`aeon:dawn:v1`;k(K,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(oe.map(e=>[e,a[e]]));localStorage.setItem(Ce,JSON.stringify({version:4,settings:e})),q.textContent=`晨曦预设已保存`}catch{q.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,k(K,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(Ce);e&&Se(ce(e)),q.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{q.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,be(),K.append(q),O(K,[...oe]);let we=()=>JSON.stringify({version:4,settings:a},null,2);function Te(e){let t=URL.createObjectURL(new Blob([we()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}k(K,`导出晨曦 JSON`,()=>Te(`aeon-dawn-preset.json`));let Z=C(`书签与预设`),Ee=`aeon:observatory:preset:v1:`,Q=document.createElement(`input`);Q.type=`text`,Q.maxLength=64,Q.placeholder=`预设名称`,Q.setAttribute(`aria-label`,`预设名称`),Z.append(Q);let De=document.createElement(`select`);De.setAttribute(`aria-label`,`已保存的预设`),Z.append(De);function Oe(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(Ee)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));De.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)De.add(new Option(e,e));De.value=t.includes(e)?e:``}k(Z,`将当前设置保存为预设`,()=>{let e=Q.value.trim();if(!e)b.textContent=`请输入预设名称`,Q.focus();else try{let t=Ee+e;if(localStorage.getItem(t)!==null){b.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,we()),Oe(e),Q.value=``,b.textContent=`已保存预设 `+e}catch{b.textContent=`本机存储不可用，可导出 JSON。`}}),k(Z,`载入所选预设`,()=>{let e=De.value;if(!e)b.textContent=`请先选择预设`;else try{let t=localStorage.getItem(Ee+e);if(t===null){Oe(),b.textContent=`找不到所选预设`;return}A(ce(t)),b.textContent=`已载入预设 `+e}catch{b.textContent=`无法读取预设`}});try{Oe()}catch{b.textContent=`本机存储不可用，可导出 JSON。`}k(Z,`恢复默认预设`,()=>A(se()));let ke=e=>`aeon:observatory:v1:`+e,Ae=`A`;k(Z,`切换 A/B`,()=>{try{let e=localStorage.getItem(ke(`A`)),t=localStorage.getItem(ke(`B`));if(!e||!t){b.textContent=`请先保存 A 和 B`;return}let n=Ae===`A`?`B`:`A`;A(ce(n===`A`?e:t)),Ae=n,b.textContent=`当前对照 `+n}catch{b.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=ke(e);k(Z,`保存 `+t,()=>{try{localStorage.setItem(n,we()),b.textContent=`已保存 `+t}catch{b.textContent=`本机存储不可用，可导出 JSON。`}}),k(Z,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(A(ce(r)),(e===`A`||e===`B`)&&(Ae=e)),b.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{b.textContent=`无法读取记录`}})}k(Z,`导出 JSON`,()=>Te(`aeon-preset.json`));let $=document.createElement(`input`);$.type=`file`,$.accept=`.json`,$.hidden=!0,$.onchange=async()=>{try{$.files?.[0]&&(A(ce(await $.files[0].text())),b.textContent=`已载入 JSON`)}catch{b.textContent=`文件不符合 AEON 预设格式`}finally{$.value=``}},Z.append($),k(Z,`导入 JSON`,()=>$.click());function je(e){f=e,_.stop(),f?(p=a.mode,a.mode=0):(a.mode=p,w(`mode`)),r.hidden=f,x.hidden=f||!a.debug}k(Z,`静默（Esc 或点按画面返回）`,()=>je(!0)),e.addEventListener(`click`,()=>{f&&je(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(f?je(!1):r.open=!1)}),Z.append(b),r.hidden=!1;let Me=0,Ne=0;return{s:a,packed:h,starInfo:ae,dawn:o,setMeteorState(e){e!==me&&(me=e,pe.textContent=fe[e],pe.hidden=e===`off`)},get silent(){return f},get dawnView(){return s?0:c},get dawnVisible(){return a.dawnEnabled&&!s},setRenderInfo(e){S=e},get time(){return l},advance(t,n){let r=u,i=a.frozen?r:t*a.rate;u=0,l+=i,_.advance(i,a.frozen?r:n),o.advance(i,a);for(let e of[`longitude`,`latitude`]){let t=y.get(e);document.activeElement!==t&&t.value!==T(e)&&w(e)}a.continuous&&!a.frozen&&l>=d&&(g(),d=l+Math.max(.35,a.duration*.75));for(let e=m.length-1;e>=0;e--)l-m[e].start>=a.duration&&m.splice(e,1);return m.forEach((e,t)=>h.set([e.x,e.y,(l-e.start)/a.duration,Number(e.central)],4*t)),document.activeElement!==I&&document.activeElement!==te&&(te.value=I.value=String(Math.round((m.length?h[(m.length-1)*4+2]:0)*100))),x.hidden=!a.debug||f,Me++,Ne+=n,Ne>=.5&&(x.textContent=(Me/Ne).toFixed(1)+` FPS · `+(1e3*Ne/Me).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+m.length+` 波 · `+S,Me=0,Ne=0),m.length}}}var fe=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,pe=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,me=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,he=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function U(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var ge=U(18),W=1e-7;Math.log((Math.PI/2-ge)/W);function G(e,t=18){if(e<=U(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function _e(e=18){let t=U(e),n=Math.log((Math.PI/2-t)/W);return Float32Array.from({length:2048},(r,i)=>G(t+W*Math.exp(n*i/2047),e))}function K(e,t,n=8192){let r=U(t),i=Math.log((Math.PI/2-r)/W)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=W*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var q=Math.PI/180;function ve(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*q/2));if(r.lens&&s<=U(r.distance))return null;let c=r.lens?G(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*q,m=r.longitude*q,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var ye=class{count;base;direction;velocity;photometry;flux;ids;view;moving;shocks=[];nearest=-1;affected=0;constructor(e){let t=this.view=new DataView(e);if(t.byteLength<12||t.getUint32(0)!==0x47414531||t.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let n=this.count=t.getUint32(4,!0);if(12+n*36!==e.byteLength)throw Error(`星表记录不完整`);this.base=new Float32Array(n*3),this.velocity=new Float32Array(n*3),this.photometry=new Float32Array(n*2),this.ids=new BigUint64Array(n),this.moving=new Uint8Array(n),this.flux=new Float32Array(n);for(let e=0;e<n;e++){let n=12+e*36,r=-t.getFloat32(n+8,!0)*q,i=t.getFloat32(n+12,!0)*q;this.ids[e]=t.getBigUint64(n,!0),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([t.getFloat32(n+28,!0),t.getFloat32(n+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}describe(e){if(e<0)return``;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}clearShocks(){this.shocks.length=0}releaseShock(e,t){let n=2*Math.sin(t.shockRadius*q/2),r=.2625*t.shockStrength;if(!r)return;let i=[],a=this.direction,o=this.base;for(let s=0;s<this.count;s++){if(t.mode===3&&!this.moving[s])continue;let c=3*s,l=a[c]-e[0],u=a[c+1]-e[1],d=a[c+2]-e[2],f=Math.hypot(l,u,d)/n;if(f>=1)continue;let p=l*o[c]+u*o[c+1]+d*o[c+2],m=l-p*o[c],h=u-p*o[c+1],g=d-p*o[c+2],_=Math.hypot(m,h,g);if(_<1e-6)continue;let v=r*(1-f*f)/_;i.push({index:s,delay:.22*f,velocity:[v*m,v*h,v*g]})}i.length&&(i.sort((e,t)=>e.delay-t.delay),this.shocks.length===3&&this.shocks.shift(),this.shocks.push({time:0,next:0,impacts:i}))}advanceShocks(e){let t=this.velocity;for(let n=this.shocks.length-1;n>=0;n--){let r=this.shocks[n];for(r.time+=e;r.next<r.impacts.length&&r.impacts[r.next].delay<=r.time;){let e=r.impacts[r.next++],n=3*e.index,i=t[n]+e.velocity[0],a=t[n+1]+e.velocity[1],o=t[n+2]+e.velocity[2],s=Math.min(1,.5/Math.max(1e-6,Math.hypot(i,a,o)));t[n]=i*s,t[n+1]=a*s,t[n+2]=o*s,this.moving[e.index]||(this.moving[e.index]=1,this.affected++)}r.next===r.impacts.length&&this.shocks.splice(n,1)}}advance(e,t,n){if((n.source!==0||n.mode!==2&&n.mode!==3)&&this.clearShocks(),e>0&&this.shocks.length&&this.advanceShocks(e),!t&&!this.affected)return this.nearest=-1,!1;let r=2*Math.sin(n.influence*q/2),i=Math.min(.95*r,n.repulsion*q),a=n.maxShift*q,o=n.elasticity,s=n.resistance,c=Math.max(1,Math.ceil(e*120)),l=e/c,u=this.direction,d=this.velocity,f=this.base,p=!1,m=-1,h=r*r,g=0;for(let _=0;_<this.count;_++){let v=3*_,y=t?t[0]-u[v]:0,b=t?t[1]-u[v+1]:0,x=t?t[2]-u[v+2]:0,S=y*y+b*b+x*x,C=!!t&&S<r*r;if(C&&S<h&&(h=S,m=_),!C&&!this.moving[_])continue;if(e===0){g+=this.moving[_];continue}let w=Math.sqrt(S),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*_])*.55,E=C?n.attraction*.08*T*(1-w/r)**2*(w-i)/Math.max(w,.001):0,D=y*f[v]+b*f[v+1]+x*f[v+2],O=u[v]-f[v],k=u[v+1]-f[v+1],A=u[v+2]-f[v+2];for(let e=0;e<c;e++)d[v]+=l*((y-D*f[v])*E-o*O-s*d[v]),d[v+1]+=l*((b-D*f[v+1])*E-o*k-s*d[v+1]),d[v+2]+=l*((x-D*f[v+2])*E-o*A-s*d[v+2]),O+=l*d[v],k+=l*d[v+1],A+=l*d[v+2];let j=Math.hypot(O,k,A),M=Math.min(1,a/Math.max(j,1e-10)),N=f[v]+M*O,P=f[v+1]+M*k,F=f[v+2]+M*A,I=Math.hypot(N,P,F);if(!C&&j<1e-5&&Math.hypot(d[v],d[v+1],d[v+2])<1e-4){for(let e=v;e<v+3;e++)u[e]=f[e],d[e]=0;this.moving[_]=0}else u[v]=N/I,u[v+1]=P/I,u[v+2]=F/I,this.moving[_]=1,g++;p=!0}return this.affected=g,this.nearest=m,p}},J=Math.PI/180,Y=5,X=[1,-1,1,-1];function be(e,t,n,r,i,a){let o=n.longitude*J,s=n.latitude*J,c=Math.sin(o),l=Math.cos(o),u=Math.sin(s),d=Math.cos(s),f=Math.tan(n.fov*J/2),p=(r+60)/i,m=1+60/i,h=f*Math.hypot(p,m),g=a.data.length/2-1,_=g/(a.maximum-a.minimum),v=0;function y(t,n,r,i,a){Math.abs(t)>p||Math.abs(n)>m||a<5e-4||(e[v++]=t,e[v++]=n,e[v++]=r,e[v++]=i,e[v++]=Math.min(a,32))}let{direction:b,photometry:x,flux:S}=t;for(let e=0,t=0;e<b.length;e+=3,t+=2){let r=x[t],i=x[t+1],o=S[t/2];if(r>n.starLimit)continue;let s=l*b[e]-c*b[e+2],p=l*b[e+2]+c*b[e],m=d*b[e+1]-u*p,v=d*p+u*b[e+1];if(!n.lens){v>0&&y(s/(v*f),m/(v*f),r,i,o);continue}let C=Math.sqrt(s*s+m*m),w=Math.atan2(C,v),T=Math.max(C,1e-8);for(let e=0;e<X.length;e++){let t=X[e],n=((e<2?Math.PI:3*Math.PI)-t*w-a.minimum)*_;if(n<0||n>g)continue;let c=Math.min(Math.floor(n),g-1),l=n-c,u=2*c,d=a.data[u]+(a.data[u+2]-a.data[u])*l;if(d>h)continue;let p=a.data[u+1]+(a.data[u+3]-a.data[u+1])*l,v=t*d/(T*f);y(s*v,m*v,r,i,o*Math.min(24,p/T))}}return v/Y}var xe=Y*Float32Array.BYTES_PER_ELEMENT,Se=X.length;function Ce(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var we=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function Te(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var Z=`#version 300 es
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
  flux = tint * photometry.z;
}
`,Ee=`#version 300 es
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
`;function Q(e,n){let r=Ce(e,Z.replace(`/* SPACE_EFFECTS */`,h).replace(`/* STELLAR_STYLE */`,t),Ee),i=Te(e,r,[...we,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`]),a,o=e.createVertexArray();e.bindVertexArray(o);let s=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,s);let c=new Float32Array(n.count*Se*(xe/4));e.bufferData(e.ARRAY_BUFFER,c.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,xe,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,xe,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let l=e.createFramebuffer(),u=e.createTexture(),d=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],f=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let p=0,m=0;return{get bytes(){return p*m*d[f].bytes},get format(){return d[f].label},setOpticalTable(e,t){a=K(e,t)},draw(t,h,g,_){if(e.bindFramebuffer(e.FRAMEBUFFER,l),t!==p||h!==m){for(p=t,m=h,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u);f<d.length;f++){let n=d[f];if(e.texImage2D(e.TEXTURE_2D,0,n.internal,t,h,0,n.channels,n.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,u,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(f===d.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,t,h),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(r),_(i),e.uniform1f(i.renderScale,g.scale),e.uniform1f(i.haloThreshold,g.bloomThreshold),e.uniform3f(i.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(i.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(o);let v=be(c,n,g,t,h,a);e.bindBuffer(e.ARRAY_BUFFER,s),v>0&&e.bufferSubData(e.ARRAY_BUFFER,0,c,0,xe/4*v),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,v),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var De=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;async function Oe(r){let i=r.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!i)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let a=i,o=new Image;o.src=fe;let l=new Image;l.src=pe;let y=new Image;y.src=me;let[b]=await Promise.all([fetch(he).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),o.decode(),l.decode(),y.decode()]),x=new ye(b),S=Q(a,x),C=[P(y),P(l)],w=Ce(a,De,e.replace(`/* SPACE_EFFECTS */`,h).replace(`/* DAWN_RIM */`,_).replace(`/* DAWN_FILAMENTS */`,v).replace(`/* LENSED_DAWN */`,g).replace(`/* STELLAR_STYLE */`,t).replace(`/* METEOR */`,n));a.useProgram(w);let E=a.createTexture();a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,E),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.NEAREST),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.NEAREST),a.uniform1i(a.getUniformLocation(w,`angles`),0),a.uniform1i(a.getUniformLocation(w,`starField`),3);let D=a.getExtension(`EXT_texture_filter_anisotropic`),k=D?Math.min(8,a.getParameter(D.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,A=a.getParameter(a.MAX_TEXTURE_SIZE),j=a.getParameter(a.MAX_VIEWPORT_DIMS);a.pixelStorei(a.UNPACK_COLORSPACE_CONVERSION_WEBGL,a.NONE);for(let[e,t,n]of[[1,o,`sky`],[2,l,`galaxyMap`],[4,y,`observedMap`]])a.activeTexture(a.TEXTURE0+e),a.bindTexture(a.TEXTURE_2D,a.createTexture()),a.texImage2D(a.TEXTURE_2D,0,a.SRGB8_ALPHA8,a.RGBA,a.UNSIGNED_BYTE,t),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR_MIPMAP_LINEAR),a.generateMipmap(a.TEXTURE_2D),D&&a.texParameterf(a.TEXTURE_2D,D.TEXTURE_MAX_ANISOTROPY_EXT,k),a.uniform1i(a.getUniformLocation(w,n),e);let M=Te(a,w,[...we,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layers`,`diagnostic`,`useCatalog`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`,`tracks[0]`,`lensedDawnShape`,`lensedDawnStyle`,`lensedDawnEdge`,`lensedDawnDetail`,`dawnView`,`meteorOrigin`,`meteorTangent`,`meteorShape`,`meteorPhotometry`]),N=new Float32Array(224);a.uniform1f(M.textureAnisotropy,k);let[F,I]=crypto.getRandomValues(new Uint32Array(2)),L=d(F),te=u(I),z=null,re=-1/0,B=de(r,{release(e,t){let n=ve(e,t,innerWidth/innerHeight,V);n&&x.releaseShock(n,V)},clear(){x.clearShocks()}},ce),V=B.s;function oe(){return V.layerMeteor&&!V.diagnostic&&!(V.dawnRender===2&&V.lens&&B.dawnVisible&&B.dawnView)}function H(){return!V.frozen&&oe()&&!z&&L.seconds-re>=1.25}function se(e,t,n,r,i,a,o){if(!H())return!1;let s={...V,lens:0},l=c(ve(e,t,i,s),ve(n,r,i,s),a,o);return l?(re=L.seconds,z={...l,start:re,photometry:p(x.photometry,V.starLimit,te())},!0):!1}function ce(){if(!H())return!1;let e=r.clientWidth/Math.max(1,r.clientHeight),t=f(te,e);return se(t.x,t.y,t.endX,t.endY,e,t.bow,t.speed)}m(r,()=>!(!V.meteorDrag||V.mode===1||V.frozen||B.silent||!oe()),({first:e,last:t,bow:n,speed:r},i)=>{se((e.x-i.left)/i.width,(e.y-i.top)/i.height,(t.x-i.left)/i.width,(t.y-i.top)/i.height,i.width/i.height,-n,s(r))});let le=0,ue=0,ge=0,G=null;r.addEventListener(`pointermove`,e=>{G=[e.clientX/r.clientWidth,e.clientY/r.clientHeight]}),r.addEventListener(`pointerleave`,()=>{G=null}),window.addEventListener(`blur`,()=>{G=null});let K=-1/0,q=0,J=0,Y=0,X=``,be=0;function xe(e){if(a.isContextLost())return;requestAnimationFrame(xe);let t=1e3/Number(ne.fps[1][V.fps]);if(e+.1<Y)return;let n=J?(e-J)/1e3:0;J=e,Y=Y>0&&e-Y<t?Y+t:e+t;let i=B.advance(Math.min(n,.1),n),o=!V.frozen&&!document.hidden&&n<.5?n:0,s=!V.frozen&&!document.hidden&&!!oe();L.advance(o,!!(V.meteorAuto&&s)),z&&L.seconds-z.start>=1.22*z.duration&&(z=null);let c=L.state(!!V.meteorAuto,z!==null,s);c===`ready`&&ce()&&L.launched(),B.setMeteorState(c===`ready`&&z?`active`:c);let l=V.source===0&&V.mode===3&&G?ve(G[0],G[1],innerWidth/innerHeight,V):null;if(x.advance(B.time-q,l,V)&&be++,q=B.time,e-K>200){let t=V.source===0?x.count.toLocaleString()+` 个 Gaia DR3 源 · `+x.affected+` 个活动源`:`旧版合成贴图仅用于对照`;B.starInfo.textContent=x.describe(x.nearest)||t,K=e}let u=Math.min(V.scale*devicePixelRatio,A/innerWidth,A/innerHeight,j[0]/innerWidth,j[1]/innerHeight),d=Math.max(1,Math.round(innerWidth*u)),f=Math.max(1,Math.round(innerHeight*u));if((r.width!==d||r.height!==f)&&(r.width=d,r.height=f),le!==V.distance){let e=_e(V.distance);ue=U(V.distance),ge=Math.log((Math.PI/2-ue)/W),a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,E),a.texImage2D(a.TEXTURE_2D,0,a.R32F,e.length,1,0,a.RED,a.FLOAT,e),S.setOpticalTable(e,V.distance),le=V.distance}let p=V.longitude*Math.PI/180,m=V.latitude*Math.PI/180,h=B.time*V.driftSpeed*.16,g=V.drift*V.driftStrength*14e-5;function _(e){a.uniform2f(e.resolution,d,f),a.uniform3f(e.lookup,ue,W,ge),a.uniform4f(e.orbit,Math.sin(p),Math.cos(p),Math.sin(m),Math.cos(m)),a.uniform1f(e.focal,Math.tan(V.fov*Math.PI/360)),a.uniform1i(e.lensOn,V.lens),a.uniform1f(e.tension,V.tension/100),a.uniform1f(e.driftTime,h),a.uniform4f(e.drift,g,V.width*.02,V.turbulence/100,V.coherence/100),a.uniform4fv(e[`waves[0]`],B.packed),a.uniform1i(e.waveCount,i),a.uniform1i(e.waveMode,V.motion),a.uniform4f(e.waveShape,V.radius*.02,V.amplitude*4e-4,V.speed,2*V.wavelength/innerHeight),a.uniform3f(e.waveTrain,V.count,V.damping*.02,V.asymmetry/100)}let v=ae(V),y=V.dawnRender===2&&V.lens&&B.dawnVisible?B.dawnView:0,b=B.dawnVisible&&V.lens&&V.diagnostic===0&&V.dawnIntensity>0&&((v&ie.dawn)!==0||y!==0),D=b&&V.dawnRender===2&&(v&(ie.stars|ie.dust))===0;if(V.source===0&&((v&ie.stars)!==0||D)&&V.diagnostic===0&&V.stars>0){let e=[d,f,V.scale,p,m,V.fov,V.distance,V.lens,be,V.starCore,V.starLimit,V.haloRadius,V.haloStrength,V.starSize,V.bloom,V.bloomThreshold,V.tension,g,V.width,V.turbulence,V.coherence,g?h:0,i,...i?[...B.packed,V.motion,V.radius,V.amplitude,V.speed,V.wavelength,V.count,V.damping,V.asymmetry,innerHeight]:[]].join(`/`);e!==X&&(S.draw(d,f,V,_),X=e)}if(V.debug&&B.setRenderInfo((S.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+S.format),a.viewport(0,0,d,f),a.useProgram(w),_(M),a.uniform1i(M.useCatalog,Number(V.source===0)),a.uniform4f(M.gravityTarget,l?.[0]??0,l?.[1]??0,l?.[2]??0,l?V.influence*Math.PI/180:0),a.uniform1f(M.dustPull,V.dustResponse*V.attraction*3e-5),a.uniform1f(M.cssHeight,innerHeight),a.uniform2f(M.rim,V.rim/100,V.thickness),a.uniform4f(M.grade,2**V.exposure,V.contrast,V.warmth*.0018,V.galaxy),a.uniform3f(M.galaxyStyle,2**V.galaxyExposure,V.galaxyContrast,V.galaxyBand/100),a.uniform3f(M.starStyle,V.stars,V.starSize/100,V.bloom/100),a.uniform1i(M.layers,v),a.uniform1i(M.diagnostic,V.diagnostic),a.uniform3f(M.filamentLight,0,0,0),a.uniform4f(M.dawnLight,0,0,0,0),a.uniform1i(M.dawnView,V.diagnostic?0:y),a.uniform4f(M.lensedDawnStyle,0,0,0,0),b){let e=B.dawn.sample(V),t=C[e.source];if(V.dawnRender===2){let n=ee(V,t,e.longitude,e.seconds);a.uniform4f(M.lensedDawnShape,...n.axis,n.arc,n.tangent),a.uniform4f(M.lensedDawnStyle,n.gain,n.coreGain,n.scatterGain,n.asymmetry),a.uniform4f(M.lensedDawnEdge,n.coreWidth,n.radial,n.softness,n.tint),a.uniform3f(M.lensedDawnDetail,n.background,n.detail,n.phase)}else if(V.dawnRender===1){let n=R(V,t,e.longitude,e.seconds),r=T(e.longitude,V.dawnMode===0?0:V.dawnObserver/100),i=n.arc/.58*(.66+.5*n.horizontal),o=Math.max(.012,r.left*i*(1-.5*n.aspect)),s=Math.max(.012,r.right*i*(1+.5*n.aspect));a.uniform4f(M.filamentShape,...n.axis,o,s);let c=1.7+e.seconds;a.uniform3f(M.filamentLight,n.energy*r.fire,r.opening,n.warmth),a.uniform1f(M.filamentTime,c),O(N,V.dawnFilamentDensity,r.opening,c),a.uniform4fv(M[`tracks[0]`],N)}else{let n=R(V,t,e.longitude,e.seconds);a.uniform4f(M.dawnShape,...n.axis,n.arc,n.horizontal),a.uniform4f(M.dawnLight,n.energy,n.halo,n.softness,n.aspect),a.uniform4f(M.dawnEdge,n.core,n.radial,n.tint[0],n.tint[1]),a.uniform1f(M.dawnBlue,n.tint[2])}}if(z&&oe()){a.uniform3f(M.meteorOrigin,...z.origin),a.uniform3f(M.meteorTangent,...z.tangent),a.uniform4f(M.meteorShape,(L.seconds-z.start)/z.duration,z.run,z.bow,2*Math.tan(V.fov*Math.PI/360)/innerHeight);let{magnitude:e,colorIndex:t,flux:n}=z.photometry;a.uniform4f(M.meteorPhotometry,e,t,n,V.starCore)}else a.uniform4f(M.meteorShape,-1,0,0,0);a.drawArrays(a.TRIANGLES,0,3)}requestAnimationFrame(xe)}var ke=document.querySelector(`#universe`),Ae=document.querySelector(`#startup-status`);async function $(){try{await Oe(ke),Ae.hidden=!0}catch(e){console.error(e),Ae.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,Ae.hidden=!1}}ke.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),Ae.hidden=!1,Ae.textContent=`正在等待图形设备恢复…`}),ke.addEventListener(`webglcontextrestored`,()=>location.reload()),$();