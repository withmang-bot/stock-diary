-- 이슈브리핑 › 시장 (2026-12-03): 공부 앱과 같은 시장 달력 · 실제 내 주식 · 증시 일정
-- 지수 값과 증시 일정은 여기 한 곳에 (일지·모의투자 달력도 여기서 읽음). 실제 주식(real_*)도 '내 주식' 묶음으로 옮김
-- 덧붙이기만: 예전 표(indices · index_values · real_* · journals.schedule)는 지우지 않고 그대로 둠

CREATE TABLE econ_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  is_stock INTEGER NOT NULL DEFAULT 0 CHECK (is_stock IN (0, 1)), -- 1 = 내 주식 묶음 (보유·매매·차트)
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE econ_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES econ_groups(id),
  name TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '', -- 네이버 증권 바로가기 (비우면 검색)
  sort INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)), -- 뺀 항목 (지난 값은 남김)
  currency TEXT NOT NULL DEFAULT 'KRW' CHECK (currency IN ('KRW', 'USD')) -- 내 주식: 원 / 달러
);
CREATE INDEX econ_items_group ON econ_items(group_id, sort);

CREATE TABLE econ_values (
  item_id INTEGER NOT NULL REFERENCES econ_items(id),
  date TEXT NOT NULL, -- YYYY-MM-DD
  value REAL NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (item_id, date)
);

CREATE TABLE econ_trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES econ_items(id),
  date TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  qty REAL NOT NULL CHECK (qty > 0),
  price REAL NOT NULL CHECK (price >= 0),
  my_reason TEXT NOT NULL DEFAULT '',
  teacher_reason TEXT NOT NULL DEFAULT '', -- 강의 선생님이 말한 이유
  lecture_id INTEGER, -- 그 이유가 나온 강의 (선택)
  created_at INTEGER NOT NULL,
  is_start INTEGER NOT NULL DEFAULT 0 CHECK (is_start IN (0, 1)) -- 앱 쓰기 전부터 가진 주식
);
CREATE INDEX econ_trades_item ON econ_trades(item_id, date);

CREATE TABLE econ_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  lecture_id INTEGER,
  UNIQUE (date, title)
);
CREATE INDEX econ_events_date ON econ_events(date);

-- 처음 묶음
INSERT INTO econ_groups (id, name, is_stock, sort) VALUES (1, '한국', 0, 1), (2, '미국', 0, 2), (3, '원자재·환율', 0, 3), (4, '내 주식', 1, 4);

-- 일지 지수 → 시장 항목 (코스피·코스닥은 한국, 나머지는 미국)
INSERT INTO econ_items (group_id, name, link, sort, hidden)
SELECT CASE WHEN name LIKE '%코스%' OR name LIKE '%KOSPI%' OR name LIKE '%KOSDAQ%' THEN 1 ELSE 2 END, name, link, sort, hidden FROM indices ORDER BY sort, id;
INSERT INTO econ_values (item_id, date, value, updated_at)
SELECT e.id, v.date, v.value, 0 FROM index_values v JOIN indices i ON i.id = v.index_id JOIN econ_items e ON e.name = i.name AND e.group_id IN (1, 2);
INSERT INTO econ_items (group_id, name, link, sort) VALUES
  (3, 'WTI 유가', 'https://m.stock.naver.com/marketindex/energy/CLcv1', 1),
  (3, '금', 'https://m.stock.naver.com/marketindex/metals/GCcv1', 2),
  (3, '원/달러', 'https://m.stock.naver.com/marketindex/exchange/FX_USDKRW', 3);

-- 실제 주식 → 내 주식 묶음
INSERT INTO econ_items (group_id, name, link, sort, hidden, currency)
SELECT 4, name, link, sort, hidden, currency FROM real_stocks ORDER BY sort, id;
INSERT INTO econ_values (item_id, date, value, updated_at)
SELECT e.id, v.date, v.value, v.updated_at FROM real_values v JOIN real_stocks s ON s.id = v.stock_id JOIN econ_items e ON e.name = s.name AND e.group_id = 4;
INSERT INTO econ_trades (item_id, date, side, qty, price, my_reason, teacher_reason, lecture_id, created_at, is_start)
SELECT e.id, t.date, t.side, t.qty, t.price, t.my_reason, t.teacher_reason, t.lecture_id, t.created_at, t.is_start FROM real_trades t JOIN real_stocks s ON s.id = t.stock_id JOIN econ_items e ON e.name = s.name AND e.group_id = 4;

-- 일지의 '주요 증시 일정'(줄마다 하나) → 증시 일정
WITH RECURSIVE sp(date, line, rest) AS (
  SELECT date, '', schedule || char(10) FROM journals WHERE TRIM(schedule) <> ''
  UNION ALL
  SELECT date, TRIM(substr(rest, 1, instr(rest, char(10)) - 1)), substr(rest, instr(rest, char(10)) + 1) FROM sp WHERE rest <> ''
)
INSERT OR IGNORE INTO econ_events (date, title) SELECT date, line FROM sp WHERE line <> '';
