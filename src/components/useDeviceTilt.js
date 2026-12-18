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

  useEffect(() => {
    if (!eligible || permission !== 'prompt') return;
    let disposed = false;
    let requested = false;

    // Reuse the browser's existing grant, not a localStorage permission guess.
    // Safari may not support these descriptors; keep the gesture fallback then.
    if (navigator.permissions?.query) {
      Promise.all(['accelerometer', 'gyroscope'].map(name => navigator.permissions.query({ name })))
        .then(statuses => {
          if (disposed || requested) return;
          if (statuses.every(status => status.state === 'granted')) setPermission('granted');
          else if (statuses.some(status => status.state === 'denied')) setPermission('denied');
        }).catch(() => {});
    }

    const requestOnFirstGesture = async event => {
      if (requested || !event.isTrusted) return;
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      const request = window.DeviceOrientationEvent.requestPermission;
      if (typeof request !== 'function') return;
      requested = true;
      setPermission('requesting');
      // Keep the call synchronous with the trusted gesture: browsers can require
      // transient activation. Do not await a Permissions API query before this.
      try {
        const result = await request.call(window.DeviceOrientationEvent);
        if (mountedRef.current) setPermission(result === 'granted' ? 'granted' : 'denied');
      } catch {
        if (mountedRef.current) setPermission('denied');
      }
    };
    window.addEventListener('click', requestOnFirstGesture, true);
    window.addEventListener('keydown', requestOnFirstGesture, true);
    return () => {
      disposed = true;
      window.removeEventListener('click', requestOnFirstGesture, true);
      window.removeEventListener('keydown', requestOnFirstGesture, true);
    };
  }, [eligible, permission]);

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

  return { active, permission };
}
