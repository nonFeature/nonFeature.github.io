import { useEffect, useRef } from 'react';

const TARGETS = ['.site-brand', '.site-navigation', '.theme-toggle'];

export default function HeaderGlass({ desktop }) {
  const glassRef = useRef(null);

  useEffect(() => {
    const glass = glassRef.current;
    const header = glass.parentElement;
    const measure = () => {
      const headerRect = header.getBoundingClientRect();
      TARGETS.forEach((selector, index) => {
        const target = header.querySelector(selector);
        const zone = glass.children[index];
        zone.hidden = !target;
        if (!target) return;
        const rect = target.getBoundingClientRect();
        zone.style.left = `${rect.left - headerRect.left - 28}px`;
        zone.style.top = `${rect.top - headerRect.top - 24}px`;
        zone.style.width = `${rect.width + 56}px`;
        zone.style.height = `${rect.height + 64}px`;
      });
    };
    const resize = new ResizeObserver(measure);
    resize.observe(header);
    for (const selector of TARGETS) {
      const target = header.querySelector(selector);
      if (target) resize.observe(target);
    }
    measure();
    return () => resize.disconnect();
  }, [desktop]);

  return (
    <div ref={glassRef} className="header-glass" aria-hidden="true">
      {TARGETS.map(selector => (
        <span key={selector} className="header-glass-zone">
          <span className="header-glass-soft" />
          <span className="header-glass-medium" />
          <span className="header-glass-core" />
        </span>
      ))}
    </div>
  );
}
