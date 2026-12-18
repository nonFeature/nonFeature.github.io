import { useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { MantineProvider } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { siteTheme, siteCssVariables } from './theme';
import NavigationDrawer from './components/NavigationDrawer';
import OrgHome from './components/OrgHome';
import ProjectsSection from './components/ProjectsSection';
import DocsSection from './components/DocsSection';
import CommunitySection from './components/CommunitySection';
import AmbientBackground from './components/AmbientBackground';

const VALID_DESTINATIONS = ['main', 'projects', 'docs', 'contact'];
const DESTINATION_LABELS = { main: 'Главная', projects: 'Проекты', docs: 'Справка', contact: 'Связь' };
const THEME_STORAGE_KEY = 'nonfeature_theme';
const LEGACY_THEME_STORAGE_KEY = 'md3_theme';

const getDestinationFromHash = () => {
  const hash = window.location.hash.replace('#', '').trim();
  return VALID_DESTINATIONS.includes(hash) ? hash : 'main';
};

export default function App() {
  const [activeDestination, setActiveDestination] = useState(() => getDestinationFromHash());
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return ['light', 'dark', 'amoled'].includes(saved) ? saved : 'dark';
  });
  const requestedDestinationRef = useRef(activeDestination);
  const transitionRef = useRef(null);
  const navigationRef = useRef(0);
  const desktop = useMediaQuery('(min-width: 48em)', undefined, { getInitialValueInEffect: false });

  const navigate = useCallback((destination) => {
    if (destination === requestedDestinationRef.current) return;
    requestedDestinationRef.current = destination;
    const navigation = ++navigationRef.current;
    transitionRef.current?.skipTransition();
    const update = () => {
      if (navigation !== navigationRef.current) return;
      flushSync(() => setActiveDestination(destination));
    };
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update();
      return;
    }
    // Старый раздел гаснет до появления нового, без сдвига.
    const transition = document.startViewTransition(update);
    transitionRef.current = transition;
    // При быстрой смене разделов skipTransition отклоняет ready, это штатно.
    transition.ready.catch(() => {});
    transition.finished.catch(() => {}).then(() => {
      if (transitionRef.current === transition) transitionRef.current = null;
    });
  }, []);

  // URL меняет сам браузер: ссылки, прямой переход и Назад / Вперёд.
  // Не записываем hash из состояния, чтобы переход не создавал лишнюю историю.
  useEffect(() => {
    const handleHashChange = () => {
      navigate(getDestinationFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    handleHashChange();
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [navigate]);

  useEffect(() => {
    document.title = `${DESTINATION_LABELS[activeDestination]} — nonFeature`;
  }, [activeDestination]);

  // Сохраняем выбранную тему и применяем её ко всему документу.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
  }, [theme]);

  return (
    <MantineProvider theme={siteTheme} cssVariablesResolver={siteCssVariables} forceColorScheme={theme === 'light' ? 'light' : 'dark'}>
      <div className="site-app-shell">
      <AmbientBackground theme={theme} destination={activeDestination} />
      <a className="skip-link" href="#main-content" onClick={event => {
        event.preventDefault();
        document.getElementById('main-content').focus();
      }}>К содержимому</a>
      <NavigationDrawer
        activeDestination={activeDestination}
        theme={theme}
        onSelectTheme={setTheme}
        desktop={desktop}
      />

      <main className="site-main" id="main-content" tabIndex={-1}>
        <div className="destination-pane" key={activeDestination}>
          {activeDestination === 'main' && <OrgHome />}
          {activeDestination === 'projects' && <ProjectsSection />}
          {activeDestination === 'docs' && <DocsSection />}
          {activeDestination === 'contact' && <CommunitySection />}
        </div>
      </main>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {DESTINATION_LABELS[activeDestination]}
      </p>

      </div>
    </MantineProvider>
  );
}
