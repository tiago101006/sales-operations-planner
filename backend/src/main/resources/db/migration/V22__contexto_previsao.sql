ALTER TABLE calendario ADD COLUMN periodo_especial VARCHAR(160) NULL;
CREATE INDEX ix_promocao_lote_produto_datas ON promocao(lote_id,produto_id,inicio,fim);
