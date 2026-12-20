ALTER TABLE compromisso
    ADD COLUMN plano_id BIGINT NULL,
    ADD COLUMN ordem_trabalhos TEXT NULL,
    ADD FOREIGN KEY (plano_id) REFERENCES plano_publicado(id);

CREATE TABLE decisao_reuniao (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    reuniao_id BIGINT NOT NULL,
    texto VARCHAR(1500) NOT NULL,
    autor_id BIGINT NOT NULL,
    criado_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (reuniao_id) REFERENCES compromisso(id),
    FOREIGN KEY (autor_id) REFERENCES utilizador(id),
    UNIQUE (reuniao_id,id)
) ENGINE=InnoDB;

CREATE TABLE tarefa_reuniao (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    reuniao_id BIGINT NOT NULL,
    decisao_id BIGINT NULL,
    titulo VARCHAR(250) NOT NULL,
    responsavel_id BIGINT NOT NULL,
    prazo DATE NOT NULL,
    prioridade ENUM('ALTA','NORMAL','BAIXA') NOT NULL,
    estado ENUM('PENDENTE','EM_CURSO','CONCLUIDA') NOT NULL DEFAULT 'PENDENTE',
    versao BIGINT NOT NULL DEFAULT 0,
    atualizado_em DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (reuniao_id) REFERENCES compromisso(id),
    FOREIGN KEY (reuniao_id,decisao_id) REFERENCES decisao_reuniao(reuniao_id,id),
    FOREIGN KEY (responsavel_id) REFERENCES utilizador(id),
    INDEX ix_tarefa_prazo (prazo),
    INDEX ix_tarefa_responsavel (responsavel_id,estado,prazo)
) ENGINE=InnoDB;
