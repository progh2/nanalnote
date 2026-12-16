// 데스크톱 앱 자동 업데이트 (Tauri updater)
// - 켤 때(조금 뒤)와 6시간마다 GitHub 릴리스의 latest.json 을 보고, 서명이 맞는 새 버전이 있으면 알린다
// - [업데이트] → 저장 → 내려받아 설치 → 다시 켜기
// - 포터블판(USB)은 설치판처럼 바꿔 끼울 수 없어서 새 버전 소식과 내려받기 주소만 알린다
import { toast, confirmDialog } from './util.js';
import { isDesktop, appPaths } from './desktop.js';

const RELEASES = 'https://github.com/progh2/nanalnote/releases/latest';
const EVERY = 6 * 60 * 60 * 1000;
let busy = false;

export async function appVersion() {
  if (!isDesktop()) return '';
  const { getVersion } = await import('@tauri-apps/api/app');
  return getVersion();
}

/** 새 버전 확인. manual: 설정에서 눌렀을 때(없으면 "최신" 알림) */
export async function checkUpdate(app, { manual = false } = {}) {
  if (!isDesktop() || busy) return;
  busy = true;
  try {
    const portable = (await appPaths().catch(() => null))?.portable;
    if (portable) return await checkPortable(manual);
    const { check } = await import('@tauri-apps/plugin-updater');
    const up = await check();
    if (!up) { if (manual) toast(`지금이 최신 버전이에요 (v${await appVersion()}).`, 'ok'); return; }
    toast(`나날노트 v${up.version} 이 나왔어요.`, 'info', { label: '업데이트', onClick: () => install(app, up) });
  } catch (e) {
    if (manual) toast(`업데이트를 확인하지 못했어요: ${e.message || e}`, 'error');
  } finally { busy = false; }
}

async function install(app, up) {
  const notes = (up.body || '').trim();
  if (!(await confirmDialog(`v${up.version} 로 업데이트`, `${notes ? `${notes.slice(0, 400)}\n\n` : ''}저장한 뒤 새 버전을 내려받아 설치하고 다시 켜요.`, '업데이트'))) return;
  try {
    if (app.store?.dirty) await app.save({ silent: true });
    let got = 0, total = 0;
    await up.downloadAndInstall((ev) => {
      if (ev.event === 'Started') total = ev.data?.contentLength || 0;
      if (ev.event === 'Progress') { got += ev.data?.chunkLength || 0; if (total) toast(`새 버전 내려받는 중… ${Math.round((got / total) * 100)}%`); }
      if (ev.event === 'Finished') toast('설치하는 중…');
    });
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (e) { toast(`업데이트하지 못했어요: ${e.message || e}`, 'error'); }
}

/** 포터블: 릴리스 번호만 비교 */
async function checkPortable(manual) {
  const res = await fetch('https://api.github.com/repos/progh2/nanalnote/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const latest = String((await res.json()).tag_name || '').replace(/^v/, '');
  const cur = await appVersion();
  if (latest && newer(latest, cur)) {
    toast(`나날노트 v${latest} 이 나왔어요 (포터블판은 새 zip 으로 바꿔 주세요).`, 'info', { label: '내려받기', onClick: async () => { const { openUrl } = await import('@tauri-apps/plugin-opener'); openUrl(RELEASES); } });
  } else if (manual) toast(`지금이 최신 버전이에요 (v${cur}).`, 'ok');
}

/** "1.10.0" > "1.9.2" */
export function newer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0; }
  return false;
}

/** 켤 때 30초 뒤 한 번, 그 뒤 6시간마다 */
export function setupUpdater(app) {
  if (!isDesktop()) return;
  setTimeout(() => checkUpdate(app), 30000);
  setInterval(() => checkUpdate(app), EVERY);
}
