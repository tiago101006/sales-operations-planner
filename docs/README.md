# Documentação da Atlas

[Estado da Atlas e plano de trabalho até à defesa de Projeto II](plano-final.md) · [PDF](plano-final.pdf)

Para instalar a aplicação, começa pelo [guia de arranque](../README.md). O [manual de utilização](manual-utilizacao.md) acompanha um plano desde a primeira importação até à avaliação.

[Ponto 3 · Arquitetura para várias empresas e ensaio de isolamento](arquitetura-empresas.md)

## Trabalho da equipa

| Tarefa | Guias |
| --- | --- |
| Conhecer os perfis e as permissões | [Painéis por perfil](paineis-perfil.md) · [Autenticação e contas](autenticacao.md) |
| Encontrar registos | [Interface web](interface-web.md) · [Pesquisa e filtros](pesquisa-filtros.md) |
| Preparar os dados | [Catálogo](catalogo.md) · [Importação de históricos](importacao-historicos.md) |
| Escolher o método de previsão | [Média Móvel](previsao-media-movel.md) · [ETS](previsao-ets.md) · [Comparação retrospetiva](backtesting.md) |
| Tomar uma decisão | [Cenários, revisões e ajustes](cenarios-ajustes.md) · [Aprovação e publicação](aprovacao-publicacao.md) |
| Avaliar o plano | [Monitorização](monitorizacao.md) · [Análise Inteligente](analise-inteligente.md) |
| Preparar a utilização em equipa | [Plano de adoção](plano-adocao.md) |

## Dados de demonstração

Os conjuntos são fictícios e têm finalidades diferentes. Antes de importar, confirma a instalação de destino e guarda uma [cópia de segurança](backup-restauro.md).

| Conjunto | Quando utilizar |
| --- | --- |
| [Exemplos CSV](../data/exemplos/) | Experimentar o formato de um histórico e os diagnósticos de importação para um produto |
| [Catálogo de 100 produtos](dados-demonstracao.md) | Testar padrões de procura, paginação, validações e indicadores de operação |
| [Distribuidora com 24 referências](simulacao-empresa.md) | Percorrer previsões, ajustes, aprovações e resultados em meses fechados |
| [Equipa fictícia](equipa-demonstracao.md) | Preparar contas de demonstração e respetivos retratos |

## Arquitetura e operação

- [Arquitetura e modelo relacional](arquitetura.md) e [migrações Flyway](flyway.md)
- [Cópias de segurança e restauro](backup-restauro.md)
- [Segurança da instalação](seguranca.md) e [modelo de ameaças](security/sales-operations-planner-threat-model.md)
- [Objetivos do produto](../PRODUCT.md) e [sistema visual Margem](../DESIGN.md)

## Testes e evidência

- [Matriz de cumprimento dos 15 requisitos de Projeto I](matriz-requisitos.md)

- [Validação funcional](validacao-piloto.md) e [revisão técnica de 18 de novembro de 2026](validacao-tecnica-2026-11-18.md)
- [Validação numérica](validacao/README.md), [relatório dos modelos de previsão](validacao/modelos-previsao.pdf) e [ensaio executável com 12 cortes](validacao/modelos-previsao.ipynb)
- [Desempenho, carga e escalabilidade](desempenho.md) e [relatório de 31 de dezembro de 2026](validacao/desempenho.pdf)
- [Protocolo de usabilidade](usabilidade.md), [guião do participante](usabilidade/guiao-participante.md) e [ficha de sessão](usabilidade/ficha-sessao.md)
- [Ensaio do autor](usabilidade/piloto-autor.md), [piloto técnico de 29 de dezembro](usabilidade/piloto-tecnico-2026-12-29.md) e [síntese de resultados](usabilidade/sintese-resultados.md)

Os registos datados descrevem as versões ensaiadas. Para verificar a versão atual, segue os [comandos de teste](../README.md#desenvolvimento-e-testes).
