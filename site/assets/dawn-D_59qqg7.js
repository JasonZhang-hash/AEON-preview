import{r as e,t}from"./gl-program-D_4nOoAO.js";var n=`struct DawnStyle {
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
      float midpoint = (a-.5)*1.16 + (rank-.5)*.20;
      float u = (arc - midpoint) / span;
      float local = feather(u,-1.0,1.0,.26 + .32*c);
      if (local <= 0.0) continue;
      float bend = max(0.0,1.0-u*u);
      float envelope = (.18+.82*style.opening);
      float altitude = .011 + (.108*rank + .33*rank*rank) * envelope * (.87+.26*a);
      float curve = sin((3.5 + 5.5*a)*theta + 17.0*b + tau*(.25+.4*c));
      float center = altitude * (.29 + .71*bend) + .009*(c-.38)*u
        + (.005+.021*rank)*bend*(.45*broadWarp + .30*fineWarp + .48*curve);
      center = max(.004,center);
      float width = .0010 + .0017*c;
      float pulses = .21 + .79*smoothstep(.12,.82,dawnNoise(8.5*theta + 67.0*a + tau*.42));
      float strength = smoothstep(j,j+.85,count) * (.32+.68*a) * exp2(-3.25*rank)
        * exp2(-5.0*d) * local * pulses;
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
`,r=2*Math.PI,i=(e,t,n)=>{let r=Math.max(0,Math.min(1,(n-e)/(t-e)));return r*r*(3-2*r)},a={direction:85,spread:50,intensity:79,density:70,warmth:60,observer:120,radius:25,layer:0};function o(e){return(e%360+360)%360}function s(e){return i(.035,.43,e)*(1-i(.58,.96,e))}function c(e,t,n){let a=o(e)/360,c=s(a),l=i(.04,.16,a)*(1-i(.8,.94,a)),u=.62+n.spread*.0092,d=.012+.71*s(a+.067)*u,f=.012+.82*s(a-.058)*u,p=6*Math.sin(r*(a-.25))+1.15*Math.sin(r*t/85);return{opening:c,left:d,right:f,fire:n.intensity/100*l*(.22+.78*c),axis:(n.direction+p)*Math.PI/180}}var l=`#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,u=`#version 300 es
precision highp float;
precision highp int;
uniform vec2 center;
uniform float radius;
uniform vec4 shape;
uniform vec4 light;
uniform float clock;
uniform int layer;
out vec4 color;
`+n+`
void main() {
  vec2 p = (gl_FragCoord.xy - center) / radius;
  DawnStyle style = DawnStyle(shape.xy,shape.zw,light.x,light.y,light.z,light.w,clock);
  vec3 mapped = 1.0 - exp(-dawnEffect(p,1.0/radius,style,layer));
  vec3 rgb = mix(12.92*mapped,1.055*pow(mapped,vec3(1.0/2.4))-.055,greaterThan(mapped,vec3(.0031308)));
  color = vec4(rgb,1.0);
}`;function d(n){let r=n.getContext(`webgl2`,{alpha:!1,antialias:!1,depth:!1});if(!r)throw Error(`此预览需要 WebGL 2`);let i=t(r,l,u),a=e(r,i,[`center`,`radius`,`shape`,`light`,`clock`,`layer`]),o=r.getParameter(r.MAX_VIEWPORT_DIMS);return{draw(e,t,s){if(r.isContextLost())return;let l=c(e.observer,t,e),u=Math.min(devicePixelRatio,o[0]/n.clientWidth,o[1]/n.clientHeight),d=Math.max(1,Math.round(n.clientWidth*u)),f=Math.max(1,Math.round(n.clientHeight*u));(n.width!==d||n.height!==f)&&(n.width=d,n.height=f);let p=Math.min(d,f)*e.radius/100;r.viewport(0,0,d,f),r.useProgram(i),r.uniform2f(a.center,d*s[0],f*s[1]),r.uniform1f(a.radius,p),r.uniform4f(a.shape,Math.cos(l.axis),Math.sin(l.axis),l.left,l.right),r.uniform4f(a.light,l.fire,l.opening,e.density/100,e.warmth/100),r.uniform1f(a.clock,t),r.uniform1i(a.layer,e.layer),r.drawArrays(r.TRIANGLES,0,3)}}}var f=document.querySelector(`#dawn`),p=document.querySelector(`#status`),m=document.querySelector(`#dawn-sliders`),h=document.querySelector(`#play`),g=document.querySelector(`#layer`),_=[...document.querySelectorAll(`[data-angle]`)],v={...a},y=[[`observer`,`观察角度`,0,360,`°`],[`direction`,`晨曦方位`,0,360,`°`],[`spread`,`横向舒展`,0,100,`%`],[`intensity`,`光影强度`,0,100,`%`],[`density`,`光丝丰富度`,0,100,`%`],[`warmth`,`暖色程度`,0,100,`%`],[`radius`,`暗影半径`,12,39,`%`]],b=!1,x=0,S=0,C=0;try{let e=d(f);function t(){x||=requestAnimationFrame(n)}function n(n){if(x=0,b){let e=S?Math.min(.1,(n-S)/1e3):0;v.observer=o(v.observer+e*20),C+=e,i()}S=n,e.draw(v,C,f.clientWidth<700?[.5,.64]:[.47,.49]),b&&t()}let r=new Map;function i(){r.get(`observer`)?.();for(let e of _)e.setAttribute(`aria-pressed`,String(v.observer===Number(e.dataset.angle)))}function s(e){b=e,S=0,h.textContent=b?`暂停舒展`:`播放舒展`,h.setAttribute(`aria-pressed`,String(b)),t()}function c(e){v.observer=e,i(),t()}for(let[e,n,a,o,c]of y){let l=document.createElement(`label`);l.htmlFor=e;let u=document.createElement(`span`);u.textContent=n;let d=document.createElement(`input`);d.id=e,d.type=`range`,d.min=String(a),d.max=String(o);let f=document.createElement(`output`);f.htmlFor=e,l.append(u,f,d),m.append(l),r.set(e,()=>{d.value=String(Math.round(v[e])),f.value=d.value+c}),d.addEventListener(`input`,()=>{v[e]=d.valueAsNumber,e===`observer`?(s(!1),i()):r.get(e)?.(),t()}),r.get(e)?.()}i(),g.addEventListener(`change`,()=>{v.layer=Number(g.value),t()}),h.addEventListener(`click`,()=>s(!b)),document.getElementById(`reset`).addEventListener(`click`,()=>{Object.assign(v,a),C=0,s(!1);for(let e of r.values())e();g.value=String(v.layer),i()});for(let e of _)e.addEventListener(`click`,()=>{s(!1),c(Number(e.dataset.angle))});let l=null;f.addEventListener(`pointerdown`,e=>{e.isPrimary&&e.button===0&&(s(!1),l={id:e.pointerId,x:e.clientX,angle:v.observer},f.setPointerCapture(e.pointerId))}),f.addEventListener(`pointermove`,e=>{l?.id===e.pointerId&&c(o(l.angle+315*(e.clientX-l.x)/f.clientWidth))}),f.addEventListener(`lostpointercapture`,()=>{l=null}),new ResizeObserver(t).observe(f),f.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),p.textContent=`图形设备已暂停，正在等待恢复…`,p.hidden=!1}),f.addEventListener(`webglcontextrestored`,()=>location.reload()),t()}catch(e){p.textContent=e instanceof Error?e.message:`晨曦加载失败`,p.hidden=!1}