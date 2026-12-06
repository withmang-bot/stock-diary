-- 국내(원) · 해외(달러) 계좌 나누기 + 종목 값 저절로 불러오기 (2026-12-06)
-- 덧붙이기만 함: 지금까지 적은 종목·입출금은 모두 국내(원)로 그대로
ALTER TABLE stocks ADD COLUMN currency TEXT NOT NULL DEFAULT 'KRW' CHECK (currency IN ('KRW', 'USD')); -- 이 종목이 든 계좌
ALTER TABLE stocks ADD COLUMN ticker TEXT NOT NULL DEFAULT ''; -- 값 불러오기용 코드 (국내 6자리 · 해외 티커), 비면 이름·네이버 주소에서 찾음
ALTER TABLE cash_moves ADD COLUMN currency TEXT NOT NULL DEFAULT 'KRW' CHECK (currency IN ('KRW', 'USD')); -- 넣고 뺀 계좌
ALTER TABLE prices ADD COLUMN auto INTEGER NOT NULL DEFAULT 0 CHECK (auto IN (0, 1)); -- 1 = 저절로 불러온 종가 (직접 적은 값은 덮어쓰지 않음)
