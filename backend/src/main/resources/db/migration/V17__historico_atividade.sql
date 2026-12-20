CREATE TABLE atividade (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    ocorrido_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    autor_id BIGINT NOT NULL,
    area VARCHAR(40) NOT NULL,
    acao VARCHAR(90) NOT NULL,
    referencia BIGINT NOT NULL,
    detalhe VARCHAR(1000) NOT NULL,
    anterior TEXT,
    novo TEXT,
    FOREIGN KEY (autor_id) REFERENCES utilizador(id),
    INDEX ix_atividade_autor (autor_id,ocorrido_em,id),
    INDEX ix_atividade_data (ocorrido_em,id)
) ENGINE=InnoDB;
