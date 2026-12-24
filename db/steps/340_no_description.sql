-- Урок 3-4: у нескольких квартир описания ещё нет. Склеивая тексты, про таких легко забыть.
UPDATE apartments SET description = NULL WHERE id % 997 = 0;
