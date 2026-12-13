-- 매매를 적을 때 임시로 넣은 그날 값(=매매 가격)이 '직접 적은 값'으로 굳어 진짜 종가로 안 바뀌던 것 바로잡기 (2026-12-14)
-- 같은 날 같은 종목 매매 가격과 똑같은 '직접 값'은 임시 값으로 보고 자동 값으로 돌림 → 다음 자동 불러오기 때 진짜 종가로 바뀜
UPDATE prices SET auto = 1
WHERE auto = 0
  AND EXISTS (SELECT 1 FROM trades t WHERE t.stock_id = prices.stock_id AND t.date = prices.date AND t.price = prices.value);
