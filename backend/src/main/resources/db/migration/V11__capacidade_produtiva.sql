CREATE TABLE capacidade_plano (
    plano_id BIGINT PRIMARY KEY,
    configuracao JSON NOT NULL,
    versao BIGINT NOT NULL,
    atualizado_por BIGINT NOT NULL,
    atualizado_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (plano_id) REFERENCES plano_publicado(id),
    FOREIGN KEY (atualizado_por) REFERENCES utilizador(id)
) ENGINE=InnoDB;
