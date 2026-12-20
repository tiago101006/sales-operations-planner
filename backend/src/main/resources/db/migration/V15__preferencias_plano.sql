CREATE TABLE preferencia_plano (
    utilizador_id BIGINT PRIMARY KEY,
    ultimo_id BIGINT NULL,
    favorito_id BIGINT NULL,
    FOREIGN KEY (utilizador_id) REFERENCES utilizador(id) ON DELETE CASCADE,
    FOREIGN KEY (ultimo_id) REFERENCES plano_publicado(id) ON DELETE SET NULL,
    FOREIGN KEY (favorito_id) REFERENCES plano_publicado(id) ON DELETE SET NULL
) ENGINE=InnoDB;
