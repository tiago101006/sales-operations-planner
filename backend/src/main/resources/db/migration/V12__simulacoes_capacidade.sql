ALTER TABLE capacidade_plano
    ADD COLUMN nome VARCHAR(100) NOT NULL DEFAULT 'Capacidade inicial',
    ADD UNIQUE KEY uq_capacidade_nome (plano_id,nome);

ALTER TABLE capacidade_plano
    DROP PRIMARY KEY,
    ADD COLUMN id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY;

CREATE TABLE capacidade_versao (
    simulacao_id BIGINT NOT NULL,
    versao BIGINT NOT NULL,
    nome VARCHAR(100) NOT NULL,
    configuracao JSON NOT NULL,
    atualizado_por BIGINT NOT NULL,
    atualizado_em DATETIME(6) NOT NULL,
    PRIMARY KEY (simulacao_id,versao),
    FOREIGN KEY (simulacao_id) REFERENCES capacidade_plano(id),
    FOREIGN KEY (atualizado_por) REFERENCES utilizador(id)
) ENGINE=InnoDB;

INSERT INTO capacidade_versao
SELECT id,versao,nome,configuracao,atualizado_por,atualizado_em FROM capacidade_plano;
