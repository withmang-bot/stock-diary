-- 경제 기사 양식 (2026-12-02, 동생 요청): '내 생각' 한 칸 → 원인 · 시장의 해석 · 수혜주와 피해주 세 칸
-- 덧붙이기만. thought 칸은 그대로 둠 (예전 글이 있으면 보여 줌)
ALTER TABLE econ_articles ADD COLUMN cause TEXT NOT NULL DEFAULT ''; -- 원인
ALTER TABLE econ_articles ADD COLUMN reading TEXT NOT NULL DEFAULT ''; -- 시장의 해석
ALTER TABLE econ_articles ADD COLUMN picks TEXT NOT NULL DEFAULT ''; -- 수혜주와 피해주 (예상)
