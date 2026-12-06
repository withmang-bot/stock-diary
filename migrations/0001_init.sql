-- 모의투자 일지 (2026-12-01). 덧붙이기만 하는 마이그레이션
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_fails (at INTEGER NOT NULL);

-- 돈 넣고 빼기 (처음 시작 금액도 여기 '입금'으로)
CREATE TABLE cash_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  amount REAL NOT NULL, -- + 넣음, - 뺌
  memo TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

-- 종목 (보유·관심)
CREATE TABLE stocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  link TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1))
);

-- 매매
CREATE TABLE trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  qty REAL NOT NULL CHECK (qty > 0),
  price REAL NOT NULL CHECK (price >= 0),
  expect TEXT NOT NULL DEFAULT '' CHECK (expect IN ('', 'up', 'down', 'flat')),
  actual TEXT NOT NULL DEFAULT '' CHECK (actual IN ('', 'up', 'down', 'flat')),
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX trades_date ON trades(date);
CREATE INDEX trades_stock ON trades(stock_id, date);

-- 종목 현재가 (직접 적음)
CREATE TABLE prices (
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  date TEXT NOT NULL,
  value REAL NOT NULL,
  PRIMARY KEY (stock_id, date)
);

-- 날짜별 일지
CREATE TABLE journals (
  date TEXT PRIMARY KEY,
  schedule TEXT NOT NULL DEFAULT '', -- 주요 증시 일정
  plan TEXT NOT NULL DEFAULT '', -- 매매 계획
  mood TEXT NOT NULL DEFAULT '' CHECK (mood IN ('', 'fear', 'anxious', 'neutral', 'hope', 'greed')),
  mood_note TEXT NOT NULL DEFAULT '',
  thought TEXT NOT NULL DEFAULT '', -- 그날의 생각
  updated_at INTEGER NOT NULL
);

-- 주간 시나리오 (월요일 날짜로)
CREATE TABLE scenarios (
  week TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 지수 (코스피·나스닥 …) 와 날짜별 값
CREATE TABLE indices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  link TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1))
);
CREATE TABLE index_values (
  index_id INTEGER NOT NULL REFERENCES indices(id),
  date TEXT NOT NULL,
  value REAL NOT NULL,
  PRIMARY KEY (index_id, date)
);

INSERT INTO indices (name, link, sort) VALUES
  ('코스피', 'https://m.stock.naver.com/domestic/index/KOSPI/total', 1),
  ('코스닥', 'https://m.stock.naver.com/domestic/index/KOSDAQ/total', 2),
  ('나스닥', 'https://m.stock.naver.com/worldstock/index/.IXIC/total', 3),
  ('S&P500', 'https://m.stock.naver.com/worldstock/index/.INX/total', 4);
