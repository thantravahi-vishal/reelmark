/* The opening: sparks are drawn into the dark, burst into a burning ring, and the name is struck in metal inside it.
   Then the ring opens up and the app is behind it. All of it is computed on the graphics chip; there are no picture or video files.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in. */
(() => {
  let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { }
  const cv = document.getElementById('intro'); if (!cv) return;
  const gl = !seen && !matchMedia('(prefers-reduced-motion: reduce)').matches && cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  if (!gl) return cv.remove();
  const HIT = 1.0, OPEN = 2.75, WIPE = .85; // seconds
  let over = false, T = 0, last = 0, real = 0, open = 0, quality = 1, slow = 0;
  const end = () => { if (!over) { over = true; cv.remove(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } };
  setTimeout(end, 7000); cv.addEventListener('webglcontextlost', end); // never in the way, whatever happens

  const NOISE = `
precision highp float;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}`;
  // res, unit and every length are real pixels in both directions, so a circle is always a circle.
  const SCENE = NOISE + `
uniform vec2 res,shake,box;uniform float unit,t,x,far;uniform sampler2D word;
const float HIT=${HIT.toFixed(2)};
const vec3 GOLD=vec3(1.,.62,.24),DEEP=vec3(.9,.26,.06),TEAL=vec3(.05,.2,.25);
vec4 ink(vec2 p){vec2 u=p/box+.5;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return vec4(0);return texture2D(word,u);}
void main(){
  vec2 p=(gl_FragCoord.xy-vec2(.5,.53)*res)/unit+shake;
  float r=length(p),u=max(t-HIT,0.),lit=step(HIT,t),charge=smoothstep(0.,HIT,t)*(1.-lit);
  vec2 dir=p/max(r,.0001);
  float ring=.4*(1.-.35*exp(-u*7.)*cos(u*16.))+pow(x,2.3)*far,d=r-ring;
  // smoke, lit from the middle
  float n=fbm(p*2.3+vec2(t*.07,-t*.16)),m=fbm(p*4.+n*2.4-vec2(0.,t*.22));
  vec3 c=vec3(.047,.067,.071)*(1.-.5*smoothstep(.3,1.3,r));
  float live=smoothstep(0.,.6,t);
  c+=TEAL*m*n*.55*live*smoothstep(.1,.9,r);
  c+=DEEP*pow(m,2.)*exp(-r*2.2)*(charge*1.3+lit*(.45+1.6*exp(-u*2.5)));
  // the pull: arms of light winding in
  float lr=log(max(r,.002)),ca=cos(lr*2.6+t*5.),sa=sin(lr*2.6+t*5.);vec2 q=mat2(ca,-sa,sa,ca)*dir;
  c+=GOLD*pow(fbm(q*3.+vec2(lr*1.4+t*2.2,0.)),3.)*3.4*charge*charge*smoothstep(1.,.05,r);
  c+=vec3(1.,.8,.55)*charge*charge*charge*(.012/(r*r+.012));
  // the ring
  float flame=fbm(dir*2.6+vec2(t*.5,-t*.35)+d*2.),tongue=fbm(dir*7.+vec2(-t*.6,t*.4)-d*6.);
  float outer=step(0.,d)*exp(-d*(7.+9.*(1.-flame)))*(.35+1.5*flame*tongue),inner=step(d,0.)*exp(d*26.)*.55;
  float ang=t*.9+2.2,hot=pow(max(dot(dir,vec2(cos(ang),sin(ang))),0.),6.);
  float fire=lit*(.75+2.2*exp(-u*3.));
  c*=1.-.72*lit*smoothstep(.02,-.08,d);
  c+=mix(DEEP,GOLD,flame)*(outer*1.5+inner)*fire;
  c+=vec3(1.,.83,.6)*fire*(.0042/(abs(d)+.0035))*(.35+1.5*hot)*smoothstep(.35,.0,abs(d));
  // the blow
  float w=u*2.1;c+=GOLD*lit*exp(-pow((r-w)*(11.-3.*min(u,1.)),2.))*exp(-u*3.2)*.9*smoothstep(-.1,.02,d);
  c+=vec3(1.,.86,.66)*lit*exp(-u*8.)*(1.9*exp(-r*2.6)+.05);
  c+=vec3(1.,.72,.42)*lit*(exp(-abs(p.y)*70.)*1.1+exp(-abs(p.y)*18.)*.25)*exp(-abs(p.x)*1.7)*exp(-u*2.6);
  // the name: struck large, settles, then a light runs over it
  float in_=smoothstep(.04,.3,u),size=(1.+1.5*exp(-u*8.5))*(1.+.03*u)*(1.+x*1.1),show=in_*(1.-smoothstep(0.,.34,x));
  if(show>0.){
    vec2 tp=p/size;vec4 k=ink(tp);
    float beam=0.;vec2 s=tp;for(int i=0;i<16;i++){s*=.965+.012*(hash(gl_FragCoord.xy)-.5);beam+=ink(s).r*(1.-float(i)/16.);}
    float sweep=(tp.x-tp.y*.45)-(-.62+(u-.55)*1.35),glint=exp(-pow(sweep*9.,2.));
    c+=GOLD*beam*.07*show*(.22+2.4*exp(-u*2.6)+glint*1.1);
    vec2 e=vec2(.0045,0.);vec2 g=vec2(ink(tp-e.xy).g-ink(tp+e.xy).g,ink(tp-e.yx).g-ink(tp+e.yx).g);
    vec3 nrm=normalize(vec3(g*3.4,1.)),light=normalize(vec3(-.35,.75,.55));
    float dif=max(dot(nrm,light),0.),spec=pow(max(dot(reflect(-light,nrm),vec3(0,0,1)),0.),14.),y=tp.y/(box.y*.3);
    float band=smoothstep(-.9,.05,y)*.55+smoothstep(.0,.06,y)*.25+.3+.12*noise(vec2(tp.x*9.,y*2.5));
    vec3 steel=mix(vec3(.5,.55,.6),vec3(1.,.99,.96),clamp(band,0.,1.)),gold=mix(vec3(.9,.42,.12),vec3(1.,.74,.36),clamp(band,0.,1.));
    vec3 metal=mix(steel,gold,k.b/max(k.r,.01))*(.6+.75*dif)+vec3(1.,.9,.75)*(spec*.7+glint*.9)+GOLD*1.6*exp(-u*4.);
    c*=1.-.55*smoothstep(.05,.7,k.g)*show;c=mix(c,metal*.95,k.r*show);
  }
  c*=1.-.35*smoothstep(.5,1.5,r)*(1.-x);
  c+=(hash(gl_FragCoord.xy+fract(t)*91.)-.5)*.018*live;
  vec3 o=mix(c,1.-exp(-c*1.35),smoothstep(.12,.7,max(c.r,max(c.g,c.b))));
  float hole=x>0.?smoothstep(.03,-.05,d+(flame-.5)*.1)*smoothstep(.04,.4,x):0.;float a=(1.-hole)*(1.-smoothstep(.8,1.,x));
  gl_FragColor=vec4(max(o,0.)*a,a);
}`;
  const SPARK = `
precision highp float;attribute vec4 s;attribute float lag;uniform vec2 res,shake;uniform float unit,t,x,far;varying float a;varying float hot;
const float HIT=${HIT.toFixed(2)};
void main(){
  float q=t-lag*.016,ang=s.y*6.2832,rad;vec2 p;a=0.;hot=s.w;
  if(q<HIT){float k=clamp((q-s.x*.5)/(HIT-s.x*.5),0.,1.);rad=(.5+s.z*.9)*(1.-k*k*k);ang+=k*k*2.6;p=vec2(cos(ang),sin(ang))*rad;a=smoothstep(0.,.3,k)*(1.-step(HIT-.01,t));}
  else{float u=q-HIT,v=1.-exp(-u*(2.+s.w*2.));rad=.38+(.06+s.z*s.z*1.25)*v;ang+=u*.22*(s.x-.3);p=vec2(cos(ang),sin(ang))*rad;p.y+=u*u*.05*s.x+sin(u*3.+s.y*40.)*.012;p*=1.+x*x*far;a=exp(-u*(.35+s.x*1.5))*(.6+.4*sin(t*18.+s.y*90.))*(1.-smoothstep(.3,.8,x));}
  a*=1.-lag/7.;p-=shake;gl_Position=vec4((vec2(.5,.53)*res+p*unit)/res*2.-1.,0,1);gl_PointSize=max(1.5,unit*(.006+.013*s.w*s.w)*(1.-lag*.09));
}`;
  const SPARKS = 'precision highp float;varying float a;varying float hot;void main(){float d=length(gl_PointCoord-.5)*2.;float g=exp(-d*d*4.5)*smoothstep(1.,.7,d);gl_FragColor=vec4(mix(vec3(1.,.4,.1),vec3(1.,.8,.5),hot)*g*a,0.);}';
  function program(vs, fs) {
    const p = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader'); const at = {}; return { p, u: n => n in at ? at[n] : at[n] = gl.getUniformLocation(p, n) };
  }
  let scene, spark, quad, dust, count = 0, box = [1, 1], W = 0, H = 0;
  const LAGS = 7, SEEDS = 210;
  function build() {
    scene = program('attribute vec2 v;void main(){gl_Position=vec4(v,0,1);}', SCENE); spark = program(SPARK, SPARKS);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad = gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const l = []; for (let i = 0; i < SEEDS; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; for (let j = 0; j < LAGS; j++) l.push(...s, j); } count = SEEDS * LAGS;
    gl.bindBuffer(gl.ARRAY_BUFFER, dust = gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l), gl.STATIC_DRAW);
    // The name as a texture: red is the letters, green the same letters softened (for the raised edges), blue only "mark".
    const c = document.createElement('canvas'), g = c.getContext('2d'), S = 150, font = `700 ${S}px Outfit, system-ui, sans-serif`; g.font = font; const a = g.measureText('Reel').width - S * .02, w = a + g.measureText('mark').width; c.width = Math.ceil(w + S * .6); c.height = Math.ceil(S * 1.7);
    g.font = font; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter'; const x = (c.width - w) / 2, y = c.height * .52;
    g.fillStyle = '#f00'; g.fillText('Reel', x, y); g.fillStyle = '#f0f'; g.fillText('mark', x + a, y);
    g.save(); g.shadowColor = '#0f0'; g.shadowBlur = S * .07; g.shadowOffsetX = 5000; g.fillStyle = '#0f0'; g.fillText('Reel', x - 5000, y); g.fillText('mark', x + a - 5000, y); g.restore();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const wide = .64 * c.width / w; box = [wide, wide * c.height / c.width];
  }
  // iPhone can report one height while the page loads and use another; measuring the picture itself each frame keeps it from being stretched.
  function fit() { const w = cv.clientWidth, h = cv.clientHeight, D = Math.min(devicePixelRatio || 1, 2) * quality, a = Math.round(w * D), b = Math.round(h * D); if (cv.width !== a || cv.height !== b) { cv.width = a; cv.height = b; } W = a; H = b; gl.viewport(0, 0, W, H); }
  function draw(t, x) {
    fit(); const unit = Math.min(W, H * .62), u = Math.max(t - HIT, 0), hit = t > HIT ? Math.exp(-u * 7) * .016 : 0, shake = [Math.sin(t * 91) * hit, Math.cos(t * 77) * hit], far = Math.hypot(W, H) * .62 / unit;
    const set = p => { gl.useProgram(p.p); gl.uniform2f(p.u('res'), W, H); gl.uniform2f(p.u('shake'), ...shake); gl.uniform1f(p.u('unit'), unit); gl.uniform1f(p.u('t'), t); gl.uniform1f(p.u('x'), x); gl.uniform1f(p.u('far'), far); };
    gl.disable(gl.BLEND); set(scene); gl.uniform2f(scene.u('box'), ...box); gl.bindBuffer(gl.ARRAY_BUFFER, quad); let v = gl.getAttribLocation(scene.p, 'v'); gl.enableVertexAttribArray(v); gl.vertexAttribPointer(v, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(v);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); set(spark); gl.bindBuffer(gl.ARRAY_BUFFER, dust); const at = ['s', 'lag'].map((n, i) => { const k = gl.getAttribLocation(spark.p, n); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, i ? 1 : 4, gl.FLOAT, false, 20, i * 16); return k; }); gl.drawArrays(gl.POINTS, 0, count); at.forEach(k => gl.disableVertexAttribArray(k));
  }
  function frame(now) {
    if (over) return; const dt = last ? (now - last) / 1000 : 0; last = now; real += dt; T += Math.min(dt, .05); // a hiccup pauses the picture instead of jumping ahead
    if (dt > .03 && T > .1) { if (++slow > 5 && quality > .4) { quality *= .65; slow = 0; } } else slow = Math.max(0, slow - .5);
    if (!open && (real > 5 || (T >= OPEN || real > 3.6) && !document.querySelector('#view > .wait'))) open = real; // wait a little for the library
    const x = open ? (real - open) / WIPE : 0; if (x >= 1) return end();
    try { draw(open ? Math.max(T, HIT + .6) : T, x); } catch (e) { return end(); }
    requestAnimationFrame(frame);
  }
  cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!open) open = Math.max(real, .001); });
  let gone = false; const go = () => { if (gone || over) return; gone = true; try { build(); cv.style.background = 'none'; draw(0, 0); } catch (e) { return end(); } requestAnimationFrame(frame); };
  (document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve()).then(go); setTimeout(go, 500); // start without the font when the network is slow
})();
