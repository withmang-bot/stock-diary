-- 관심 종목: 산 적 없이 지켜보는 종목. 넣은 날 종가를 기준으로 '넣은 뒤 +/−%'를 보여 줌
-- NULL = 예전에 넣은 종목(넣은 날 모름) → 화면에서는 처음 불러온 종가 날짜를 기준으로 씀
ALTER TABLE stocks ADD COLUMN watch_from TEXT CHECK (watch_from IS NULL OR watch_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
