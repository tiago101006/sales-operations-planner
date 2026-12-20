CREATE TABLE ciclo_mensal (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    mes DATE NOT NULL UNIQUE,
    lote_id BIGINT,
    previsao_id BIGINT,
    plano_id BIGINT,
    reuniao_id BIGINT,
    versao BIGINT NOT NULL DEFAULT 0,
    encerrado_em DATETIME(6),
    encerrado_por BIGINT,
    FOREIGN KEY (lote_id) REFERENCES lote(id),
    FOREIGN KEY (previsao_id) REFERENCES execucao_previsao(id),
    FOREIGN KEY (plano_id) REFERENCES plano_publicado(id),
    FOREIGN KEY (reuniao_id) REFERENCES compromisso(id) ON DELETE SET NULL,
    FOREIGN KEY (encerrado_por) REFERENCES utilizador(id),
    CHECK (DAYOFMONTH(mes)=1)
) ENGINE=InnoDB;

CREATE TABLE etapa_ciclo (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    ciclo_id BIGINT NOT NULL,
    ordem TINYINT NOT NULL,
    titulo VARCHAR(90) NOT NULL,
    responsavel_id BIGINT NOT NULL,
    prazo DATE NOT NULL,
    iniciada BOOLEAN NOT NULL DEFAULT FALSE,
    nota VARCHAR(500) NOT NULL DEFAULT '',
    atualizado_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    UNIQUE (ciclo_id,ordem),
    FOREIGN KEY (ciclo_id) REFERENCES ciclo_mensal(id),
    FOREIGN KEY (responsavel_id) REFERENCES utilizador(id),
    INDEX ix_etapa_prazo (prazo),
    INDEX ix_etapa_responsavel (responsavel_id,prazo)
) ENGINE=InnoDB;
