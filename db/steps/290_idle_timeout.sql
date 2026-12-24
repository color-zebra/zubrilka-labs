-- Урок 2-7: забытую транзакцию база закрывает сама. Имя базы у самопроверки другое, поэтому команда собирается из него.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET idle_in_transaction_session_timeout = %L', current_database(), '30s');
END $$;
