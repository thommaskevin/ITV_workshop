-- =====================================================================
--  Esquema do SCADA simulado (MySQL 8 / InnoDB). Idempotente.
--  Todas as datas em UTC (a conexão fixa time_zone = '+00:00').
--  Atenção: o carregador divide os comandos pelo ponto e vírgula no fim da linha.
-- =====================================================================

CREATE TABLE IF NOT EXISTS equipamentos (
    tag           VARCHAR(20)  NOT NULL PRIMARY KEY,
    tipo          ENUM('BOMBA','VALVULA') NOT NULL,
    descricao     VARCHAR(120),
    estado        VARCHAR(20)  NOT NULL,
    atualizado_em DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sensores (
    tag           VARCHAR(20)  NOT NULL PRIMARY KEY,
    descricao     VARCHAR(120),
    unidade       VARCHAR(10),
    valor_atual   DOUBLE NULL,
    limite_ll     DOUBLE NULL,
    limite_l      DOUBLE NULL,
    limite_h      DOUBLE NULL,
    limite_hh     DOUBLE NULL,
    estado_alarme VARCHAR(10)  NOT NULL DEFAULT 'NORMAL',
    atualizado_em DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS leituras_sensores (
    id    BIGINT AUTO_INCREMENT PRIMARY KEY,
    ts    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    tag   VARCHAR(20) NOT NULL,
    valor DOUBLE NOT NULL,
    INDEX idx_leituras_tag_ts (tag, ts),
    CONSTRAINT fk_leituras_sensor FOREIGN KEY (tag) REFERENCES sensores(tag)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS fila_comandos (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    criado_em    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    equipamento  VARCHAR(20) NOT NULL,
    comando      ENUM('LIGAR','DESLIGAR','ABRIR','FECHAR','RESETAR') NOT NULL,
    origem       VARCHAR(80) NOT NULL DEFAULT 'api',
    motivo       VARCHAR(300) NULL,
    status       ENUM('PENDENTE','EXECUTADO','REJEITADO') NOT NULL DEFAULT 'PENDENTE',
    resultado    VARCHAR(300) NULL,
    executado_em DATETIME(3) NULL,
    INDEX idx_fila_status (status, id),
    CONSTRAINT fk_fila_equip FOREIGN KEY (equipamento) REFERENCES equipamentos(tag)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS log_eventos (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    ts              DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    severidade      ENUM('INFO','AVISO','CRITICO') NOT NULL,
    tag             VARCHAR(20) NULL,
    codigo          VARCHAR(60) NOT NULL,
    mensagem        VARCHAR(500) NOT NULL,
    reconhecido     TINYINT(1) NOT NULL DEFAULT 0,
    reconhecido_por VARCHAR(60) NULL,
    reconhecido_em  DATETIME(3) NULL,
    INDEX idx_log_ts (ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ocorrencias (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    ts           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    operador     VARCHAR(60) NOT NULL,
    turno        CHAR(1) NULL,
    categoria    ENUM('OPERACAO','MANUTENCAO','SEGURANCA','QUALIDADE','OUTRO') NOT NULL DEFAULT 'OPERACAO',
    tag          VARCHAR(20) NULL,
    descricao    TEXT NOT NULL,
    status       ENUM('ABERTA','EM_ANDAMENTO','ENCERRADA') NOT NULL DEFAULT 'ABERTA',
    encerrada_em DATETIME(3) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE OR REPLACE VIEW v_estado_planta AS
    SELECT 'EQUIPAMENTO' AS categoria, tag, CAST(tipo AS CHAR) AS detalhe, descricao,
           estado AS valor, CAST(NULL AS CHAR) AS unidade, atualizado_em
      FROM equipamentos
    UNION ALL
    SELECT 'SENSOR', tag, estado_alarme, descricao,
           CAST(ROUND(valor_atual, 2) AS CHAR), unidade, atualizado_em
      FROM sensores;

CREATE OR REPLACE VIEW v_leituras_horarias AS
    SELECT tag, DATE_FORMAT(ts, '%Y-%m-%d %H:00:00') AS hora,
           ROUND(AVG(valor), 2) AS media,
           ROUND(MIN(valor), 2) AS minimo,
           ROUND(MAX(valor), 2) AS maximo,
           COUNT(*) AS amostras
      FROM leituras_sensores
     GROUP BY tag, DATE_FORMAT(ts, '%Y-%m-%d %H:00:00');
