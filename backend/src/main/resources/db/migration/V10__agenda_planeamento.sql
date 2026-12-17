CREATE TABLE compromisso (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    titulo VARCHAR(120) NOT NULL,
    dia DATE NOT NULL,
    hora TIME NULL,
    categoria VARCHAR(24) NOT NULL,
    responsavel VARCHAR(100) NOT NULL,
    notas VARCHAR(1000) NOT NULL,
    concluido BOOLEAN NOT NULL DEFAULT FALSE,
    versao BIGINT NOT NULL DEFAULT 0,
    criado_por BIGINT NOT NULL,
    atualizado_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (criado_por) REFERENCES utilizador(id),
    INDEX ix_compromisso_dia (dia),
    INDEX ix_compromisso_pendente (concluido,dia)
) ENGINE=InnoDB;
