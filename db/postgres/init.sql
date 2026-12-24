-- Выполняется один раз, при первом запуске базы.
CREATE ROLE student LOGIN PASSWORD 'student' CREATEDB;
CREATE DATABASE klyuch OWNER student;
