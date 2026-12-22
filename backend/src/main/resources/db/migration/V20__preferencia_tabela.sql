CREATE TABLE preferencia_tabela (
    utilizador_id BIGINT NOT NULL,
    tabela VARCHAR(32) NOT NULL,
    configuracao JSON NOT NULL,
    PRIMARY KEY (utilizador_id, tabela),
    FOREIGN KEY (utilizador_id) REFERENCES utilizador(id) ON DELETE CASCADE
) ENGINE=InnoDB;
