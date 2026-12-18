import { useEffect, useRef, useState } from 'react';
import { createTiltMapper } from './ambientOrientation';

export default function useDeviceTilt(onMove) {
  const [eligible, setEligible] = useState(false);
  const [permission, setPermission] = useState('unknown');
  const moveRef = useRef(onMove);
  const mountedRef = useRef(false);
  useEffect(() => { moveRef.current = onMove; }, [onMove]);

  useEffect(() => {
    mountedRef.current = true;
    const coarse = matchMedia('(pointer: coarse)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const supported = isSecureContext && typeof window.DeviceOrientationEvent === 'function';
    const sync = () => setEligible(supported && coarse.matches && !reduced.matches);
    setPermission(!supported ? 'unsupported' :
      typeof window.DeviceOrientationEvent.requestPermission === 'function' ? 'prompt' : 'granted');
    sync();
    coarse.addEventListener('change', sync);
    reduced.addEventListener('change', sync);
    return () => {
      mountedRef.current = false;
      coarse.removeEventListener('change', sync);
      reduced.removeEventListener('change', sync);
    };
  }, []);

  const active = eligible && permission === 'granted';
  useEffect(() => {
    if (!active) return;
    const mapper = createTiltMapper();
    let previous;
    const receive = event => {
      const point = mapper.read(event.beta, event.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
      if (!point || (previous && Math.abs(point.x - previous.x) < .004 && Math.abs(point.y - previous.y) < .004)) return;
      previous = point;
      moveRef.current(point.x, point.y);
    };
    const visibility = () => {
      window.removeEventListener('deviceorientation', receive);
      mapper.reset();
      previous = undefined;
      if (!document.hidden) window.addEventListener('deviceorientation', receive, { passive: true });
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('deviceorientation', receive);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [active]);

  async function requestPermission() {
    if (!eligible || permission !== 'prompt') return;
    // Call directly in the click handler: iOS requires transient activation.
    const request = window.DeviceOrientationEvent.requestPermission;
    if (typeof request !== 'function') return;
    setPermission('requesting');
    try {
      const result = await request.call(window.DeviceOrientationEvent);
      if (mountedRef.current) setPermission(result === 'granted' ? 'granted' : 'denied');
    } catch {
      if (mountedRef.current) setPermission('denied');
    }
  }

  return { active, permission, canRequest: eligible && (permission === 'prompt' || permission === 'requesting'), requestPermission };
}
