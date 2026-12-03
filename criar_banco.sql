-- Execute UMA vez, como administrador do MySQL:
--     mysql -u root -p < criar_banco.sql
-- (As tabelas são criadas automaticamente pela aplicação na primeira execução.)

CREATE DATABASE IF NOT EXISTS scada CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'scada'@'localhost'  IDENTIFIED BY 'scada';
CREATE USER IF NOT EXISTS 'scada'@'127.0.0.1' IDENTIFIED BY 'scada';
GRANT ALL PRIVILEGES ON scada.* TO 'scada'@'localhost';
GRANT ALL PRIVILEGES ON scada.* TO 'scada'@'127.0.0.1';
FLUSH PRIVILEGES;
