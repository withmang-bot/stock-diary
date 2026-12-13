-- 주간 돌아보기 · 다음 주 준비 (2026-12): 덧붙이기만
-- 이번 주 시장 이슈: 그 주에 크게 흔들린 이유 한두 줄 (돌아보기 맨 앞)
ALTER TABLE week_reviews ADD COLUMN issue TEXT NOT NULL DEFAULT '';
-- 일정마다 '확인할 것' (예: 마이크론 실적 → 메모리 업황, AI 수요) — 비워 둬도 됨
ALTER TABLE econ_events ADD COLUMN note TEXT NOT NULL DEFAULT '';
-- 그 주 관전 포인트 한 줄 (지난주 돌아보기에서 '다음 주'로 미리 적음)
ALTER TABLE scenarios ADD COLUMN point TEXT NOT NULL DEFAULT '';
-- 다음 주 실행 계획: 주(월요일) × 종목마다 한 줄. stock_id 0 = 현금
CREATE TABLE IF NOT EXISTS week_plans (
  week TEXT NOT NULL CHECK (week GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),  -- 그 주 월요일
  stock_id INTEGER NOT NULL CHECK (stock_id >= 0),                                    -- stocks.id, 0 = 현금
  body TEXT NOT NULL,                                                                  -- 계획 한 줄
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (week, stock_id)
);
