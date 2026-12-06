-- 시장 값 자동 불러오기 (2026-12): 야후 파이낸스 하루 종가를 앱을 열 때 불러와 채움
-- 덧붙이기만 (기존 값·기록은 그대로)
-- 항목마다 야후 기호 (예: ^KS11, ^IXIC, CL=F, AAPL, 005930.KS). 비우면 자동으로 안 불러오고 예전처럼 직접 적음
ALTER TABLE econ_items ADD COLUMN ticker TEXT NOT NULL DEFAULT '';
-- 1 = 자동으로 채운 값 (다음에 불러올 때 고쳐질 수 있음), 0 = 직접 적은 값 (자동이 절대 덮어쓰지 않음)
ALTER TABLE econ_values ADD COLUMN auto INTEGER NOT NULL DEFAULT 0 CHECK (auto IN (0, 1));
-- 기본 항목에 기호 넣기 (이름으로 찾음 — 이름을 바꾼 항목은 설정에서 직접 넣으면 됨)
UPDATE econ_items SET ticker = '^KS11' WHERE name IN ('코스피', 'KOSPI');
UPDATE econ_items SET ticker = '^KQ11' WHERE name IN ('코스닥', 'KOSDAQ');
UPDATE econ_items SET ticker = '^IXIC' WHERE name IN ('나스닥', 'NASDAQ');
UPDATE econ_items SET ticker = '^GSPC' WHERE name IN ('S&P500', 'S&P 500');
UPDATE econ_items SET ticker = '^DJI' WHERE name IN ('다우존스', '다우', 'DOW');
UPDATE econ_items SET ticker = 'CL=F' WHERE name IN ('WTI 유가', 'WTI', '유가');
UPDATE econ_items SET ticker = 'GC=F' WHERE name IN ('금', '금값');
UPDATE econ_items SET ticker = 'KRW=X' WHERE name IN ('원/달러', '환율', '원달러');
-- 내 주식 묶음의 미국 종목 중 이름이 영어 기호(INTC, MU …)인 것은 그 이름 그대로
UPDATE econ_items SET ticker = name
WHERE ticker = '' AND currency = 'USD' AND length(name) BETWEEN 1 AND 5 AND name NOT GLOB '*[^A-Z.]*'
  AND group_id IN (SELECT id FROM econ_groups WHERE is_stock = 1);
