// 7차 복습 일정 (서버·화면 같이 씀)
// 넣은 날 → 1일 뒤 1차, 그 뒤로 1·1·3·7·15·30일 (바로 앞 복습을 끝낸 날 기준)
export const GAP = [1, 1, 1, 3, 7, 15, 30];

export const addDaysISO = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** 앞으로의 복습 예정일. stage = 끝낸 차수(0~7), nextDue = 다음 복습 날. 제때 하면 이 날짜들 (밀리면 그만큼 뒤로) */
export function upcoming(stage: number, nextDue: string | null): { round: number; date: string }[] {
  if (!nextDue || stage >= 7) return [];
  const out = [{ round: stage + 1, date: nextDue }];
  for (let r = stage + 2; r <= 7; r++) out.push({ round: r, date: addDaysISO(out[out.length - 1].date, GAP[r - 1]) });
  return out;
}

/** 오늘 공부하면 잡히는 7번 날짜 */
export const planFrom = (learnedOn: string) => upcoming(0, addDaysISO(learnedOn, GAP[0]));
