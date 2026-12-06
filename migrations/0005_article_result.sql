-- 기사 예상 결과 확인 (2026-12-02): 며칠 뒤 수혜주·피해주 예상이 맞았는지 — 맞은 것만 모아 보기
-- 덧붙이기만
ALTER TABLE econ_articles ADD COLUMN result TEXT NOT NULL DEFAULT ''; -- 실제로 어떻게 됐나
ALTER TABLE econ_articles ADD COLUMN hit TEXT NOT NULL DEFAULT '' CHECK (hit IN ('', 'o', 'x')); -- '' 확인 전 · o 맞음 · x 틀림
ALTER TABLE econ_articles ADD COLUMN checked_on TEXT; -- 확인한 날
CREATE INDEX econ_articles_hit ON econ_articles(hit);
