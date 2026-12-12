// Stylized lensing and gravitational-wave fronts. Only a disrupted
// neutron star supplies emitting matter to the black-hole scene.
const mergerShaders = {
  shadow: `
    varying vec3 viewNormal;
    void main() {
      vec3 n = normalize(viewNormal);
      float rim = pow(1. - abs(n.z), 4.);
      gl_FragColor = vec4(vec3(.001,.003,.009) + vec3(.09,.24,.39)*rim, 1.);
    }`,

  lens: `
    varying vec2 v;
    uniform float time, age, intensity, echo;
    void main() {
      float r = length(v);
      float a = atan(v.y,v.x+.00001);
      float d = max(0.,r-1.);
      float spin = .5+.5*cos(a-.95+.32*sin(time*1.4));
      float fold = sin(3.*a-.29*time+2.*sin(a+7.*d));
      float arc = .5+.5*cos(2.*a-.28*time+fold);
      vec3 cool = vec3(.16,.57,1.);
      vec3 warm = vec3(1.,.56,.2);
      vec3 tint = mix(cool,warm,smoothstep(.32,.96,spin));
      float detail = .65+.35*sin(61.*d+fold+2.*a);
      vec3 light = tint * (.27+.44*arc) * exp(-4.2*d) * (.52+.48*detail);
      light += tint * (.12+.16*arc) * exp(-1.42*d);
      light += mix(tint,vec3(1.),.68) * exp(-47.*abs(d-.018)) * (1.65+.65*spin);
      light += tint * (.62+.48*arc) * exp(-61.*abs(d-.087-.018*fold));
      light += tint * pow(arc,3.) * exp(-38.*abs(d-.27-.08*fold)) * .5;
      light *= intensity;
      // The decaying quadrupole travels outwards across the surrounding sky.
      if (echo > 0.) {
        float lag = age+.16-.27*d;
        float phase = 15.*lag-2.*a;
        float crest = .5+.5*cos(phase+.17*cos(phase));
        float front = smoothstep(-.17,.03,lag)*exp(-1.7*max(lag,0.));
        light += echo*vec3(.27,.63,1.)*front*(.12+1.02*pow(crest,16.))*exp(-.38*d);
      }
      emitLight(light*smoothstep(.965,1.006,r)*(1.-smoothstep(3.3,5.3,r)));
    }`,

  // A single tail trails the donor. Differential rotation winds it into a
  // hot, asymmetric disk with a persistent inner cavity around the shadow.
  disk: `
    varying vec2 p;
    uniform float age, stripping, separation, donorAngle;
    void main() {
      float r = length(p);
      float phi = atan(p.y,p.x+.00001);
      float settle = smoothstep(-.65,.46,age);
      float winding = max(0.,age+.72)*4.8/pow(r+.42,1.5);
      float a = phi - donorAngle - winding + (r-separation)*2.7;
      float ridge = .5+.5*cos(a);
      float tail = pow(ridge, mix(24.,3.,settle));
      float spread = .18+stripping*.78+settle*.72;
      float stream = exp(-abs(r-separation)/spread) * tail;
      float drift = phi-winding;
      float grain = .5+.5*sin(r*93.+3.*sin(5.*drift+r*13.)+4.*sin(2.*drift-r*52.));
      float braid = .5+.5*sin(7.*drift+r*35.+2.1*grain);
      float filaments = .46+.34*grain+.54*pow(braid,4.);
      float lobe = .5+.5*cos(drift+2.*r);
      float ring = exp(-abs(r-1.03-.09*cos(drift))*2.65);
      float edge = smoothstep(.69,.94,r) * (1.-smoothstep(2.35,3.8,r));
      float disk = ring*(.56+.48*lobe) + .36*stream;
      float heat = mix(stream*1.4,disk,settle)*edge;
      float side = smoothstep(-.98,.66,cos(phi));
      vec3 gold = vec3(1.,.42,.09), blue = vec3(.18,.58,1.);
      vec3 color = mix(gold,blue,side);
      color = mix(color,vec3(1.,.92,.72),.75*ring);
      color *= heat*filaments*(1.03+.43*side);
      color += vec3(1.,.71,.26)*stream*(.38+.64*grain)*exp(-.66*max(0.,age))*edge;
      float arc = exp(-abs(r-1.55-.58*cos(a))*6.) * pow(ridge,1.5);
      color += vec3(1.,.57,.18)*arc*settle*(.38+.65*grain);
      emitLight(color*stripping*(1.-smoothstep(3.3,4.3,r)));
    }`,

  stream: `
    uniform float age, stripping, separation, donorAngle, pixelScale;
    varying vec3 color;
    void main() {
      float seed = position.x;
      float spread = smoothstep(-1.25,.34,age);
      float scatter = (position.y-.5)*(.08+.33*spread);
      // The outermost material escapes. Bound debris keeps orbiting.
      float escape = smoothstep(.82,1.,seed);
      float target = .84+1.2*seed*seed + escape*(1.+.47*max(0.,age));
      float r = mix(separation,target,spread)+scatter;
      float winding = max(0.,age+.72)*4.8/pow(r+.42,1.5);
      float phi = donorAngle + winding - (r-separation)*2.7
        + (position.z-.5)*(.24+spread*(2.1+max(0.,age)));
      float z = scatter*(.66+.48*sin(9.*seed+2.*age));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(r*cos(phi),r*sin(phi),z,1.);
      gl_PointSize = pixelScale * (1.1 + 2.4*pow(position.z,6.));
      color = mix(vec3(1.,.67,.31),vec3(.46,.84,1.),smoothstep(-1.,.4,cos(phi)));
      color *= stripping * (.22+.71*position.y) * (1.-smoothstep(3.1,4.45,r));
    }`
};
