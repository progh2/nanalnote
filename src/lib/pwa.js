// PWA: 서비스 워커 등록, 새 버전 알림, 홈 화면 설치
import { toast } from './util.js';
import { isDesktop } from './desktop.js';

let installEvt = null;
const listeners = new Set();
/** 설치할 수 있게 되면(또는 설치하면) 알림 받기 → 설정 화면 버튼을 다시 그림 */
export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const canInstall = () => !!installEvt;
export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function promptInstall() {
  if (!installEvt) return false;
  installEvt.prompt();
  const { outcome } = await installEvt.userChoice.catch(() => ({ outcome: 'dismissed' }));
  installEvt = null;
  listeners.forEach((f) => f());
  return outcome === 'accepted';
}

export function setupPWA() {
  if (isDesktop() || !('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { installEvt = null; listeners.forEach((f) => f()); toast('나날노트를 설치했어요. 홈 화면에서 열 수 있어요.', 'ok'); });

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const ask = (w) => toast('나날노트 새 버전이 나왔어요.', 'info', { label: '새로고침', onClick: () => w.postMessage('skipWaiting') });
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
    // 오래 켜 두어도 새 버전을 알 수 있게: 한 시간마다, 그리고 다시 볼 때
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
      reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('서비스 워커 등록 실패', e));
}
