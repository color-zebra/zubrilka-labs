-- Выполняет администратор базы: ученику такое расширение ставить нельзя, а смотреть и обнулять счётчики — можно.
CREATE EXTENSION pg_stat_statements;
GRANT EXECUTE ON FUNCTION pg_stat_statements_reset TO student;
GRANT pg_read_all_stats TO student;
