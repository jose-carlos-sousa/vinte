CREATE TABLE IF NOT EXISTS exams (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  year INTEGER NOT NULL,
  phase TEXT NOT NULL,
  title TEXT NOT NULL,
  content_status TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exams_year_phase ON exams (year DESC, phase);

CREATE TABLE IF NOT EXISTS quick_items (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  year INTEGER NOT NULL,
  payload TEXT NOT NULL,
  FOREIGN KEY (exam_id) REFERENCES exams (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quick_items_exam ON quick_items (exam_id);
