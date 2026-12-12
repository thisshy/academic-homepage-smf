(() => {
  const canvas = document.querySelector(".binary");
  const universe = canvas.parentElement;
  const player = document.querySelector(".player");
  const button = player.querySelector(".play");
  const track = player.querySelector("input");
  const trace = player.querySelector(".chirp");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const small = matchMedia("(max-width: 720px)");

  // Display seconds, not a physical time scale. The inspiral uses the
  // leading circular solution; contact and the surviving remnant are schematic.
  const plunge = 9.4, merger = 10, duration = 14;
  const outer = 1.78, inner = .74;
  const end = 1 - (inner / outer) ** 4;
  const phaseScale = 11 * Math.PI / (1 - (1 - end) ** (5 / 8));
  const initialPhase = .28;
  const approach = t => initialPhase + phaseScale * (1 - (1 - end * t / plunge) ** (5 / 8));
  const delta = merger - plunge;
  const omega = phaseScale * (5 / 8) * end / plunge * (1 - end) ** (-3 / 8);
  // Match angular velocity at both joins and put the h+ maximum at merger.
  const acceleration = 2 * (13 * Math.PI - approach(plunge) - omega * delta) / delta ** 2;
  const remnantOmega = omega + acceleration * delta;
  const damping = 1.15;
  const smooth = (a, b, x) => {
    const v = Math.max(0, Math.min(1, (x-a)/(b-a)));
    return v * v * (3 - 2*v);
  };
  function phase(t) {
    if (t < plunge) return approach(t);
    const s = Math.min(t, merger) - plunge;
    return approach(plunge) + omega*s + .5*acceleration*s*s + remnantOmega*Math.max(0, t-merger);
  }
  function radius(t) {
    if (t < plunge) return outer * (1 - end*t/plunge) ** .25;
    const u = Math.min(1, (t-plunge)/delta);
    const speed = inner*end / (4*plunge*(1-end));
    return (1-u)**2 * (inner*(1+2*u) - delta*speed*u);
  }
  const envelope = t => Math.exp(-Math.max(0, t-merger)/damping);
  function strain(u) {
    const t = duration*u;
    const amplitude = t < plunge ? .76*inner/radius(t) : .76 + .24*smooth(plunge,merger,t);
    return amplitude * envelope(t) * Math.cos(2*phase(t));
  }

  const stageLabels = [
    ["Binary neutron stars · Inspiral", "双中子星 · 旋近"],
    ["Binary neutron stars · Merger", "双中子星 · 并合"],
    ["Post-merger · Oscillating remnant", "并合后 · 中子星遗迹振荡"],
  ];
  const label = player.querySelector(".player-label");
  function showStage(t) {
    const stage = t < plunge ? 0 : t < merger ? 1 : 2;
    const caption = stageLabels[stage][document.documentElement.lang === "zh-CN" ? 1 : 0];
    if (label.textContent !== caption) label.textContent = caption;
  }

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

      // Heat both surfaces before the rotating remnant envelops the cores.
      float age = time - ${merger.toFixed(1)};
      float hot = kind > 1.5 ? 1. : smoothstep(-.37,-.13,age);
      float lobes = (point.x*point.x - point.y*point.y) * exp(-max(0.,age)/${damping});
      vec3 warm = mix(vec3(.5,.08,.02), vec3(1.,.54,.13), smoothstep(.33,.7,heat+.07*lobes));
      warm = mix(warm,vec3(1.,.91,.62),smoothstep(.61,.85,heat));
      warm *= .91 + .18*light;
      warm += vec3(1.,.82,.43)*rim + vec3(.64,.8,1.)*smoothstep(.32,.82,rim);
      gl_FragColor = vec4(mix(base,warm,hot), 1.);
    }`;

  // Factor the projected ellipsoid's covariance to make the halo follow its rim.
  const haloVertex = `
    varying vec2 v;
    uniform float size;
    void main() {
      vec2 offset = position.xy * size;
      mat3 axes = transpose(mat3(modelViewMatrix));
      float xx = length(axes[0]);
      float yx = dot(axes[0],axes[1]) / xx;
      float yy = sqrt(dot(axes[1],axes[1]) - yx*yx);
      v.x = offset.x / xx;
      v.y = (offset.y - yx*v.x) / yy;
      vec4 eye = modelViewMatrix * vec4(0., 0., 0., 1.);
      eye.xy += offset * .406;
      gl_Position = projectionMatrix * eye;
    }`;
  const haloFragment = `
    varying vec2 v;
    uniform float time, kind, intensity;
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
      light *= (1. - smoothstep(3.,5.5,r)) * smoothstep(.78,.97,r);
      float hot = kind > 1.5 ? 1. : smoothstep(-.37,-.13,time-${merger.toFixed(1)});
      light = mix(light,light.bgr*vec3(1.08,.97,.84),hot);
      gl_FragColor = vec4(light * intensity, 1.);
    }`;

  // A qualitative embedding diagram, with a retarded m=2 pattern.
  // The grid displacement and tidal bulges are exaggerated for legibility.
  const gridVertex = `
    uniform vec2 center;
    uniform float time;
    varying vec2 xy;
    varying float crest, nearStar;
    void main() {
      xy = position.xy;
      float r = length(xy);
      float d1 = length(xy-center), d2 = length(xy+center);
      nearStar = min(d1,d2);
      float t = time - .64*r;
      float late = max(0., t-${merger.toFixed(1)});
      float s = max(0., min(t,${merger.toFixed(1)})-${plunge});
      float tau = min(1., t/${plunge});
      float phase = ${initialPhase} + ${phaseScale.toFixed(8)} * (1. - pow(1. - ${end.toFixed(8)}*tau,.625))
          + s*(${omega.toFixed(8)} + .5*${acceleration.toFixed(8)}*s) + ${remnantOmega.toFixed(8)}*late;
      float angle = atan(xy.y,xy.x+.00001);
      crest = cos(2.*(angle - phase)) * exp(-late/${damping});
      float wave = smoothstep(1.25,3.,r) * crest;
      float core = .16 + .24 * smoothstep(${plunge},${merger.toFixed(1)},time);
      float depth = -.46/sqrt(core+d1*d1) - .46/sqrt(core+d2*d2);
      float z = -.1 + depth + (.118 + .045*tau - .078*smoothstep(.76,1.,tau))*wave;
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
      float fade = 1. - smoothstep(${plunge},${merger.toFixed(1)},time);
      gl_FragColor = vec4(rgb * pow(1.-x,1.25) * 1.48 * fade,1.);
    }`;

  // Spiral debris in the orbital plane. The luminous arms shear as the
  // inner material rotates faster; the brief outward pulse is tied to contact.
  const debrisVertex = `
    varying vec2 p;
    void main() {
      p = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, -.09, 1.);
    }`;
  const debrisFragment = `
    varying vec2 p;
    uniform float time;
    void main() {
      float age = time - ${merger.toFixed(1)};
      float r = length(p);
      float angle = atan(p.y,p.x+.00001);
      float lag = max(0.,age+.28);
      float sweep = 3.8*lag / pow(r+.32, 1.5);
      float a = angle - sweep + 3.7*r;
      float arm = pow(.5+.5*cos(2.*a),3.);
      float filaments = .5 + .5*cos(91.*r + 3.*sin(4.*a) + 8.*a + 1.8*sin(43.*r - 3.*a));
      float ring = exp(-3.6*abs(r-.83-.046*sin(2.*a)));
      float extent = 1. - smoothstep(.4+3.8*lag,1.15+4.4*lag,r);
      float spiral = arm * exp(-1.22*max(0.,r-1.)) * (.58 + .42*exp(-lag));
      float fine = .49 + .25*filaments + .47*pow(filaments,7.);
      vec3 amber = vec3(1.,.54,.19), blue = vec3(.14,.53,1.);
      vec3 c = mix(amber,blue,smoothstep(.85,1.62,r)) * (ring*.64+spiral*.81)*fine;
      c += vec3(1.,.9,.65)*pow(ring,4.)*.52;
      c *= smoothstep(.35,.72,r)*extent;
      float pulse = exp(-abs(r-.59-lag*2.9)*8.) * exp(-lag*1.9);
      c += vec3(1.,.74,.41)*pulse*.56;
      gl_FragColor = vec4(c * smoothstep(-.34,.04,age) * (1.-smoothstep(3.,4.35,r)),1.);
    }`;

  // Seed coordinates are fixed so play, pause and reverse scrubbing agree.
  const dustVertex = `
    uniform float time, pixelScale;
    varying vec3 color;
    void main() {
      float age = max(0.,time-${merger.toFixed(1)}+.26);
      float stream = position.x > .5 ? 3.14159265 : 0.;
      float seed = fract(position.x*2.);
      float drift = 1. - exp(-age*(1.5+seed));
      float r = .46 + (.23 + 2.35*seed*seed)*drift + .24*position.y;
      float angle = stream + 3.8*age/pow(r+.32,1.5) - 3.7*r + (position.z-.5)*(.7+.68*age);
      float z = (position.y-.5)*(.23 + .52*seed*drift)*sin(12.*seed+age*2.);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(r*cos(angle),r*sin(angle),z,1.);
      gl_PointSize = pixelScale * (1. + 2.1*pow(position.z,7.));
      color = mix(vec3(1.,.65,.37),vec3(.41,.73,1.),smoothstep(.94,1.85,r));
      color *= (.21 + .72*position.z) * smoothstep(0.,.62,age) * exp(-age*.21);
    }`;
  const dustFragment = `
    varying vec3 color;
    void main() {
      float glow = max(0.,1. - length(gl_PointCoord-.5)*2.);
      gl_FragColor = vec4(color*glow*glow,1.);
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
      pixelScale: { value: 1 }, time: { value: 0 }, orbit: { value: 0 },
      radius: { value: 0 }, center: { value: new T.Vector2() }
    };
    function mesh(geometry, vert, frag, kind = 0, luminous = true, ObjectType = T.Mesh) {
      const material = new T.ShaderMaterial({
        uniforms: { ...uniforms, kind: { value: kind }, size: { value: 1 }, intensity: { value: 1 } },
        vertexShader: vert,
        fragmentShader: frag,
        ...(luminous && { transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })
      });
      material.forceSinglePass = true;
      const item = new ObjectType(geometry, material);
      item.frustumCulled = false;
      scene.add(item);
      return item;
    }

    const resolution = small.matches ? 142 : 218;
    mesh(new T.PlaneGeometry(17, 17, resolution, resolution), gridVertex, gridFragment);
    const sphere = new T.SphereGeometry(.406, 64, 44);
    const quad = new T.PlaneGeometry(11, 11);
    const band = new T.PlaneGeometry(1, 1, 150, 1);
    function body(kind) {
      const star = mesh(sphere, starVertex, starFragment, kind, false);
      const halo = mesh(quad, haloVertex, haloFragment, kind);
      return (x,y,angle,scale,elongation,flattening,light) => {
        star.visible = halo.visible = scale > .005;
        star.position.set(x,y,0);
        star.rotation.z = angle;
        const eq = scale / Math.sqrt(flattening);
        star.scale.set(eq*elongation, eq/elongation, scale*flattening);
        halo.position.copy(star.position);
        halo.rotation.z = angle;
        halo.scale.copy(star.scale);
        halo.material.uniforms.size.value = scale;
        halo.material.uniforms.intensity.value = light;
      };
    }
    const stars = [body(0), body(1)];
    const remnant = body(2);
    const trails = [0,1].map(i => mesh(band,trailVertex,trailFragment,i));
    const debris = mesh(new T.PlaneGeometry(9,9), debrisVertex, debrisFragment);
    const grains = new T.BufferGeometry();
    let seed = 2412;
    const samples = Float32Array.from({ length: (small.matches ? 1200 : 2700)*3 },
      () => (seed = seed*16807 % 2147483647)/2147483647);
    grains.setAttribute("position", new T.Float32BufferAttribute(samples,3));
    const dust = mesh(grains,dustVertex,dustFragment,0,true,T.Points);

    function resize(quality) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, small.matches ? 1.4 : 1.65, Math.sqrt(1700000 / (w*h))) * quality;
      uniforms.pixelScale.value = ratio * Math.min(1,w/810);
      renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
      camera.aspect = w / h;
      const span = Math.max(5.65, (small.matches ? 9.25 : 10.45) / camera.aspect);
      camera.fov = 360 / Math.PI * Math.atan(span / 28);
      camera.updateProjectionMatrix();
    }

    function render(u, pointer) {
      const t = u*duration;
      const r = radius(t), a = phase(t);
      const age = t-merger;
      const fuse = smooth(-.35,-.04,age);
      const tide = .115 * (inner / Math.max(inner,r)) ** 3;
      const core = 1 - smooth(-.26,.02,age);
      uniforms.time.value = t;
      uniforms.orbit.value = a;
      uniforms.radius.value = r;
      const x = r*Math.cos(a), y = r*Math.sin(a);
      uniforms.center.value.set(x,y);
      stars.forEach((place,i) => {
        const sign = i ? -1 : 1;
        place(sign*x,sign*y,a,core,1+tide,1,1-fuse);
        trails[i].visible = t < merger;
      });
      // A possible outcome: a rotating, oblate neutron star. Its m=2
      // deformation decays with the same envelope as the post-merger strain.
      const decay = envelope(t);
      const pulse = 1 + .046*decay*Math.cos(14*age);
      const flare = Math.exp(-((age+.09)**2)/.061);
      remnant(0,0,a,Math.cbrt(2*fuse)*pulse,1+.185*decay,.88,fuse*(.76+.73*flare));
      debris.visible = dust.visible = age > -.34;
      camera.zoom = 1 + .31*smooth(plunge-1,merger+.5,t);
      camera.updateProjectionMatrix();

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
    const peak = merger/duration;
    ink.addColorStop(peak-.16, "#8cdcff");
    ink.addColorStop(peak-.03, "#c9ecff");
    ink.addColorStop(peak, "#ffcd88");
    ink.addColorStop(peak+.12, "#ffc584");
    ink.addColorStop(1, "#91b4d4");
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
    showStage(u * duration);
    track.value = Math.round(u * 1000);
    track.setAttribute("aria-valuetext", Math.round(100*u) + "%");
  }

  function animate(scene) {
    let playing = !motion.matches;
    let visible = false, lost = false;
    let progress = 0, previous = 0, frame = 0, looped = false;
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
      progress += Math.min(elapsed, 100) / (duration * 1000);
      if (progress >= 1) {
        progress -= 1;
        looped = true;
      }
      // Cross the loop boundary only after the remnant has settled.
      canvas.style.opacity = Math.min(1, looped ? progress*38 : 1, (1-progress)*30);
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
      showStage(progress * duration);
      track.setAttribute("aria-label", zh ? "调整双中子星并合进度" : "Scrub through the merger");
      track.title = zh ? "拖动查看旋近、并合和并合后阶段" : "Drag to explore the inspiral, merger and remnant";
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
