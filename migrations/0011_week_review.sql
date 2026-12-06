-- 주간 매매 일지 양식 맞추기 (2026-12): 시나리오를 오를 때/내릴 때로 나누기 · 이번 주 돌아보기(계좌 점검 · 피드백)
-- 덧붙이기만. 예전에 적은 시나리오(body)는 그대로 두고 함께 보여 줌
ALTER TABLE scenarios ADD COLUMN up TEXT NOT NULL DEFAULT '';   -- ▲ 오를 때 시나리오
ALTER TABLE scenarios ADD COLUMN down TEXT NOT NULL DEFAULT ''; -- ▼ 내릴 때 시나리오
CREATE TABLE IF NOT EXISTS week_reviews (
  week TEXT PRIMARY KEY,                     -- 그 주 월요일 (YYYY-MM-DD)
  hold_note TEXT NOT NULL DEFAULT '',        -- 계좌 점검: 보유·매도 결정의 근거
  judge TEXT NOT NULL DEFAULT '' CHECK (judge IN ('', 'o', 'x')),            -- 판단 맞음/틀림
  mood TEXT NOT NULL DEFAULT '' CHECK (mood IN ('', 'keep', 'shaken')),      -- 심리 지킴/흔들림
  feedback TEXT NOT NULL DEFAULT '',         -- 피드백 한 줄
  updated_at INTEGER NOT NULL
);
