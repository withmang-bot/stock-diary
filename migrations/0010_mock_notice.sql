-- 모의투자 공지 (2026-12): 카페 공지(기간 · 매매 가능/불가 종목 · 메모)를 각자 적어 두면 일지 맨 위에 늘 보임
-- 덧붙이기만. 지금은 한 줄(id = 1)만 쓰고, 분기가 바뀌면 고쳐 적음 (나중에 지난 공지 모아 보기를 하려면 줄을 늘리면 됨)
CREATE TABLE IF NOT EXISTS mock_notices (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',        -- 예: 1분기 모의투자
  start_date TEXT NOT NULL DEFAULT '',   -- YYYY-MM-DD, 비우면 기간 없음
  end_date TEXT NOT NULL DEFAULT '',     -- YYYY-MM-DD
  allowed TEXT NOT NULL DEFAULT '',      -- 매매 가능 (자유롭게)
  banned TEXT NOT NULL DEFAULT '',       -- 매매 불가 (자유롭게, 예: ETF 매수 금지)
  memo TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
