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
uniform vec4 filamentShape, filamentLight;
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
    if (layer == 0 || layer == 2) {
      vec3 gas = useCatalog ? textureGrad(observedMap,gasUV,dx,dy).rgb : textureGrad(galaxyMap,uv,dx,dy).rgb;
      // Calibrate the diffuse radiance to the existing appearance while retaining dark structure.
      if (useCatalog) gas *= .59 + .88 * sqrt(gas);
      light += pow(max(gas,vec3(0)),vec3(galaxyStyle.y)) * galaxyStyle.x * grade.w;
    }
    if ((layer == 0 || layer == 1) && starStyle.x > 0.0) {
      vec3 stars = useCatalog ? texelFetch(starField,ivec2(gl_FragCoord.xy),0).rgb
                              : legacyStars(uv,dx,dy,length(gl_FragCoord.xy - 0.5 * resolution));
      light += stars * starStyle.x;
    }
    if (lensOn) light *= 1.0 + rim.x * exp(-abs(gap) * cssHeight / (2.0 * rim.y));
    if (lensOn && (layer == 0 || layer == 4) && dawnLight.x > 0.0) light += dawnRadiance(screen, shadowRadius, gap, edge);
    if (lensOn && (layer == 0 || layer == 4) && gap >= 0.0 && filamentLight.x > 0.0) {
      DawnStyle style = DawnStyle(filamentShape.xy, filamentShape.zw, filamentLight.x,
        filamentLight.y, filamentLight.z, filamentLight.w, filamentTime);
      light += dawnEffect(screen / shadowRadius, 2.0 / (resolution.y * shadowRadius), style, 0);
    }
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
`,n=`uniform vec4 dawnShape; // axis XY, half-arc radians, horizontal spread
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
`,r=`struct DawnStyle {
  vec2 axis;
  vec2 extent;
  float fire;
  float opening;
  float density;
  float warmth;
  float time;
};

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
  // Expand the PSF by the pixel footprint and attenuate subpixel ridges.
  float footprint = max(width, pixel * .58);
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
  if ((layer == 0 || layer == 2) && d < .42 && abs(arc) < 1.25) {
    float count = style.density * (3.0 + 17.0 * style.opening);
    float broadWarp = dawnNoise(15.0 * theta + tau) - .5;
    float fineWarp = dawnNoise(39.0 * theta - tau * .57 + 6.0) - .5;
    float outerFeather = (1.0 - smoothstep(.31,.42,d)) * (1.0 - smoothstep(1.10,1.25,abs(arc)));
    for (int i = 0; i < 20; i++) {
      float j = float(i);
      if (j >= count) break;
      float a = dawnHash(j + 3.2), b = dawnHash(j + 28.1), c = dawnHash(j + 55.6);
      float rank = (j + .65) / 20.0;
      float span = .29 + .96*b;
      float midpoint = (a-.5)*1.16 + (rank-.5)*.20 + .13*sin(tau*6.0 + a*6.2831853);
      float u = (arc - midpoint) / span;
      float local = feather(u,-1.0,1.0,.26 + .32*c);
      if (local <= 0.0) continue;
      float bend = max(0.0,1.0-u*u);
      float envelope = (.18+.82*style.opening);
      float altitude = .011 + (.108*rank + .33*rank*rank) * envelope * (.87+.26*a);
      float curve = sin((3.5 + 5.5*a)*theta + 17.0*b + tau*(.25+.4*c));
      // Each strand lifts from the rim and thins into the dark at a different rate.
      float life = fract(style.time * (.18 + .12*b) + c);
      float fade = smoothstep(0.0,.19,life) * (1.0 - smoothstep(.56,1.0,life));
      float lift = life*life * (.040 + .13*rank) * bend;
      float center = lift + altitude * (.29 + .71*bend) + .009*(c-.38)*u
        + (.005+.021*rank)*bend*(.45*broadWarp + .30*fineWarp + .48*curve);
      center = max(.004,center);
      float width = (.0010 + .0017*c) * (1.0 + .65*life);
      float pulses = .21 + .79*smoothstep(.12,.82,dawnNoise(8.5*theta + 67.0*a + tau*.42));
      float strength = smoothstep(j,j+.85,count) * (.32+.68*a) * exp2(-3.25*rank)
        * exp2(-5.0*d) * local * pulses * fade;
      float line = strandLine(d-center,width,pixel);
      emission += .82 * mix(cream, amber, .29+.67*rank) * line * strength * outerFeather;
    }
  }
  if ((layer == 0 || layer == 3) && d < .27) {
    // Stretch along the tangent. The two sides have different aperture timing.
    float sideBrightness = min(1.0, reach * 2.9);
    float wing = feather(abs(arc),.14,1.43,.24);
    float brush = 0.0;
    for (int i = 0; i < 6; i++) {
      float j = float(i);
      float seed = dawnHash(j + (theta < 0.0 ? 177.5 : 11.8));
      float taper = 1.0 - smoothstep(.51+seed*.37,.83+seed*.56,abs(arc));
      float altitude = (.006+.006*j+.052*seed*seed)
        * (.52+.48*style.opening) * (1.0 - .68*smoothstep(.22,1.42,abs(arc)));
      float bend = (.002+.006*seed)*(dawnNoise(17.0*theta+9.0*j+tau*.24)-.5);
      float line = strandLine(d-altitude-bend,.0013+.0006*seed,pixel);
      brush += line * taper * (.26+.74*seed) * exp2(-.32*j);
    }
    emission += amber * sideBrightness * wing * (.20 * brush * style.density + .011 * exp2(-37.0*d));
  }
  if (layer == 0 || layer == 4) {
    float wash = 1.0 - smoothstep(.18,1.30,abs(arc));
    float onset = smoothstep(0.0,.014,d);
    float cutoff = 1.0 - smoothstep(.26,.46,d);
    emission += copper * (.029 * style.opening * wash * onset * cutoff * exp2(-15.0*d));
  }
  return style.fire * smoothstep(.12,.26,facing) * emission;
}
`,i=2*Math.PI,a=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},o={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function s(e){return(e%360+360)%360}function c(e){return a(.035,.43,e)*(1-a(.58,.96,e))}function l(e,t,n){let r=s(e)/360,o=c(r),l=a(.04,.16,r)*(1-a(.8,.94,r)),u=.62+n.spread*.0092,d=.012+.71*c(r+.067)*u,f=.012+.82*c(r-.058)*u,p=6*Math.sin(i*(r-.25))+1.15*Math.sin(i*t/85);return{opening:o,left:d,right:f,fire:n.intensity/100*l*(.22+.78*o),axis:(n.direction+p)*Math.PI/180}}function u(e,t){let n={...o,intensity:100},r=l(156,0,n),i=l(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}var d=2*Math.PI,f=Math.PI/180,p=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),m=(e,t,n)=>e+(t-e)*n;function h(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function g(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*h(a[r])+.7152*h(a[r+1])+.0722*h(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return _(o)}function _(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:p((e-a)/(o*1.08)))}function v(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return m(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function y(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function b(e,t,n,r){let i=(n%360+360)%360*f,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=v(t,n-22),l=v(t,n+22),u=.56*v(t,n)+.22*(c+l),h=m(.48,u,o),g=p((l-c)*1.6,-1,1)*o,_=.67*Math.sin(d*r/117)+.33*Math.sin(d*r/173+.7),y=Math.sin(d*r/227+.8),b=Math.sin(d*r/617-.7),x=Math.sin(d*r/2183+.9),S=a*(8*Math.sin(i+.2)+70*g)+6*x*s,C=(e.dawnDirection+S)*f,w=p(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*g)+.12*y*s,-.85,.85),T=p(e.dawnTemperature*.5+.5+a*(.35*(h-.42)+.05*Math.cos(i))+.12*b*s),E=e.dawnIntensity/100*m(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*_*s);return{axis:[Math.cos(C),Math.sin(C)],arc:Math.min(2.25,e.dawnArc*f*.5*m(1,.48+1.24*h,a)),horizontal:e.dawnHorizontal/100*m(1,.6+.62*h+.59*Math.abs(g),a)*(1+.18*y*s),radial:e.dawnRadial/100*m(1,.5+.96*h,a)*(1+.16*_*s),core:e.dawnCore,energy:E,warmth:T,halo:e.dawnHalo/100*m(1,.54+.47*h+.85*Math.abs(g),a),softness:e.dawnSoftness/100,aspect:w,tint:[.64+.36*T,.8+.08*T,1-.31*T]}}var x={amplitude:50,asymmetry:0,attraction:70,auto:1,bloom:26,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,debug:0,direction:0,distance:30,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.2,inertia:65,influence:9,latitude:0,layer:0,lens:1,longitude:347.6,maxShift:3,mode:3,motion:0,period:2,radius:42,rate:1,repulsion:1.3,resistance:5,rim:17,scale:1,sensitivity:50,source:0,speed:1,starSize:26,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},S={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},C={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按涟漪`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],layer:[`图层`,[`合成`,`星场`,`尘带`,`位移场`,`晨曦光丝`],0],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`],1],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},w={auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},T=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function E(){let e={};for(let[t,n]of Object.entries(S))e[t]=n[4];for(let[t,n]of Object.entries(C))e[t]=n[2];for(let[t,n]of Object.entries(w))e[t]=Number(n[1]);return e}function D(){return{...E(),...x}}function O(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?E():D();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0);for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=S[e],a=i?i[2]:(C[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function k(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function A(e,t,n){let r=null,i=0,a=0,o=0,s=0,c=0,l=e=>(e%360+360)%360;function u(e,n){t.longitude=l(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function d(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,s=c=0}return e.addEventListener(`pointerdown`,s=>{!s.isPrimary||s.button!==0||t.mode!==1&&t.mode!==2||(t.mode===2?n(s.clientX/e.clientWidth,1-s.clientY/e.clientHeight):(d(),r=s.pointerId,e.setPointerCapture(r),i=s.clientX,a=s.clientY,o=s.timeStamp))}),e.addEventListener(`pointermove`,n=>{if(r!==n.pointerId||t.mode!==1)return;let l=t.sensitivity/50*180/e.clientWidth,d=(i-n.clientX)*l,f=(n.clientY-a)*l,p=Math.max(.008,(n.timeStamp-o)/1e3);s=Math.max(-360,Math.min(360,d/p)),c=t.free?Math.max(-360,Math.min(360,f/p)):0,u(d,f),i=n.clientX,a=n.clientY,o=n.timeStamp}),e.addEventListener(`pointerup`,e=>{if(r!==e.pointerId)return;r=null;let t=Math.exp(-Math.max(0,e.timeStamp-o)/75);s*=t,c*=t}),e.addEventListener(`pointercancel`,d),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&d()}),window.addEventListener(`blur`,d),{stop:d,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(s=c=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,l=k(t,e,n);u(s*o+l,c*o),s*=a,c*=a}}}function j(e){let t=document.querySelector(`#lens-controls`),n=t.querySelector(`.lens-settings`),r=D(),i=y(),a=!1,o=0,s=0,c=0,l=!1,u=r.mode,d=[],f=new Float32Array(16);function p(e=.5,t=.5,n=!0){d.length===4&&d.shift(),d.push({x:e,y:t,start:o,central:n})}let m=A(e,r,(e,t)=>p(e,t,!1)),h=new Map,g=new Map,_=document.createElement(`p`);_.setAttribute(`role`,`status`);let v=document.querySelector(`#stats`),b=``;function x(e,t=!1){let r=document.createElement(`details`);r.open=t;let i=document.createElement(`summary`);i.textContent=e,r.append(i);let a=document.createElement(`div`);return a.className=`group-fields`,r.append(a),n.append(r),a}function E(e){let t=h.get(e),n=r[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let i=g.get(e);i&&(i.textContent=Number(n.toFixed(2))+S[e][5])}function k(e,t){for(let n of t){let t=S[n],i=C[n],a=document.createElement(`label`),s=document.createElement(`span`),l=i?document.createElement(`select`):document.createElement(`input`);if(l.id=n,a.htmlFor=n,a.append(s),t&&l instanceof HTMLInputElement){s.textContent=t[0],l.type=`range`,l.min=String(t[1]),l.max=String(t[2]),l.step=String(t[3]);let e=document.createElement(`span`);e.className=`reading`,g.set(n,e),a.append(e)}else i&&l instanceof HTMLSelectElement?(s.textContent=i[0],i[1].forEach((e,t)=>l.add(new Option(e,String(t))))):l instanceof HTMLInputElement&&(s.textContent=w[n][0],l.type=`checkbox`);a.append(l),e.append(a),h.set(n,l),E(n),l.addEventListener(`input`,()=>{r[n]=l instanceof HTMLInputElement&&l.type===`checkbox`?Number(l.checked):Number(l.value),[`mode`,`longitude`,`latitude`,`free`].includes(n)&&m.stop(),n===`latitude`&&r.latitude&&(r.free=1,E(`free`)),n===`free`&&!r.free&&(r.latitude=0,E(`latitude`)),n===`continuous`&&(c=o),E(n)})}}function j(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function M(e){m.stop(),Object.assign(r,e),h.forEach((e,t)=>E(t)),d.length=0,c=o,G(),ie()}let N=x(`观察者`,!0);k(N,[`source`,`mode`,`longitude`,`inertia`]);let P=document.createElement(`details`),ee=document.createElement(`summary`);ee.textContent=`镜头与自动环绕`;let F=document.createElement(`div`);F.className=`group-fields`,P.append(ee,F),N.append(P),k(F,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),j(F,`复位镜头`,()=>{m.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])r[e]=D()[e],E(e)});let I=x(`空间涟漪`,!0);j(I,`释放涟漪 · Pulse`,()=>p()).id=`pulse`,j(I,`清除波纹`,()=>{d.length=0,r.continuous=0,E(`continuous`)}),k(I,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let L=document.createElement(`input`);L.type=`range`,L.min=`0`,L.max=`100`,L.value=`0`,L.id=`scrub`;let R=document.createElement(`label`);R.textContent=`单波时间轴（拖动暂停）`,R.append(L),I.append(R),L.oninput=()=>{r.frozen=1,r.continuous=0,E(`frozen`),E(`continuous`),d.length=0,p(),d[0].start=o-Number(L.value)/100*r.duration},k(x(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let z=x(`鼠标引力 · 恒星读数`);j(z,`启用逐星引力`,()=>{r.source=0,r.mode=3,m.stop(),E(`source`),E(`mode`)}),k(z,[`attraction`,`influence`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let B=document.createElement(`output`);B.className=`star-info`,z.append(B);let V=document.createElement(`a`);V.href=`./credits.txt`,V.target=`_blank`,V.rel=`noopener`,V.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,z.append(V);let te=x(`天文事件`);te.textContent=`掠光、尘埃流、小行星、超新星、恒星诞生与潮汐瓦解均待实现。`;let H=x(`画面与性能`);k(H,[`layer`,`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let U=document.createElement(`output`);U.className=`star-info`;let W=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function G(){U.textContent=W[r.diagnostic],U.hidden=r.diagnostic===0}h.get(`diagnostic`).addEventListener(`input`,G),G(),H.append(U),j(H,`冻结画质基线`,()=>{M({...r,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),j(H,`前进一帧`,()=>{r.frozen=1,E(`frozen`),s+=1/Number(C.fps[1][r.fps])}),k(x(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),k(x(`银河尘带`),[`galaxy`,`galaxyExposure`,`galaxyContrast`]);let K=x(`Dawn Rim / 晨曦光影`),q=document.createElement(`output`);q.className=`star-info`,q.setAttribute(`role`,`status`);let ne=j(K,`冻结晨曦`,()=>{i.toggle(r),J()});ne.id=`freeze-dawn`;let re=j(K,`A/B 对比`,()=>{a=!a,J()});re.id=`compare-dawn`;function J(){ne.setAttribute(`aria-pressed`,String(i.frozen)),ne.textContent=i.frozen?`恢复晨曦动态`:`冻结晨曦`,re.setAttribute(`aria-pressed`,String(a)),q.textContent=a?`A · 原始边缘`:`B · 晨曦光影`}function ie(){i.reset(),a=!1,J()}function ae(e){for(let t of T)r[t]=e[t],E(t);ie()}j(K,`重置晨曦`,()=>ae(D())).id=`reset-dawn`;let oe=`aeon:dawn:v1`;j(K,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(T.map(e=>[e,r[e]]));localStorage.setItem(oe,JSON.stringify({version:4,settings:e})),q.textContent=`晨曦预设已保存`}catch{q.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,j(K,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(oe);e&&ae(O(e)),q.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{q.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,J(),K.append(q),k(K,[...T]);let se=()=>JSON.stringify({version:4,settings:r},null,2);function ce(e){let t=URL.createObjectURL(new Blob([se()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}j(K,`导出晨曦 JSON`,()=>ce(`aeon-dawn-preset.json`));let Y=x(`书签与预设`),X=`aeon:observatory:preset:v1:`,Z=document.createElement(`input`);Z.type=`text`,Z.maxLength=64,Z.placeholder=`预设名称`,Z.setAttribute(`aria-label`,`预设名称`),Y.append(Z);let Q=document.createElement(`select`);Q.setAttribute(`aria-label`,`已保存的预设`),Y.append(Q);function le(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(X)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));Q.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)Q.add(new Option(e,e));Q.value=t.includes(e)?e:``}j(Y,`将当前设置保存为预设`,()=>{let e=Z.value.trim();if(!e)_.textContent=`请输入预设名称`,Z.focus();else try{let t=X+e;if(localStorage.getItem(t)!==null){_.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,se()),le(e),Z.value=``,_.textContent=`已保存预设 `+e}catch{_.textContent=`本机存储不可用，可导出 JSON。`}}),j(Y,`载入所选预设`,()=>{let e=Q.value;if(!e)_.textContent=`请先选择预设`;else try{let t=localStorage.getItem(X+e);if(t===null){le(),_.textContent=`找不到所选预设`;return}M(O(t)),_.textContent=`已载入预设 `+e}catch{_.textContent=`无法读取预设`}});try{le()}catch{_.textContent=`本机存储不可用，可导出 JSON。`}j(Y,`恢复默认预设`,()=>M(D()));let ue=e=>`aeon:observatory:v1:`+e,de=`A`;j(Y,`切换 A/B`,()=>{try{let e=localStorage.getItem(ue(`A`)),t=localStorage.getItem(ue(`B`));if(!e||!t){_.textContent=`请先保存 A 和 B`;return}let n=de===`A`?`B`:`A`;M(O(n===`A`?e:t)),de=n,_.textContent=`当前对照 `+n}catch{_.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=ue(e);j(Y,`保存 `+t,()=>{try{localStorage.setItem(n,se()),_.textContent=`已保存 `+t}catch{_.textContent=`本机存储不可用，可导出 JSON。`}}),j(Y,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(M(O(r)),(e===`A`||e===`B`)&&(de=e)),_.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{_.textContent=`无法读取记录`}})}j(Y,`导出 JSON`,()=>ce(`aeon-preset.json`));let $=document.createElement(`input`);$.type=`file`,$.accept=`.json`,$.hidden=!0,$.onchange=async()=>{try{$.files?.[0]&&(M(O(await $.files[0].text())),_.textContent=`已载入 JSON`)}catch{_.textContent=`文件不符合 AEON 预设格式`}finally{$.value=``}},Y.append($),j(Y,`导入 JSON`,()=>$.click());function fe(e){l=e,m.stop(),l?(u=r.mode,r.mode=0):(r.mode=u,E(`mode`)),t.hidden=l,v.hidden=l||!r.debug}j(Y,`静默（Esc 或点按画面返回）`,()=>fe(!0)),e.addEventListener(`click`,()=>{l&&fe(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(l?fe(!1):t.open=!1)}),Y.append(_),t.hidden=!1;let pe=0,me=0;return{s:r,packed:f,starInfo:B,dawn:i,get dawnVisible(){return r.dawnEnabled&&!a},setRenderInfo(e){b=e},get time(){return o},advance(t,n){let a=s,u=r.frozen?a:t*r.rate;s=0,o+=u,m.advance(u,r.frozen?a:n),i.advance(u,r),g.get(`longitude`).textContent!==Number(r.longitude.toFixed(2))+S.longitude[5]&&E(`longitude`),g.get(`latitude`).textContent!==Number(r.latitude.toFixed(2))+S.latitude[5]&&E(`latitude`),r.continuous&&!r.frozen&&o>=c&&(p(),c=o+Math.max(.35,r.duration*.75));for(let e=d.length-1;e>=0;e--)o-d[e].start>=r.duration&&d.splice(e,1);return d.forEach((e,t)=>f.set([e.x,e.y,(o-e.start)/r.duration,Number(e.central)],4*t)),document.activeElement!==L&&(L.value=String(Math.round((d.length?f[(d.length-1)*4+2]:0)*100))),v.hidden=!r.debug||l,pe++,me+=n,me>=.5&&(v.textContent=(pe/me).toFixed(1)+` FPS · `+(1e3*me/pe).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+d.length+` 波 · `+b,pe=0,me=0),d.length}}}var M=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,N=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,P=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,ee=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function F(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var I=F(18),L=1e-7;Math.log((Math.PI/2-I)/L);function R(e,t=18){if(e<=F(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function z(e=18){let t=F(e),n=Math.log((Math.PI/2-t)/L);return Float32Array.from({length:2048},(r,i)=>R(t+L*Math.exp(n*i/2047),e))}function B(e,t,n=8192){let r=F(t),i=Math.log((Math.PI/2-r)/L)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=L*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var V=Math.PI/180;function te(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*V/2));if(r.lens&&s<=F(r.distance))return null;let c=r.lens?R(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*V,m=r.longitude*V,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var H=class{count;base;direction;velocity;photometry;flux;ids;view;moving;nearest=-1;affected=0;constructor(e){let t=this.view=new DataView(e);if(t.byteLength<12||t.getUint32(0)!==0x47414531||t.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let n=this.count=t.getUint32(4,!0);if(12+n*36!==e.byteLength)throw Error(`星表记录不完整`);this.base=new Float32Array(n*3),this.velocity=new Float32Array(n*3),this.photometry=new Float32Array(n*2),this.ids=new BigUint64Array(n),this.moving=new Uint8Array(n),this.flux=new Float32Array(n);for(let e=0;e<n;e++){let n=12+e*36,r=-t.getFloat32(n+8,!0)*V,i=t.getFloat32(n+12,!0)*V;this.ids[e]=t.getBigUint64(n,!0),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([t.getFloat32(n+28,!0),t.getFloat32(n+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}describe(e){if(e<0)return``;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}advance(e,t,n){if(!t&&!this.affected)return this.nearest=-1,!1;let r=2*Math.sin(n.influence*V/2),i=Math.min(.95*r,n.repulsion*V),a=n.maxShift*V,o=n.elasticity,s=n.resistance,c=Math.max(1,Math.ceil(e*120)),l=e/c,u=this.direction,d=this.velocity,f=this.base,p=!1,m=-1,h=r*r,g=0;for(let _=0;_<this.count;_++){let v=3*_,y=t?t[0]-u[v]:0,b=t?t[1]-u[v+1]:0,x=t?t[2]-u[v+2]:0,S=y*y+b*b+x*x,C=!!t&&S<r*r;if(C&&S<h&&(h=S,m=_),!C&&!this.moving[_])continue;if(e===0){g+=this.moving[_];continue}let w=Math.sqrt(S),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*_])*.55,E=C?n.attraction*.08*T*(1-w/r)**2*(w-i)/Math.max(w,.001):0,D=y*f[v]+b*f[v+1]+x*f[v+2],O=u[v]-f[v],k=u[v+1]-f[v+1],A=u[v+2]-f[v+2];for(let e=0;e<c;e++)d[v]+=l*((y-D*f[v])*E-o*O-s*d[v]),d[v+1]+=l*((b-D*f[v+1])*E-o*k-s*d[v+1]),d[v+2]+=l*((x-D*f[v+2])*E-o*A-s*d[v+2]),O+=l*d[v],k+=l*d[v+1],A+=l*d[v+2];let j=Math.hypot(O,k,A),M=Math.min(1,a/Math.max(j,1e-10)),N=f[v]+M*O,P=f[v+1]+M*k,ee=f[v+2]+M*A,F=Math.hypot(N,P,ee);if(!C&&j<1e-5&&Math.hypot(d[v],d[v+1],d[v+2])<1e-4){for(let e=v;e<v+3;e++)u[e]=f[e],d[e]=0;this.moving[_]=0}else u[v]=N/F,u[v+1]=P/F,u[v+2]=ee/F,this.moving[_]=1,g++;p=!0}return this.affected=g,this.nearest=m,p}},U=Math.PI/180,W=5,G=[1,-1,1,-1];function K(e,t,n,r,i,a){let o=n.longitude*U,s=n.latitude*U,c=Math.sin(o),l=Math.cos(o),u=Math.sin(s),d=Math.cos(s),f=Math.tan(n.fov*U/2),p=(r+60)/i,m=1+60/i,h=f*Math.hypot(p,m),g=a.data.length/2-1,_=g/(a.maximum-a.minimum),v=0;function y(t,n,r,i,a){Math.abs(t)>p||Math.abs(n)>m||a<5e-4||(e[v++]=t,e[v++]=n,e[v++]=r,e[v++]=i,e[v++]=Math.min(a,32))}let{direction:b,photometry:x,flux:S}=t;for(let e=0,t=0;e<b.length;e+=3,t+=2){let r=x[t],i=x[t+1],o=S[t/2];if(r>n.starLimit)continue;let s=l*b[e]-c*b[e+2],p=l*b[e+2]+c*b[e],m=d*b[e+1]-u*p,v=d*p+u*b[e+1];if(!n.lens){v>0&&y(s/(v*f),m/(v*f),r,i,o);continue}let C=Math.sqrt(s*s+m*m),w=Math.atan2(C,v),T=Math.max(C,1e-8);for(let e=0;e<G.length;e++){let t=G[e],n=((e<2?Math.PI:3*Math.PI)-t*w-a.minimum)*_;if(n<0||n>g)continue;let c=Math.min(Math.floor(n),g-1),l=n-c,u=2*c,d=a.data[u]+(a.data[u+2]-a.data[u])*l;if(d>h)continue;let p=a.data[u+1]+(a.data[u+3]-a.data[u+1])*l,v=t*d/(T*f);y(s*v,m*v,r,i,o*Math.min(24,p/T))}}return v/W}var q=W*Float32Array.BYTES_PER_ELEMENT,ne=G.length;function re(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var J=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function ie(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var ae=`#version 300 es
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
`,oe=`#version 300 es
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
`;function se(e,n){let r=re(e,ae.replace(`/* SPACE_EFFECTS */`,t),oe),i=ie(e,r,[...J,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`]),a,o=e.createVertexArray();e.bindVertexArray(o);let s=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,s);let c=new Float32Array(n.count*ne*(q/4));e.bufferData(e.ARRAY_BUFFER,c.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,q,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,q,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let l=e.createFramebuffer(),u=e.createTexture(),d=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],f=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let p=0,m=0;return{get bytes(){return p*m*d[f].bytes},get format(){return d[f].label},setOpticalTable(e,t){a=B(e,t)},draw(t,h,g,_){if(e.bindFramebuffer(e.FRAMEBUFFER,l),t!==p||h!==m){for(p=t,m=h,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u);f<d.length;f++){let n=d[f];if(e.texImage2D(e.TEXTURE_2D,0,n.internal,t,h,0,n.channels,n.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,u,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(f===d.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,t,h),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(r),_(i),e.uniform1f(i.renderScale,g.scale),e.uniform1f(i.haloThreshold,g.bloomThreshold),e.uniform3f(i.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(i.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(o);let v=K(c,n,g,t,h,a);e.bindBuffer(e.ARRAY_BUFFER,s),v>0&&e.bufferSubData(e.ARRAY_BUFFER,0,c,0,q/4*v),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,v),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var ce=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;async function Y(i){let a=i.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!a)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let o=a,s=new Image;s.src=M;let c=new Image;c.src=N;let l=new Image;l.src=P;let[d]=await Promise.all([fetch(ee).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),s.decode(),c.decode(),l.decode()]),f=new H(d),p=se(o,f),m=[g(l),g(c)],h=re(o,ce,e.replace(`/* SPACE_EFFECTS */`,t).replace(`/* DAWN_RIM */`,n).replace(`/* DAWN_FILAMENTS */`,r));o.useProgram(h);let _=o.createTexture();o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,_),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.NEAREST),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MAG_FILTER,o.NEAREST),o.uniform1i(o.getUniformLocation(h,`angles`),0),o.uniform1i(o.getUniformLocation(h,`starField`),3);let v=o.getExtension(`EXT_texture_filter_anisotropic`),y=v?Math.min(8,o.getParameter(v.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,x=o.getParameter(o.MAX_TEXTURE_SIZE),S=o.getParameter(o.MAX_VIEWPORT_DIMS);o.pixelStorei(o.UNPACK_COLORSPACE_CONVERSION_WEBGL,o.NONE);for(let[e,t,n]of[[1,s,`sky`],[2,c,`galaxyMap`],[4,l,`observedMap`]])o.activeTexture(o.TEXTURE0+e),o.bindTexture(o.TEXTURE_2D,o.createTexture()),o.texImage2D(o.TEXTURE_2D,0,o.SRGB8_ALPHA8,o.RGBA,o.UNSIGNED_BYTE,t),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_T,o.CLAMP_TO_EDGE),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.LINEAR_MIPMAP_LINEAR),o.generateMipmap(o.TEXTURE_2D),v&&o.texParameterf(o.TEXTURE_2D,v.TEXTURE_MAX_ANISOTROPY_EXT,y),o.uniform1i(o.getUniformLocation(h,n),e);let w=ie(o,h,[...J,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layer`,`diagnostic`,`useCatalog`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`]);o.uniform1f(w.textureAnisotropy,y);let T=j(i),E=T.s,D=0,O=0,k=0,A=null;i.addEventListener(`pointermove`,e=>{A=[e.clientX/i.clientWidth,e.clientY/i.clientHeight]}),i.addEventListener(`pointerleave`,()=>{A=null}),window.addEventListener(`blur`,()=>{A=null});let I=-1/0,R=0,B=0,V=0,U=``,W=0;function G(e){if(o.isContextLost())return;requestAnimationFrame(G);let t=1e3/Number(C.fps[1][E.fps]);if(e+.1<V)return;let n=B?(e-B)/1e3:0;B=e,V=V>0&&e-V<t?V+t:e+t;let r=T.advance(Math.min(n,.1),n),a=E.source===0&&E.mode===3&&A?te(A[0],A[1],innerWidth/innerHeight,E):null;if(f.advance(T.time-R,a,E)&&W++,R=T.time,e-I>200){let t=E.source===0?f.count.toLocaleString()+` 个 Gaia DR3 源 · `+f.affected+` 个活动源`:`旧版合成贴图仅用于对照`;T.starInfo.textContent=f.describe(f.nearest)||t,I=e}let s=Math.min(E.scale*devicePixelRatio,x/innerWidth,x/innerHeight,S[0]/innerWidth,S[1]/innerHeight),c=Math.max(1,Math.round(innerWidth*s)),l=Math.max(1,Math.round(innerHeight*s));if((i.width!==c||i.height!==l)&&(i.width=c,i.height=l),D!==E.distance){let e=z(E.distance);O=F(E.distance),k=Math.log((Math.PI/2-O)/L),o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,_),o.texImage2D(o.TEXTURE_2D,0,o.R32F,e.length,1,0,o.RED,o.FLOAT,e),p.setOpticalTable(e,E.distance),D=E.distance}let d=E.longitude*Math.PI/180,g=E.latitude*Math.PI/180,v=T.time*E.driftSpeed*.16,y=E.drift*E.driftStrength*14e-5;function j(e){o.uniform2f(e.resolution,c,l),o.uniform3f(e.lookup,O,L,k),o.uniform4f(e.orbit,Math.sin(d),Math.cos(d),Math.sin(g),Math.cos(g)),o.uniform1f(e.focal,Math.tan(E.fov*Math.PI/360)),o.uniform1i(e.lensOn,E.lens),o.uniform1f(e.tension,E.tension/100),o.uniform1f(e.driftTime,v),o.uniform4f(e.drift,y,E.width*.02,E.turbulence/100,E.coherence/100),o.uniform4fv(e[`waves[0]`],T.packed),o.uniform1i(e.waveCount,r),o.uniform1i(e.waveMode,E.motion),o.uniform4f(e.waveShape,E.radius*.02,E.amplitude*4e-4,E.speed,2*E.wavelength/innerHeight),o.uniform3f(e.waveTrain,E.count,E.damping*.02,E.asymmetry/100)}if(E.source===0&&E.layer<2&&E.diagnostic===0&&E.stars>0){let e=[c,l,E.scale,d,g,E.fov,E.distance,E.lens,W,E.starCore,E.starLimit,E.haloRadius,E.haloStrength,E.starSize,E.bloom,E.bloomThreshold,E.tension,y,E.width,E.turbulence,E.coherence,y?v:0,r,...r?[...T.packed,E.motion,E.radius,E.amplitude,E.speed,E.wavelength,E.count,E.damping,E.asymmetry,innerHeight]:[]].join(`/`);e!==U&&(p.draw(c,l,E,j),U=e)}if(E.debug&&T.setRenderInfo((p.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+p.format),o.viewport(0,0,c,l),o.useProgram(h),j(w),o.uniform1i(w.useCatalog,Number(E.source===0)),o.uniform4f(w.gravityTarget,a?.[0]??0,a?.[1]??0,a?.[2]??0,a?E.influence*Math.PI/180:0),o.uniform1f(w.dustPull,E.dustResponse*E.attraction*3e-5),o.uniform1f(w.cssHeight,innerHeight),o.uniform2f(w.rim,E.rim/100,E.thickness),o.uniform4f(w.grade,2**E.exposure,E.contrast,E.warmth*.0018,E.galaxy),o.uniform2f(w.galaxyStyle,2**E.galaxyExposure,E.galaxyContrast),o.uniform3f(w.starStyle,E.stars,E.starSize/100,E.bloom/100),o.uniform1i(w.layer,E.layer),o.uniform1i(w.diagnostic,E.diagnostic),o.uniform4f(w.filamentLight,0,0,0,0),o.uniform4f(w.dawnLight,0,0,0,0),T.dawnVisible&&E.lens&&(E.layer===0||E.layer===4)&&!E.diagnostic&&E.dawnIntensity>0){let e=T.dawn.sample(E),t=b(E,m[e.source],e.longitude,e.seconds);if(E.dawnRender===1){let n=u(e.longitude,E.dawnMode===0?0:E.dawnObserver/100),r=t.arc/.58*(.66+.5*t.horizontal),i=Math.max(.012,n.left*r*(1-.5*t.aspect)),a=Math.max(.012,n.right*r*(1+.5*t.aspect));o.uniform4f(w.filamentShape,...t.axis,i,a),o.uniform4f(w.filamentLight,t.energy*n.fire,n.opening,E.dawnFilamentDensity/100,t.warmth),o.uniform1f(w.filamentTime,e.seconds*E.dawnAmplitude/100)}else o.uniform4f(w.dawnShape,...t.axis,t.arc,t.horizontal),o.uniform4f(w.dawnLight,t.energy,t.halo,t.softness,t.aspect),o.uniform4f(w.dawnEdge,t.core,t.radial,t.tint[0],t.tint[1]),o.uniform1f(w.dawnBlue,t.tint[2])}o.drawArrays(o.TRIANGLES,0,3)}requestAnimationFrame(G)}var X=document.querySelector(`#universe`),Z=document.querySelector(`#startup-status`);async function Q(){try{await Y(X),Z.hidden=!0}catch(e){console.error(e),Z.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,Z.hidden=!1}}X.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),Z.hidden=!1,Z.textContent=`正在等待图形设备恢复…`}),X.addEventListener(`webglcontextrestored`,()=>location.reload()),Q();