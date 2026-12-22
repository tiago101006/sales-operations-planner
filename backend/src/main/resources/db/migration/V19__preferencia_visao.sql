CREATE TABLE preferencia_visao (
    utilizador_id BIGINT PRIMARY KEY,
    ordem VARCHAR(800) NOT NULL,
    ocultos VARCHAR(800) NOT NULL,
    indicadores_ocultos VARCHAR(800) NOT NULL,
    atalhos VARCHAR(240) NOT NULL,
    FOREIGN KEY (utilizador_id) REFERENCES utilizador(id) ON DELETE CASCADE
) ENGINE=InnoDB;
