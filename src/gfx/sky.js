// Physically based sky (Rayleigh/Mie scattering) for day and dusk, a moonlit gradient for night,
// and an image-based lighting map rendered from that same sky so reflections and ambient light
// match what the player sees.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

const SETTINGS = {
  day: { elevation: 52, turbidity: 2.2, rayleigh: 2.6, mie: 0.003, mieG: 0.8, gain: 0.5 },
  dusk: { elevation: 7, turbidity: 9, rayleigh: 2.8, mie: 0.008, mieG: 0.9, gain: 0.8 },
  overcast: { elevation: 40, turbidity: 18, rayleigh: 0.6, mie: 0.02, mieG: 0.7, gain: 0.5 },
};

// Direction the sun comes from for a theme (also used to place the shadow light).
export function sunDirection(theme) {
  const s = SETTINGS[skyKind(theme)] || SETTINGS.day;
  const el = theme.time === 'night' ? 22 : s.elevation;
  // the moon hangs over the road ahead, so does the setting sun at dusk (the glow is the picture);
  // by day the sun comes from behind-left
  const az = theme.time === 'night' ? 18 : theme.time === 'dusk' ? 22 : -150;
  return new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(az));
}

function skyKind(theme) {
  if (theme.time === 'night') return 'night';
  if (theme.time === 'dusk') return 'dusk';
  return theme.fogDensity > 0.008 ? 'overcast' : 'day';
}

// Sky mesh. `fog` (THREE.Color) is blended in near the horizon so distant terrain fades into it.
export function createSky(theme, fog) {
  const kind = skyKind(theme);
  if (kind === 'night') return nightSky(theme, fog);
  const s = SETTINGS[kind];
  const sky = new Sky();
  const u = sky.material.uniforms;
  u.turbidity.value = s.turbidity;
  u.rayleigh.value = s.rayleigh;
  u.mieCoefficient.value = s.mie;
  u.mieDirectionalG.value = s.mieG;
  u.sunPosition.value.copy(sunDirection(theme)).multiplyScalar(450000);
  u.uGain = { value: s.gain };
  u.uFog = { value: fog.clone() };
  u.cloud = { value: 0 }; // storm cover, 0..1
  // nudge toward the route's art-directed sky colour (luminance-normalised)
  const tint = new THREE.Color(theme.sky);
  const lum = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722;
  u.uTint = { value: new THREE.Vector3(tint.r, tint.g, tint.b).divideScalar(lum).lerp(new THREE.Vector3(1, 1, 1), kind === 'dusk' ? 0.45 : 0.55) };
  // how far up the horizon haze reaches: in a fog route the whole lower sky is the fog, so trees
  // fading into it don't stand out as pale cut-outs against a blue sky
  u.uHz = { value: kind === 'dusk' ? 0.045 : kind === 'overcast' ? 0.5 : 0.1 };
  sky.material.onBeforeCompile = sh => {
    sh.uniforms.uGain = u.uGain;
    sh.uniforms.uFog = u.uFog;
    sh.uniforms.uTint = u.uTint;
    sh.uniforms.uHz = u.uHz;
    sh.uniforms.cloud = u.cloud;
    sh.fragmentShader = sh.fragmentShader
      .replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float uGain, uHz, cloud;\nuniform vec3 uFog, uTint;')
      .replace('#include <tonemapping_fragment>', `
        gl_FragColor.rgb *= uGain * mix(vec3(1.0), uTint, smoothstep(0.0, 0.25, direction.y));
        // a lid of rain cloud: brighter low down, dark and lumpy overhead, no sun through it
        vec2 cp = direction.xz / (0.25 + max(direction.y, 0.0));
        float lump = 0.5 + 0.25 * sin(cp.x * 2.1 + sin(cp.y * 1.7) * 1.3) + 0.25 * sin(cp.y * 2.9 + sin(cp.x * 1.3 + 2.0) * 1.6);
        vec3 lid = uFog * mix(0.95, 0.4 + 0.22 * lump, smoothstep(0.0, 0.4, direction.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, lid, cloud);
        float hz = 1.0 - smoothstep(-0.02, uHz, direction.y);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uFog, hz * 0.9);
        #include <tonemapping_fragment>`);
  };
  sky.scale.setScalar(1000);
  sky.frustumCulled = false;
  sky.userData.kind = kind;
  return sky;
}

function nightSky(theme, fog) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(theme.sky).multiplyScalar(0.35) },
      horizon: { value: new THREE.Color(theme.horizon).multiplyScalar(0.55) },
      fogC: { value: fog.clone() },
      moonDir: { value: sunDirection(theme) },
      cloud: { value: 0 }, // storm cover: the moon goes behind it
    },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top, horizon, fogC, moonDir; uniform float cloud; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        vec3 c = mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.45));
        float m = dot(d, moonDir);
        c += vec3(0.82, 0.84, 0.88) * smoothstep(0.99982, 0.9999, m) * 2.2 * (1.0 - cloud * 0.9);  // moon disc (bloom adds the glow)
        c += vec3(0.2, 0.24, 0.34) * pow(max(m, 0.0), 1400.0) * 0.5 * (1.0 - cloud * 0.6);          // tight halo
        c = mix(c, fogC, (1.0 - smoothstep(-0.02, 0.18, d.y)) * 0.9);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  m.scale.setScalar(1000);
  m.frustumCulled = false;
  m.userData.kind = 'night';
  return m;
}

// Prefiltered environment from the sky over a ground plane tinted like the route's terrain.
// `cloud`: the same under rain clouds (pass the storm's fog colour).
export function skyEnvironment(renderer, theme, fog, cloud = 0) {
  const scene = new THREE.Scene();
  const sky = createSky(theme, fog);
  sky.material.uniforms.cloud.value = cloud;
  scene.add(sky);
  const night = theme.time === 'night';
  if (night) sky.material.uniforms.top.value.multiplyScalar(3), sky.material.uniforms.horizon.value.multiplyScalar(3);
  const groundCol = new THREE.Color(theme.ground).multiplyScalar((night ? 0.02 : theme.time === 'dusk' ? 0.12 : 0.22) * (1 - 0.6 * cloud));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(500, 32), new THREE.MeshBasicMaterial({ color: groundCol }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  scene.add(ground);
  if (night) {
    // a little warm light pollution on the horizon so night reflections aren't pure black
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(300, 300, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x3a2c1c, side: THREE.BackSide }));
    glow.position.y = 10;
    scene.add(glow);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0, 0.1, 2000).texture;
  pm.dispose();
  sky.geometry.dispose(); sky.material.dispose();
  ground.geometry.dispose(); ground.material.dispose();
  return tex;
}
