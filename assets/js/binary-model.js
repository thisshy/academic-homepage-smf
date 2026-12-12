// A shared, dimensionless teaching model. Seconds are playback time.
// The circular chirp sets the mean longitude and secular separation.
// The plunge and post-merger oscillation are illustrative continuations.
const binaryModel = (() => {
  const plunge = 9.4, merger = 10, duration = 14;
  const outer = 1.78, inner = .74;
  const end = 1 - (inner / outer) ** 4;
  const phaseScale = 11 * Math.PI / (1 - (1 - end) ** (5 / 8));
  const initialPhase = .28;
  const approach = t => initialPhase + phaseScale * (1 - (1 - end * t / plunge) ** (5 / 8));
  const delta = merger - plunge;
  const omega = phaseScale * (5 / 8) * end / plunge * (1 - end) ** (-3 / 8);
  // Match angular velocity at both joins of the reference chirp.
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
  // The clock is common to all scenes. These normalized phase offsets,
  // damping times and display radii are illustrative, not fitted parameters.
  const sources = {
    bns:  { name: ["Binary neutron stars", "双中子星"], offset: 0, decay: damping, speed: 1, arms: [1, 1] },
    bbh:  { name: ["Binary black holes", "双黑洞"], offset: -3, decay: .62, speed: .77, arms: [.9, 1.1] },
    nsbh: { name: ["Neutron star–black hole", "中子星–黑洞"], offset: -1, decay: .51, speed: .86, arms: [.46, 1.23] }
  };
  const hasTides = () => active.source !== "bbh" && active.tides;
  const disruption = (t, tidal = hasTides()) =>
    active.source === "nsbh" && tidal ? smooth(8.75, 9.86, t) : 0;
  function envelope(t, tidal = hasTides()) {
    const age = Math.max(0, t-merger);
    return (1 - .96*disruption(t,tidal)) * Math.exp(-age/sources[active.source].decay);
  }

  const elevation = .52;
  const degree = Math.PI / 180;
  const defaults = { source: "bns", eccentricity: .32, precession: 16, tides: true };
  const active = { ...defaults };

  // Solve Kepler's equation for instantaneous osculating elements. Eccentricity
  // decreases with the semi-major axis and tapers to zero before the plunge.
  function orbit(t, e0 = active.eccentricity, cone = active.precession, tidal = hasTides()) {
    const a = radius(t);
    const e = e0 * Math.min(1, a/outer) ** (19/12) * (1-smooth(.76*plunge,plunge,t));
    const source = sources[active.source];
    const age = Math.max(0,t-merger);
    // Accumulate the tide-induced phase change near contact. Smooth the
    // transition from the orbital frequency into the remnant oscillation.
    const advance = tidal ? (active.source === "nsbh" ? 1.2 : .86)*smooth(5,merger,t)**3 : 0;
    const longitude = phase(t) + source.offset*Math.PI*smooth(0,merger,t) + advance
      + (source.speed-1)*remnantOmega*(age-.15*(1-Math.exp(-age/.15)));
    const peri = initialPhase - Math.PI;
    const mean = longitude - peri;
    let E = mean;
    if (e) {
      for (let i=0; i<4; i++) E -= (E-e*Math.sin(E)-mean)/(1-e*Math.cos(E));
    }
    const c = Math.cos(E), s = Math.sin(E), q = Math.sqrt(1-e*e);
    const D = 1-e*c;
    const angle = peri + Math.atan2(q*s, c-e);
    const r = a*D;
    const tide = tidal ? (inner/Math.max(inner,r))**3 : 0;

    // Rotate the plane around a moving line of nodes. The final orientation
    // is inherited by the remnant. The camera stays independent of this frame.
    const p = Math.min(1, t/plunge);
    const alpha = 2.5*Math.PI*(.65*p+.35*p*p-1);
    const beta = degree*cone;
    const ax = Math.cos(alpha), ay = Math.sin(alpha);
    const cb = Math.cos(beta), sb = Math.sin(beta);
    const xx = cb+(1-cb)*ax*ax, xy = (1-cb)*ax*ay, yy = cb+(1-cb)*ay*ay;
    const zx = -ay*sb, zy = ax*sb;
    const nx = Math.cos(angle), ny = Math.sin(angle);
    const dx = xx*nx+xy*ny, dy = xy*nx+yy*ny, dz = zx*nx+zy*ny;

    // Project the instantaneous Newtonian quadrupole (up to overall scale
    // and sign) onto a fixed sky basis. Keep the radial velocity terms.
    const radial = e*s/D, tangential = q/D;
    const vx = radial*nx - tangential*ny, vy = radial*ny + tangential*nx;
    const sx = dx, sy = dy*Math.sin(elevation) + dz*Math.cos(elevation);
    const ux = xx*vx + xy*vy;
    const uy = (xy*vx+yy*vy)*Math.sin(elevation) + (zx*vx+zy*vy)*Math.cos(elevation);
    const amp = t < plunge ? .76*inner/a : .76+.24*smooth(plunge,merger,t);
    const h = amp*envelope(t,tidal)/(1+Math.sin(elevation+beta)**2);
    const plus = h*((sx*sx-sy*sy)/D - ux*ux + uy*uy);
    const cross = 2*h*(sx*sy/D - ux*uy);
    return { r, a, e, tide, angle, ax, ay, beta, dx, dy, dz, sx, sy, plus, cross };
  }
  return { orbit, active, defaults, sources, hasTides, disruption, duration, plunge, merger, elevation, envelope, damping, outer, inner, smooth };
})();

// Both sets of controls edit one binary, including while paused.
// Keep the user's tidal preference while viewing a vacuum binary.
(() => {
  const { active, defaults, sources, hasTides } = binaryModel;
  const switches = document.querySelectorAll("[data-effect]");
  const buttons = document.querySelectorAll("[data-source]");
  function refresh() {
    const zh = document.documentElement.lang === "zh-CN";
    for (const button of buttons) {
      const key = button.dataset.source;
      button.setAttribute("aria-pressed", key === active.source);
      button.title = sources[key].name[zh ? 1 : 0];
      button.setAttribute("aria-label", button.textContent + " · " + button.title);
    }
    for (const button of switches) {
      const key = button.dataset.effect;
      if (key === "tides") {
        button.hidden = active.source === "bbh";
        button.setAttribute("aria-pressed", hasTides());
        button.title = active.source === "nsbh"
          ? (zh ? "对比潮汐瓦解与直接落入黑洞两种示意情景" : "Compare tidal disruption with a direct plunge")
          : (zh ? "中子星潮汐形变与波形相位变化" : "Tidal deformation and phase shift");
        continue;
      }
      button.setAttribute("aria-pressed", active[key] > 0);
      button.dataset.value = active[key] + (key === "precession" ? "°" : "");
      const name = key === "eccentricity" ? (zh ? "初始偏心率" : "Initial eccentricity")
        : (zh ? "进动锥角" : "Precession cone angle");
      button.title = name + (key === "eccentricity" ? " e₀ = " + active[key] : " β = " + active[key] + "°");
    }
  }
  function change() {
    refresh();
    document.dispatchEvent(new Event("binary:change"));
  }
  for (const button of buttons) {
    button.addEventListener("click", () => {
      if (active.source === button.dataset.source) return;
      active.source = button.dataset.source;
      change();
    });
  }
  for (const button of switches) {
    const key = button.dataset.effect;
    button.addEventListener("click", () => {
      if (button.hidden) return;
      active[key] = key === "tides" ? !active.tides : active[key] ? 0 : defaults[key];
      change();
    });
  }
  document.addEventListener("site:language", refresh);
  refresh();
})();
