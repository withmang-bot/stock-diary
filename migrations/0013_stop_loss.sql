-- 손절 규칙(한 줄) · 종목별로 직접 적은 손절가
-- 규칙: 산 가격(평균 매수가)보다 loss_pct% 떨어지면 손절 / even_pct% 오르면 손절선을 산 가격으로 /
--       trail_from_pct% 오르면 그 뒤 최고가에서 trail_gap_pct% 아래로 따라 올림. 0이면 그 단계는 안 씀.
-- 줄이 없으면 규칙 꺼짐(앱이 기본값 7 · 10 · 20 · 10을 보여 줌)
CREATE TABLE IF NOT EXISTS stop_rule (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  loss_pct REAL NOT NULL DEFAULT 7 CHECK (loss_pct > 0 AND loss_pct < 100),
  even_pct REAL NOT NULL DEFAULT 10 CHECK (even_pct >= 0 AND even_pct <= 1000),
  trail_from_pct REAL NOT NULL DEFAULT 20 CHECK (trail_from_pct >= 0 AND trail_from_pct <= 1000),
  trail_gap_pct REAL NOT NULL DEFAULT 10 CHECK (trail_gap_pct > 0 AND trail_gap_pct < 100),
  updated_at INTEGER NOT NULL DEFAULT 0
);
-- 종목마다 직접 적은 손절가 (NULL = 규칙대로)
ALTER TABLE stocks ADD COLUMN stop_price REAL CHECK (stop_price IS NULL OR stop_price > 0);
