(() => {
  const canvas = document.querySelector(".binary");
  const universe = canvas.parentElement;
  const player = document.querySelector(".player");
  const button = player.querySelector(".play");
  const track = player.querySelector("input");
  const trace = player.querySelector(".chirp");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const small = matchMedia("(max-width: 720px)");

  // Leading-order circular inspiral, in display units. Stop before contact.
  // a^4 ∝ t_c - t, dφ/dt ∝ a^(-3/2), h+ ∝ cos(2φ) / a.
  const turns = 10;
  const outer = 1.78;
  const inner = .74;
  const end = 1 - (inner / outer) ** 4;
  const phaseScale = 2 * Math.PI * turns / (1 - (1 - end) ** (5 / 8));
  const phase = u => .28 + phaseScale * (1 - (1 - end * u) ** (5 / 8));
  const radius = u => outer * (1 - end * u) ** .25;
  const strain = u => (inner / radius(u)) * Math.cos(2 * phase(u));
  const duration = 46000;
  const start = (1 - (1 - 2 * Math.PI / phaseScale) ** (8 / 5)) / end;

  const starVertex = `
    varying vec3 point, viewNormal;
    void main() {
      point = normal;
      viewNormal = normalMatrix * normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`;

  const starFragment = `
    varying vec3 point, viewNormal;
    uniform float time, kind;
    float hash(vec3 p) {
      p = fract(p * .1031);
      p += dot(p, p.zyx + 31.32);
      return fract((p.x + p.y) * p.z);
    }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f*f*(3. - 2.*f);
      vec3 v = vec3(0., 1., 0.);
      return mix(mix(mix(hash(i), hash(i+v.yxx), f.x),
                     mix(hash(i+v.xyx), hash(i+v.yyx), f.x), f.y),
                 mix(mix(hash(i+v.xxy), hash(i+v.yxy), f.x),
                     mix(hash(i+v.xyy), hash(i+v.yyy), f.x), f.y), f.z);
    }
    float fbm(vec3 p) {
      float n = 0., a = .53;
      for (int j = 0; j < 4; j++) {
        n += a * noise(p);
        p = p.yzx * 1.93 + vec3(3.7, 8.3, 1.3);
        a *= .51;
      }
      return n;
    }
    void main() {
      vec3 n = normalize(viewNormal);
      vec3 p = normalize(point) * 3.4 + vec3(3. * kind, 0., time * .07);
      float flow = fbm(p);
      float cells = fbm(1.95*p + 2.8*flow);
      float filaments = 1. - abs(2. * fbm(p*2.6 + 1.25*cells) - 1.);
      float heat = clamp(.15 + .51 * cells + .39 * flow + .16 * pow(filaments, 5.), 0., 1.);
      float rim = pow(1. - abs(n.z), 1.7);
      float light = max(0., dot(n, normalize(vec3(-.5, .8, .4))));
      vec3 deep = mix(vec3(.018,.135,.48),vec3(.025,.245,.57),kind);
      vec3 ice = mix(vec3(.22,.68,1.),vec3(.37,.86,1.),kind);
      vec3 base = mix(deep, ice, smoothstep(.31,.74,heat));
      base = mix(base, vec3(.98,1.,1.), smoothstep(.62,.86,heat));
      base *= .62 + .59 * light;
      base += vec3(.38,.65,1.) * rim + vec3(.72,.96,1.) * smoothstep(.25,.79,rim);
      gl_FragColor = vec4(base, 1.);
    }`;

  // Project the flare in the camera plane so the luminous rim follows the sphere.
  const haloVertex = `
    varying vec2 v;
    void main() {
      v = position.xy;
      vec4 eye = modelViewMatrix * vec4(0., 0., 0., 1.);
      eye.xy += v * .406;
      gl_Position = projectionMatrix * eye;
    }`;
  const haloFragment = `
    varying vec2 v;
    uniform float time, kind;
    void main() {
      float r = length(v), a = atan(v.y, v.x);
      float d = max(0., r-1.);
      float rays = .5+.24*sin(a*37. + time*.6 + sin(17.*a)) + .21*sin(91.*a-time);
      vec3 tint = mix(vec3(.07,.39,1.),vec3(.05,.55,1.),kind);
      vec3 light = tint * (.47*exp(-1.22*d) + .15*exp(-.46*d));
      light += vec3(.33,.82,1.) * exp(-6.*d) * (.66 + .45*rays);
      light += vec3(1.,.98,1.) * exp(-23.*d);
      float streak = exp(-abs(v.y)*23.) * exp(-abs(v.x)*.54);
      light += vec3(.31,.65,.95) * .45 * streak;
      light *= (1. - smoothstep(3.,5.5,r)) * smoothstep(.91,1.03,r);
      gl_FragColor = vec4(light, 1.);
    }`;

  // A qualitative embedding diagram, with a retarded m=2 pattern.
  // The grid displacement and tidal bulges are exaggerated for legibility.
  const gridVertex = `
    uniform vec2 center;
    uniform float progress;
    varying vec2 xy;
    varying float crest, nearStar;
    void main() {
      xy = position.xy;
      float r = length(xy);
      float d1 = length(xy-center), d2 = length(xy+center);
      nearStar = min(d1,d2);
      float delay = progress - .047*r;
      float phase = .28 + ${phaseScale.toFixed(8)} * (1. - pow(1. - ${end.toFixed(8)}*delay,.625));
      float angle = atan(xy.y,xy.x+.00001);
      crest = cos(2.*(angle - phase));
      float wave = smoothstep(1.25,3.,r) * crest;
      float depth = -.46/sqrt(.16+d1*d1) - .46/sqrt(.16+d2*d2);
      float z = -.1 + depth + (.118 + .053 * progress)*wave;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(xy, z, 1.);
    }`;
  const gridFragment = `
    varying vec2 xy;
    varying float crest, nearStar;
    void main() {
      float r = length(xy);
      vec2 grid = xy * 4.;
      vec2 pix = max(fwidth(grid), vec2(.0001));
      vec2 edge = abs(fract(grid - .5) - .5) / pix;
      float lines = 1. - smoothstep(.08,1.04,min(edge.x,edge.y));
      float front = .5 + .5 * crest;
      float high = pow(front, 12.) * smoothstep(1.6,2.9,r);
      float well = exp(-max(nearStar-.45,0.)*2.);
      float glow = .02 + .065 * pow(front,3.) + .12 * high + .1 * well;
      float wire = lines * (.135 + .187*front + .52*well);
      vec3 color = glow * vec3(.08,.41,.93) + wire * vec3(.22,.58,.96);
      color += .105 * pow(front,65.) * smoothstep(1.7,3.,r) * vec3(.18,.55,.93);
      color *= (.78+.22*front) * (1.-smoothstep(3.,8.5,r)) * smoothstep(.23,.56,nearStar);
      gl_FragColor = vec4(color, 1.);
    }`;

  // Two swept ribbons follow the same integrated phase as the stars.
  const trailVertex = `
    uniform float orbit, radius, kind;
    varying vec2 v;
    void main() {
      v = uv;
      float dt = uv.x * 3.85;
      float a = orbit - dt + kind*3.14159265;
      float r = ${outer} * pow(pow(radius / ${outer}, 2.5) + dt / ${phaseScale.toFixed(8)}, .4);
      r += (uv.y-.5)*.81;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(r*cos(a),r*sin(a),0.,1.);
    }`;
  const trailFragment = `
    varying vec2 v;
    uniform float time, kind;
    void main() {
      float x = v.x, y = v.y-.5;
      float curl = sin(x*13.+time*.68) * .022;
      float d = abs(y + curl);
      float thread = exp(-d*78.) + .52*exp(-abs(y - .055 + curl*.7)*150.);
      thread += .32*exp(-abs(y + .082 - curl*2.)*96.);
      thread += .14*exp(-abs(y-.14+sin(x*8.+time*.38)*.06)*100.);
      float filaments = .55 + .45*sin(275.*y + sin(75.*y + 15.*x) + 2.*sin(x*11. + time*.3));
      float haze = exp(-abs(y)*8.) * (.55 + .35*filaments);
      vec3 c = mix(vec3(.15,.43,1.),vec3(.18,.68,1.),kind);
      vec3 rgb = haze*c*1.22 + thread*vec3(.72,.92,1.);
      gl_FragColor = vec4(rgb * pow(1.-x,1.25) * 1.48,1.);
    }`;

  function buildScene(context) {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ canvas, context });
    renderer.debug.onShaderError = (gl, program, vert, frag) => {
      throw new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vert), gl.getShaderInfoLog(frag)].join("\n"));
    };
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(28, 1, .1, 45);
    camera.up.set(0, 0, 1);

    const uniforms = {
      progress: { value: 0 }, time: { value: 0 }, orbit: { value: 0 },
      radius: { value: 0 }, center: { value: new T.Vector2() }
    };
    function mesh(geometry, vert, frag, kind = 0, luminous = true) {
      const material = new T.ShaderMaterial({
        uniforms: { ...uniforms, kind: { value: kind } },
        vertexShader: vert,
        fragmentShader: frag,
        ...(luminous && { transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })
      });
      material.forceSinglePass = true;
      const item = new T.Mesh(geometry, material);
      item.frustumCulled = false;
      scene.add(item);
      return item;
    }

    const resolution = small.matches ? 142 : 218;
    mesh(new T.PlaneGeometry(17, 17, resolution, resolution), gridVertex, gridFragment);
    const sphere = new T.SphereGeometry(.406, 64, 44);
    const quad = new T.PlaneGeometry(11, 11);
    const band = new T.PlaneGeometry(1, 1, 150, 1);
    const stars = [0, 1].map(i => {
      mesh(band, trailVertex, trailFragment, i);
      return {
        star: mesh(sphere, starVertex, starFragment, i, false),
        halo: mesh(quad, haloVertex, haloFragment, i)
      };
    });

    function resize(quality) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, small.matches ? 1.4 : 1.65, Math.sqrt(1700000 / (w*h))) * quality;
      renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
      camera.aspect = w / h;
      const span = Math.max(5.65, (small.matches ? 9.25 : 10.45) / camera.aspect);
      camera.fov = 360 / Math.PI * Math.atan(span / 28);
      camera.updateProjectionMatrix();
    }

    function render(u, pointer) {
      const r = radius(u), a = phase(u);
      const tide = .115 * (inner / r) ** 3;
      uniforms.progress.value = u;
      uniforms.time.value = u * duration / 1000;
      uniforms.orbit.value = a;
      uniforms.radius.value = r;
      uniforms.center.value.set(r * Math.cos(a), r * Math.sin(a));
      stars.forEach(({ star, halo }, i) => {
        const sign = i ? -1 : 1;
        star.position.set(sign * uniforms.center.value.x, sign * uniforms.center.value.y, 0);
        star.rotation.z = a;
        star.scale.set(1 + tide, 1 / Math.sqrt(1 + tide), 1 / Math.sqrt(1 + tide));
        halo.position.copy(star.position);
      });

      const elevation = .52 + pointer.y * .07;
      const azimuth = pointer.x * .095;
      const distance = 14 * Math.cos(elevation);
      camera.position.set(distance * Math.sin(azimuth), -distance * Math.cos(azimuth), 14 * Math.sin(elevation) - .29);
      camera.lookAt(0, 0, -.29);
      camera.rotateZ(-.19 + pointer.x * .025);
      renderer.render(scene, camera);
    }
    return { render, resize };
  }

  // Pre-render the complete chirp when the layout changes. Only the locator moves.
  const chart = trace.getContext("2d");
  const plot = document.createElement("canvas");
  const pad = 6;
  const waveY = u => trace.clientHeight * (.5 - .42 * strain(u));
  function plotStrain() {
    const w = trace.clientWidth, h = trace.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    trace.width = plot.width = Math.round(w * dpr);
    trace.height = plot.height = Math.round(h * dpr);
    const ctx = plot.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#99c8ea44";
    ctx.fillRect(0, h/2, w, .75);
    const ink = ctx.createLinearGradient(0, 0, w, 0);
    ink.addColorStop(0, "#709fc2");
    ink.addColorStop(.55, "#8cdcff");
    ink.addColorStop(.88, "#c9ecff");
    ink.addColorStop(1, "#ffcc91");
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.35;
    ctx.lineJoin = "round";
    ctx.shadowBlur = 6;
    ctx.shadowColor = "#6ab4ff60";
    ctx.beginPath();
    for (let i = 0; i <= 1500; i++) {
      const u = i / 1500;
      ctx.lineTo(pad + u * (w - 2*pad), waveY(u));
    }
    ctx.stroke();
    chart.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function cursor(u) {
    const w = trace.clientWidth, h = trace.clientHeight;
    const x = pad + (w - 2*pad) * u;
    chart.clearRect(0, 0, w, h);
    chart.drawImage(plot, 0, 0, w, h);
    chart.fillStyle = "#fbd29880";
    chart.fillRect(x-.5, 3, 1, h-6);
    chart.save();
    chart.fillStyle = "#ffdb9e";
    chart.shadowColor = "#ffbc5c";
    chart.shadowBlur = 9;
    chart.beginPath();
    chart.arc(x, waveY(u), 3.4, 0, 2*Math.PI);
    chart.fill();
    chart.restore();
    track.value = Math.round(u * 1000);
    track.setAttribute("aria-valuetext", Math.round(100*u) + "%");
  }

  function animate(scene) {
    let playing = !motion.matches;
    let visible = false, lost = false;
    let progress = start, previous = 0, frame = 0;
    let quality = 1, slowFrames = 0;
    const pointer = { x: 0, y: 0 }, target = { x: 0, y: 0 };

    function draw() {
      scene.render(progress, pointer);
      cursor(progress);
    }
    function tick(now) {
      frame = requestAnimationFrame(tick);
      const interval = small.matches ? 1000/30 : 1000/60;
      const elapsed = previous ? now - previous : 0;
      if (previous && elapsed < interval - 1) return;
      previous = now;
      // Reduce the pixel budget first. If rendering remains slow, keep the
      // current frame and the interactive controls instead of forcing playback.
      slowFrames = elapsed > 58 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 18) {
        slowFrames = 0;
        if (quality === 1) {
          quality = .68;
          resize();
        } else {
          playing = false;
          sync();
          return;
        }
      }
      progress += Math.min(elapsed, 100) / duration;
      if (progress >= 1) progress -= 1;
      // Fade briefly at the cut between the end of one inspiral and the next.
      const fade = Math.min(1, progress * 80, (1 - progress) * 80);
      canvas.style.opacity = fade;
      pointer.x += (target.x - pointer.x) * .065;
      pointer.y += (target.y - pointer.y) * .065;
      draw();
    }
    function sync() {
      cancelAnimationFrame(frame);
      previous = 0;
      slowFrames = 0;
      if (visible && playing && !document.hidden && !lost) frame = requestAnimationFrame(tick);
      const zh = document.documentElement.lang === "zh-CN";
      const label = playing ? (zh ? "暂停动画" : "Pause animation") : (zh ? "播放动画" : "Play animation");
      button.classList.toggle("paused", !playing);
      button.setAttribute("aria-label", label);
      button.title = label;
      track.setAttribute("aria-label", zh ? "调整旋近进度" : "Scrub through the inspiral");
      track.title = zh ? "拖动查看旋近过程" : "Drag to explore the inspiral";
      if (!playing) canvas.style.opacity = 1;
    }
    function resize() {
      if (lost || !canvas.clientWidth) return;
      scene.resize(quality);
      plotStrain();
      draw();
    }

    player.hidden = false;
    resize();
    universe.classList.add("ready");
    new ResizeObserver(resize).observe(universe);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(universe);
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("site:language", sync);
    motion.addEventListener("change", () => { playing = !motion.matches; sync(); });
    canvas.addEventListener("webglcontextlost", () => {
      lost = true;
      player.hidden = true;
      universe.classList.replace("ready", "static");
      sync();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      lost = false;
      player.hidden = false;
      universe.classList.replace("static", "ready");
      resize();
      sync();
    });
    button.addEventListener("click", () => { playing = !playing; sync(); });
    track.addEventListener("input", () => {
      playing = false;
      progress = track.valueAsNumber / 1000;
      sync();
      draw();
    });
    universe.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || motion.matches) return;
      const rect = canvas.getBoundingClientRect();
      target.x = 2 * (event.clientX - rect.left) / rect.width - 1;
      target.y = 2 * (event.clientY - rect.top) / rect.height - 1;
    });
    universe.addEventListener("pointerleave", () => { target.x = target.y = 0; });
    sync();
  }

  try {
    const context = window.THREE && canvas.getContext("webgl2", {
      antialias: true, alpha: false, powerPreference: "low-power"
    });
    if (context) {
      animate(buildScene(context));
    } else {
      universe.classList.add("static");
    }
  } catch (error) {
    console.warn("Showing the static inspiral.", error);
    universe.classList.add("static");
    player.hidden = true;
  }
})();
