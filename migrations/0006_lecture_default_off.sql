-- 새로 설치하는 분은 '주간 강의(ISSUE LOG)'를 꺼진 채로 시작 (그 강의를 듣는 분만 설정에서 켜기)
-- 이미 쓰고 있는 앱(비밀번호를 정한 앱)은 그대로 켜 둠. 덧붙이기만
INSERT OR IGNORE INTO settings (key, value)
SELECT 'show_lecture', '0' WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'pw_hash');
