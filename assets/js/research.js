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

  // All four illustrations use synthetic, dimensionless examples.
  let seed = 142;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(tau * rand());
  const noise = Array.from({ length: 640 }, normal);
  const cloud = Array.from({ length: 1350 }, () => [normal(), normal()]);
  const amplitude = u => (.022 / (1.022 - u)) ** .25;
  const angle = u => tau * 15 * (1 - (1 - .978 * u) ** .625);
  const plus = u => amplitude(u) * Math.cos(angle(u));
  const cross = u => amplitude(u) * Math.sin(angle(u));
  const observed = noise.map((value, i) => plus(i / (noise.length - 1)) + .4 * value);
  // Least-squares fit of just the amplitude for a known template.
  const fit = observed.reduce((sum, v, i) => sum + v * plus(i / (noise.length-1)), 0)
    / observed.reduce((sum, _, i) => sum + plus(i / (noise.length-1)) ** 2, 0);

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
  function plot(x, width, y, height, fn, color, count, weight = 1.7) {
    ctx.strokeStyle = color;
    ctx.lineJoin = "round";
    ctx.lineWidth = weight;
    ctx.beginPath();
    for (let i = 0; i <= count; i++) {
      ctx.lineTo(x + width * (i/count), y - height * fn(i/count, i));
    }
    ctx.stroke();
  }

  function waveforms(t) {
    const noisy = topic === 1, x = w * .035, width = w - 2*x;
    const names = noisy ? [text("Noisy strain", "含噪应变"), text("Template fit", "模板拟合")]
      : [text("Plus polarization  h₊", "加偏振  h₊"), text("Cross polarization  h×", "叉偏振  h×")];
    [ice, gold].forEach((color, i) => {
      const y = h * (.286 + .449*i), amp = .144*h;
      graph(x, y - amp, width, amp*2, 10, 2);
      labelAt(names[i], x, y - amp - 11, color);
      const data = noisy ? (i ? u => fit * plus(u) : (_, j) => observed[j]) : (i ? cross : plus);
      const n = noisy && !i ? noise.length - 1 : 900;
      const scale = noisy && !i ? amp * .61 : amp;
      plot(x, width, y, scale, data, color + "38", n, 1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, x + width*t, h);
      ctx.clip();
      plot(x, width, y, scale, data, color, n, noisy && !i ? 1 : 1.7);
      ctx.restore();
      if (t < 1) dot(x + width*t, y - scale * data(t, Math.round(t*n)), 3.2, color);
    });
    labelAt(text("Time", "时间") + "  →", x + width, h*.96, label, "right");
  }

  function posterior(t) {
    const x = w * .13, y = h * .1, width = w * .8, height = h * .75;
    graph(x, y, width, height, 8, 6);
    line(x, y, x, y+height, "#91bbee77");
    line(x, y+height, x+width, y+height, "#91bbee77");
    labelAt(text("Primary mass", "主星质量") + "  m₁", x+width, h*.958, label, "right");
    ctx.save();
    ctx.translate(x - fontSize * 1.65, y);
    ctx.rotate(-Math.PI/2);
    labelAt(text("Secondary mass", "伴星质量") + "  m₂", 0, 0, label, "right");
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    // Curved anti-correlation with known enclosed probabilities in latent space.
    function project(a,b) {
      return [x + width*(.5 + .173*a), y + height*(.54 + .137*a + .090*b - .019*a*a)];
    }
    for (let i = 0; i < cloud.length*t; i++) {
      const [a,b] = cloud[i];
      dot(...project(a,b), 1.35, "#69c2ff55");
    }
    ctx.globalAlpha = Math.min(1,t*2);
    [ .9, .5 ].forEach((fraction, i) => {
      const r = Math.sqrt(-2 * Math.log(1 - fraction));
      ctx.beginPath();
      for (let j = 0; j <= 200; j++) ctx.lineTo(...project(r*Math.cos(tau*j/200), r*Math.sin(tau*j/200)));
      ctx.lineWidth = 1.65;
      ctx.strokeStyle = i ? gold : ice;
      ctx.fillStyle = i ? "#ffda9421" : "#65baff22";
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
    [ "50%", "90%" ].forEach((name, i) => {
      const left = x + width - fontSize * 4;
      const top = y + fontSize * (1.35 + 1.55*i);
      line(left, top, left+fontSize*1.3, top, i ? ice : gold, 2);
      labelAt(name, left + fontSize*1.8, top);
    });
  }

  // Render the sphere and two radial faces once. During the density sweep
  // the cached cutaway can be composited with the P(ρ) curve on a 2D canvas.
  let cutaway;
  function makeStar() {
    const T = window.THREE;
    const surface = document.createElement("canvas");
    const context = T && surface.getContext("webgl2", { antialias: true, alpha: true });
    if (!context) return null;
    const renderer = new T.WebGLRenderer({ canvas: surface, context });
    renderer.setSize(640, 640, false);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 12);
    camera.position.set(3, 1.75, 4);
    camera.lookAt(0,0,0);
    const vertexShader = `
      varying vec3 p, n;
      void main() {
        p = position;
        n = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`;
    const shell = new T.ShaderMaterial({
      vertexShader,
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
      vertexShader, side: T.DoubleSide,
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
    renderer.render(scene,camera);
    const image = document.createElement("canvas");
    image.width = image.height = 640;
    image.getContext("2d").drawImage(surface,0,0);
    sphere.dispose();
    half.dispose();
    face.dispose();
    shell.dispose();
    renderer.dispose();
    return image;
  }

  function matter(t) {
    if (cutaway === undefined) {
      try { cutaway = makeStar(); } catch { cutaway = null; }
    }
    const x = .24*w, y = .47*h, r = w*.192;
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r*1.23);
    halo.addColorStop(.79, "#4cafff60");
    halo.addColorStop(1, "#2479fb00");
    dot(x, y, 1.23*r, halo);
    if (cutaway) ctx.drawImage(cutaway, x-r, y-r, r*2, r*2);
    else {
      const fill = ctx.createRadialGradient(x,y,0,x,y,r);
      fill.addColorStop(0,"#fff1bd");
      fill.addColorStop(.5,"#db7843");
      fill.addColorStop(.86,"#4b97d5");
      fill.addColorStop(1,"#123986");
      dot(x,y,r,fill);
    }
    const left = w*.565, top = h*.21, width = w*.39, height = h*.54;
    graph(left,top,width,height,4,4);
    labelAt(text("Pressure", "压强") + "  P", left, top - fontSize*1.3);
    labelAt(text("Density", "密度") + "  ρ", left + width, top + height + 24, label, "right");
    plot(left,width,top+height,height,u => u*u,ice,160,2);
    const z = t, px = left+width*z, py = top+height*(1-z*z);
    line(px,py,px,top+height,"#ffc7838c");
    dot(px,py,4.2,gold);
    // On the exposed radial face, increasing density corresponds to smaller radii.
    const s = (1-z)*r;
    const ax = x+s*.8, ay = y+s*.198;
    line(ax,ay,x+r*.64,h*.86,"#f9e7c39c");
    dot(ax,ay,4.8,"#192333");
    dot(ax,ay,3.4,gold);
    labelAt(text("Crust → core","星壳 → 核心"), x, h*.9, gold, "center");
  }

  const plots = [waveforms, waveforms, posterior, matter];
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
    plots[topic](Math.min(elapsed/2700,1));
  }
  function step(now) {
    if (previous) elapsed += Math.min(100,now-previous);
    previous = now;
    paint();
    if (elapsed < 2700) frame = requestAnimationFrame(step);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (visible && !document.hidden && elapsed < 2700) frame = requestAnimationFrame(step);
  }
  function run(manual = false) {
    elapsed = !manual && motion.matches ? 2700 : 0;
    paint();
    schedule();
  }
  function describe() {
    const labels = [
      text("Polarizations of a model waveform", "模型波形的两种偏振"),
      text("Signal recovery in simulated noise", "模拟噪声中的信号恢复"),
      text("Illustrative mass posterior", "双星质量后验分布示意"),
      text("Schematic equation of state", "中子星结构与状态方程示意"),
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
  describe();
  run();
})();
