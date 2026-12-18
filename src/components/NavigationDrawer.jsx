import { useCallback, useEffect, useRef, useState } from 'react';
import MaterialIcon from './MaterialIcon';
import logoIcon from '../assets/logo.svg';
import HeaderGlass from './HeaderGlass';

const DESTINATIONS = [
  { id: 'main', label: 'Главная', icon: 'home' },
  { id: 'projects', label: 'Проекты', icon: 'folder' },
  { id: 'docs', label: 'Справка', icon: 'help' },
  { id: 'contact', label: 'Связь', icon: 'contact' }
];

const THEMES = [
  { id: 'light', label: 'Светлая тема', icon: 'sun' },
  { id: 'dark', label: 'Тёмная тема', icon: 'moon' },
  { id: 'amoled', label: 'AMOLED (Чёрная)', icon: 'amoled' },
];

function Brand() {
  return (
    <div className="site-brand">
      <img src={logoIcon} alt="" width="40" height="40" />
      <span className="site-brand-name">nonFeature</span>
    </div>
  );
}

function Navigation({ activeDestination }) {
  return (
    <nav className="site-navigation" aria-label="Основная">
      <ul className="site-navigation-links">
        {DESTINATIONS.map(({ id, label, icon }) => {
          const current = activeDestination === id;

          return (
            <li key={id}>
              <a
                className="site-navigation-link"
                href={`#${id}`}
                aria-current={current ? 'page' : undefined}
              >
                <MaterialIcon name={icon} className="site-navigation-icon" />
                <span className="site-navigation-label">{label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function NavigationDrawer({ activeDestination, theme, onSelectTheme, desktop }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const panelRef = useRef(null);
  const toggleRef = useRef(null);
  const closingRef = useRef(0);
  const expandedRef = useRef(false);
  const themeChoice = THEMES.find(item => item.id === theme);
  const themeLabel = themeChoice.label;
  const themeActionLabel = `Сменить тему. Текущая: ${themeLabel}`;
  const orderedThemes = [themeChoice, ...THEMES.filter(item => item.id !== theme)];

  const positionPicker = useCallback(() => {
    const rect = toggleRef.current.getBoundingClientRect();
    const unit = parseFloat(getComputedStyle(document.documentElement).fontSize);
    panelRef.current.style.left = `${rect.left - unit * .5}px`;
    panelRef.current.style.top = `${rect.top - unit * .75}px`;
  }, []);

  const closePicker = useCallback(() => {
    expandedRef.current = false;
    const generation = ++closingRef.current;
    setClosing(true);
    panelRef.current.dataset.open = 'false';
    // A manual fallback must keep painting until the reverse transition ends.
    requestAnimationFrame(() => {
      const animations = panelRef.current?.getAnimations() || [];
      Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(() => {
        if (generation !== closingRef.current || !panelRef.current) return;
        setOpen(false);
        setClosing(false);
      });
    });
  }, []);

  useEffect(() => () => { closingRef.current += 1; }, []);

  useEffect(() => {
    if (!open) return;
    const resize = new ResizeObserver(positionPicker);
    resize.observe(toggleRef.current);
    window.addEventListener('resize', positionPicker);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', positionPicker);
    };
  }, [open, positionPicker]);

  // Keep closing reversible and avoid depending on top-layer exit support.
  useEffect(() => {
    if (!open) return;
    const dismiss = event => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' &&
          (panelRef.current?.contains(event.target) || toggleRef.current?.contains(event.target))) return;
      closePicker();
      if (event.type === 'keydown') toggleRef.current?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [open, closePicker]);

  const chooseTheme = id => {
    onSelectTheme(id);
    closePicker();
    toggleRef.current.focus();
  };

  return (
    <>
      <header className={`site-header ${desktop ? 'site-desktop-header' : 'site-mobile-header'}`}>
        <HeaderGlass desktop={desktop} />
        <Brand />
        {desktop && <Navigation activeDestination={activeDestination} />}
        <button
          ref={toggleRef}
          className="theme-toggle"
          type="button"
          aria-label={themeActionLabel}
          aria-expanded={open && !closing}
          aria-controls="theme-options"
          onClick={() => {
            if (expandedRef.current) { closePicker(); return; }
            expandedRef.current = true;
            closingRef.current += 1;
            // Reopening can cancel a close within the same batched React update.
            panelRef.current.dataset.open = 'true';
            setClosing(false);
            positionPicker();
            setOpen(true);
          }}
        >
          <MaterialIcon name={themeChoice.icon} />
        </button>
        <div
          id="theme-options"
          ref={panelRef}
          className="theme-options"
          role="group"
          aria-label="Оформление"
          hidden={!open}
          data-open={open && !closing}
          inert={closing || undefined}
        >
          {orderedThemes.map(item => (
            <button key={item.id} type="button" className="theme-option" aria-label={item.label} title={item.label} aria-pressed={theme === item.id} onClick={() => chooseTheme(item.id)}>
              <MaterialIcon name={item.icon} />
            </button>
          ))}
        </div>
      </header>
      {!desktop && <div className="site-bottom-bar">
        <Navigation activeDestination={activeDestination} />
      </div>}
    </>
  );
}