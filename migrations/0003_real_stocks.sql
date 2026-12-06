-- 실제 내 주식 (2026-12-02): 모의투자 보유 종목과 따로. 공부 앱 '내 주식'과 같은 방식
-- 덧붙이기만 (모의투자 표는 건드리지 않음)

-- 실제 종목
CREATE TABLE real_stocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '', -- 네이버 증권 바로가기 (비우면 검색)
  currency TEXT NOT NULL DEFAULT 'KRW' CHECK (currency IN ('KRW', 'USD')),
  sort INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)), -- 뺀 종목 (지난 기록은 남김)
  created_at INTEGER NOT NULL
);

-- 날짜별 종가 — 직접 적음
CREATE TABLE real_values (
  stock_id INTEGER NOT NULL REFERENCES real_stocks(id),
  date TEXT NOT NULL, -- YYYY-MM-DD
  value REAL NOT NULL CHECK (value >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (stock_id, date)
);

-- 매수·매도 (+ 앱 쓰기 전부터 가진 '시작 보유')
CREATE TABLE real_trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_id INTEGER NOT NULL REFERENCES real_stocks(id),
  date TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  is_start INTEGER NOT NULL DEFAULT 0 CHECK (is_start IN (0, 1)),
  qty REAL NOT NULL CHECK (qty > 0),
  price REAL NOT NULL CHECK (price >= 0),
  my_reason TEXT NOT NULL DEFAULT '',
  teacher_reason TEXT NOT NULL DEFAULT '', -- 강의 선생님이 말한 이유
  lecture_id INTEGER, -- 그 이유가 나온 강의 (econ_lectures, 선택)
  created_at INTEGER NOT NULL
);
CREATE INDEX real_trades_stock ON real_trades(stock_id, date);
