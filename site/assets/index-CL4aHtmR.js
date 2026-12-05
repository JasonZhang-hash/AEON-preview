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
  vec2 dustStretch = vec2(1.0, 1.0 / galaxyStyle.z);
  vec2 dustUV = galaxyStyle.z < 1.0 ? vec2(gasUV.x, .5 + (gasUV.y-.5) * dustStretch.y) : gasUV;
  float edge = max(fwidth(gap),1e-7);
  float mask = lensOn ? smoothstep(-0.5*edge,0.5*edge,gap) : 1.0;

  vec3 display;
  if (diagnostic != 0) {
    display = opticalDebug(screen,dx*dustStretch,dy*dustStretch);
  } else {
    vec3 light = vec3(0);
    if ((layers & 2) != 0) {
      vec3 gas = useCatalog ? textureGrad(observedMap,dustUV,dx*dustStretch,dy*dustStretch).rgb
                            : textureGrad(galaxyMap,dustUV,dx*dustStretch,dy*dustStretch).rgb;
      // Calibrate the diffuse radiance to the existing appearance while retaining dark structure.
      if (useCatalog) gas *= .59 + .88 * sqrt(gas);
      float framing = 1.0;
      if (galaxyStyle.z < 1.0) {
        // The projected Galactic plane follows camera pitch. Keep stellar
        // light and the ray lookup outside this presentation adjustment.
        float heightAbovePlane = abs(orbit.w * sampleScreen.y + orbit.z / focal);
        float distanceInBands = heightAbovePlane / (.078 + .18 * galaxyStyle.z);
        float downlight = .004 + .996 * exp2(-1.2 * distanceInBands * distanceInBands);
        float amount = smoothstep(0.0,.38,1.0-galaxyStyle.z);
        float projectionEdge = 1.0 - smoothstep(.45,.5,abs(dustUV.y - .5));
        framing = mix(1.0,projectionEdge * downlight,amount);
      }
      light += pow(max(gas,vec3(0)),vec3(galaxyStyle.y)) * galaxyStyle.x * grade.w * framing;
    }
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
    light *= grade.x * vec3(1.0+grade.z,1.0,1.0-grade.z);
    light = pow(max(light,vec3(0)),vec3(grade.y));
    display = displayRGB(1.0 - exp(-light));
    if ((layers & 8) != 0) {
      vec3 vectors = clamp(vec3(abs(shift.x),abs(shift.y),length(shift)) * 50.0, 0.0, 1.0);
      float opacity = (layers & 7) == 0 ? 1.0 : .35;
      display += (1.0 - display) * vectors * opacity;
    }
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
`,i=2*Math.PI,a=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},o={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function s(e){return(e%360+360)%360}function c(e){return a(.035,.43,e)*(1-a(.58,.96,e))}function l(e,t,n){let r=s(e)/360,o=c(r),l=a(.04,.16,r)*(1-a(.8,.94,r)),u=.62+n.spread*.0092,d=.012+.71*c(r+.067)*u,f=.012+.82*c(r-.058)*u,p=6*Math.sin(i*(r-.25))+1.15*Math.sin(i*t/85);return{opening:o,left:d,right:f,fire:n.intensity/100*l*(.22+.78*o),axis:(n.direction+p)*Math.PI/180}}function u(e,t){let n={...o,intensity:100},r=l(156,0,n),i=l(e+168,0,n);return{opening:r.opening+(i.opening-r.opening)*t,left:r.left+(i.left-r.left)*t,right:r.right+(i.right-r.right)*t,fire:r.fire+(i.fire-r.fire)*t}}function d(e,t,n){let r=Math.imul(e+1,0x5f356495)^Math.imul(t+31,0xe336beb9)^Math.imul(n+7,0x85ebca77);return r=Math.imul(r^r>>>16,0x85ebca77),((r^r>>>13)>>>0)/4294967296}function f(e,t,n){let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)}function p(e,t,n,r){let i=t/100*(4+16*n),a=t/100*8*(.35+.65*n);for(let t=0;t<28;t++){let o=t>=20,s=o?t-20:t,c=s/(o?8:20),l=r/((o?4.1:2.65)+(o?4.7:5.45)*d(t,0,0))+d(t,0,1),u=Math.floor(l),p=l-u,m=d(t,u,2),h=d(t,u,3),g=d(t,u,4),_=f(.02,.67,p),v=f(0,.21,p)*(1-f(.53,1,p)),y=f(s,s+.82,o?a:i),b=(o?s%2==0:m>.48)?1:-1,x=(o?.19+.54*m:-.26+.69*m)+(.05+.19*h)*p,S=x+(o?.34+.76*_:.1+(.4+.69*h)*_),C=o?(.016+.068*g)*(.5+.5*n)*(.62+.49*p):(.013+(.044+.12*g)*c+.065*g*g+.048*p)*(.32+.68*n)*(.42+.58*_),w=o?.0016+.002*g:.0022+.0035*g,T=y*v*(o?.38:1.5)*(.53+.87*h)*(1-.4*c),E=8*t;e[E]=b*x,e[E+1]=b*S,e[E+2]=C,e[E+3]=w,e[E+4]=T,e[E+5]=m,e[E+6]=h,e[E+7]=g}}var m=2*Math.PI,h=Math.PI/180,g=(e,t=0,n=1)=>Math.min(n,Math.max(t,e)),_=(e,t,n)=>e+(t-e)*n;function v(e){let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4}function y(e){let t=document.createElement(`canvas`),n=t.width=256,r=t.height=64,i=t.getContext(`2d`);if(!i)return new Float32Array(n).fill(.5);i.drawImage(e,0,0,n,r);let{data:a}=i.getImageData(0,0,n,r),o=new Float32Array(n);for(let e=0;e<r;e++){let t=((e+.5)/r-.5)*180,i=Math.exp(-.5*(t/9)**2);for(let t=0;t<n;t++){let r=4*(e*n+t),s=.2126*v(a[r])+.7152*v(a[r+1])+.0722*v(a[r+2]);o[t]+=Math.log1p(14*s)*i}}return b(o)}function b(e){let t=e.length,n=Math.floor(t*16/360),r=Float32Array.from(e,(r,i)=>{let a=0,o=0;for(let r=-n;r<=n;r++){let s=.5+.5*Math.cos(Math.PI*r/(n+1));a+=e[(i+r+t)%t]*s,o+=s}return a/o}),i=r.slice().sort(),a=i[0],o=i[Math.floor(t*.96)]-a;return r.map(e=>o<1e-6?.5:g((e-a)/(o*1.08)))}function x(e,t){let n=t/360+.5,r=(n-Math.floor(n))*e.length-.5,i=Math.floor(r),a=r-i;return _(e[(i+e.length)%e.length],e[(i+1)%e.length],a)}function S(){let e=0,t=null;return{get frozen(){return t!==null},toggle(e){t=t?null:{longitude:e.longitude,source:e.source}},reset(){e=0,t=null},advance(n,r){!t&&r.dawnEnabled&&r.dawnMode===2&&r.dawnEvolution&&(e+=n*r.dawnSpeed)},sample(n){return{longitude:t?.longitude??n.longitude,source:t?.source??n.source,seconds:e}}}}function C(e,t,n,r){let i=(n%360+360)%360*h,a=e.dawnMode===0?0:e.dawnObserver/100,o=e.dawnMode===0?0:e.dawnBackground/100,s=e.dawnMode===2?e.dawnAmplitude/100:0,c=x(t,n-22),l=x(t,n+22),u=.56*x(t,n)+.22*(c+l),d=_(.48,u,o),f=g((l-c)*1.6,-1,1)*o,p=.67*Math.sin(m*r/117)+.33*Math.sin(m*r/173+.7),v=Math.sin(m*r/227+.8),y=Math.sin(m*r/617-.7),b=Math.sin(m*r/2183+.9),S=a*(8*Math.sin(i+.2)+70*f)+6*b*s,C=(e.dawnDirection+S)*h,w=g(e.dawnAsymmetry/100+a*(.15*Math.sin(i)+.55*f)+.12*v*s,-.85,.85),T=g(e.dawnTemperature*.5+.5+a*(.35*(d-.42)+.05*Math.cos(i))+.12*y*s),E=e.dawnIntensity/100*_(1,.075+1.36*u**1.3,o)*(1+.06*a*Math.cos(i+.3)+.16*p*s);return{axis:[Math.cos(C),Math.sin(C)],arc:Math.min(2.25,e.dawnArc*h*.5*_(1,.48+1.24*d,a)),horizontal:e.dawnHorizontal/100*_(1,.6+.62*d+.59*Math.abs(f),a)*(1+.18*v*s),radial:e.dawnRadial/100*_(1,.5+.96*d,a)*(1+.16*p*s),core:e.dawnCore,energy:E,warmth:T,halo:e.dawnHalo/100*_(1,.54+.47*d+.85*Math.abs(f),a),softness:e.dawnSoftness/100,aspect:w,tint:[.64+.36*T,.8+.08*T,1-.31*T]}}var w={amplitude:50,asymmetry:0,attraction:91,auto:1,bloom:26,bloomThreshold:1.25,brightnessResponse:65,coherence:16,continuous:1,contrast:1,count:1,damping:45,dawnAmplitude:26,dawnArc:92,dawnAsymmetry:8,dawnBackground:94,dawnCore:1,dawnDirection:270,dawnEnabled:1,dawnEvolution:1,dawnFilamentDensity:72,dawnHalo:68,dawnHorizontal:68,dawnIntensity:88,dawnMode:2,dawnObserver:92,dawnRadial:30,dawnRender:1,dawnSoftness:66,dawnSpeed:.7,dawnTemperature:.09,dayOffset:-4,debug:0,diagnostic:0,direction:0,distance:25,drift:1,driftSpeed:2.5,driftStrength:26,duration:2,dustResponse:20,elasticity:8,exposure:0,fov:62,fps:1,free:0,frozen:0,galaxy:1.3,galaxyBand:62,galaxyContrast:1.15,galaxyExposure:1.1,haloRadius:4,haloStrength:14,inertia:65,influence:12,latitude:0,layerStars:1,layerDust:1,layerDawn:1,layerDisplacement:0,lens:1,longitude:290.69,maxShift:3,mode:3,motion:0,orbitClock:1,period:2,radius:42,rate:1,repulsion:1.1,resistance:5,rim:8,scale:1,sensitivity:50,shockRadius:5,shockStrength:1,source:0,speed:1,starCore:.9,starLimit:5.4,starSize:79,stars:1,tension:35,thickness:4,turbulence:36,warmth:0,wavelength:52,width:3.5},T={longitude:[`观察经度`,0,360,.1,0,`°`],latitude:[`观察纬度`,-75,75,.1,0,`°`],sensitivity:[`拖动灵敏度`,5,100,1,50,`%`],inertia:[`松手惯性`,0,100,1,65,`%`],dayOffset:[`每日环绕周期偏差`,-30,30,1,-4,` min`],period:[`快速环绕周期`,1,180,1,60,` min`],distance:[`观察距离`,8,48,1,18,` Rs`],fov:[`垂直视场`,30,100,1,62,`°`],tension:[`Space Tension`,0,100,1,35,`%`],radius:[`传播半径`,10,150,1,42,`% 屏高`],amplitude:[`波幅`,0,100,1,50,`%`],speed:[`传播速度`,.1,5,.1,1,`×`],wavelength:[`波长`,5,200,1,52,` px`],count:[`波峰数量`,1,8,1,1,``],damping:[`衰减`,0,100,1,45,`%`],duration:[`持续时间`,1,30,.1,2,` s`],asymmetry:[`方向性`,0,100,1,0,`%`],driftSpeed:[`漂移速度`,.1,5,.1,1,`×`],driftStrength:[`漂移强度`,0,100,1,35,`%`],width:[`活跃带宽`,1,15,.5,8,`% 屏高`],turbulence:[`局部不规则度`,0,100,1,30,`%`],coherence:[`弧段同步度`,0,100,1,15,`%`],rim:[`暗缘提亮`,0,100,1,0,`%`],thickness:[`提亮宽度`,1,10,.5,2,` px`],exposure:[`曝光`,-2,2,.1,0,` EV`],contrast:[`对比度`,.5,1.6,.05,1,`×`],warmth:[`色温偏移`,-100,100,1,0,`%`],stars:[`星光亮度`,0,2,.05,1,`×`],starCore:[`恒星核心尺寸`,.5,2,.05,1,`×`],starLimit:[`恒星可见星等上限`,2,6.6,.1,6.6,` G`],haloStrength:[`亮星光晕强度`,0,100,1,15,`%`],haloRadius:[`亮星最大光晕半径`,2,10,.5,4,` px`],bloomThreshold:[`光晕亮度阈值`,.1,4,.05,1.25,`×`],starSize:[`外围最大星点扩展`,0,100,1,35,`%`],galaxy:[`银河亮度`,0,2,.05,1,`×`],galaxyBand:[`银河带宽`,35,100,1,100,`%`],galaxyExposure:[`银河曝光`,-2,2,.1,0,` EV`],galaxyContrast:[`银河对比度`,.5,1.6,.05,1,`×`],bloom:[`外围最大星光柔晕`,0,100,1,30,`%`],scale:[`渲染比例`,.5,1,.05,1,`×`],rate:[`时间倍率`,.1,4,.1,1,`×`],attraction:[`引力强度`,0,100,1,70,`%`],influence:[`天球作用半径`,1,25,.5,9,`°`],shockRadius:[`震荡半径`,1,25,.5,5,`°`],shockStrength:[`震荡系数`,0,2,.05,1,`×`],repulsion:[`中心排斥半径`,0,6,.1,1.3,`°`],elasticity:[`回弹系数`,2,30,1,8,` s⁻²`],resistance:[`速度阻尼`,1,20,.5,5,` s⁻¹`],maxShift:[`最大位移`,.1,8,.1,3,`°`],brightnessResponse:[`亮星响应`,0,100,1,65,`%`],dustResponse:[`弥散背景响应`,0,100,1,20,`%`],dawnFilamentDensity:[`光丝丰富度`,0,100,1,70,`%`],dawnIntensity:[`晨曦强度`,0,100,1,39,`%`],dawnDirection:[`基准方向（右为 0°）`,0,360,1,270,`°`],dawnArc:[`边缘弧宽`,12,145,1,66,`°`],dawnHorizontal:[`横向扩散`,0,160,1,68,`%`],dawnRadial:[`径向扩散`,2,55,1,20,`% 暗影半径`],dawnCore:[`核心厚度`,.4,3,.1,1,` px`],dawnHalo:[`外部光晕亮度`,0,100,1,68,`%`],dawnSoftness:[`衰减柔和度`,0,100,1,66,`%`],dawnAsymmetry:[`左右非对称`,-80,80,1,8,`%`],dawnTemperature:[`冷暖色温`,-1,1,.01,.09,``],dawnObserver:[`观察角度响应`,0,100,1,92,`%`],dawnBackground:[`银河亮度响应`,0,100,1,94,`%`],dawnSpeed:[`演化速度`,.1,4,.1,1,`×`],dawnAmplitude:[`演化幅度`,0,100,1,26,`%`]},E={mode:[`鼠标模式`,[`观测`,`拖动环绕`,`点按震荡`,`逐星引力`],1],source:[`星空来源`,[`观测星图 · Gaia / NASA`,`旧版合成贴图`],0],motion:[`涟漪模式`,[`向外扩散`,`向内聚拢`,`空间振荡`],0],orbitClock:[`自动环绕节奏`,[`接近一天 · 实时`,`快速预览`],0],direction:[`环绕方向`,[`正向`,`反向`],0],fps:[`帧率上限`,[`15`,`30`,`60`,`120`],1],diagnostic:[`光学诊断`,[`关闭`,`纹理 LOD`,`透镜放大率`,`局部拉伸方向`],0],dawnRender:[`晨曦样式`,[`原版边缘光`,`四层动态光丝`],1],dawnMode:[`晨曦驱动模式`,[`Manual · 手动`,`Observer Driven · 随观察者`,`Hybrid · 观察者与缓慢演化`],2]},D={layerStars:[`星场`,!0],layerDust:[`尘带`,!0],layerDawn:[`晨曦光丝`,!0],layerDisplacement:[`位移场`,!1],auto:[`自动环绕`,!1],free:[`自由观察（解锁纬度）`,!1],continuous:[`连续释放`,!1],drift:[`透镜内流动`,!0],lens:[`物理透镜`,!0],frozen:[`暂停时钟`,!1],debug:[`性能读数`,!1],dawnEnabled:[`启用晨曦`,!0],dawnEvolution:[`时间演化`,!0]},O=[`layerStars`,`layerDust`,`layerDawn`,`layerDisplacement`],k={stars:1,dust:2,dawn:4,displacement:8},A=[7,1,2,8,4];function j(e){return O.reduce((t,n,r)=>t|e[n]<<r,0)}var M=[`dawnEnabled`,`dawnRender`,`dawnFilamentDensity`,`dawnMode`,`dawnIntensity`,`dawnDirection`,`dawnArc`,`dawnHorizontal`,`dawnRadial`,`dawnCore`,`dawnHalo`,`dawnSoftness`,`dawnAsymmetry`,`dawnTemperature`,`dawnObserver`,`dawnBackground`,`dawnEvolution`,`dawnSpeed`,`dawnAmplitude`];function N(){let e={};for(let[t,n]of Object.entries(T))e[t]=n[4];for(let[t,n]of Object.entries(E))e[t]=n[2];for(let[t,n]of Object.entries(D))e[t]=Number(n[1]);return e}function P(){return{...N(),...w}}function F(e){let t=JSON.parse(e);if(![1,2,3,4].includes(t?.version)||!t.settings)throw Error(`无法读取此版本的预设`);let n=t.version<3?N():P();t.version<4&&(n.dawnEnabled=0),t.settings.orbitClock===void 0&&t.settings.period!==void 0&&(n.orbitClock=1),t.settings.dawnRender===void 0&&(n.dawnRender=0),t.settings.galaxyBand===void 0&&(n.galaxyBand=100);let r=t.settings.layer;if(r!==void 0){if(!Number.isInteger(r)||r<0||r>=A.length)throw Error(`预设图层数值越界`);let e=A[r];O.forEach((t,r)=>{n[t]=e>>r&1})}for(let e of Object.keys(n)){let r=t.settings[e];if(r===void 0)continue;if(!Number.isFinite(r))throw Error(`预设数值无效`);t.version===1&&e===`starSize`&&(r*=50);let i=T[e],a=i?i[2]:(E[e]?.[1].length??2)-1,o=i?i[1]:0;if(r<o||r>a||!i&&!Number.isInteger(r))throw Error(`预设数值越界`);n[e]=r}return n}function I(e,t,n){if(!e.auto)return 0;let r=e.orbitClock===0?1440+e.dayOffset:e.period,i=e.orbitClock===0?n:t;return(e.direction?-6:6)*i/r}function ee(e,t,n){let r=null,i=null,a=0,o=0,s=0,c=0,l=0,u=e=>(e%360+360)%360;function d(e,n){t.longitude=u(t.longitude+e),t.latitude=t.free?Math.max(-75,Math.min(75,t.latitude+n)):0}function f(){r!==null&&e.hasPointerCapture(r)&&e.releasePointerCapture(r),r=null,i=null,c=l=0}return e.addEventListener(`pointerdown`,n=>{n.isPrimary&&n.button===0&&(t.mode===1&&(f(),r=n.pointerId,e.setPointerCapture(r),a=n.clientX,o=n.clientY,s=n.timeStamp),i={id:n.pointerId,x:n.clientX,y:n.clientY})}),e.addEventListener(`pointermove`,n=>{if(i?.id===n.pointerId&&Math.hypot(n.clientX-i.x,n.clientY-i.y)>5&&(i=null),r!==n.pointerId||t.mode!==1)return;let u=t.sensitivity/50*180/e.clientWidth,f=(a-n.clientX)*u,p=(n.clientY-o)*u,m=Math.max(.008,(n.timeStamp-s)/1e3);c=Math.max(-360,Math.min(360,f/m)),l=t.free?Math.max(-360,Math.min(360,p/m)):0,d(f,p),a=n.clientX,o=n.clientY,s=n.timeStamp}),e.addEventListener(`pointerup`,t=>{if(i?.id===t.pointerId&&t.button===0){let r=e.getBoundingClientRect(),a=(i.x-r.left)/r.width,o=(i.y-r.top)/r.height;Math.hypot(t.clientX-i.x,t.clientY-i.y)<=5&&a>=0&&a<=1&&o>=0&&o<=1&&n(a,1-o),i=null}if(r!==t.pointerId)return;r=null;let a=Math.exp(-Math.max(0,t.timeStamp-s)/75);c*=a,l*=a}),e.addEventListener(`pointercancel`,f),e.addEventListener(`lostpointercapture`,e=>{r===e.pointerId&&f(),i?.id===e.pointerId&&(i=null)}),e.addEventListener(`pointerleave`,e=>{i?.id===e.pointerId&&(i=null)}),window.addEventListener(`blur`,f),{stop:f,advance(e,n){if(r!==null)return;(t.mode!==1||t.inertia===0)&&(c=l=0);let i=1.1+14*(1-t.inertia/100)**2,a=Math.exp(-i*e),o=(1-a)/i,s=I(t,e,n);d(c*o+s,l*o),c*=a,l*=a}}}function te(e,t){let n=document.querySelector(`#lens-controls`),r=n.querySelector(`.lens-settings`),i=P(),a=S(),o=!1,s=0,c=0,l=0,u=!1,d=i.mode,f=[],p=new Float32Array(16);function m(e=.5,t=.5,n=!0){f.length===4&&f.shift(),f.push({x:e,y:t,start:s,central:n})}let h=ee(e,i,(e,n)=>{u||i.frozen||i.source!==0||i.mode!==2&&i.mode!==3||t.release(e,1-n)}),g=new Map,_=new Map,v=document.createElement(`p`);v.setAttribute(`role`,`status`);let y=document.querySelector(`#stats`),b=``;function x(e,t=!1){let n=document.createElement(`details`);n.open=t;let i=document.createElement(`summary`);i.textContent=e,n.append(i);let a=document.createElement(`div`);return a.className=`group-fields`,n.append(a),r.append(n),a}function C(e){let t=g.get(e),n=i[e];t instanceof HTMLInputElement&&t.type===`checkbox`?t.checked=!!n:t.value=String(n);let r=_.get(e);r&&document.activeElement!==r&&(r.value=w(e))}function w(e){return e===`fps`?E.fps[1][i.fps]:String(Number(i[e].toFixed(4)))}function k(e,t){i[e]=t,[`mode`,`longitude`,`latitude`,`free`].includes(e)&&h.stop(),e===`latitude`&&i.latitude&&(i.free=1,C(`free`)),e===`free`&&!i.free&&(i.latitude=0,C(`latitude`)),e===`continuous`&&(l=s),C(e)}function A(e,t,n,r,i,a,o,s,c=`any`){let l=document.createElement(`input`);l.id=t+`-value`,l.type=`number`,l.step=c,l.min=String(r),l.max=String(i),l.value=o(),l.setAttribute(`aria-label`,n+`数值`+(a?` · `+a.trim():``));let u=document.createElement(`span`);u.className=`number-entry`;let d=document.createElement(`span`);d.textContent=a,u.append(l,d),e.append(u);let f=!1;function p(){f&&Number.isFinite(l.valueAsNumber)&&s(Math.max(r,Math.min(i,l.valueAsNumber))),f=!1,l.value=o()}return l.addEventListener(`input`,()=>{f=!0}),l.addEventListener(`change`,p),l.addEventListener(`blur`,p),l.addEventListener(`keydown`,e=>{e.key===`Escape`&&(e.stopPropagation(),f=!1,p(),l.blur()),e.key===`Enter`&&(e.preventDefault(),p(),l.blur())}),l}function j(e,t){for(let n of t){let t=T[n],r=E[n],i=document.createElement(t||n===`fps`?`div`:`label`);i.className=`control-row`;let a=document.createElement(t||n===`fps`?`label`:`span`),o=r?document.createElement(`select`):document.createElement(`input`);o.id=n,i instanceof HTMLLabelElement&&(i.htmlFor=n),a instanceof HTMLLabelElement&&(a.htmlFor=n),i.append(a),t&&o instanceof HTMLInputElement?(a.textContent=t[0],o.type=`range`,o.min=String(t[1]),o.max=String(t[2]),o.step=String(t[3]),_.set(n,A(i,n,t[0],t[1],t[2],t[5],()=>w(n),e=>k(n,n===`count`?Math.round(e):e),String(t[3])))):r&&o instanceof HTMLSelectElement?(a.textContent=r[0],r[1].forEach((e,t)=>o.add(new Option(e,String(t)))),n===`fps`&&_.set(n,A(i,n,r[0],15,120,` FPS`,()=>w(n),e=>{let t=E.fps[1].indexOf(String(e));t!==-1&&k(n,t)},`1`))):o instanceof HTMLInputElement&&(a.textContent=D[n][0],o.type=`checkbox`),n===`fps`?i.insertBefore(o,i.lastElementChild):i.append(o),e.append(i),g.set(n,o),C(n),o.addEventListener(`input`,()=>{k(n,o instanceof HTMLInputElement&&o.type===`checkbox`?Number(o.checked):Number(o.value))})}}function N(e,t,n){let r=document.createElement(`button`);return r.type=`button`,r.textContent=t,r.addEventListener(`click`,n),e.append(r),r}function I(e){h.stop(),Object.assign(i,e),g.forEach((e,t)=>C(t)),f.length=0,t.clear(),l=s,ue(),me()}let te=x(`观察者`,!0);j(te,[`source`,`mode`,`longitude`,`inertia`]);let L=document.createElement(`details`),ne=document.createElement(`summary`);ne.textContent=`镜头与自动环绕`;let re=document.createElement(`div`);re.className=`group-fields`,L.append(ne,re),te.append(L),j(re,[`free`,`latitude`,`sensitivity`,`distance`,`fov`,`auto`,`orbitClock`,`dayOffset`,`period`,`direction`]),N(re,`复位镜头`,()=>{h.stop();for(let e of[`longitude`,`latitude`,`free`,`distance`,`fov`,`auto`])i[e]=P()[e],C(e)});let ie=x(`空间涟漪`,!0);N(ie,`释放涟漪 · Pulse`,()=>m()).id=`pulse`,N(ie,`清除波纹`,()=>{f.length=0,t.clear(),i.continuous=0,C(`continuous`)}),j(ie,[`tension`,`radius`,`amplitude`,`motion`,`speed`,`wavelength`,`count`,`damping`,`duration`,`asymmetry`,`continuous`]);let R=document.createElement(`input`);R.type=`range`,R.min=`0`,R.max=`100`,R.value=`0`,R.id=`scrub`;let z=document.createElement(`div`);z.className=`control-row`;let B=document.createElement(`label`);B.htmlFor=R.id,B.textContent=`单波时间轴`,z.append(B);let V=A(z,R.id,`单波时间轴`,0,100,`%`,()=>R.value,e=>ae(Math.round(e)),`1`);z.append(R),ie.append(z),R.oninput=()=>ae(R.valueAsNumber);function ae(e){R.value=String(e),document.activeElement!==V&&(V.value=R.value),i.frozen=1,i.continuous=0,C(`frozen`),C(`continuous`),f.length=0,t.clear(),m(),f[0].start=s-e/100*i.duration}j(x(`透镜动态`),[`lens`,`drift`,`driftSpeed`,`driftStrength`,`width`,`turbulence`,`coherence`,`rim`,`thickness`]);let H=x(`鼠标引力 · 恒星读数`);N(H,`启用逐星引力`,()=>{i.source=0,i.mode=3,h.stop(),C(`source`),C(`mode`)}),j(H,[`attraction`,`influence`,`shockRadius`,`shockStrength`,`repulsion`,`elasticity`,`resistance`,`maxShift`,`brightnessResponse`,`dustResponse`]);let U=document.createElement(`output`);U.className=`star-info`,H.append(U);let W=document.createElement(`a`);W.href=`./credits.txt`,W.target=`_blank`,W.rel=`noopener`,W.textContent=`数据来源 · ESA/Gaia/DPAC、NASA SVS`,H.append(W);let oe=x(`天文事件`);oe.textContent=`掠光、尘埃流、小行星、超新星、恒星诞生与潮汐瓦解均待实现。`;let G=x(`画面与性能`),K=document.createElement(`fieldset`);K.className=`layer-options`;let se=document.createElement(`legend`);se.textContent=`图层`,K.append(se),G.append(K),j(K,[...O]),j(G,[`diagnostic`,`scale`,`fps`,`debug`,`frozen`,`rate`,`exposure`,`contrast`,`warmth`]);let ce=document.createElement(`output`);ce.className=`star-info`;let le=[``,`蓝：LOD 0 · 橙：LOD 5+（估算）`,`蓝：缩小 · 灰：约 1× · 橙：放大`,`色相：拉伸轴角度（0–180°） · 彩度：各向异性`];function ue(){ce.textContent=le[i.diagnostic],ce.hidden=i.diagnostic===0}g.get(`diagnostic`).addEventListener(`input`,ue),ue(),G.append(ce),N(G,`冻结画质基线`,()=>{I({...i,frozen:1,auto:0,continuous:0,drift:0,rim:0,bloom:0,haloStrength:0,mode:0,dawnEnabled:0})}),N(G,`前进一帧`,()=>{i.frozen=1,C(`frozen`),c+=1/Number(E.fps[1][i.fps])}),j(x(`恒星成像`),[`starCore`,`stars`,`starLimit`,`haloStrength`,`haloRadius`,`bloomThreshold`,`starSize`,`bloom`]),j(x(`银河尘带`),[`galaxyBand`,`galaxy`,`galaxyExposure`,`galaxyContrast`]);let q=x(`Dawn Rim / 晨曦光影`),J=document.createElement(`output`);J.className=`star-info`,J.setAttribute(`role`,`status`);let de=N(q,`冻结晨曦`,()=>{a.toggle(i),pe()});de.id=`freeze-dawn`;let fe=N(q,`A/B 对比`,()=>{o=!o,pe()});fe.id=`compare-dawn`;function pe(){de.setAttribute(`aria-pressed`,String(a.frozen)),de.textContent=a.frozen?`恢复晨曦动态`:`冻结晨曦`,fe.setAttribute(`aria-pressed`,String(o)),J.textContent=o?`A · 原始边缘`:`B · 晨曦光影`}function me(){a.reset(),o=!1,pe()}function he(e){for(let t of M)i[t]=e[t],C(t);me()}N(q,`重置晨曦`,()=>he(P())).id=`reset-dawn`;let ge=`aeon:dawn:v1`;N(q,`保存晨曦预设`,()=>{try{let e=Object.fromEntries(M.map(e=>[e,i[e]]));localStorage.setItem(ge,JSON.stringify({version:4,settings:e})),J.textContent=`晨曦预设已保存`}catch{J.textContent=`本机存储不可用，可导出 JSON`}}).id=`save-dawn`,N(q,`载入晨曦预设`,()=>{try{let e=localStorage.getItem(ge);e&&he(F(e)),J.textContent=e?`晨曦预设已载入`:`尚未保存晨曦预设`}catch{J.textContent=`晨曦预设无法读取`}}).id=`load-dawn`,pe(),q.append(J),j(q,[...M]);let Y=()=>JSON.stringify({version:4,settings:i},null,2);function X(e){let t=URL.createObjectURL(new Blob([Y()],{type:`application/json`})),n=document.createElement(`a`);n.download=e,n.href=t,n.click(),setTimeout(()=>URL.revokeObjectURL(t),1e3)}N(q,`导出晨曦 JSON`,()=>X(`aeon-dawn-preset.json`));let Z=x(`书签与预设`),_e=`aeon:observatory:preset:v1:`,Q=document.createElement(`input`);Q.type=`text`,Q.maxLength=64,Q.placeholder=`预设名称`,Q.setAttribute(`aria-label`,`预设名称`),Z.append(Q);let ve=document.createElement(`select`);ve.setAttribute(`aria-label`,`已保存的预设`),Z.append(ve);function ye(e=``){let t=Object.keys(localStorage).filter(e=>e.startsWith(_e)).map(e=>e.slice(27)).sort((e,t)=>e.localeCompare(t));ve.replaceChildren(new Option(`选择已保存的预设`,``));for(let e of t)ve.add(new Option(e,e));ve.value=t.includes(e)?e:``}N(Z,`将当前设置保存为预设`,()=>{let e=Q.value.trim();if(!e)v.textContent=`请输入预设名称`,Q.focus();else try{let t=_e+e;if(localStorage.getItem(t)!==null){v.textContent=`已有同名预设，请换一个名称`;return}localStorage.setItem(t,Y()),ye(e),Q.value=``,v.textContent=`已保存预设 `+e}catch{v.textContent=`本机存储不可用，可导出 JSON。`}}),N(Z,`载入所选预设`,()=>{let e=ve.value;if(!e)v.textContent=`请先选择预设`;else try{let t=localStorage.getItem(_e+e);if(t===null){ye(),v.textContent=`找不到所选预设`;return}I(F(t)),v.textContent=`已载入预设 `+e}catch{v.textContent=`无法读取预设`}});try{ye()}catch{v.textContent=`本机存储不可用，可导出 JSON。`}N(Z,`恢复默认预设`,()=>I(P()));let be=e=>`aeon:observatory:v1:`+e,xe=`A`;N(Z,`切换 A/B`,()=>{try{let e=localStorage.getItem(be(`A`)),t=localStorage.getItem(be(`B`));if(!e||!t){v.textContent=`请先保存 A 和 B`;return}let n=xe===`A`?`B`:`A`;I(F(n===`A`?e:t)),xe=n,v.textContent=`当前对照 `+n}catch{v.textContent=`无法读取 A/B 记录`}});for(let[e,t]of[[`bookmark`,`书签`],[`A`,`A`],[`B`,`B`]]){let n=be(e);N(Z,`保存 `+t,()=>{try{localStorage.setItem(n,Y()),v.textContent=`已保存 `+t}catch{v.textContent=`本机存储不可用，可导出 JSON。`}}),N(Z,`载入 `+t,()=>{try{let r=localStorage.getItem(n);r&&(I(F(r)),(e===`A`||e===`B`)&&(xe=e)),v.textContent=r?`已载入 `+t:t+` 还没有记录`}catch{v.textContent=`无法读取记录`}})}N(Z,`导出 JSON`,()=>X(`aeon-preset.json`));let $=document.createElement(`input`);$.type=`file`,$.accept=`.json`,$.hidden=!0,$.onchange=async()=>{try{$.files?.[0]&&(I(F(await $.files[0].text())),v.textContent=`已载入 JSON`)}catch{v.textContent=`文件不符合 AEON 预设格式`}finally{$.value=``}},Z.append($),N(Z,`导入 JSON`,()=>$.click());function Se(e){u=e,h.stop(),u?(d=i.mode,i.mode=0):(i.mode=d,C(`mode`)),n.hidden=u,y.hidden=u||!i.debug}N(Z,`静默（Esc 或点按画面返回）`,()=>Se(!0)),e.addEventListener(`click`,()=>{u&&Se(!1)}),window.addEventListener(`keydown`,e=>{e.key===`Escape`&&(u?Se(!1):n.open=!1)}),Z.append(v),n.hidden=!1;let Ce=0,we=0;return{s:i,packed:p,starInfo:U,dawn:a,get dawnVisible(){return i.dawnEnabled&&!o},setRenderInfo(e){b=e},get time(){return s},advance(t,n){let r=c,o=i.frozen?r:t*i.rate;c=0,s+=o,h.advance(o,i.frozen?r:n),a.advance(o,i);for(let e of[`longitude`,`latitude`]){let t=_.get(e);document.activeElement!==t&&t.value!==w(e)&&C(e)}i.continuous&&!i.frozen&&s>=l&&(m(),l=s+Math.max(.35,i.duration*.75));for(let e=f.length-1;e>=0;e--)s-f[e].start>=i.duration&&f.splice(e,1);return f.forEach((e,t)=>p.set([e.x,e.y,(s-e.start)/i.duration,Number(e.central)],4*t)),document.activeElement!==R&&document.activeElement!==V&&(V.value=R.value=String(Math.round((f.length?p[(f.length-1)*4+2]:0)*100))),y.hidden=!i.debug||u,Ce++,we+=n,we>=.5&&(y.textContent=(Ce/we).toFixed(1)+` FPS · `+(1e3*we/Ce).toFixed(1)+` ms/帧 · `+e.width+` × `+e.height+` · `+f.length+` 波 · `+b,Ce=0,we=0),f.length}}}var L=new URL(`sky-BG-uxdF1.webp`,import.meta.url).href,ne=new URL(`galaxy-B_uCMvE8.webp`,import.meta.url).href,re=new URL(`observed-milkyway-DCbNouzZ.webp`,import.meta.url).href,ie=new URL(`gaia-dr3-Yj8z7jZ7.bin`,import.meta.url).href;function R(e){return Math.asin(Math.sqrt(6.75*(1-1/e))/e)}var z=R(18),B=1e-7;Math.log((Math.PI/2-z)/B);function V(e,t=18){if(e<=R(t))return null;let n=Math.sqrt(1-1/t)/(t*Math.sin(e)),r=0,i=2/3;for(let e=0;e<52;e++){let e=(r+i)/2;e*e*(1-e)<n**2?r=e:i=e}let a=(r+i)/2;function o(e){let t=e/128,n=0;for(let e=0;e<=128;e++){let r=(e*t)**2,i=2-3*a+r*(3*a-1-a*r),o=e===0||e===128?1:e%2==0?2:4;n+=o*2/Math.sqrt(i)}return n*t/3}return o(1)+o(Math.sqrt(Math.max(0,1-1/(t*a))))}function ae(e=18){let t=R(e),n=Math.log((Math.PI/2-t)/B);return Float32Array.from({length:2048},(r,i)=>V(t+B*Math.exp(n*i/2047),e))}function H(e,t,n=8192){let r=R(t),i=Math.log((Math.PI/2-r)/B)/(e.length-1),a=e[e.length-1],o=e[0],s=new Float32Array(2*n),c=0;for(let t=n-1;t>=0;t--){let l=a+(o-a)*t/(n-1);for(;c<e.length-2&&e[c+1]>l;)c++;let u=e[c]-e[c+1],d=c+(e[c]-l)/u,f=B*Math.exp(i*d),p=r+f;s[2*t]=Math.tan(p),s[2*t+1]=Math.sin(p)*f*i/u}return{data:s,minimum:a,maximum:o}}var U=Math.PI/180;function W(e,t,n,r){let i=(2*e-1)*n,a=1-2*t,o=Math.hypot(i,a),s=Math.atan(o*Math.tan(r.fov*U/2));if(r.lens&&s<=R(r.distance))return null;let c=r.lens?V(s,r.distance):Math.PI-s,l=Math.sin(c)/Math.max(o,1e-10),u=i*l,d=a*l,f=-Math.cos(c),p=r.latitude*U,m=r.longitude*U,h=Math.cos(p)*d+Math.sin(p)*f,g=Math.cos(p)*f-Math.sin(p)*d;return[Math.cos(m)*u+Math.sin(m)*g,h,Math.cos(m)*g-Math.sin(m)*u]}var oe=class{count;base;direction;velocity;photometry;flux;ids;view;moving;shocks=[];nearest=-1;affected=0;constructor(e){let t=this.view=new DataView(e);if(t.byteLength<12||t.getUint32(0)!==0x47414531||t.getUint32(8,!0)!==36)throw Error(`星表格式无效`);let n=this.count=t.getUint32(4,!0);if(12+n*36!==e.byteLength)throw Error(`星表记录不完整`);this.base=new Float32Array(n*3),this.velocity=new Float32Array(n*3),this.photometry=new Float32Array(n*2),this.ids=new BigUint64Array(n),this.moving=new Uint8Array(n),this.flux=new Float32Array(n);for(let e=0;e<n;e++){let n=12+e*36,r=-t.getFloat32(n+8,!0)*U,i=t.getFloat32(n+12,!0)*U;this.ids[e]=t.getBigUint64(n,!0),this.base.set([Math.sin(r)*Math.cos(i),Math.sin(i),Math.cos(r)*Math.cos(i)],3*e),this.photometry.set([t.getFloat32(n+28,!0),t.getFloat32(n+32,!0)],2*e),this.flux[e]=.32*10**(-.4*(this.photometry[2*e]-6.6))}this.direction=this.base.slice()}describe(e){if(e<0)return``;let t=12+36*e;return`Gaia DR3 `+this.ids[e]+` · l `+this.view.getFloat32(t+8,!0).toFixed(2)+`° · b `+this.view.getFloat32(t+12,!0).toFixed(2)+`° · G `+this.photometry[2*e].toFixed(2)+` · 视差 `+this.view.getFloat32(t+24,!0).toFixed(2)+` mas`}clearShocks(){this.shocks.length=0}releaseShock(e,t){let n=2*Math.sin(t.shockRadius*U/2),r=.2625*t.shockStrength;if(!r)return;let i=[],a=this.direction,o=this.base;for(let s=0;s<this.count;s++){if(t.mode===3&&!this.moving[s])continue;let c=3*s,l=a[c]-e[0],u=a[c+1]-e[1],d=a[c+2]-e[2],f=Math.hypot(l,u,d)/n;if(f>=1)continue;let p=l*o[c]+u*o[c+1]+d*o[c+2],m=l-p*o[c],h=u-p*o[c+1],g=d-p*o[c+2],_=Math.hypot(m,h,g);if(_<1e-6)continue;let v=r*(1-f*f)/_;i.push({index:s,delay:.22*f,velocity:[v*m,v*h,v*g]})}i.length&&(i.sort((e,t)=>e.delay-t.delay),this.shocks.length===3&&this.shocks.shift(),this.shocks.push({time:0,next:0,impacts:i}))}advanceShocks(e){let t=this.velocity;for(let n=this.shocks.length-1;n>=0;n--){let r=this.shocks[n];for(r.time+=e;r.next<r.impacts.length&&r.impacts[r.next].delay<=r.time;){let e=r.impacts[r.next++],n=3*e.index,i=t[n]+e.velocity[0],a=t[n+1]+e.velocity[1],o=t[n+2]+e.velocity[2],s=Math.min(1,.5/Math.max(1e-6,Math.hypot(i,a,o)));t[n]=i*s,t[n+1]=a*s,t[n+2]=o*s,this.moving[e.index]||(this.moving[e.index]=1,this.affected++)}r.next===r.impacts.length&&this.shocks.splice(n,1)}}advance(e,t,n){if((n.source!==0||n.mode!==2&&n.mode!==3)&&this.clearShocks(),e>0&&this.shocks.length&&this.advanceShocks(e),!t&&!this.affected)return this.nearest=-1,!1;let r=2*Math.sin(n.influence*U/2),i=Math.min(.95*r,n.repulsion*U),a=n.maxShift*U,o=n.elasticity,s=n.resistance,c=Math.max(1,Math.ceil(e*120)),l=e/c,u=this.direction,d=this.velocity,f=this.base,p=!1,m=-1,h=r*r,g=0;for(let _=0;_<this.count;_++){let v=3*_,y=t?t[0]-u[v]:0,b=t?t[1]-u[v+1]:0,x=t?t[2]-u[v+2]:0,S=y*y+b*b+x*x,C=!!t&&S<r*r;if(C&&S<h&&(h=S,m=_),!C&&!this.moving[_])continue;if(e===0){g+=this.moving[_];continue}let w=Math.sqrt(S),T=1+n.brightnessResponse/100*Math.max(0,6.6-this.photometry[2*_])*.55,E=C?n.attraction*.08*T*(1-w/r)**2*(w-i)/Math.max(w,.001):0,D=y*f[v]+b*f[v+1]+x*f[v+2],O=u[v]-f[v],k=u[v+1]-f[v+1],A=u[v+2]-f[v+2];for(let e=0;e<c;e++)d[v]+=l*((y-D*f[v])*E-o*O-s*d[v]),d[v+1]+=l*((b-D*f[v+1])*E-o*k-s*d[v+1]),d[v+2]+=l*((x-D*f[v+2])*E-o*A-s*d[v+2]),O+=l*d[v],k+=l*d[v+1],A+=l*d[v+2];let j=Math.hypot(O,k,A),M=Math.min(1,a/Math.max(j,1e-10)),N=f[v]+M*O,P=f[v+1]+M*k,F=f[v+2]+M*A,I=Math.hypot(N,P,F);if(!C&&j<1e-5&&Math.hypot(d[v],d[v+1],d[v+2])<1e-4){for(let e=v;e<v+3;e++)u[e]=f[e],d[e]=0;this.moving[_]=0}else u[v]=N/I,u[v+1]=P/I,u[v+2]=F/I,this.moving[_]=1,g++;p=!0}return this.affected=g,this.nearest=m,p}},G=Math.PI/180,K=5,se=[1,-1,1,-1];function ce(e,t,n,r,i,a){let o=n.longitude*G,s=n.latitude*G,c=Math.sin(o),l=Math.cos(o),u=Math.sin(s),d=Math.cos(s),f=Math.tan(n.fov*G/2),p=(r+60)/i,m=1+60/i,h=f*Math.hypot(p,m),g=a.data.length/2-1,_=g/(a.maximum-a.minimum),v=0;function y(t,n,r,i,a){Math.abs(t)>p||Math.abs(n)>m||a<5e-4||(e[v++]=t,e[v++]=n,e[v++]=r,e[v++]=i,e[v++]=Math.min(a,32))}let{direction:b,photometry:x,flux:S}=t;for(let e=0,t=0;e<b.length;e+=3,t+=2){let r=x[t],i=x[t+1],o=S[t/2];if(r>n.starLimit)continue;let s=l*b[e]-c*b[e+2],p=l*b[e+2]+c*b[e],m=d*b[e+1]-u*p,v=d*p+u*b[e+1];if(!n.lens){v>0&&y(s/(v*f),m/(v*f),r,i,o);continue}let C=Math.sqrt(s*s+m*m),w=Math.atan2(C,v),T=Math.max(C,1e-8);for(let e=0;e<se.length;e++){let t=se[e],n=((e<2?Math.PI:3*Math.PI)-t*w-a.minimum)*_;if(n<0||n>g)continue;let c=Math.min(Math.floor(n),g-1),l=n-c,u=2*c,d=a.data[u]+(a.data[u+2]-a.data[u])*l;if(d>h)continue;let p=a.data[u+1]+(a.data[u+3]-a.data[u+1])*l,v=t*d/(T*f);y(s*v,m*v,r,i,o*Math.min(24,p/T))}}return v/K}var le=K*Float32Array.BYTES_PER_ELEMENT,ue=se.length;function q(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`Shader compile failed`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`Shader link failed`);return r}var J=[`resolution`,`lookup`,`orbit`,`focal`,`lensOn`,`tension`,`driftTime`,`drift`,`waves[0]`,`waveCount`,`waveMode`,`waveShape`,`waveTrain`];function de(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}var fe=`#version 300 es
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
`,pe=`#version 300 es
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
`;function me(e,n){let r=q(e,fe.replace(`/* SPACE_EFFECTS */`,t),pe),i=de(e,r,[...J,`renderScale`,`haloThreshold`,`coreStyle`,`peripheral`]),a,o=e.createVertexArray();e.bindVertexArray(o);let s=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,s);let c=new Float32Array(n.count*ue*(le/4));e.bufferData(e.ARRAY_BUFFER,c.byteLength,e.DYNAMIC_DRAW),e.vertexAttribPointer(0,2,e.FLOAT,!1,le,0),e.enableVertexAttribArray(0),e.vertexAttribPointer(1,3,e.FLOAT,!1,le,8),e.enableVertexAttribArray(1),e.bindVertexArray(null);let l=e.createFramebuffer(),u=e.createTexture(),d=[{label:`R11G11B10F`,internal:e.R11F_G11F_B10F,channels:e.RGB,type:e.UNSIGNED_INT_10F_11F_11F_REV,bytes:4},{label:`RGBA16F`,internal:e.RGBA16F,channels:e.RGBA,type:e.HALF_FLOAT,bytes:8},{label:`RGBA8`,internal:e.RGBA8,channels:e.RGBA,type:e.UNSIGNED_BYTE,bytes:4}],f=e.getExtension(`EXT_color_buffer_float`)?0:2;e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST);let p=0,m=0;return{get bytes(){return p*m*d[f].bytes},get format(){return d[f].label},setOpticalTable(e,t){a=H(e,t)},draw(t,h,g,_){if(e.bindFramebuffer(e.FRAMEBUFFER,l),t!==p||h!==m){for(p=t,m=h,e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,u);f<d.length;f++){let n=d[f];if(e.texImage2D(e.TEXTURE_2D,0,n.internal,t,h,0,n.channels,n.type,null),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,u,0),e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE)break}if(f===d.length)throw Error(`恒星绘制目标不可用`)}e.viewport(0,0,t,h),e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(r),_(i),e.uniform1f(i.renderScale,g.scale),e.uniform1f(i.haloThreshold,g.bloomThreshold),e.uniform3f(i.coreStyle,g.starCore,g.haloRadius,g.haloStrength/100),e.uniform2f(i.peripheral,g.starSize/100,g.bloom/100),e.bindVertexArray(o);let v=ce(c,n,g,t,h,a);e.bindBuffer(e.ARRAY_BUFFER,s),v>0&&e.bufferSubData(e.ARRAY_BUFFER,0,c,0,le/4*v),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE),e.drawArrays(e.POINTS,0,v),e.disable(e.BLEND),e.bindVertexArray(null),e.bindFramebuffer(e.FRAMEBUFFER,null)}}}var he=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;async function ge(i){let a=i.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!a)throw Error(`此预览需要 WebGL 2，请启用浏览器图形加速。`);let o=a,s=new Image;s.src=L;let c=new Image;c.src=ne;let l=new Image;l.src=re;let[d]=await Promise.all([fetch(ie).then(e=>{if(!e.ok)throw Error(`无法加载本地 Gaia 星表`);return e.arrayBuffer()}),s.decode(),c.decode(),l.decode()]),f=new oe(d),m=me(o,f),h=[y(l),y(c)],g=q(o,he,e.replace(`/* SPACE_EFFECTS */`,t).replace(`/* DAWN_RIM */`,n).replace(`/* DAWN_FILAMENTS */`,r));o.useProgram(g);let _=o.createTexture();o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,_),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.NEAREST),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MAG_FILTER,o.NEAREST),o.uniform1i(o.getUniformLocation(g,`angles`),0),o.uniform1i(o.getUniformLocation(g,`starField`),3);let v=o.getExtension(`EXT_texture_filter_anisotropic`),b=v?Math.min(8,o.getParameter(v.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1,x=o.getParameter(o.MAX_TEXTURE_SIZE),S=o.getParameter(o.MAX_VIEWPORT_DIMS);o.pixelStorei(o.UNPACK_COLORSPACE_CONVERSION_WEBGL,o.NONE);for(let[e,t,n]of[[1,s,`sky`],[2,c,`galaxyMap`],[4,l,`observedMap`]])o.activeTexture(o.TEXTURE0+e),o.bindTexture(o.TEXTURE_2D,o.createTexture()),o.texImage2D(o.TEXTURE_2D,0,o.SRGB8_ALPHA8,o.RGBA,o.UNSIGNED_BYTE,t),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_WRAP_T,o.CLAMP_TO_EDGE),o.texParameteri(o.TEXTURE_2D,o.TEXTURE_MIN_FILTER,o.LINEAR_MIPMAP_LINEAR),o.generateMipmap(o.TEXTURE_2D),v&&o.texParameterf(o.TEXTURE_2D,v.TEXTURE_MAX_ANISOTROPY_EXT,b),o.uniform1i(o.getUniformLocation(g,n),e);let w=de(o,g,[...J,`cssHeight`,`textureAnisotropy`,`rim`,`grade`,`galaxyStyle`,`starStyle`,`layers`,`diagnostic`,`useCatalog`,`gravityTarget`,`dustPull`,`dawnShape`,`dawnLight`,`dawnEdge`,`dawnBlue`,`filamentShape`,`filamentLight`,`filamentTime`,`tracks[0]`]),T=new Float32Array(224);o.uniform1f(w.textureAnisotropy,b);let D=te(i,{release(e,t){let n=W(e,t,innerWidth/innerHeight,O);n&&f.releaseShock(n,O)},clear(){f.clearShocks()}}),O=D.s,A=0,M=0,N=0,P=null;i.addEventListener(`pointermove`,e=>{P=[e.clientX/i.clientWidth,e.clientY/i.clientHeight]}),i.addEventListener(`pointerleave`,()=>{P=null}),window.addEventListener(`blur`,()=>{P=null});let F=-1/0,I=0,ee=0,z=0,V=``,H=0;function U(e){if(o.isContextLost())return;requestAnimationFrame(U);let t=1e3/Number(E.fps[1][O.fps]);if(e+.1<z)return;let n=ee?(e-ee)/1e3:0;ee=e,z=z>0&&e-z<t?z+t:e+t;let r=D.advance(Math.min(n,.1),n),a=O.source===0&&O.mode===3&&P?W(P[0],P[1],innerWidth/innerHeight,O):null;if(f.advance(D.time-I,a,O)&&H++,I=D.time,e-F>200){let t=O.source===0?f.count.toLocaleString()+` 个 Gaia DR3 源 · `+f.affected+` 个活动源`:`旧版合成贴图仅用于对照`;D.starInfo.textContent=f.describe(f.nearest)||t,F=e}let s=Math.min(O.scale*devicePixelRatio,x/innerWidth,x/innerHeight,S[0]/innerWidth,S[1]/innerHeight),c=Math.max(1,Math.round(innerWidth*s)),l=Math.max(1,Math.round(innerHeight*s));if((i.width!==c||i.height!==l)&&(i.width=c,i.height=l),A!==O.distance){let e=ae(O.distance);M=R(O.distance),N=Math.log((Math.PI/2-M)/B),o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,_),o.texImage2D(o.TEXTURE_2D,0,o.R32F,e.length,1,0,o.RED,o.FLOAT,e),m.setOpticalTable(e,O.distance),A=O.distance}let d=O.longitude*Math.PI/180,v=O.latitude*Math.PI/180,y=D.time*O.driftSpeed*.16,b=O.drift*O.driftStrength*14e-5;function te(e){o.uniform2f(e.resolution,c,l),o.uniform3f(e.lookup,M,B,N),o.uniform4f(e.orbit,Math.sin(d),Math.cos(d),Math.sin(v),Math.cos(v)),o.uniform1f(e.focal,Math.tan(O.fov*Math.PI/360)),o.uniform1i(e.lensOn,O.lens),o.uniform1f(e.tension,O.tension/100),o.uniform1f(e.driftTime,y),o.uniform4f(e.drift,b,O.width*.02,O.turbulence/100,O.coherence/100),o.uniform4fv(e[`waves[0]`],D.packed),o.uniform1i(e.waveCount,r),o.uniform1i(e.waveMode,O.motion),o.uniform4f(e.waveShape,O.radius*.02,O.amplitude*4e-4,O.speed,2*O.wavelength/innerHeight),o.uniform3f(e.waveTrain,O.count,O.damping*.02,O.asymmetry/100)}let L=j(O);if(O.source===0&&(L&k.stars)!==0&&O.diagnostic===0&&O.stars>0){let e=[c,l,O.scale,d,v,O.fov,O.distance,O.lens,H,O.starCore,O.starLimit,O.haloRadius,O.haloStrength,O.starSize,O.bloom,O.bloomThreshold,O.tension,b,O.width,O.turbulence,O.coherence,b?y:0,r,...r?[...D.packed,O.motion,O.radius,O.amplitude,O.speed,O.wavelength,O.count,O.damping,O.asymmetry,innerHeight]:[]].join(`/`);e!==V&&(m.draw(c,l,O,te),V=e)}if(O.debug&&D.setRenderInfo((m.bytes/1048576).toFixed(1)+` MiB 恒星缓冲 · `+m.format),o.viewport(0,0,c,l),o.useProgram(g),te(w),o.uniform1i(w.useCatalog,Number(O.source===0)),o.uniform4f(w.gravityTarget,a?.[0]??0,a?.[1]??0,a?.[2]??0,a?O.influence*Math.PI/180:0),o.uniform1f(w.dustPull,O.dustResponse*O.attraction*3e-5),o.uniform1f(w.cssHeight,innerHeight),o.uniform2f(w.rim,O.rim/100,O.thickness),o.uniform4f(w.grade,2**O.exposure,O.contrast,O.warmth*.0018,O.galaxy),o.uniform3f(w.galaxyStyle,2**O.galaxyExposure,O.galaxyContrast,O.galaxyBand/100),o.uniform3f(w.starStyle,O.stars,O.starSize/100,O.bloom/100),o.uniform1i(w.layers,L),o.uniform1i(w.diagnostic,O.diagnostic),o.uniform3f(w.filamentLight,0,0,0),o.uniform4f(w.dawnLight,0,0,0,0),D.dawnVisible&&O.lens&&(L&k.dawn)!==0&&!O.diagnostic&&O.dawnIntensity>0){let e=D.dawn.sample(O),t=C(O,h[e.source],e.longitude,e.seconds);if(O.dawnRender===1){let n=u(e.longitude,O.dawnMode===0?0:O.dawnObserver/100),r=t.arc/.58*(.66+.5*t.horizontal),i=Math.max(.012,n.left*r*(1-.5*t.aspect)),a=Math.max(.012,n.right*r*(1+.5*t.aspect));o.uniform4f(w.filamentShape,...t.axis,i,a);let s=1.7+e.seconds;o.uniform3f(w.filamentLight,t.energy*n.fire,n.opening,t.warmth),o.uniform1f(w.filamentTime,s),p(T,O.dawnFilamentDensity,n.opening,s),o.uniform4fv(w[`tracks[0]`],T)}else o.uniform4f(w.dawnShape,...t.axis,t.arc,t.horizontal),o.uniform4f(w.dawnLight,t.energy,t.halo,t.softness,t.aspect),o.uniform4f(w.dawnEdge,t.core,t.radial,t.tint[0],t.tint[1]),o.uniform1f(w.dawnBlue,t.tint[2])}o.drawArrays(o.TRIANGLES,0,3)}requestAnimationFrame(U)}var Y=document.querySelector(`#universe`),X=document.querySelector(`#startup-status`);async function Z(){try{await ge(Y),X.hidden=!0}catch(e){console.error(e),X.textContent=e instanceof Error?e.message:`星空加载失败，请刷新重试。`,X.hidden=!1}}Y.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),X.hidden=!1,X.textContent=`正在等待图形设备恢复…`}),Y.addEventListener(`webglcontextrestored`,()=>location.reload()),Z();