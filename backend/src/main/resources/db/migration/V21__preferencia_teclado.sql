CREATE TABLE preferencia_teclado (
    utilizador_id BIGINT PRIMARY KEY,
    atalhos_ativos BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (utilizador_id) REFERENCES utilizador(id) ON DELETE CASCADE
) ENGINE=InnoDB;
