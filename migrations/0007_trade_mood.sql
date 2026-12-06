-- 매매마다 심리 (2026-12-03): 하루 심리(journals.mood)와 따로, 매매 한 줄마다 그때의 마음 — 선택
-- 덧붙이기만
ALTER TABLE trades ADD COLUMN mood TEXT NOT NULL DEFAULT '' CHECK (mood IN ('', 'fear', 'anxious', 'neutral', 'hope', 'greed'));
