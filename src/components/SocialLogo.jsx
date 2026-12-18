import { useEffect, useRef } from 'react';

export default function SocialLogo() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = canvas.closest('.contact-section');
    const stage = canvas.parentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = matchMedia('(hover: hover) and (pointer: fine)');
    let renderer;
    let loading;
    let disposed = false;
    let unavailable = false;
    let contextLost = false;
    let inView = true;
    let shown = null;
    let shownMotion;
    let cursor = { x: 0, y: 0 };

    function activeLink() {
      return section.querySelector('.contact-link:focus-visible') ||
        (pointer.matches ? section.querySelector('.contact-link:hover') : null);
    }

    function sync() {
      if (disposed) return;
      const link = activeLink();
      const social = link?.classList.contains('contact-link-telegram') ? 'telegram' : link ? 'github' : null;
      if (!social || !inView || document.hidden || contextLost || !stage.getClientRects().length) {
        renderer?.stop();
        delete canvas.dataset.social;
        shown = null;
        return;
      }
      if (!renderer) {
        if (unavailable || loading) return;
        // Neither Three.js nor a GPU context is needed until a wide-screen link is active.
        loading = import('./socialLogoRenderer').then(({ createSocialLogoRenderer }) => {
          if (disposed) return;
          const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
          if (!context) {
            unavailable = true;
            return;
          }
          renderer = createSocialLogoRenderer(canvas, context);
          sync();
        }).catch(() => {
          // The decoration is optional: links remain usable if WebGL or the chunk fails.
          unavailable = true;
          renderer?.dispose();
          renderer = undefined;
          delete canvas.dataset.social;
        });
        return;
      }
      const motion = !reduced.matches;
      if (shown !== social || shownMotion !== motion) {
        renderer.move(cursor);
        renderer.show(social, motion);
        canvas.dataset.social = social;
        shown = social;
        shownMotion = motion;
      }
    }

    function move(event) {
      const link = event.target.closest('.contact-link');
      if (link) {
        const rect = link.getBoundingClientRect();
        cursor = {
          x: Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width * 2 - 1)),
          y: Math.max(-1, Math.min(1, (event.clientY - rect.top) / rect.height * 2 - 1)),
        };
        renderer?.move(cursor);
      }
      sync();
    }

    function leave() {
      cursor = { x: 0, y: 0 };
      renderer?.move(cursor);
      sync();
    }
    function focusChanged() { queueMicrotask(sync); }
    function lost(event) {
      event.preventDefault();
      contextLost = true;
      sync();
    }
    function restored() {
      contextLost = false;
      // Three.js restores its internal resources in the same event dispatch.
      queueMicrotask(sync);
    }

    const resize = new ResizeObserver(() => { sync(); renderer?.resize(); });
    resize.observe(stage);
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    intersection.observe(stage);
    section.addEventListener('pointermove', move);
    section.addEventListener('pointerover', sync);
    section.addEventListener('pointerleave', leave);
    section.addEventListener('focusin', focusChanged);
    section.addEventListener('focusout', focusChanged);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    pointer.addEventListener('change', sync);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    sync();

    return () => {
      disposed = true;
      resize.disconnect();
      intersection.disconnect();
      section.removeEventListener('pointermove', move);
      section.removeEventListener('pointerover', sync);
      section.removeEventListener('pointerleave', leave);
      section.removeEventListener('focusin', focusChanged);
      section.removeEventListener('focusout', focusChanged);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
      pointer.removeEventListener('change', sync);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      renderer?.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="social-logo" aria-hidden="true" />;
}