// 삼성헬스 자료 불러오기: 드롭박스·자료 폴더의 "삼성헬스" 폴더(학년도 폴더 안 또는 맨 위, 자동) 또는 고른 파일·zip(직접)
// 종류마다 가장 최근 내보낸 CSV 하나만 읽고, 이 학년도 날짜만 건강기록에 합친다 (같은 날짜는 새 값으로 덮어씀).
import { unzipSync, strFromU8 } from 'fflate';
import { fileKind, pickLatest, stampOf, extract, mergeDays, LABELS } from './shealth.js';
import { yearRange } from './util.js';
import { yearDir } from './mdformat.js';

const STAMP_KEY = (year) => `sn:shealthStamp:${year}`;

/**
 * @param files [{ name, read: () => Promise<string> }]
 * @returns { kinds: [이름], days, changed, outside, warnings: [글], stamp }
 */
export async function importHealth(store, files, onStep = () => {}) {
  const byName = new Map(files.map((f) => [f.name, f]));
  const latest = pickLatest(files.map((f) => f.name));
  const kinds = Object.keys(latest);
  if (!kinds.length) throw new Error('삼성헬스 CSV(수면·걸음·스트레스·운동·체중)를 찾지 못했어요. "com.samsung.shealth.…csv" 파일이 있는 폴더인지 확인해 주세요.');
  const maps = [], warnings = [], ok = [];
  for (const k of kinds) {
    onStep(`${LABELS[k]} 읽는 중…`);
    try {
      maps.push(extract(k, await byName.get(latest[k]).read()));
      ok.push(LABELS[k]);
    } catch (e) { warnings.push(e.message); }
  }
  const all = mergeDays(maps);
  const r = yearRange(store.year);
  const rows = all.filter((x) => x.date >= r.start && x.date <= r.end);
  const changed = store.mergeHealth(rows);
  return { kinds: ok, days: rows.length, changed, outside: all.length - rows.length, warnings, stamp: stampOf(files.map((f) => f.name)) };
}

/** 고른 파일들(CSV 여러 개 또는 zip) → importHealth 용 목록 (zip 은 필요한 CSV 만 풀기) */
export async function filesFromPicked(fileList) {
  const out = [];
  for (const f of fileList) {
    if (/\.zip$/i.test(f.name)) {
      const u8 = new Uint8Array(await f.arrayBuffer());
      const got = unzipSync(u8, { filter: (x) => !/(^|\/)(jsons|files)\//i.test(x.name) && !!fileKind(x.name) });
      for (const [name, data] of Object.entries(got)) out.push({ name: name.split('/').pop(), read: async () => strFromU8(data) });
    } else if (fileKind(f.name)) out.push({ name: f.name, read: () => f.text() });
  }
  return out;
}

/** 저장소의 삼성헬스 폴더 → 파일 목록 (그 기능이 없는 저장소면 null) */
export async function filesFromBackend(backend, year) {
  if (!backend?.listHealthFiles) return null;
  // 학년도 폴더 안의 "삼성헬스" → 없으면 앱 폴더 맨 위의 "삼성헬스"
  let list = year ? await backend.listHealthFiles(`${yearDir(year)}/삼성헬스`) : [];
  if (!list.some((f) => fileKind(f.name))) list = await backend.listHealthFiles();
  return list.filter((f) => fileKind(f.name)).map((f) => ({ name: f.name, read: () => backend.readHealthFile(f) }));
}

/** 앱을 열 때: 삼성헬스 폴더에 새로 내보낸 파일이 있으면 자동으로 읽기 → 결과(없으면 null) */
export async function autoImportHealth(store, { force = false } = {}) {
  const files = await filesFromBackend(store.backend, store.year).catch(() => null);
  if (!files?.length) return null;
  // 종류별 최신 파일만 받아야 하므로 이름만 보고 먼저 판단
  const stamp = stampOf(files.map((f) => f.name));
  const key = STAMP_KEY(store.year);
  if (!force && stamp && localStorage.getItem(key) >= stamp) return null;
  const res = await importHealth(store, files);
  localStorage.setItem(key, stamp);
  return res;
}

/** 결과 → 알림 글 */
export function importMessage(r) {
  const parts = [`삼성헬스 ${r.kinds.join('·')}: ${r.days}일 (${r.changed}일 새로 바뀜)`];
  if (r.outside) parts.push(`다른 학년도 ${r.outside}일은 그 학년도에서 불러오세요`);
  if (r.warnings.length) parts.push(`⚠ ${r.warnings.join(' / ')}`);
  return parts.join(' · ');
}
