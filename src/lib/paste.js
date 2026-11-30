// 붙여넣기 정리: 다른 곳(웹 페이지·메신저·PDF 등)에서 복사하면 줄마다 빈 줄이 하나씩 끼어 들어오는 경우가 있다.
// 줄바꿈 묶음이 모두 짝수(2, 4…)이고 그런 곳이 두 군데 이상이면 "한 줄씩 띄어 들어온 것"으로 보고 절반으로 줄인다.
//   "가\n\n나\n\n다"        → "가\n나\n다"
//   "가\n\n나\n\n\n\n다"    → "가\n나\n\n다"   (원래 문단 사이 빈 줄은 하나 남김)

/** 고칠 필요가 있으면 고친 글, 아니면 null */
export function fixDoubleSpacing(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').replace(/^[ \t]+$/gm, '');
  const body = t.replace(/\n+$/, '');
  const runs = body.match(/\n+/g);
  if (!runs || runs.length < 2) return null;
  if (runs.some((r) => r.length % 2)) return null; // 홑줄바꿈이 하나라도 있으면 원래 모양
  if (runs.filter((r) => r.length === 2).length < 2) return null;
  const trail = t.slice(body.length);
  return body.replace(/\n+/g, (r) => '\n'.repeat(r.length / 2)) + trail.slice(0, Math.ceil(trail.length / 2));
}
