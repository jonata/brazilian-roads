// Keeps lit surfaces from burning out at night. The headlights have to be strong enough to show
// dark asphalt 30 m away, so anything pale a few metres in front of the car came out many times
// brighter than white and bloomed like a lamp. On routes with spot lights (the night ones) the
// light a surface reflects is rolled off below the bloom threshold instead: only lamps, signs and
// other things that shine by themselves glow. The road sits under the knee and is not touched.
import * as THREE from 'three';

const KNEE = 0.45, MAX = 0.95, MAX_SPECULAR = 1.6;

const f = x => x.toFixed(3);
THREE.ShaderChunk.lights_fragment_end += `
#if NUM_SPOT_LIGHTS > 0
{
	vec3 lit = min(reflectedLight.directDiffuse, vec3(1000.0));
	float peak = max(max(lit.r, lit.g), lit.b), over = max(peak - ${f(KNEE)}, 0.0);
	reflectedLight.directDiffuse = over > 0.0 ? lit * ((${f(KNEE)} + over / (1.0 + over / ${f(MAX - KNEE)})) / peak) : lit;
	// a mirror-like highlight can overflow the half-float buffer
	reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(${f(MAX_SPECULAR)}));
	#ifdef USE_CLEARCOAT
		clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(${f(MAX_SPECULAR)}));
	#endif
}
#endif
`;

// Round, clean bloom out of three's UnrealBloomPass. Its blur cuts the bell curve off at one
// standard deviation, which leaves a box: every lamp had a square halo. And one invalid pixel
// (an overflowed highlight) was smeared by the blurs into a black rectangle over most of the frame.
const TAPS = [5, 7, 9, 11, 13];
export function softenBloom(pass) {
  pass.separableBlurMaterials = pass.separableBlurMaterials.map((old, i) => {
    const r = TAPS[i], sigma = r / 2.6, m = pass.getSeperableBlurMaterial(r);
    m.uniforms.gaussianCoefficients.value = Array.from({ length: r }, (_, k) => Math.exp(-0.5 * (k / sigma) ** 2));
    m.uniforms.invSize.value.copy(old.uniforms.invSize.value);
    old.dispose();
    return m;
  });
  const hp = pass.materialHighPassFilter, read = 'vec4 texel = texture2D( tDiffuse, vUv );';
  if (!hp.fragmentShader.includes(read)) throw new Error('bloom shader changed: no texel read to guard');
  hp.fragmentShader = hp.fragmentShader.replace(read, `${read}
			float sum = texel.r + texel.g + texel.b;
			if (!(sum >= 0.0 && sum < 1000.0)) texel = vec4(0.0);`);
  return pass;
}
