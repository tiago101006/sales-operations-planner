CREATE TABLE politica_stock (
  plano_id BIGINT NOT NULL,
  produto_id BIGINT NOT NULL,
  inicio DATE NOT NULL,
  saldo DECIMAL(18,4) NOT NULL,
  prazo INT NOT NULL,
  reserva INT NOT NULL,
  cobertura INT NOT NULL,
  versao BIGINT NOT NULL,
  autor_id BIGINT NOT NULL,
  atualizado_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (plano_id, produto_id),
  FOREIGN KEY (plano_id) REFERENCES plano_publicado(id),
  FOREIGN KEY (produto_id) REFERENCES produto(id),
  FOREIGN KEY (autor_id) REFERENCES utilizador(id)
) ENGINE=InnoDB;
