import {
  AmbientLight, Color, DirectionalLight, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NoToneMapping, OrthographicCamera,
  PCFShadowMap, PlaneGeometry, Scene, Shape, SRGBColorSpace, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { AMBIENT_SCENES } from './ambientScenes';

const PALETTES = {
  dark: { face: '#50575E', edge: '#20252A', ground: '#18191B' },
  light: { face: '#EFF0EC', edge: '#C5C9C3', ground: '#F5F5F3' },
  amoled: { face: '#30363C', edge: '#090D11', ground: '#000000' },
};

export function createAmbientRenderer(canvas, context) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.autoClear = false;
  const scene = new Scene();
  const camera = new OrthographicCamera(-12, 12, 8, -8, .1, 100);
  camera.position.z = 40;
  const scenes = new Map();
  const geometries = [];
  for (const [name, fragments] of Object.entries(AMBIENT_SCENES)) {
    const root = new Group();
    scene.add(root);
    const materials = [
      new MeshStandardMaterial({ roughness: 1, metalness: 0 }),
      new MeshStandardMaterial({ roughness: 1, metalness: 0 }),
    ];
    const layers = fragments.map(terrace => {
      const shape = new Shape();
      terrace.points.forEach(([x, y], index) => index ? shape.lineTo(x, y) : shape.moveTo(x, y));
      shape.closePath();
      const bevel = terrace.bevel ?? .025;
      const geometry = new ExtrudeGeometry(shape, {
        depth: terrace.depth, bevelEnabled: bevel > 0,
        bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel, steps: 1,
      });
      geometries.push(geometry);
      const mesh = new Mesh(geometry, materials);
      mesh.position.z = terrace.level;
      mesh.rotation.x = terrace.tilt || 0;
      mesh.rotation.z = terrace.angle || 0;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const layer = new Group();
      layer.userData.parallaxDepth = terrace.parallaxDepth;
      layer.rotation.set(name === 'projects' ? -.95532 : .95532, 0, name === 'projects' ? .785398 : -.785398);
      layer.add(mesh);
      root.add(layer);
      return layer;
    });
    scenes.set(name, {
      root, layers, materials, weight: 0, from: 0, revision: -1, target: null,
      shadowNormalBias: name === 'main' || name === 'projects' ? 0 : .025,
    });
  }
  scene.add(new AmbientLight('#FFFFFF', .8));
  const key = new DirectionalLight('#FFFFFF', .85);
  key.position.set(-8, 10, 14);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: .5, far: 65 });
  key.shadow.bias = -.0004;
  key.shadow.normalBias = .025;
  key.shadow.radius = 3;
  scene.add(key);
  const fill = new DirectionalLight('#B5C1D2', .18);
  fill.position.set(8, -5, 6);
  scene.add(fill);
  // Compile every composition while the decoration initializes, not on navigation.
  renderer.compile(scene, camera);
  const compositeScene = new Scene();
  const compositeCamera = new OrthographicCamera(-1, 1, 1, -1, .1, 2);
  compositeCamera.position.z = 1;
  const compositeGeometry = new PlaneGeometry(2, 2);
  const compositeMaterial = new MeshBasicMaterial({
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
  });
  compositeScene.add(new Mesh(compositeGeometry, compositeMaterial));

  let frame = 0;
  let disposed = false;
  let width = 0;
  let height = 0;
  let theme;
  const palette = Object.fromEntries(Object.entries(PALETTES.dark).map(([name, color]) => [name, new Color(color)]));
  const paletteFrom = Object.fromEntries(Object.entries(palette).map(([name, color]) => [name, color.clone()]));
  const paletteTo = Object.fromEntries(Object.entries(palette).map(([name, color]) => [name, color.clone()]));
  let paletteStart = 0;
  let paletteChanging = false;
  let destination;
  let transitionStart = 0;
  let transitioning = false;
  let revision = 0;
  let invalidated = true;
  let motion = true;
  let target = { x: 0, y: 0 };
  const cursor = { x: 0, y: 0 };
  let lastTime = 0;

  function draw(time) {
    frame = 0;
    if (disposed || document.hidden || context.isContextLost()) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (width !== rect.width || height !== rect.height) {
      width = rect.width;
      height = rect.height;
      renderer.setSize(width, height, false);
      const aspect = width / height;
      camera.left = -8 * aspect;
      camera.right = 8 * aspect;
      camera.updateProjectionMatrix();
      invalidated = true;
    }
    const paletteWasChanging = paletteChanging;
    const paletteProgress = paletteChanging ? Math.min(1, (time - paletteStart) / 280) : 1;
    for (const name of Object.keys(palette)) palette[name].lerpColors(paletteFrom[name], paletteTo[name], paletteProgress);
    paletteChanging = paletteProgress < 1;
    renderer.setClearColor(palette.ground, 1);
    const delta = Math.min((time - lastTime) / 1000, .064);
    lastTime = time;
    const previousX = cursor.x;
    const previousY = cursor.y;
    const ease = 1 - Math.exp(-delta * 9);
    cursor.x += (target.x - cursor.x) * ease;
    cursor.y += (target.y - cursor.y) * ease;
    const settling = motion && (Math.abs(target.x - cursor.x) > .001 || Math.abs(target.y - cursor.y) > .001);
    if (!settling) {
      cursor.x = target.x;
      cursor.y = target.y;
    }
    const progress = transitioning ? Math.min(1, (time - transitionStart) / 600) : 1;
    const blend = progress * progress * (3 - 2 * progress);
    transitioning = progress < 1;
    if (invalidated || paletteWasChanging || previousX !== cursor.x || previousY !== cursor.y) {
      revision += 1;
      invalidated = false;
    }
    // Only the backdrop moves; foreground content stays still.
    const pixelToWorld = 16 / height;
    const verticalTravel = width < 768 ? 42 : 18;
    for (const [name, entry] of scenes) {
      entry.weight = entry.from + ((name === destination ? 1 : 0) - entry.from) * blend;
      entry.root.visible = false;
      entry.root.position.set(width / height > 1 ? 4.5 : 1.5, -1.5, 0);
      entry.materials[0].color.copy(palette.face);
      entry.materials[1].color.copy(palette.edge);
      if (name === 'projects') entry.materials[1].color.lerp(palette.face, .85);
      // Bound relative sliding in world units, including short/landscape
      // viewports: the .6 inset must remain wider than the maximum slip.
      const travelUnit = name === 'projects' ? Math.min(pixelToWorld, .025) : pixelToWorld;
      entry.layers.forEach((layer, index) => {
        const depth = layer.userData.parallaxDepth ?? (.35 + .65 * index / Math.max(1, entry.layers.length - 1));
        const commonDepth = name === 'projects' ? .72 : depth;
        layer.position.x = cursor.x * 28 * travelUnit * commonDepth;
        layer.position.y = -cursor.y * verticalTravel * travelUnit * commonDepth;
        // Slide parallel to the treads: independent motion must not pull a
        // wall out of its supporting slab. Other scenes retain their movement.
        layer.position.z = layer.userData.parallaxDepth === undefined ? 0 :
          Math.tan(layer.rotation.x) * layer.position.y;
        // Independent motion runs along the flight, not across its width:
        // side walls remain flush without adding visible framing ledges.
        if (name === 'projects') {
          layer.translateX((cursor.x * 28 + cursor.y * verticalTravel) * travelUnit * (depth - commonDepth));
        }
      });
    }
    const ratio = renderer.getPixelRatio();
    for (const entry of scenes.values()) {
      if (entry.weight <= 0 || entry.revision === revision) continue;
      if (!entry.target) entry.target = new WebGLRenderTarget(1, 1, {
        colorSpace: SRGBColorSpace, samples: 2, depthBuffer: true, stencilBuffer: false,
      });
      entry.target.setSize(Math.floor(width * ratio), Math.floor(height * ratio));
      entry.root.visible = true;
      key.shadow.normalBias = entry.shadowNormalBias;
      // Resolve opaque geometry and all its shadows before fading the image.
      // Keep the result cached while only the crossfade weight is changing.
      renderer.setRenderTarget(entry.target);
      renderer.setClearColor(palette.ground, 1);
      renderer.clear();
      renderer.render(scene, camera);
      entry.root.visible = false;
      entry.revision = revision;
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(palette.ground, 1);
    renderer.clear();
    let accumulated = 0;
    for (const entry of scenes.values()) {
      if (entry.weight <= 0) continue;
      accumulated += entry.weight;
      compositeMaterial.map = entry.target.texture;
      // Normalized source-over gives an exact weighted dissolve, including
      // rapid retargets, without ever making individual 3D surfaces transparent.
      compositeMaterial.opacity = entry.weight / accumulated;
      renderer.render(compositeScene, compositeCamera);
    }
    canvas.dataset.ready = 'true';
    canvas.dataset.theme = theme;
    canvas.dataset.destination = destination;
    if (settling || transitioning || paletteChanging) frame = requestAnimationFrame(draw);
  }

  function schedule() {
    if (!disposed && !frame && !document.hidden) {
      lastTime = performance.now();
      frame = requestAnimationFrame(draw);
    }
  }

  return {
    update(nextTheme, nextMotion, nextDestination = 'main', animate = true) {
      if (theme !== nextTheme) {
        const nextPalette = PALETTES[nextTheme] || PALETTES.dark;
        paletteStart = performance.now();
        paletteChanging = !!theme && animate;
        for (const name of Object.keys(palette)) {
          paletteFrom[name].copy(palette[name]);
          paletteTo[name].set(nextPalette[name]);
        }
        theme = nextTheme;
      }
      motion = nextMotion;
      const next = scenes.has(nextDestination) ? nextDestination : 'main';
      if (next !== destination) {
        transitioning = !!destination && animate;
        transitionStart = performance.now();
        for (const entry of scenes.values()) entry.from = entry.weight;
        destination = next;
      }
      invalidated = true;
      if (!animate) { transitioning = false; paletteChanging = false; }
      if (!motion) {
        target = { x: 0, y: 0 };
        cursor.x = 0;
        cursor.y = 0;
      }
      schedule();
    },
    move(x, y) {
      if (!motion) return;
      target = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
      schedule();
    },
    refresh() { invalidated = true; schedule(); },
    stop() { cancelAnimationFrame(frame); frame = 0; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      for (const geometry of geometries) geometry.dispose();
      for (const entry of scenes.values()) {
        for (const material of entry.materials) material.dispose();
        entry.target?.dispose();
      }
      compositeGeometry.dispose();
      compositeMaterial.dispose();
      key.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
