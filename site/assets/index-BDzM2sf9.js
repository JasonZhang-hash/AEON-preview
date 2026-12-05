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
`,t=`uniform vec3 meteorOrigin, meteorTangent;
uniform vec4 meteorShape; // head phase, angular length, bow, width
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
  float width=meteorShape.w;
  float tail=exp2(-23.0*max(back,0.0))*(1.0-smoothstep(.15,.21,back))*smoothstep(-.014,0.0,back);
  float head=exp2(-26000.0*back*back);
  float crossDistance=(actual-bend)/width;
  float streak=exp2(-2.6*crossDistance*crossDistance);
  float headGlow=exp2(-.84*crossDistance*crossDistance);
  return vec3(.54,.73,1.0) * (tail*.44*streak+head*.78*headGlow) * lengthEnvelope;
}
`,n={minMs:65,maxMs:650,distance:.09,speed:.95,efficiency:.72},r=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],i=(e,t,n)=>{let r=Math.hypot(e,t,n);return r?[e/r,t/r,n/r]:[0,0,0]};function a(e,t){if(e.length<4||t<=0)return null;let r=e[0],i=e[e.length-1],a=i.t-r.t;if(a<n.minMs||a>n.maxMs)return null;let o=i.x-r.x,s=i.y-r.y,c=Math.hypot(o,s);if(c<t*n.distance)return null;let l=0,u=0,d=0,f=0,p=0;for(let n=1;n<e.length;n++){let a=e[n],m=e[n-1];for(l+=Math.hypot(a.x-m.x,a.y-m.y);d<n-1&&a.t-e[d].t>130;)d++;let h=e[d],g=a.t-h.t;g>=45&&g<=130&&i.t-a.t<=130&&(u=Math.max(u,Math.hypot(a.x-h.x,a.y-h.y)*1e3/(g*t)));let _=((a.x-r.x)*o+(a.y-r.y)*s)/(c*c);_>.22&&_<.78&&(f+=(o*(a.y-r.y)-s*(a.x-r.x))/(c*c),p++)}return c/l<n.efficiency||u<n.speed?null:{first:r,last:i,bow:Math.max(-.18,Math.min(.18,(p?f/p:0)*1.35))}}function o(e,t,n,a){let o=r(e,t),s=i(t[0]-e[0]*o,t[1]-e[1]*o,t[2]-e[2]*o);if(Math.abs(o)>.99999)return null;let c=Math.max(.1,Math.min(.7,1.22*Math.acos(Math.max(-1,Math.min(1,o)))));return{origin:e,tangent:s,run:c,bow:Math.max(-.18,Math.min(.18,n))*c,duration:a}}function s(e){return 45-225*Math.log1p(-Math.min(1-2**-52,Math.max(0,e)))}function c(e){let t=e>>>0;function n(){return t=Math.imul(t,1664525)+0x3c6ef35f>>>0,t/4294967296}let r=s(n()),i=0;return{get seconds(){return i},advance(e,t){return i+=e,!t||(r-=e,r>0)?!1:(r+=s(n()),!0)},random:n}}function l(e,t,r){let i=null,o=[],s=()=>{i=null,o=[]},c=e=>{o.length>=192||o.length&&e.timeStamp-o[0].t>n.maxMs?s():o.at(-1)?.t!==e.timeStamp&&o.push({x:e.clientX,y:e.clientY,t:e.timeStamp})};e.addEventListener(`pointerdown`,e=>{e.isPrimary&&e.button===0&&t()&&(i=e.pointerId,o=[],c(e))}),e.addEventListener(`pointermove`,e=>{if(i===e.pointerId){if(!(e.buttons&1)||!t())s();else{for(let t of e.getCoalescedEvents?.()??[]){if(i===null)break;c(t)}i!==null&&c(e)}}}),e.addEventListener(`pointerup`,n=>{if(i!==n.pointerId||n.button!==0)return;c(n);let l=e.getBoundingClientRect(),u=t()?a(o,Math.min(l.width,l.height)):null;s(),u&&r(u,l)}),e.addEventListener(`pointercancel`,s),e.addEventListener(`pointerleave`,s),window.addEventListener(`blur`,s)}var u=`uniform vec2 resolution;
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
`,d=`// Dawn rescales existing near-critical lensed radiance in a small exterior sector.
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
`,f=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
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
`,p=`struct DawnStyle {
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
`,m=2*Math.PI,h=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},g={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function _(e){return(e%360+360)%360}function v(e){return h(.035,.43,e)*(1-h(.58,.96,e))}function y(e,t,n){let r=_(e)/360,i=v(r),a=h(.04,.16,r)*(1-h(.8,.94,r)),o=.62+n.spread*.0092,s=.012+.71*v(r+.067)*o,c=.012+.82*v(r-.058)*o,l=6*Math.sin(m*(r-.25))+1.15*Math.sin(m*t/85);return{opening:i,left:s,right:c,fire:n.intensity/100*a*(.22+.78*i),axis:(n.direction+l)*Math.PI/180}}function b(e,t){let n={...g,intensity:100},r=y(156,0,n),i=y(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}function x(e,t,n){let r=Math.imul(e+1,0x5f356495)^Math.imul(t+31,0xe336beb9)^Math.imul(n+7,0x85ebca77);return r=Math.imul(r^r>>>16,0x85ebca77),((r^r>>>13)>>>0)/4294967296}function S(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function C(e,t,n,r){let i=t/100*(4+16*n),a=t/100*8*(.35+.65*n);for(let t=0;t<28;t++){let o=t>=20,s=o?t-20:t,c=s/(o?8:20),l=r/((o?4.1:2.65)+(o?4.7:5.45)*x(t,0,0))+x(t,0,1),u=Math.floor(l),d=l-u,f=x(t,u,2),p=x(t,u,3),m=x(t,u,4),h=S(.02,.67,d),g=S(0,.21,d)*(1-S(.53,1,d)),_=S(s,s+.82,o?a:i),v=(o?s%2==0:f>.48)?1:-1,y=(o?.19+.54*f:-.26+.69*f)+(.05+.19*p)*d,b=y+(o?.34+.76*h:.1+(.4+.69*p)*h),C=o?(.016+.068*m)*(.5+.5*n)*(.62+.49*d):(.013+(.044+.12*m)*c+.065*m*m+.048*d)*(.32+.68*n)*(.42+.58*h),w=o?.0016+.002*m:.0022+.0035*m,T=_*g*(o?.38:1.5)*(.53+.87*p)*(1-.4*c),E=8*t;e[E]=v*y,e[E+1]=v*b,e[E+2]=C,e[E+3]=w,e[E+4]=T,e[E+5]=f,e[E+6]=p,e[E+7]=m}}var w=2*Math.PI,T=Math.PI/180,E=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),D=(e,t,n)=>e+(t-e)*n;function O(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function k(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*O(a[r])+.7152*O(a[r+1])+.0722*O(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return A(o)}function A(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:E((e-a)/(o*1.08)))}function j(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return D(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function M(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function ee(e,t,n,r){let i=(n%360+360)%360*T,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=j(t,n-22),l=j(t,n+22),u=.56*j(t,n)+.22*(c+l),d=D(.48,u,o),f=E((l-c)*1.6,-1,1)*o,p=.67*Math.sin(w*r/117)+.33*Math.sin(w*r/173+.7),m=Math.sin(w*r/227+.8),h=Math.sin(w*r/617-.7),g=Math.sin(w*r/2183+.9),_=a*(8*Math.sin(i+.2)+70*f)+6*g*s,v=(e.dawnDirection+_)*T,y=E(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*f)+.12*m*s,-.85,.85),b=E(e.dawnTemperature*.5+.5+a*(.35*(d-.42)+.05*Math.cos(i))+.12*h*s),x=e.dawnIntensity/100*D(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*p*s);return{axis:[Math.cos(v),Math.sin(v)],arc:Math.min(2.25,e.dawnArc*T*.5*D(1,.48+1.24*d,a)),horizontal:e.dawnHorizontal/100*D(1,.6+.62*d+.59*Math.abs(f),a)*(1+.18*m*s),radial:e.dawnRadial/100*D(1,.5+.96*d,a)*(1+.16*p*s),core:e.dawnCore,energy:x,warmth:b,halo:e.dawnHalo/100*D(1,.54+.47*d+.85*Math.abs(f),a),softness:e.dawnSoftness/100,aspect:y,tint:[.64+.36*b,.8+.08*b,1-.31*b]}}function te(e,t,n,r){let i=ee(e,t,n,r),a=(n%360+360)%360*T,o=e.dawnMode===0?0:e.dawnObserver/100,s=j(t,n),c=D(1,.15+.85*(.5+.5*Math.cos(a-4.9))**1.55,o),l=D(1,.53+.67*c,o),u=e.dawnMode===2?e.dawnAmplitude/100:0,d=u*Math.sin(w*r/151)*.12;return{axis:i.axis,arc:E(i.arc*(.45+.55*c),.12,1.1),tangent:E(i.horizontal*.35*(.3+.7*c),0,.68),gain:i.energy*c*.8,coreGain:e.dawnCoreIntensity/100*l*(1+d),scatterGain:i.halo*(.2+.65*c)*(1-d),asymmetry:i.aspect,coreWidth:i.core*D(1,.68+.48*c,o),radial:E(i.radial*(.28+.7*c),.012,.27),softness:i.softness,tint:.105*(i.warmth-.5),background:e.dawnBackground/100,detail:e.dawnFilamentDensity/100,phase:u*(Math.sin(w*r/127)+.6*Math.sin(w*r/253+.8))+o*.38*Math.sin(a+s)}}var N={amplitude:50,asymmetry:0,attraction:91,auto:1,bloom:26,bloomThreshold:1.25,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,dawnAmplitude:26,dawnArc:78,dawnAsymmetry:8,dawnBackground:72,dawnCore:.9,dawnCoreIntensity:62,dawnDirection:8,dawnEnabled:1,dawnEvolution:1,dawnFilamentDensity:52,dawnHalo:38,dawnHorizontal:68,dawnIntensity:75,dawnMode:2,dawnObserver:92,dawnRadial:17,dawnRender:2,dawnSoftness:66,dawnSpeed:.7,dawnTemperature:0,dayOffset:-4,debug:0,diagnostic:0,direction:0,distance:25,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.3,galaxyBand:62,galaxyContrast:1.15,galaxyExposure:1.1,haloRadius:4,haloStrength:14,inertia:65,influence:12,latitude:0,layerStars:1,layerDust:1,layerDawn:1,layerDisplacement:0,layerMeteor:1,meteorAuto:0,meteorDrag:1,lens:1,longitude:290.69,maxShift:3,mode:3,motion:0,orbitClock:1,period:2,radius:42,rate:1,repulsion:1.1,resistance:5,rim:8,scale:1,sensitivity:50,shockRadius:5,shockStrength:1,source:0,speed:1,starCore:.9,starLimit:5.4,starSize:79,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},P={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyBand:[`银河带宽`,35,100,1,100,`%`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],shockRadius:[`震荡半径`,1,25,.5,5,`°`],shockStrength:[`震荡系数`,0,2,.05,1,`×`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnCoreIntensity:[`核心光强`,0,100,1,62,`%`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},ne={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按震荡`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`,`透镜晨曦`],2],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},re={layerStars:[`星场`,!0],layerDust:[`尘带`,!0],layerDawn:[`晨曦光丝`,!0],layerDisplacement:[`位移场`,!1],layerMeteor:[`流星`,!0],meteorAuto:[`随机流星`,!1],meteorDrag:[`快拖召唤`,!0],auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},ie=[`layerStars`,`layerDust`,`layerDawn`,`layerDisplacement`,`layerMeteor`],F={stars:1,dust:2,dawn:4,displacement:8,meteor:16},I=[7,1,2,8,4];function ae(e){return ie.reduce((t,n,r)=>t|e[n]<<r,0)}var oe=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnCoreIntensity`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function L(){let e={};for(let[t,n]of Object.entries(P))e[t]=n[4];for(let[t,n]of Object.entries(ne))e[t]=n[2];for(let[t,n]of Object.entries(re))e[t]=Number(n[1]);return e}function R(){return{...L(),...N}}function z(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?L():R();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0),t.settings.galaxyBand===void 0&&(n.galaxyBand=100);let r=t.settings.layer;if(r!==void 0){if(!Number.isInteger(r)||r<0||r>=I.length)throw Error(`预设图层数值越界`);let e=I[r];ie.forEach((t,r)=>{n[t]=e>>r&1})}for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=P[e],a=i?i[2]:(ne[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function se(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function ce(e,t,n){let r=null,i=null,a=0,o=0,s=0,c=0,l=0,u=e=>(e%360+360)%360;function d(e,n){t.longitude=u(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function f(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,i=null,c=l=0}return e.addEventListener(`pointerdown`,n=>{n.isPrimary&&n.button===0&&(t.mode===1&&(f(),r=n.pointerId,e.setPointerCapture(r),a=n.clientX,o=n.clientY,s=n.timeStamp),i={id:n.pointerId,x:n.clientX,y:n.clientY})}),e.addEventListener(`pointermove`,n=>{if(i?.id===n.pointerId&&Math.hypot(n.clientX-i.x,n.clientY-i.y)>5&&(i=null),r!==n.pointerId||t.mode!==1)return;let u=t.sensitivity/50*180/e.clientWidth,f=(a-n.clientX)*u,p=(n.clientY-o)*u,m=Math.max(.008,(n.timeStamp-s)/1e3);c=Math.max(-360,Math.min(360,f/m)),l=t.free?Math.max(-360,Math.min(360,p/m)):0,d(f,p),a=n.clientX,o=n.clientY,s=n.timeStamp}),e.addEventListener(`pointerup`,t=>{if(i?.id===t.pointerId&&t.button===0){let r=e.getBoundingClientRect(),a=(i.x-r.left)/r.width,o=(i.y-r.top)/r.height;Math.hypot(t.clientX-i.x,t.clientY-i.y)<=5&&a>=0&&a<=1&&o>=0&&o<=1&&n(a,1-o),i=null}if(r!==t.pointerId)return;r=null;let a=Math.exp(-Math.max(0,t.timeStamp-s)/75);c*=a,l*=a}),e.addEventListener(`pointercancel`,f),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&f(),i?.id===e.pointerId&&(i=null)}),e.addEventListener(`pointerleave`,e=>{i?.id===e.pointerId&&(i=null)}),window.addEventListener(`blur`,f),{stop:f,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(c=l=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,s=se(t,e,n);d(c*o+s,l*o),c*=a,l*=a}}}function le(e,t,n){let r=document.querySelector(`#lens-controls`),i=r.querySelector(`.lens-settings`),a=R(),o=M(),s=!1,c=0,l=0,u=0,d=0,f=!1,p=a.mode,m=[],h=new Float32Array(16);function g(e=.5,t=.5,n=!0){m.length===4&&m.shift(),m.push({x:e,y:t,start:l,central:n})}let _=ce(e,a,(e,n)=>{f||a.frozen||a.source!==0||a.mode!==2&&a.mode!==3||t.release(e,1-n)}),v=new Map,y=new Map,b=document.createElement(`p`);b.setAttribute(`role`,`status`);let x=document.querySelector(`#stats`),S=``;function C(e,t=!1){let n=document.createElement(`details`);n.open=t;let r=document.createElement(`summary`);r.textContent=e,n.append(r);let a=document.createElement(`div`);return a.className=`group-fields`,n.append(a),i.append(n),a}function w(e){let t=v.get(e),n=a[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let r=y.get(e);r&&document.activeElement!==r&&(r.value=T(e))}function T(e){return e===`fps`?ne.fps[1][a.fps]:String(Number(a[e].toFixed(4)))}function E(e,t){a[e]=t,[`mode`,`longitude`,`latitude`,`free`].includes(e)&&_.stop(),e===`latitude`&&a.latitude&&(a.free=1,w(`free`)),e===`free`&&!a.free&&(a.latitude=0,w(`latitude`)),e===`continuous`&&(d=l),w(e)}function D(e,t,n,r,i,a,o,s,c=`any`){let l=document.createElement(`input`);l.id=t+`-value`,l.type=`number`,l.step=c,l.min=String(r),l.max=String(i),l.value=o(),l.setAttribute(`aria-label`,n+`数值`+(a?` · `+a.trim():``));let u=document.createElement(`span`);u.className=`number-entry`;let d=document.createElement(`span`);d.textContent=a,u.append(l,d),e.append(u);let f=!1;function p(){f&&Number.isFinite(l.valueAsNumber)&&s(Math.max(r,Math.min(i,l.valueAsNumber))),f=!1,l.value=o()}return l.addEventListener(`input`,()=>{f=!0}),l.addEventListener(`change`,p),l.addEventListener(`blur`,p),l.addEventListener(`keydown`,e=>{e.key===`Escape`&&(e.stopPropagation(),f=!1,p(),l.blur()),e.key===`Enter`&&(e.preventDefault(),p(),l.blur())}),l}function O(e,t){for(let n of t){let t=P[n],r=ne[n],i=document.createElement(t||n===`fps`?`div`:`label`);i.className=`control-row`;let a=document.createElement(t||n===`fps`?`label`:`span`),o=r?document.createElement(`select`):document.createElement(`input`);o.id=n,i instanceof HTMLLabelElement&&(i.htmlFor=n),a instanceof HTMLLabelElement&&(a.htmlFor=n),i.append(a),t&&o instanceof HTMLInputElement?(a.textContent=t[0],o.type=`range`,o.min=String(t[1]),o.max=String(t[2]),o.step=String(t[3]),y.set(n,D(i,n,t[0],t[1],t[2],t[5],()=>T(n),e=>E(n,n===`count`?Math.round(e):e),String(t[3])))):r&&o instanceof HTMLSelectElement?(a.textContent=r[0],r[1].forEach((e,t)=>o.add(new Option(e,String(t)))),n===`fps`&&y.set(n,D(i,n,r[0],15,120,` FPS`,()=>T(n),e=>{let t=ne.fps[1].indexOf(String(e));t!==-1&&E(n,t)},`1`))):o instanceof HTMLInputElement&&(a.textContent=re[n][0],o.type=`checkbox`),n===`fps`?i.insertBefore(o,i.lastElementChild):i.append(o),e.append(i),v.set(n,o),w(n),o.addEventListener(`input`,()=>{E(n,o instanceof HTMLInputElement&&o.type===`checkbox`?Number(o.checked):Number(o.value))})}}function k(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function A(e){_.stop(),Object.assign(a,e),v.forEach((e,t)=>w(t)),m.length=0,t.clear(),d=l,W(),be()}let j=C(`观察者`,!0);O(j,[`source`,`mode`,`longitude`,`inertia`]);let ee=document.createElement(`details`),te=document.createElement(`summary`);te.textContent=`镜头与自动环绕`;let N=document.createElement(`div`);N.className=`group-fields`,ee.append(te,N),j.append(ee),O(N,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),k(N,`复位镜头`,()=>{_.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])a[e]=R()[e],w(e)});let F=C(`空间涟漪`,!0);k(F,`释放涟漪 · Pulse`,()=>g()).id=`pulse`,k(F,`清除波纹`,()=>{m.length=0,t.clear(),a.continuous=0,w(`continuous`)}),O(F,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let I=document.createElement(`input`);I.type=`range`,I.min=`0`,I.max=`100`,I.value=`0`,I.id=`scrub`;let ae=document.createElement(`div`);ae.className=`control-row`;let L=document.createElement(`label`);L.htmlFor=I.id,L.textContent=`单波时间轴`,ae.append(L);let se=D(ae,I.id,`单波时间轴`,0,100,`%`,()=>I.value,e=>le(Math.round(e)),`1`);ae.append(I),F.append(ae),I.oninput=()=>le(I.valueAsNumber);function le(e){I.value=String(e),document.activeElement!==se&&(se.value=I.value),a.frozen=1,a.continuous=0,w(`frozen`),w(`continuous`),m.length=0,t.clear(),g(),m[0].start=l-e/100*a.duration}O(C(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let ue=C(`鼠标引力 · 恒星读数`);k(ue,`启用逐星引力`,()=>{a.source=0,a.mode=3,_.stop(),w(`source`),w(`mode`)}),O(ue,[`attraction`,`influence`,`shockRadius`,`shockStrength`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let de=document.createElement(`output`);de.className=`star-info`,ue.append(de);let fe=document.createElement(`a`);fe.href=`./credits.txt`,fe.target=`_blank`,fe.rel=`noopener`,fe.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,ue.append(fe);let pe=C(`天文事件`);O(pe,[`meteorAuto`,`meteorDrag`]),k(pe,`预览流星`,()=>{!f&&!a.frozen&&n()});let B=document.createElement(`div`);B.className=`star-info`,B.textContent=`按住左键，在画面上快速划过一段后松开。拖动环绕模式保留给镜头操作。`,pe.append(B);let V=C(`画面与性能`),H=document.createElement(`fieldset`);H.className=`layer-options`;let U=document.createElement(`legend`);U.textContent=`图层`,H.append(U),V.append(H),O(H,[...ie]),O(V,[`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let me=document.createElement(`output`);me.className=`star-info`;let he=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function W(){me.textContent=he[a.diagnostic],me.hidden=a.diagnostic===0}v.get(`diagnostic`).addEventListener(`input`,W),W(),V.append(me),k(V,`冻结画质基线`,()=>{A({...a,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),k(V,`前进一帧`,()=>{a.frozen=1,w(`frozen`),u+=1/Number(ne.fps[1][a.fps])}),O(C(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),O(C(`银河尘带`),[`galaxyBand`,`galaxy`,`galaxyExposure`,`galaxyContrast`]);let G=C(`Dawn Rim / 晨曦光影`),K=document.createElement(`output`);K.className=`star-info`,K.setAttribute(`role`,`status`);let q=k(G,`冻结晨曦`,()=>{o.toggle(a),ye()});q.id=`freeze-dawn`;let ge=k(G,`A/B 对比`,()=>{s=!s,ye()});ge.id=`compare-dawn`;let _e=[`合成画面`,`Dawn Source · 晨曦源`,`Rim Core · 锐核`,`Scattered Glow · 散射`],ve=document.createElement(`label`);ve.className=`control-row`,ve.textContent=`晨曦调试视图`;let J=document.createElement(`select`);J.id=`dawn-view`,_e.forEach((e,t)=>J.add(new Option(e,String(t)))),J.addEventListener(`change`,()=>{c=Number(J.value),c!==0&&(a.dawnRender=2,w(`dawnRender`)),ye()}),ve.append(J),G.append(ve);function ye(){q.setAttribute(`aria-pressed`,String(o.frozen)),q.textContent=o.frozen?`恢复晨曦动态`:`冻结晨曦`,ge.setAttribute(`aria-pressed`,String(s)),K.textContent=s?`A · 原始边缘`:`B · `+_e[c]}function be(){o.reset(),s=!1,c=0,J.value=`0`,ye()}function xe(e){for(let t of oe)a[t]=e[t],w(t);be()}k(G,`重置晨曦`,()=>xe(R())).id=`reset-dawn`;let Se=`aeon:dawn:v1`;k(G,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(oe.map(e=>[e,a[e]]));localStorage.setItem(Se,JSON.stringify({version:4,settings:e})),K.textContent=`晨曦预设已保存`}catch{K.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,k(G,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(Se);e&&xe(z(e)),K.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{K.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,ye(),G.append(K),O(G,[...oe]);let Ce=()=>JSON.stringify({version:4,settings:a},null,2);function we(e){let t=URL.createObjectURL(new Blob([Ce()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}k(G,`导出晨曦 JSON`,()=>we(`aeon-dawn-preset.json`));let Y=C(`书签与预设`),Te=`aeon:observatory:preset:v1:`,X=document.createElement(`input`);X.type=`text`,X.maxLength=64,X.placeholder=`预设名称`,X.setAttribute(`aria-label`,`预设名称`),Y.append(X);let Z=document.createElement(`select`);Z.setAttribute(`aria-label`,`已保存的预设`),Y.append(Z);function Q(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(Te)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));Z.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)Z.add(new Option(e,e));Z.value=t.includes(e)?e:``}k(Y,`将当前设置保存为预设`,()=>{let e=X.value.trim();if(!e)b.textContent=`请输入预设名称`,X.focus();else try{let t=Te+e;if(localStorage.getItem(t)!==null){b.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,Ce()),Q(e),X.value=``,b.textContent=`已保存预设 `+e}catch{b.textContent=`本机存储不可用，可导出 JSON。`}}),k(Y,`载入所选预设`,()=>{let e=Z.value;if(!e)b.textContent=`请先选择预设`;else try{let t=localStorage.getItem(Te+e);if(t===null){Q(),b.textContent=`找不到所选预设`;return}A(z(t)),b.textContent=`已载入预设 `+e}catch{b.textContent=`无法读取预设`}});try{Q()}catch{b.textContent=`本机存储不可用，可导出 JSON。`}k(Y,`恢复默认预设`,()=>A(R()));let Ee=e=>`aeon:observatory:v1:`+e,De=`A`;k(Y,`切换 A/B`,()=>{try{let e=localStorage.getItem(Ee(`A`)),t=localStorage.getItem(Ee(`B`));if(!e||!t){b.textContent=`请先保存 A 和 B`;return}let n=De===`A`?`B`:`A`;A(z(n===`A`?e:t)),De=n,b.textContent=`当前对照 `+n}catch{b.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=Ee(e);k(Y,`保存 `+t,()=>{try{localStorage.setItem(n,Ce()),b.textContent=`已保存 `+t}catch{b.textContent=`本机存储不可用，可导出 JSON。`}}),k(Y,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(A(z(r)),(e===`A`||e===`B`)&&(De=e)),b.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{b.textContent=`无法读取记录`}})}k(Y,`导出 JSON`,()=>we(`aeon-preset.json`));let $=document.createElement(`input`);$.type=`file`,$.accept=`.json`,$.hidden=!0,$.onchange=async()=>{try{$.files?.[0]&&(A(z(await $.files[0].text())),b.textContent=`已载入 JSON`)}catch{b.textContent=`文件不符合 AEON 预设格式`}finally{$.value=``}},Y.append($),k(Y,`导入 JSON`,()=>$.click());function Oe(e){f=e,_.stop(),f?(p=a.mode,a.mode=0):(a.mode=p,w(`mode`)),r.hidden=f,x.hidden=f||!a.debug}k(Y,`静默（Esc 或点按画面返回）`,()=>Oe(!0)),e.addEventListener(`click`,()=>{f&&Oe(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(f?Oe(!1):r.open=!1)}),Y.append(b),r.hidden=!1;let ke=0,Ae=0;return{s:a,packed:h,starInfo:de,dawn:o,get silent(){return f},get dawnView(){return s?0:c},get dawnVisible(){return a.dawnEnabled&&!s},setRenderInfo(e){S=e},get time(){return l},advance(t,n){let r=u,i=a.frozen?r:t*a.rate;u=0,l+=i,_.advance(i,a.frozen?r:n),o.advance(i,a);for(let e of[`longitude`,`latitude`]){let t=y.get(e);document.activeElement!==t&&t.value!==T(e)&&w(e)}a.continuous&&!a.frozen&&l>=d&&(g(),d=l+Math.max(.35,a.duration*.75));for(let e=m.length-1;e>=0;e--)l-m[e].start>=a.duration&&m.splice(e,1);return m.forEach((e,t)=>h.set([e.x,e.y,(l-e.start)/a.duration,Number(e.central)],4*t)),document.activeElement!==I&&document.activeElement!==se&&(se.value=I.value=String(Math.round((m.length?h[(m.length-1)*4+2]:0)*100))),x.hidden=!a.debug||f,ke++,Ae+=n,Ae>=.5&&(x.textContent=(ke/Ae).toFixed(1)+` FPS · `+(1e3*Ae/ke).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+m.length+` 波 · `+S,ke=0,Ae=0),m.length}}}var ue=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,de=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,fe=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,pe=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function B(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var V=B(18),H=1e-7;Math.log((Math.PI/2-V)/H);function U(e,t=18){if(e<=B(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function me(e=18){let t=B(e),n=Math.log((Math.PI/2-t)/H);return Float32Array.from({length:2048},(r,i)=>U(t+H*Math.exp(n*i/2047),e))}function he(e,t,n=8192){let r=B(t),i=Math.log((Math.PI/2-r)/H)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=H*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var W=Math.PI/180;function G(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*W/2));if(r.lens&&s<=B(r.distance))return null;let c=r.lens?U(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*W,m=r.longitude*W,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var K=class{count;base;direction;velocity;photometry;flux;ids;view;moving;shocks=[];nearest=-1;affected=0;constructor(e){let t=this.view=new DataView(e);if(t.byteLength<12||t.getUint32(0)!==0x47414531||t.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let n=this.count=t.getUint32(4,!0);if(12+n*36!==e.byteLength)throw Error(`星表记录不完整`);this.base=new Float32Array(n*3),this.velocity=new Float32Array(n*3),this.photometry=new Float32Array(n*2),this.ids=new BigUint64Array(n),this.moving=new Uint8Array(n),this.flux=new Float32Array(n);for(let e=0;e<n;e++){let n=12+e*36,r=-t.getFloat32(n+8,!0)*W,i=t.getFloat32(n+12,!0)*W;this.ids[e]=t.getBigUint64(n,!0),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([t.getFloat32(n+28,!0),t.getFloat32(n+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}describe(e){if(e<0)return``;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}clearShocks(){this.shocks.length=0}releaseShock(e,t){let n=2*Math.sin(t.shockRadius*W/2),r=.2625*t.shockStrength;if(!r)return;let i=[],a=this.direction,o=this.base;for(let s=0;s<this.count;s++){if(t.mode===3&&!this.moving[s])continue;let c=3*s,l=a[c]-e[0],u=a[c+1]-e[1],d=a[c+2]-e[2],f=Math.hypot(l,u,d)/n;if(f>=1)continue;let p=l*o[c]+u*o[c+1]+d*o[c+2],m=l-p*o[c],h=u-p*o[c+1],g=d-p*o[c+2],_=Math.hypot(m,h,g);if(_<1e-6)continue;let v=r*(1-f*f)/_;i.push({index:s,delay:.22*f,velocity:[v*m,v*h,v*g]})}i.length&&(i.sort((e,t)=>e.delay-t.delay),this.shocks.length===3&&this.shocks.shift(),this.shocks.push({time:0,next:0,impacts:i}))}advanceShocks(e){let t=this.velocity;for(let n=this.shocks.length-1;n>=0;n--){let r=this.shocks[n];for(r.time+=e;r.next<r.impacts.length&&r.impacts[r.next].delay<=r.time;){let e=r.impacts[r.next++],n=3*e.index,i=t[n]+e.velocity[0],a=t[n+1]+e.velocity[1],o=t[n+2]+e.velocity[2],s=Math.min(1,.5/Math.max(1e-6,Math.hypot(i,a,o)));t[n]=i*s,t[n+1]=a*s,t[n+2]=o*s,this.moving[e.index]||(this.moving[e.index]=1,this.affected++)}r.next===r.impacts.length&&this.shocks.splice(n,1)}}advance(e,t,n){if((n.source!==0||n.mode!==2&&n.mode!==3)&&this.clearShocks(),e>0&&this.shocks.length&&this.advanceShocks(e),!t&&!this.affected)return this.nearest=-1,!1;let r=2*Math.sin(n.influence*W/2),i=Math.min(.95*r,n.repulsion*W),a=n.maxShift*W,o=n.elasticity,s=n.resistance,c=Math.max(1,Math.ceil(e*120)),l=e/c,u=this.direction,d=this.velocity,f=this.base,p=!1,m=-1,h=r*r,g=0;for(let _=0;_<this.count;_++){let v=3*_,y=t?t[0]-u[v]:0,b=t?t[1]-u[v+1]:0,x=t?t[2]-u[v+2]:0,S=y*y+b*b+x*x,C=!!t&&S<r*r;if(C&&S<h&&(h=S,m=_),!C&&!this.moving[_])continue;if(e===0){g+=this.moving[_];continue}let w=Math.sqrt(S),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*_])*.55,E=C?n.attraction*.08*T*(1-w/r)**2*(w-i)/Math.max(w,.001):0,D=y*f[v]+b*f[v+1]+x*f[v+2],O=u[v]-f[v],k=u[v+1]-f[v+1],A=u[v+2]-f[v+2];for(let e=0;e<c;e++)d[v]+=l*((y-D*f[v])*E-o*O-s*d[v]),d[v+1]+=l*((b-D*f[v+1])*E-o*k-s*d[v+1]),d[v+2]+=l*((x-D*f[v+2])*E-o*A-s*d[v+2]),O+=l*d[v],k+=l*d[v+1],A+=l*d[v+2];let j=Math.hypot(O,k,A),M=Math.min(1,a/Math.max(j,1e-10)),ee=f[v]+M*O,te=f[v+1]+M*k,N=f[v+2]+M*A,P=Math.hypot(ee,te,N);if(!C&&j<1e-5&&Math.hypot(d[v],d[v+1],d[v+2])<1e-4){for(let e=v;e<v+3;e++)u[e]=f[e],d[e]=0;this.moving[_]=0}else u[v]=ee/P,u[v+1]=te/P,u[v+2]=N/P,this.moving[_]=1,g++;p=!0}return this.affected=g,this.nearest=m,p}},q=Math.PI/180,ge=5,_e=[1,-1,1,-1];function ve(e,t,n,r,i,a){let o=n.longitude*q,s=n.latitude*q,c=Math.sin(o),l=Math.cos(o),u=Math.sin(s),d=Math.cos(s),f=Math.tan(n.fov*q/2),p=(r+60)/i,m=1+60/i,h=f*Math.hypot(p,m),g=a.data.length/2-1,_=g/(a.maximum-a.minimum),v=0;function y(t,n,r,i,a){Math.abs(t)>p||Math.abs(n)>m||a<5e-4||(e[v++]=t,e[v++]=n,e[v++]=r,e[v++]=i,e[v++]=Math.min(a,32))}let{direction:b,photometry:x,flux:S}=t;for(let e=0,t=0;e<b.length;e+=3,t+=2){let r=x[t],i=x[t+1],o=S[t/2];if(r>n.starLimit)continue;let s=l*b[e]-c*b[e+2],p=l*b[e+2]+c*b[e],m=d*b[e+1]-u*p,v=d*p+u*b[e+1];if(!n.lens){v>0&&y(s/(v*f),m/(v*f),r,i,o);continue}let C=Math.sqrt(s*s+m*m),w=Math.atan2(C,v),T=Math.max(C,1e-8);for(let e=0;e<_e.length;e++){let t=_e[e],n=((e<2?Math.PI:3*Math.PI)-t*w-a.minimum)*_;if(n<0||n>g)continue;let c=Math.min(Math.floor(n),g-1),l=n-c,u=2*c,d=a.data[u]+(a.data[u+2]-a.data[u])*l;if(d>h)continue;let p=a.data[u+1]+(a.data[u+3]-a.data[u+1])*l,v=t*d/(T*f);y(s*v,m*v,r,i,o*Math.min(24,p/T))}}return v/ge}var J=ge*Float32Array.BYTES_PER_ELEMENT,ye=_e.length;function be(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var xe=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function Se(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var Ce=`#version 300 es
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
`,we=`#version 300 es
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
`;function Y(e,t){let n=be(e,Ce.replace(`/* SPACE_EFFECTS */`,u),we),r=Se(e,n,[...xe,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`]),i,a=e.createVertexArray();e.bindVertexArray(a);let o=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,o);let s=new Float32Array(t.count*ye*(J/4));e.bufferData(e.ARRAY_BUFFER,s.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,J,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,J,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let c=e.createFramebuffer(),l=e.createTexture(),d=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],f=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,l),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let p=0,m=0;return{get bytes(){return p*m*d[f].bytes},get format(){return d[f].label},setOpticalTable(e,t){i=he(e,t)},draw(u,h,g,_){if(e.bindFramebuffer(e.FRAMEBUFFER,c),u!==p||h!==m){for(p=u,m=h,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,l);f<d.length;f++){let t=d[f];if(e.texImage2D(e.TEXTURE_2D,0,t.internal,u,h,0,t.channels,t.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,l,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(f===d.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,u,h),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(n),_(r),e.uniform1f(r.renderScale,g.scale),e.uniform1f(r.haloThreshold,g.bloomThreshold),e.uniform3f(r.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(r.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(a);let v=ve(s,t,g,u,h,i);e.bindBuffer(e.ARRAY_BUFFER,o),v>0&&e.bufferSubData(e.ARRAY_BUFFER,0,s,0,J/4*v),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,v),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var Te=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;async function X(n){let r=n.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!r)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let i=r,a=new Image;a.src=ue;let s=new Image;s.src=de;let m=new Image;m.src=fe;let[h]=await Promise.all([fetch(pe).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),a.decode(),s.decode(),m.decode()]),g=new K(h),_=Y(i,g),v=[k(m),k(s)],y=be(i,Te,e.replace(`/* SPACE_EFFECTS */`,u).replace(`/* DAWN_RIM */`,f).replace(`/* DAWN_FILAMENTS */`,p).replace(`/* LENSED_DAWN */`,d).replace(`/* METEOR */`,t));i.useProgram(y);let x=i.createTexture();i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,x),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.NEAREST),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,i.NEAREST),i.uniform1i(i.getUniformLocation(y,`angles`),0),i.uniform1i(i.getUniformLocation(y,`starField`),3);let S=i.getExtension(`EXT_texture_filter_anisotropic`),w=S?Math.min(8,i.getParameter(S.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,T=i.getParameter(i.MAX_TEXTURE_SIZE),E=i.getParameter(i.MAX_VIEWPORT_DIMS);i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,i.NONE);for(let[e,t,n]of[[1,a,`sky`],[2,s,`galaxyMap`],[4,m,`observedMap`]])i.activeTexture(i.TEXTURE0+e),i.bindTexture(i.TEXTURE_2D,i.createTexture()),i.texImage2D(i.TEXTURE_2D,0,i.SRGB8_ALPHA8,i.RGBA,i.UNSIGNED_BYTE,t),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.LINEAR_MIPMAP_LINEAR),i.generateMipmap(i.TEXTURE_2D),S&&i.texParameterf(i.TEXTURE_2D,S.TEXTURE_MAX_ANISOTROPY_EXT,w),i.uniform1i(i.getUniformLocation(y,n),e);let D=Se(i,y,[...xe,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layers`,`diagnostic`,`useCatalog`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`,`tracks[0]`,`lensedDawnShape`,`lensedDawnStyle`,`lensedDawnEdge`,`lensedDawnDetail`,`dawnView`,`meteorOrigin`,`meteorTangent`,`meteorShape`]),O=new Float32Array(224);i.uniform1f(D.textureAnisotropy,w);let A=c(crypto.getRandomValues(new Uint32Array(1))[0]),j=null,M=-1/0,N=le(n,{release(e,t){let n=G(e,t,innerWidth/innerHeight,P);n&&g.releaseShock(n,P)},clear(){g.clearShocks()}},I),P=N.s;function re(){return P.layerMeteor&&!P.diagnostic&&!(P.dawnRender===2&&P.lens&&N.dawnVisible&&N.dawnView)}function ie(e,t,n,r,i,a,s){if(P.frozen||!re()||j||A.seconds-M<1.25)return;let c={...P,lens:0},l=o(G(e,t,i,c),G(n,r,i,c),a,s);l&&(M=A.seconds,j={...l,start:M})}function I(){let e=Math.random()*Math.PI*2,t=.26+Math.random()*.48,r=.25+Math.random()*.5,i=.13+.1*Math.random(),a=n.clientWidth/Math.max(1,n.clientHeight),o=Math.cos(e)*i/Math.max(1,a),s=Math.sin(e)*i;ie(t-o,r-s,t+o,r+s,a,(Math.random()-.5)*.23,.65+Math.random()*1.35)}l(n,()=>!(!P.meteorDrag||P.mode===1||P.frozen||N.silent||!re()),({first:e,last:t,bow:n},r)=>{let i=Math.min(1.3,.56+Math.hypot(t.x-e.x,t.y-e.y)/Math.min(r.width,r.height));ie((e.x-r.left)/r.width,(e.y-r.top)/r.height,(t.x-r.left)/r.width,(t.y-r.top)/r.height,r.width/r.height,-n,i)});let oe=0,L=0,R=0,z=null;n.addEventListener(`pointermove`,e=>{z=[e.clientX/n.clientWidth,e.clientY/n.clientHeight]}),n.addEventListener(`pointerleave`,()=>{z=null}),window.addEventListener(`blur`,()=>{z=null});let se=-1/0,ce=0,V=0,U=0,he=``,W=0;function q(e){if(i.isContextLost())return;requestAnimationFrame(q);let t=1e3/Number(ne.fps[1][P.fps]);if(e+.1<U)return;let r=V?(e-V)/1e3:0;V=e,U=U>0&&e-U<t?U+t:e+t;let a=N.advance(Math.min(r,.1),r),o=!P.frozen&&!document.hidden&&r<.5?r:0,s=A.advance(o,!!(P.meteorAuto&&re()));j&&A.seconds-j.start>=1.22*j.duration&&(j=null),s&&I();let c=P.source===0&&P.mode===3&&z?G(z[0],z[1],innerWidth/innerHeight,P):null;if(g.advance(N.time-ce,c,P)&&W++,ce=N.time,e-se>200){let t=P.source===0?g.count.toLocaleString()+` 个 Gaia DR3 源 · `+g.affected+` 个活动源`:`旧版合成贴图仅用于对照`;N.starInfo.textContent=g.describe(g.nearest)||t,se=e}let l=Math.min(P.scale*devicePixelRatio,T/innerWidth,T/innerHeight,E[0]/innerWidth,E[1]/innerHeight),u=Math.max(1,Math.round(innerWidth*l)),d=Math.max(1,Math.round(innerHeight*l));if((n.width!==u||n.height!==d)&&(n.width=u,n.height=d),oe!==P.distance){let e=me(P.distance);L=B(P.distance),R=Math.log((Math.PI/2-L)/H),i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,x),i.texImage2D(i.TEXTURE_2D,0,i.R32F,e.length,1,0,i.RED,i.FLOAT,e),_.setOpticalTable(e,P.distance),oe=P.distance}let f=P.longitude*Math.PI/180,p=P.latitude*Math.PI/180,m=N.time*P.driftSpeed*.16,h=P.drift*P.driftStrength*14e-5;function S(e){i.uniform2f(e.resolution,u,d),i.uniform3f(e.lookup,L,H,R),i.uniform4f(e.orbit,Math.sin(f),Math.cos(f),Math.sin(p),Math.cos(p)),i.uniform1f(e.focal,Math.tan(P.fov*Math.PI/360)),i.uniform1i(e.lensOn,P.lens),i.uniform1f(e.tension,P.tension/100),i.uniform1f(e.driftTime,m),i.uniform4f(e.drift,h,P.width*.02,P.turbulence/100,P.coherence/100),i.uniform4fv(e[`waves[0]`],N.packed),i.uniform1i(e.waveCount,a),i.uniform1i(e.waveMode,P.motion),i.uniform4f(e.waveShape,P.radius*.02,P.amplitude*4e-4,P.speed,2*P.wavelength/innerHeight),i.uniform3f(e.waveTrain,P.count,P.damping*.02,P.asymmetry/100)}let w=ae(P),k=P.dawnRender===2&&P.lens&&N.dawnVisible?N.dawnView:0,M=N.dawnVisible&&P.lens&&P.diagnostic===0&&P.dawnIntensity>0&&((w&F.dawn)!==0||k!==0),ie=M&&P.dawnRender===2&&(w&(F.stars|F.dust))===0;if(P.source===0&&((w&F.stars)!==0||ie)&&P.diagnostic===0&&P.stars>0){let e=[u,d,P.scale,f,p,P.fov,P.distance,P.lens,W,P.starCore,P.starLimit,P.haloRadius,P.haloStrength,P.starSize,P.bloom,P.bloomThreshold,P.tension,h,P.width,P.turbulence,P.coherence,h?m:0,a,...a?[...N.packed,P.motion,P.radius,P.amplitude,P.speed,P.wavelength,P.count,P.damping,P.asymmetry,innerHeight]:[]].join(`/`);e!==he&&(_.draw(u,d,P,S),he=e)}if(P.debug&&N.setRenderInfo((_.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+_.format),i.viewport(0,0,u,d),i.useProgram(y),S(D),i.uniform1i(D.useCatalog,Number(P.source===0)),i.uniform4f(D.gravityTarget,c?.[0]??0,c?.[1]??0,c?.[2]??0,c?P.influence*Math.PI/180:0),i.uniform1f(D.dustPull,P.dustResponse*P.attraction*3e-5),i.uniform1f(D.cssHeight,innerHeight),i.uniform2f(D.rim,P.rim/100,P.thickness),i.uniform4f(D.grade,2**P.exposure,P.contrast,P.warmth*.0018,P.galaxy),i.uniform3f(D.galaxyStyle,2**P.galaxyExposure,P.galaxyContrast,P.galaxyBand/100),i.uniform3f(D.starStyle,P.stars,P.starSize/100,P.bloom/100),i.uniform1i(D.layers,w),i.uniform1i(D.diagnostic,P.diagnostic),i.uniform3f(D.filamentLight,0,0,0),i.uniform4f(D.dawnLight,0,0,0,0),i.uniform1i(D.dawnView,P.diagnostic?0:k),i.uniform4f(D.lensedDawnStyle,0,0,0,0),M){let e=N.dawn.sample(P),t=v[e.source];if(P.dawnRender===2){let n=te(P,t,e.longitude,e.seconds);i.uniform4f(D.lensedDawnShape,...n.axis,n.arc,n.tangent),i.uniform4f(D.lensedDawnStyle,n.gain,n.coreGain,n.scatterGain,n.asymmetry),i.uniform4f(D.lensedDawnEdge,n.coreWidth,n.radial,n.softness,n.tint),i.uniform3f(D.lensedDawnDetail,n.background,n.detail,n.phase)}else if(P.dawnRender===1){let n=ee(P,t,e.longitude,e.seconds),r=b(e.longitude,P.dawnMode===0?0:P.dawnObserver/100),a=n.arc/.58*(.66+.5*n.horizontal),o=Math.max(.012,r.left*a*(1-.5*n.aspect)),s=Math.max(.012,r.right*a*(1+.5*n.aspect));i.uniform4f(D.filamentShape,...n.axis,o,s);let c=1.7+e.seconds;i.uniform3f(D.filamentLight,n.energy*r.fire,r.opening,n.warmth),i.uniform1f(D.filamentTime,c),C(O,P.dawnFilamentDensity,r.opening,c),i.uniform4fv(D[`tracks[0]`],O)}else{let n=ee(P,t,e.longitude,e.seconds);i.uniform4f(D.dawnShape,...n.axis,n.arc,n.horizontal),i.uniform4f(D.dawnLight,n.energy,n.halo,n.softness,n.aspect),i.uniform4f(D.dawnEdge,n.core,n.radial,n.tint[0],n.tint[1]),i.uniform1f(D.dawnBlue,n.tint[2])}}j&&re()?(i.uniform3f(D.meteorOrigin,...j.origin),i.uniform3f(D.meteorTangent,...j.tangent),i.uniform4f(D.meteorShape,(A.seconds-j.start)/j.duration,j.run,j.bow,2.6*Math.tan(P.fov*Math.PI/360)/innerHeight)):i.uniform4f(D.meteorShape,-1,0,0,0),i.drawArrays(i.TRIANGLES,0,3)}requestAnimationFrame(q)}var Z=document.querySelector(`#universe`),Q=document.querySelector(`#startup-status`);async function Ee(){try{await X(Z),Q.hidden=!0}catch(e){console.error(e),Q.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,Q.hidden=!1}}Z.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),Q.hidden=!1,Q.textContent=`正在等待图形设备恢复…`}),Z.addEventListener(`webglcontextrestored`,()=>location.reload()),Ee();