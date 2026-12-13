-- 다음 주 실행 계획에 직접 넣는 항목 (예: 나스닥100, 섹터 ETF) — 관심 종목과 따로. 덧붙이기만
CREATE TABLE IF NOT EXISTS week_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week TEXT NOT NULL CHECK (week GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),  -- 그 주 월요일
  name TEXT NOT NULL CHECK (length(name) > 0),                                        -- 항목 이름
  body TEXT NOT NULL DEFAULT '',                                                      -- 계획 한 줄 (비면 카페 이미지에 안 나옴)
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS week_plan_items_week ON week_plan_items(week);
