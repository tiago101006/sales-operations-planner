-- The business records are the source of each notification. Only receipts are mutable.
CREATE TABLE leitura_notificacao (
    utilizador_id BIGINT NOT NULL,
    chave VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    lida_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (utilizador_id, chave),
    CONSTRAINT fk_leitura_utilizador FOREIGN KEY (utilizador_id) REFERENCES utilizador(id) ON DELETE CASCADE
) ENGINE=InnoDB;
