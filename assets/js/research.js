(() => {
  const canvas = document.getElementById("diagram");
  const ctx = canvas.getContext("2d");
  const tabs = [...document.querySelectorAll("[data-topic]")];
  const replay = document.querySelector(".replay");
  const caption = document.querySelector(".diagram-title");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const text = (en, zh) => document.documentElement.lang === "zh-CN" ? zh : en;
  const ice = "#8adaff", gold = "#ffd497", label = "#bfcee1";
  const tau = 2 * Math.PI;
  let topic = 0, visible = false, frame, elapsed = 0, previous;
  let w, h, fontSize;

  // Deterministic synthetic strain. F+, F×, time shifts and noise levels
  // are illustrative, not an observing run or a named detector network.
  const { orbit, active, hasTides, duration, plunge, merger, envelope } = binaryModel;
  const count = 840;
  const detectors = [
    { fp: .82, fx: .24, lag: 0, sigma: .19 },
    { fp: -.57, fx: .69, lag: 2, sigma: .23 },
    { fp: .18, fx: -.81, lag: 4, sigma: .21 },
  ];
  function noiseSeries() {
    let seed = 142;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    return detectors.map(({lag}) => Float64Array.from({length: count+lag+1},
      () => Math.sqrt(-2*Math.log(rand()))*Math.cos(tau*rand())));
  }
  const noise = noiseSeries();
  const sample = fn => Array.from({length:count+1}, (_,i) => fn(i*duration/count));
  let signal, reference, inferred, tides;
  function buildSignal() {
    const circular = sample(t => orbit(t,0,0,false));
    reference = { plus: circular.map(s => s.plus), cross: circular.map(s => s.cross) };
    const states = sample(t => orbit(t));
    inferred = tides = null;
    signal = { plus: states.map(s => s.plus), cross: states.map(s => s.cross) };
    for (const [k,d] of detectors.entries()) {
      d.strain = noise[k].map((n,i) => {
        const source = states[i-d.lag];
        return d.sigma*n + (source ? d.fp*source.plus + d.fx*source.cross : 0);
      });
    }
    // Align arrival times and solve the weighted two-polarization system
    // independently at every epoch. Smooth only the displayed estimate.
    let pp = 0, px = 0, xx = 0;
    for (const {fp,fx,sigma} of detectors) {
      pp += fp*fp/sigma**2;
      px += fp*fx/sigma**2;
      xx += fx*fx/sigma**2;
    }
    const raw = states.map((_,i) => detectors.reduce((sum,d) =>
      sum + (xx*d.fp-px*d.fx)*d.strain[i+d.lag]/d.sigma**2, 0)/(pp*xx-px*px));
    const kernel = [1,4,6,4,1];
    signal.recovered = raw.map((_,i) =>
      kernel.reduce((sum,k,j) => sum+k*raw[Math.min(count,Math.max(0,i+j-2))],0)/16);
  }

  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function dot(x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, tau);
    ctx.fill();
  }
  function labelAt(str, x, y, color = label, align = "left") {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
  }
  function graph(x, y, width, height, columns, rows) {
    for (let i = 0; i <= columns; i++) {
      const at = x + width * i / columns;
      line(at, y, at, y + height, "#91bbee1c");
    }
    for (let i = 0; i <= rows; i++) {
      const at = y + height * i / rows;
      line(x, at, x + width, at, "#91bbee1c");
    }
  }
  function drawTrace(data, x, y, width, scale, color, t, weight = 1.55) {
    const n = data.length-1, end = Math.round(t*n);
    ctx.strokeStyle = color;
    ctx.lineJoin = "round";
    ctx.lineWidth = weight;
    ctx.beginPath();
    for (let i=0; i<=end; i++) ctx.lineTo(x+width*i/n, y-scale*data[i]);
    ctx.stroke();
  }

  function sweep(t, x, y, width, scale, data, color) {
    drawTrace(data,x,y,width,scale,color+"40",1,1);
    drawTrace(data,x,y,width,scale,color,t);
    if (t<1) dot(x+width*t,y-scale*data[Math.round(t*(data.length-1))],3,color);
  }

  function waveforms(t) {
    const x = .04*w, width = w-2*x, amp = h*.142;
    const compare = active.eccentricity || active.precession || hasTides();
    const baseline = hasTides() ? text("Circular · no tilt or tides","圆轨道，无进动与潮汐")
      : text("Circular, fixed plane","圆轨道，无进动");
    ["plus","cross"].forEach((key,i) => {
      const y = h*(.295+.446*i), color = i ? gold : ice;
      const name = i ? text("Cross  h×","叉偏振  h×") : text("Plus  h₊","加偏振  h₊");
      graph(x,y-amp,width,amp*2,10,2);
      labelAt(name,x,y-amp-14,color);
      if (compare) {
        ctx.setLineDash([3,4]);
        drawTrace(reference[key],x,y,width,amp,"#94aaca96",1,1);
        ctx.setLineDash([]);
      }
      sweep(t,x,y,width,amp,signal[key],color);
    });
    if (compare) {
      const left = x+width-ctx.measureText(baseline).width-2.3*fontSize;
      ctx.setLineDash([3,4]);
      line(left,.153*h-14,left+fontSize*1.6,.153*h-14,"#94aaca");
      ctx.setLineDash([]);
      labelAt(baseline,x+width,.153*h-14,label,"right");
    }
    line(x+width*t,.15*h,x+width*t,.89*h,"#e5f4ff52");
    labelAt(text("Time","时间")+"  →",x+width,.96*h,label,"right");
  }

  function reconstruction(t) {
    const x = w*.085, width = w*.88;
    labelAt(text("Synthetic detector strain","模拟探测器应变"),x,.055*h);
    detectors.forEach((d,i) => {
      const y = (.185+.15*i)*h;
      labelAt("ABC"[i],x-.035*w,y,ice,"right");
      line(x,y,x+width,y,"#90bbdf44");
      const data = d.strain.subarray(0,count+1);
      drawTrace(data,x,y,width,h*.074,"#7abdf943",1,.8);
      drawTrace(data,x,y,width,h*.074,"#86cfff",t,.9);
    });
    const y = .825*h, amp = h*.148;
    graph(x,y-amp,width,2*amp,10,2);
    labelAt(text("Recovered  h₊","重构  h₊"),x,.62*h,gold);
    labelAt(text("Injected  h₊","注入  h₊"),x+width,.62*h,"#d2e9fd","right");
    sweep(t,x,y,width,amp,signal.recovered,gold);
    drawTrace(signal.plus,x,y,width,amp,"#d2e9fdc2",1,1);
  }

  const nx = 61, ny = 45, maxE = .6, maxCone = 32;
  // Uniform prior on the displayed grid. Accumulate a Gaussian likelihood
  // at sparse epochs from the same three data streams as the recovery plot.
  // Only e0 and beta vary; geometry, orbital phase and noise levels are fixed.
  function infer() {
    const likelihood = new Float64Array(nx*ny);
    const frames = [];
    for (let step=0; step<27; step++) {
      const i = Math.round((step+.5)/27*plunge*count/duration);
      for (let k=0; k<likelihood.length; k++) {
        const e = maxE*(k%nx)/(nx-1), beta = maxCone*(1-Math.floor(k/nx)/(ny-1));
        const {plus,cross} = orbit(i*duration/count,e,beta);
        for (const d of detectors) {
          const residual = d.strain[i+d.lag] - d.fp*plus - d.fx*cross;
          likelihood[k] -= .5*(residual/d.sigma)**2;
        }
      }
      if (step%3 === 2) frames.push(posteriorMap(likelihood));
    }
    return frames;
  }

  // Integrate the sorted probability mass, then interpolate the two contour
  // levels along cell edges. Cache the maps once per injection.
  function posteriorMap(logP) {
    const peak = Math.max(...logP);
    const density = logP.map(v => Math.exp(v-peak));
    const ranked = density.slice().sort().reverse();
    const total = ranked.reduce((a,b) => a+b,0);
    const map = document.createElement("canvas");
    map.width = nx;
    map.height = ny;
    const brush = map.getContext("2d");
    const pixels = brush.createImageData(nx,ny);
    for (let i=0; i<density.length; i++) {
      pixels.data.set([64,165,249,Math.round(210*density[i]**.65)],4*i);
    }
    brush.putImageData(pixels,0,0);
    const contours = [.9,.5].map(mass => {
      let accumulated = 0, threshold = 0;
      for (const val of ranked) {
        threshold = val;
        accumulated += val;
        if (accumulated >= mass*total) break;
      }
      const path = new Path2D();
      for (let row=0; row<ny-1; row++) {
        for (let col=0; col<nx-1; col++) {
          const i = row*nx+col;
          const corners = [i,i+1,i+nx+1,i+nx];
          let first = true;
          for (let j=0; j<4; j++) {
            const a = corners[j], b = corners[(j+1)%4];
            if ((density[a]>=threshold) === (density[b]>=threshold)) continue;
            const f = (threshold-density[a])/(density[b]-density[a]);
            const x = a%nx + f*(b%nx-a%nx);
            const y = Math.floor(a/nx) + f*(Math.floor(b/nx)-Math.floor(a/nx));
            if (first) path.moveTo(x,y);
            else path.lineTo(x,y);
            first = !first;
          }
        }
      }
      return path;
    });
    return {map,contours};
  }

  function posterior(t) {
    inferred ??= infer();
    const {map,contours} = inferred[Math.min(inferred.length-1,Math.floor(t*inferred.length))];
    const x = w*.135, y = h*.17, width = w*.82, height = h*.61;
    const dx = width/(nx-1), dy = height/(ny-1);
    graph(x,y,width,height,6,4);
    ctx.drawImage(map,.5,.5,nx-1,ny-1,x,y,width,height);
    const colors = [ice,gold];
    contours.forEach((path,i) => {
      const scaled = new Path2D();
      scaled.addPath(path,new DOMMatrix([dx,0,0,dy,x,y]));
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = 1.6;
      ctx.stroke(scaled);
      const left = x + width*.26*i;
      line(left,.067*h,left+1.25*fontSize,.067*h,colors[i],2);
      labelAt(i ? "50%" : "90%",left+1.65*fontSize,.067*h);
    });
    const marker = (xm,ym) => {
      dot(xm,ym,5.4,"#061324");
      dot(xm,ym,3.1,"#fff6e2");
    };
    marker(x+width*.555,.067*h);
    labelAt(text("Injection","注入值"),x+width*.555+fontSize,.067*h);
    marker(x+width*active.eccentricity/maxE,y+height*(1-active.precession/maxCone));
    ctx.save();
    ctx.font = .84*fontSize+'px "Segoe UI", sans-serif';
    for (let i=0; i<=6; i++) labelAt((i/10).toFixed(1),x+width*i/6,y+height+.068*h,label,"center");
    for (let i=0; i<=4; i++) labelAt(8*i+"°",x-6,y+height*(1-i/4),label,"right");
    ctx.restore();
    labelAt(text("Initial eccentricity  e₀","初始偏心率  e₀"),x+width/2,.95*h,label,"center");
    ctx.save();
    ctx.translate(.025*w,y+height/2);
    ctx.rotate(-Math.PI/2);
    labelAt(text("Cone angle  β","进动锥角  β"),0,0,label,"center");
    ctx.restore();
  }

  let cutaway;
  function makeStar() {
    const T = window.THREE;
    const surface = document.createElement("canvas");
    const context = T && surface.getContext("webgl2", { antialias: true, alpha: true });
    if (!context) return null;
    const renderer = new T.WebGLRenderer({ canvas: surface, context });
    renderer.setSize(460,460,false);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1.24,1.24,1.24,-1.24,.01,12);
    camera.position.set(3, 1.75, 4);
    camera.lookAt(0,0,0);
    const uniforms = { tide: { value: new T.Vector2() } };
    const vertexShader = `
      uniform vec2 tide;
      varying vec3 p, n;
      void main() {
        p = position;
        n = normalMatrix * normal;
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        mat2 strain = mat2(tide.x, tide.y, tide.y, -tide.x);
        eye.xy += strain * eye.xy;
        n.xy -= strain * n.xy;
        n = normalize(n);
        gl_Position = projectionMatrix * eye;
      }`;
    const shell = new T.ShaderMaterial({
      uniforms, vertexShader,
      fragmentShader: `
        varying vec3 p, n;
        void main() {
          float grain = fract(sin(dot(floor(p*125.), vec3(27., 75., 99.)))*725.);
          float flux = sin(dot(p,vec3(4.,32.,2.)) + 2.*sin(p.x*14.)+sin(p.z*12.));
          float light = .48 + .34*dot(normalize(n),normalize(vec3(-.6,.7,.4)));
          vec3 c = vec3(.07,.39,.81)*(light + .26*grain + .07*flux);
          c += pow(1. - abs(n.z), 2.) * vec3(.65,.87,1.);
          gl_FragColor = vec4(c, 1.);
        }`
    });
    const face = new T.ShaderMaterial({
      uniforms, vertexShader, side: T.DoubleSide,
      fragmentShader: `
        varying vec3 p, n;
        void main() {
          float r = length(p);
          vec3 core = mix(vec3(1.,.95,.74), vec3(.86,.45,.21), pow(r,1.4));
          vec3 c = mix(core, vec3(.14,.42,.82), smoothstep(.49,.86,r));
          c += .49*exp(-abs(r-.86)*120.) + .31*exp(-abs(r-.97)*170.);
          gl_FragColor = vec4(c * (.87 + .22*n.x), 1.);
        }`
    });
    const sphere = new T.SphereGeometry(1, 108, 76, Math.PI, 1.5*Math.PI);
    const half = new T.CircleGeometry(1, 90, -Math.PI/2, Math.PI);
    const right = new T.Mesh(half, face);
    right.rotation.y = -Math.PI/2;
    scene.add(new T.Mesh(sphere, shell), new T.Mesh(half, face), right);
    return (a,b) => {
      uniforms.tide.value.set(a,b);
      renderer.render(scene,camera);
      return surface;
    };
  }

  // Integrate a schematic damped oscillator in two sky projections. The
  // trace-free tidal drive scales as separation^-3. Time and response are
  // normalized for display; there is no inference of an equation of state.
  function forcedMode() {
    const omega = 8.6, damping = .075, dt = plunge/count;
    const drive = [], plus = [], cross = [];
    let x=0, y=0, vx=0, vy=0, maxDrive=1e-9, maxMode=1e-9;
    for (let i=0; i<=count; i++) {
      const {tide: strength,sx,sy} = orbit(i*dt);
      const a = strength*(sx*sx-sy*sy), b = strength*2*sx*sy;
      vx += dt*(omega*omega*(a-x) - 2*damping*omega*vx);
      vy += dt*(omega*omega*(b-y) - 2*damping*omega*vy);
      x += dt*vx;
      y += dt*vy;
      drive.push(a);
      plus.push(x);
      cross.push(y);
      maxDrive = Math.max(maxDrive,Math.hypot(a,b));
      maxMode = Math.max(maxMode,Math.hypot(x,y));
    }
    return { drive: drive.map(a=>a/maxDrive), plus: plus.map(a=>a/maxMode), cross: cross.map(a=>a/maxMode) };
  }

  function matter(t) {
    tides ??= forcedMode();
    if (cutaway === undefined) {
      try { cutaway = makeStar(); } catch { cutaway = null; }
    }
    const i = Math.round(count*t);
    const scale = active.source === "nsbh" ? .235 : .19;
    const a = scale*tides.plus[i], b = scale*tides.cross[i];
    const x = w*.232, y = h*.47, r = w*.175;
    const halo = ctx.createRadialGradient(x,y,0,x,y,r*1.32);
    halo.addColorStop(.7,"#4cafff73");
    halo.addColorStop(1,"#2479fb00");
    dot(x,y,r*1.32,halo);
    if (cutaway) {
      const size = r*1.24;
      ctx.drawImage(cutaway(a,b),x-size,y-size,size*2,size*2);
    } else {
      const fill = ctx.createRadialGradient(x,y,0,x,y,r);
      fill.addColorStop(0,"#fff1bd");
      fill.addColorStop(.5,"#db7843");
      fill.addColorStop(1,"#185fa0");
      const strain = Math.hypot(a,b);
      ctx.beginPath();
      ctx.ellipse(x,y,r*(1+strain),r*(1-strain),-.5*Math.atan2(b,a),0,tau);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    labelAt(hasTides() ? text("Tidal deformation","潮汐形变") : text("Tides off","潮汐已关闭"),x,h*.91,label,"center");
    plotPair(t,[tides.drive,tides.plus],[text("Tidal forcing","潮汐驱动"),text("Mode response","振荡模响应")]);
  }

  // Zoom into the same post-merger segment as the hero timeline.
  function ringdown(t) {
    const time = merger+t*(duration-merger);
    const {angle} = orbit(time);
    const x = w*.232, y = h*.47, radius = w*.148;
    const strength = envelope(time);
    const halo = ctx.createRadialGradient(x,y,0,x,y,1.51*radius);
    halo.addColorStop(.59,"#9edcff");
    halo.addColorStop(.71,"#4eabff8c");
    halo.addColorStop(1,"#1c73f000");
    dot(x,y,1.51*radius,halo);
    const gradient = ctx.createLinearGradient(x-radius,y+radius,x+radius,y-radius);
    gradient.addColorStop(0,ice);
    gradient.addColorStop(.5,"#f6faff");
    gradient.addColorStop(1,gold);
    ctx.beginPath();
    ctx.ellipse(x,y,radius*(1+.16*strength),radius*(1-.16*strength),-angle,0,tau);
    ctx.fillStyle = "#010409";
    ctx.fill();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2.1;
    ctx.stroke();
    labelAt(text("Remnant black hole","遗留黑洞"),x,h*.91,label,"center");
    const start = Math.round(merger*count/duration);
    plotPair(t,[signal.plus.slice(start),signal.cross.slice(start)],
      [text("Plus  h₊","加偏振  h₊"),text("Cross  h×","叉偏振  h×")]);
  }

  function plotPair(t, pair, names) {
    const left = w*.487, width = w*.493, amp = h*.148;
    pair.forEach((series,j) => {
      const cy = h*(.3+.445*j), color = j ? gold : ice;
      const name = names[j];
      labelAt(name,left,cy-amp-12,color);
      graph(left,cy-amp,width,2*amp,5,2);
      sweep(t,left,cy,width,amp,series,color);
    });
    line(left+width*t,.15*h,left+width*t,.895*h,"#e8f4ff55");
    labelAt(text("Time","时间")+"  →",left+width,.96*h,label,"right");
  }

  const plots = [waveforms, reconstruction, posterior, t => active.source === "bbh" ? ringdown(t) : matter(t)];
  const sweepMs = 4600;
  function measure() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const ratio = Math.min(2,devicePixelRatio);
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    fontSize = Math.max(11.5, Math.min(w / 34, 15));
    ctx.font = fontSize + 'px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = "middle";
    paint();
  }
  function paint() {
    if (!w || !h) return;
    ctx.clearRect(0,0,w,h);
    plots[topic](Math.min(elapsed/sweepMs,1));
  }
  function step(now) {
    if (previous && now-previous<30) {
      frame = requestAnimationFrame(step);
      return;
    }
    if (previous) elapsed += Math.min(100,now-previous);
    previous = now;
    paint();
    if (elapsed < sweepMs) frame = requestAnimationFrame(step);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (visible && !document.hidden && elapsed < sweepMs) frame = requestAnimationFrame(step);
  }
  function run(manual = false) {
    elapsed = !manual && motion.matches ? sweepMs : 0;
    paint();
    schedule();
  }
  function describe() {
    const vacuum = active.source === "bbh";
    const layout = document.querySelector(".research-layout");
    layout.classList.toggle("vacuum",vacuum);
    layout.classList.toggle("mixed",active.source === "nsbh");
    const labels = [
      text("Simulated polarizations", "模拟引力波的两种偏振"),
      text("Three-detector simulation", "三台探测器联合重构示意"),
      text("Joint posterior · simulated data", "模拟数据的联合后验"),
      vacuum ? text("Ringdown · illustration", "黑洞铃振示意")
        : hasTides() ? text("Driven oscillation · illustration", "潮汐激发振荡模示意")
          : text("Tides off · unforced star", "潮汐关闭 · 无外力驱动"),
    ];
    canvas.setAttribute("aria-label", labels[topic]);
    caption.textContent = labels[topic];
  }
  tabs.forEach((tab,i) => {
    tab.addEventListener("click", () => {
      topic = i;
      tabs.forEach((item,j) => {
        item.setAttribute("aria-expanded", i === j);
        document.getElementById(item.getAttribute("aria-controls")).hidden = i !== j;
      });
      describe();
      run();
    });
    document.getElementById(tab.getAttribute("aria-controls")).hidden = i !== 0;
  });
  replay.addEventListener("click", () => run(true));
  new ResizeObserver(measure).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(canvas);
  document.addEventListener("visibilitychange", schedule);
  document.addEventListener("site:language", () => { describe(); paint(); });
  motion.addEventListener("change", () => run());
  document.addEventListener("binary:change", () => { buildSignal(); describe(); run(); });
  buildSignal();
  describe();
  run();
})();
