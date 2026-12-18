import {
  ACESFilmicToneMapping, AmbientLight, DirectionalLight, ExtrudeGeometry,
  Group, HemisphereLight, Mesh, MeshPhysicalMaterial, OrthographicCamera,
  Scene, WebGLRenderer,
} from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { GITHUB_PATH, TELEGRAM_PATH } from './socialLogoPaths';

function createLogo(social) {
  const telegram = social === 'telegram';
  const path = telegram ? TELEGRAM_PATH : GITHUB_PATH;
  const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${path}"/></svg>`);
  const shapes = data.paths.flatMap(outline => outline.toShapes());
  const unit = telegram ? 70 : 24;
  const geometry = new ExtrudeGeometry(shapes, {
    depth: unit * .11,
    bevelEnabled: true,
    bevelSize: unit * (telegram ? .004 : .008),
    bevelThickness: unit * .008,
    bevelSegments: 3,
    curveSegments: 24,
    steps: 1,
  });
  geometry.center();
  geometry.scale(2.6 / unit, -2.6 / unit, 2.6 / unit);
  // SVG's Y axis points down. Reflect Z as well to preserve face winding.
  geometry.scale(1, 1, -1);
  geometry.computeVertexNormals();
  const face = new MeshPhysicalMaterial({
    color: telegram ? '#38AFF0' : '#C9D1DF',
    metalness: telegram ? .22 : .55,
    roughness: .28,
    clearcoat: .65,
    clearcoatRoughness: .22,
  });
  const edge = new MeshPhysicalMaterial({
    color: telegram ? '#0873AA' : '#606E85',
    metalness: .45,
    roughness: .35,
    clearcoat: .35,
  });
  const mesh = new Mesh(geometry, [face, edge]);
  return mesh;
}

export function createSocialLogoRenderer(canvas, context) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new Scene();
  const camera = new OrthographicCamera(-2.15, 2.15, 2.15, -2.15, .1, 30);
  camera.position.set(0, 0, 8);
  const group = new Group();
  scene.add(group);
  scene.add(new AmbientLight('#BFCDE3', .65));
  scene.add(new HemisphereLight('#E7F5FF', '#2A3653', 1.5));
  const key = new DirectionalLight('#FFFFFF', 4);
  key.position.set(-3, 5, 6);
  scene.add(key);
  const rim = new DirectionalLight('#88C9FF', 3);
  rim.position.set(4, 1, -3);
  scene.add(rim);
  const fill = new DirectionalLight('#FFEDD6', 1.4);
  fill.position.set(3, -2, 4);
  scene.add(fill);

  const models = new Map();
  let frame = 0;
  let social = null;
  let motion = true;
  let elapsed = 0;
  let lastTime = 0;
  let cursor = { x: 0, y: 0 };
  let width = 0;
  let height = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (width !== rect.width || height !== rect.height) {
      width = rect.width;
      height = rect.height;
      renderer.setSize(width, height, false);
      const aspect = width / height;
      camera.left = -2.15 * aspect;
      camera.right = 2.15 * aspect;
      camera.updateProjectionMatrix();
    }
    return true;
  }

  function draw(time) {
    frame = 0;
    if (!social || !resize()) return;
    const delta = lastTime ? Math.min((time - lastTime) / 1000, .05) : 0;
    lastTime = time;
    if (motion) elapsed += delta;
    // A short settling movement, then cursor-driven tilt. No perpetual idle loop.
    const settle = motion ? Math.exp(-elapsed * 1.4) : 0;
    const ease = motion ? 1 - Math.exp(-delta * 11) : 1;
    const tiltX = .3 + (motion ? cursor.y * .18 + Math.sin(elapsed * 2.5) * .13 * settle : 0);
    const tiltY = -.45 + (motion ? cursor.x * .32 + Math.sin(elapsed * 1.8) * .22 * settle : 0);
    group.rotation.x += (tiltX - group.rotation.x) * ease;
    group.rotation.y += (tiltY - group.rotation.y) * ease;
    group.rotation.z = -.22;
    group.position.y = motion ? Math.sin(elapsed * 2) * .08 * settle : 0;
    const entry = motion ? 1 - Math.exp(-elapsed * 8) : 1;
    group.position.x = (1 - entry) * .55;
    group.scale.setScalar(.88 + .12 * entry);
    renderer.render(scene, camera);
    if (motion && (elapsed < 3.8 || Math.abs(tiltX - group.rotation.x) > .0005 ||
      Math.abs(tiltY - group.rotation.y) > .0005)) frame = requestAnimationFrame(draw);
  }

  function schedule() {
    if (social && !frame) frame = requestAnimationFrame(draw);
  }

  return {
    show(nextSocial, nextMotion) {
      motion = nextMotion;
      if (social !== nextSocial) {
        if (!models.has(nextSocial)) {
          const model = createLogo(nextSocial);
          models.set(nextSocial, model);
          group.add(model);
        }
        for (const [name, model] of models) model.visible = name === nextSocial;
        social = nextSocial;
        elapsed = 0;
        lastTime = 0;
        group.rotation.set(.5, -.75, -.22);
      }
      // Draw before exposing the canvas, including in reduced-motion mode.
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      draw(performance.now());
    },
    move(nextCursor) {
      cursor = nextCursor;
      if (motion) schedule();
    },
    resize() {
      if (social) schedule();
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      social = null;
      lastTime = 0;
    },
    dispose() {
      this.stop();
      for (const model of models.values()) {
        model.geometry.dispose();
        for (const material of model.material) material.dispose();
      }
      models.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
