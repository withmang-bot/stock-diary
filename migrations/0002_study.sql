-- 경제 공부 (2026-12-02): 공부 앱 경제 탭의 '공부' 부분을 그대로 — 기사+내 생각, 주간 강의(ISSUE LOG), 경제 용어 7차 복습, 강의 퀴즈
-- 덧붙이기만 (모의투자 표는 건드리지 않음). 강의 일정은 journals.schedule(증시 일정)에 덧붙임


-- 하루 경제 기사 + 내 생각
CREATE TABLE econ_articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '', -- 쉼표로
  thought TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE INDEX econ_articles_date ON econ_articles(date);

-- 주간 강의 (ISSUE LOG 리포트 올리기)
CREATE TABLE econ_lectures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE, -- 강의일
  title TEXT NOT NULL, -- 예: 2026년 11월 4주차
  brief TEXT NOT NULL DEFAULT '[]', -- 이번 주 한눈에 (JSON 목록)
  summary TEXT NOT NULL DEFAULT '[]', -- 종합 요약 (JSON 목록)
  html TEXT NOT NULL, -- 원본 그대로
  my_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

-- 경제 용어 (강의에서 자동으로) — 영어처럼 7차 복습
CREATE TABLE econ_terms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lecture_id INTEGER REFERENCES econ_lectures(id),
  term TEXT NOT NULL,
  en TEXT NOT NULL DEFAULT '',
  meaning TEXT NOT NULL,
  stage INTEGER NOT NULL DEFAULT 0, -- 끝낸 복습 차수 (0~7)
  next_due TEXT, -- 다음 복습 날 (NULL = 아직 시작 안 함 또는 7차 끝)
  started_on TEXT,
  UNIQUE (term)
);
CREATE INDEX econ_terms_due ON econ_terms(next_due);

-- 강의 퀴즈 — 1주·1달 뒤 다시 풀기
CREATE TABLE econ_quiz (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lecture_id INTEGER NOT NULL REFERENCES econ_lectures(id),
  no INTEGER NOT NULL,
  stem TEXT NOT NULL,
  options TEXT NOT NULL, -- JSON [{k,t}]
  answer TEXT NOT NULL,
  explain TEXT NOT NULL DEFAULT '',
  last_pick TEXT,
  last_on TEXT,
  next_due TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  UNIQUE (lecture_id, no)
);

