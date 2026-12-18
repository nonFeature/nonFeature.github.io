import { useEffect, useRef } from 'react';
import useDeviceTilt from './useDeviceTilt';

export default function AmbientBackground({ theme, destination }) {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const themeRef = useRef(theme);
  const destinationRef = useRef(destination);
  const tilt = useDeviceTilt((x, y) => rendererRef.current?.move(x, y));
  const tiltRef = useRef(tilt.active);

  useEffect(() => {
    themeRef.current = theme;
    destinationRef.current = destination;
    tiltRef.current = tilt.active;
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    rendererRef.current?.update(theme, animate && (tilt.active || matchMedia('(hover: hover) and (pointer: fine)').matches),
      destination, animate);
  }, [theme, destination, tilt.active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = matchMedia('(hover: hover) and (pointer: fine)');
    let disposed = false;
    let lost = false;
    let renderer;
    let pending;

    function sync() {
      if (disposed || lost || document.hidden) {
        renderer?.stop();
        return;
      }
      renderer?.update(themeRef.current, !reduced.matches && (pointer.matches || tiltRef.current),
        destinationRef.current, !reduced.matches);
    }
    function move(event) {
      if (disposed || lost || document.hidden || reduced.matches || !pointer.matches) return;
      renderer?.move(event.clientX / innerWidth * 2 - 1, event.clientY / innerHeight * 2 - 1);
    }
    function leave() { if (pointer.matches) renderer?.move(0, 0); }
    function contextLost(event) {
      event.preventDefault();
      lost = true;
      delete canvas.dataset.ready;
      sync();
    }
    function contextRestored() {
      lost = false;
      queueMicrotask(sync);
    }
    const resize = new ResizeObserver(sync);
    resize.observe(canvas);
    document.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    pointer.addEventListener('change', sync);
    canvas.addEventListener('webglcontextlost', contextLost);
    canvas.addEventListener('webglcontextrestored', contextRestored);

    // Keep the initial document and controls independent of the decorative scene.
    const start = () => {
      import('./ambientRenderer').then(({ createAmbientRenderer }) => {
        if (disposed) return;
        const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
        if (!context) return;
        renderer = createAmbientRenderer(canvas, context);
        rendererRef.current = renderer;
        sync();
      }).catch(() => {
        renderer?.dispose();
        rendererRef.current = null;
        delete canvas.dataset.ready;
      });
    };
    if ('requestIdleCallback' in window) pending = requestIdleCallback(start, { timeout: 1200 });
    else pending = setTimeout(start, 100);

    return () => {
      disposed = true;
      if ('cancelIdleCallback' in window) cancelIdleCallback(pending);
      else clearTimeout(pending);
      resize.disconnect();
      document.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
      pointer.removeEventListener('change', sync);
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      renderer?.dispose();
      rendererRef.current = null;
    };
  }, []);

  return (
    <>
      <div className="site-ambient" aria-hidden="true">
        <canvas ref={canvasRef} className="site-ambient-canvas" />
      </div>
      {tilt.canRequest && <button className="ambient-tilt-permission" type="button"
        disabled={tilt.permission === 'requesting'} onClick={tilt.requestPermission}>
        Включить наклон фона
      </button>}
      {tilt.permission === 'denied' && <p className="sr-only" role="status">Доступ к датчику наклона не разрешён. Фон остаётся неподвижным.</p>}
    </>
  );
}
