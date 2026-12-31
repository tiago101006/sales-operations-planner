# Atlas 1.0 · Plano de trabalho de Projeto II

## Estado da Atlas em 31 de dezembro

**A prioridade é demonstrar que um planeador consegue usar a Atlas sem ajuda.** Os nove requisitos funcionais estão realizados. Dos seis não funcionais, cinco têm evidência suficiente na matriz. Falta a avaliação com pessoas.

### Referência da revisão

- **14 de 15 requisitos realizados (93,3%).** O relatório de Projeto I, entregue com o nome NexoPlan, registava 11. A importação de calendários e promoções (RF01), a medição do desempenho (RNF03) e o restauro (RNF06) explicam a diferença. A percentagem mede requisitos, não o progresso do semestre.
- **376 testes aprovados.** No [GitHub Actions](https://github.com/tiago101006/sales-operations-planner/actions/runs/53053251585) do commit 9d459fa, as 18 etapas passaram. Os registos mostram 174 testes Java, 159 unitários da interface, 24 em Python e 19 no Chromium. Os ensaios científicos e as sessões com pessoas são avaliações distintas.
- **Uma instalação por organização.** Aplicação Java com Spring Boot, interface web modular, MySQL, 22 migrações Flyway e Docker Compose. Existem cinco perfis de acesso. A gestão central de várias empresas continua por desenvolver.

### O que é possível demonstrar hoje

- **Dados e procura.** Catálogo, importação CSV, calendário, promoções, qualidade dos dados, média móvel, ETS e comparação retrospetiva por horizonte.
- **Decisão.** Cenários, simulação, ajustes justificados, revisão independente, publicação, histórico, exportação CSV e PDF e consulta por API.
- **Operações.** Capacidade por centro, tempos por produto, stocks, reposição, classificação ABC/XYZ, custos, orçamento e margem.
- **Acompanhamento.** Ciclo mensal, reuniões, decisões, tarefas, alertas, monitorização e análise local opcional. A pesquisa, os atalhos, os guias, os filtros e os rascunhos apoiam o trabalho de cada perfil.

### Limites da revisão

Cruzei o relatório local de Projeto I, a [matriz](matriz-requisitos.md), o [manual](manual-utilizacao.md), o código, os resultados guardados e a instalação de demonstração. Consultei o último teste automático e recalculei o p95. Os ensaios anteriores têm versões próprias. Não os repeti todos nesta revisão. As datas académicas exatas continuam por confirmar.

**Como acompanhar o plano.** Tiago revê a lista de quinze em quinze dias. Ao fechar uma tarefa, anota a data e a prova no registo do projeto. Se o recrutamento estiver em risco a 15 de janeiro, pedir apoio ao orientador antes de ajustar a amostra.

## O que os resultados demonstram

**Os dados são sintéticos.** Os ensaios sustentam a correção dos cálculos nos casos estudados. Uma melhoria das vendas, da margem ou do serviço numa empresa real exigiria dados e observações dessa empresa.

### Evidência técnica por ponto

- **4.1 · Modelos.** 1 728 previsões coincidiram com as referências a quatro casas decimais. A média móvel teve menor erro absoluto médio em 60 dos 72 grupos de produto e horizonte. O ETS venceu nos outros 12. Mostrar o produto NX-003, em que a escolha muda com o horizonte.
- **4.2 · Indicadores.** O ensaio abrangeu 288 linhas aprovadas, quatro CSV e 12 PDF, além de capacidade, stocks, finanças e classificação. Os quatro planos têm períodos sobrepostos. Somar as suas vendas duplicaria meses.
- **4.3 · Desempenho.** Com 100 produtos e três meses, o percentil 95 (29.º de 30 tempos ordenados) foi 94,90 ms, abaixo do limite de 2 000 ms. Excluíram-se cinco aquecimentos. O ensaio de carga separado reuniu 27 casos de escala e 2 625 leituras, até 20 sessões simultâneas. O resultado é local.
- **4.4 · Ciclo completo.** Os 29 controlos cobrem o percurso da importação à avaliação. O MAPE passou de 16,55% para 16,63%. O plano aprovado teve um erro superior em 0,08 pontos percentuais. Mostrar este caso para discutir quando um ajuste humano acrescenta valor.
- **4.5 · Recuperação.** O restauro isolado demorou 48,48 segundos e abrangeu 44 tabelas e 10 ficheiros originais. É uma execução distinta do restauro de 23 de dezembro que consta da matriz. Falta ensaiar a recuperação da cópia final da demonstração.
- **4.6 · Escala empresarial.** A simulação original tinha 1 000 produtos, 50 contas, 36 planos e 35 avaliações. Na instalação principal contei 37 previsões, 111 cenários, 37 planos e 35 avaliações. O plano semestral n.º 37 acrescenta 7 000 linhas de dezembro de 2026 a junho de 2027.

### Dois resultados a defender perante o júri

A comparação das 108 000 linhas do ensaio original com as revisões aprovadas confirma a rastreabilidade das quantidades. O aumento do MAPE no ensaio do ciclo mostra porque é necessário avaliar a decisão após a publicação. São dois conjuntos de dados diferentes. Identificar sempre o ensaio antes de citar um valor.

### Onde conferir

Consultar o [índice de validação](validacao/README.md), as [medições](resultados/desempenho-2026-12-31.json), a [carga](resultados/carga-2026-12-31.json), o [ciclo](resultados/ciclo-sop-2026-12-31.json), o [restauro](resultados/recuperacao-2026-12-31.json) e a [simulação original](resultados/empresa-2026-12-31.json). No relatório, identificar a versão, a amostra, a data e os limites de cada resultado.

## Calendário até à defesa

**Meta interna de 14 de maio de 2027.** Ter a entrega e a demonstração prontas antes da janela prevista entre o fim de maio e o início de junho. Se a entrega oficial for anterior, antecipar os marcos finais e preservar duas semanas de margem sempre que possível.

### Janeiro e fevereiro · validar o que existe

- [ ] **04–08 jan · Enquadramento.** Tiago confirma com o orientador as datas, duração da defesa, critérios, modelo de relatório, regras de participação e perfil da amostra. Registar as respostas e reservar cinco sessões e duas alternativas.
- [ ] **11–15 jan · Ponto 3.** Confirmar com o orientador a decisão documentada sobre várias empresas. Escolher a versão do estudo e conferir guiões e dados das cinco cópias. Entregar a decisão de arquitetura e a lista de verificação das sessões.
- [ ] **18–29 jan · Piloto.** Ensaiar U01–U03 numa cópia separada. Resolver bloqueios antes da recolha e fixar a versão. Redigir problema, objetivos, âmbito e método.
- [ ] **01–26 fev · Ponto 3.4 da avaliação.** Realizar cinco sessões independentes. Reservar a última semana para imprevistos. Conservar fichas privadas e uma síntese sem dados identificativos.

### Março e abril · fechar a aplicação e o relatório

- [ ] **01–12 mar · Resultados.** Apurar RNF01, rever a matriz e ordenar dificuldades por impacto. Entregar resultados por tarefa, exemplos e limitações.
- [ ] **15–31 mar · Correções.** Corrigir bloqueios observados e acrescentar testes. Verificar os cinco perfis, teclado, modos claro e escuro, ecrãs pequenos e exportações. Fechar o desenvolvimento funcional a 31 de março.
- [ ] **01–16 abr · Versão candidata.** Repetir os testes automáticos, o ciclo completo, o desempenho e o restauro isolado. Repetir os cálculos afetados por alterações. Guardar versões e resultados. Entregar o relatório completo ao orientador.
- [ ] **19–30 abr · Revisão.** Incorporar comentários, verificar referências, anexos e capturas. Reproduzir a instalação a partir de uma cópia limpa e ensaiar a defesa com cronómetro.

### Maio e junho · entregar e defender

- [ ] **03–14 mai.** Fechar Atlas 1.0, documentação, apresentação e alternativa sem rede. Completar dois ensaios consecutivos dentro do tempo.
- [ ] **Da entrega à defesa.** Confirmar a submissão, guardar o comprovativo, testar o equipamento e atualizar apenas os dados da cópia de demonstração conforme a data.

## Como concluir a avaliação de usabilidade

**O RNF01 permanece parcial.** Para o cumprir, pelo menos quatro dos cinco planeadores têm de concluir as três tarefas sem ajuda do moderador. Também é preciso verificar a correspondência entre gráficos e tabelas.

### Antes de envolver participantes

As cópias P01–P05 estão paradas nas portas 8181–8185. As cinco referenciam a mesma imagem Docker (c03dc293d8f8), diferente da instalação principal (989ad2869cd0). Os guiões locais e a ficha PDF ainda dizem NexoPlan. O modelo Markdown atual diz Atlas. As fichas locais estão por preencher.

- [ ] Preservar as cópias existentes. Se ainda não começou a recolha, preparar uma nova série isolada com a versão Atlas escolhida e repetir o piloto nessa versão. Se já começou, manter as condições originais e identificar a versão no relatório.
- [ ] Conferir imagem, base, dados, cartões, conta de planeador, navegador e estado inicial. Verificar que o cenário otimista ainda não foi ajustado para 30. Não usar a Atlântico Distribuição nem o plano n.º 37 para este ensaio.
- [ ] Reservar 35 a 45 minutos por pessoa. Explicar a participação voluntária e a possibilidade de interromper. Registar experiência e familiaridade. Manter as respostas esperadas fora dos cartões entregues.

### O que observar em cada sessão

- **U01 · Importação.** A pessoa importa o histórico, identifica se foi aceite e indica a contagem de registos.
- **U02 · Comparação.** Compara a base, o otimista e o conservador para SKU001 em novembro de 2026. Localiza os valores no gráfico e na tabela e distingue cenário de publicação.
- **U03 · Justificação.** Altera apenas o otimista para 30 unidades, justifica e confirma o histórico. Verifica que a base e o conservador se mantiveram.

### Regra de decisão

Contar uma pessoa uma única vez pela primeira sessão medida. Registar ajuda, falhas e interrupções. A ajuda integrada é permitida. Excluir o autor e o piloto. Se só houver colegas sem perfil representativo, classificar o estudo como exploratório. Se o limiar falhar, publicar o resultado, corrigir e separar qualquer novo ensaio da primeira amostra.

Usar o [protocolo](usabilidade.md), o [ambiente](usabilidade/ambiente.md), o [guião](usabilidade/guiao-participante.md) e a [síntese](usabilidade/sintese-resultados.md). No repositório, guardar apenas resultados agregados e anónimos.

## Ponto 3 · Arquitetura e prioridades

**Decisão concluída em 31 de dezembro de 2026.** A [avaliação das três opções e o ensaio Norte e Sul](arquitetura-empresas.md) confirmaram a alternativa A para a Atlas 1.0. Mantém-se pendente a preparação da versão das sessões de usabilidade.

**Recomendo manter uma empresa por instalação na Atlas 1.0.** Avaliar a evolução para várias empresas em janeiro permite defender uma decisão de engenharia sem comprometer as sessões, os dados ou a entrega.

### Alternativas analisadas

- **Alternativa A · Instalações independentes.** Cada organização tem aplicação, base de dados, ficheiros e cópias próprios. Facilita o isolamento com a arquitetura atual. Exige atualizar e acompanhar cada instalação.
- **Alternativa B · Aplicação partilhada e bases separadas.** Centraliza a distribuição do software. É necessário associar utilizadores a organizações e encaminhar cada operação, migração, exportação e restauro para a base correta.
- **Alternativa C · Aplicação e base partilhadas.** Requer identificar a organização nos dados e nas regras de unicidade, nas permissões, na pesquisa, nos relatórios, nos ficheiros e na auditoria. Tem o maior impacto no modelo atual.

Para a defesa, usar o diagrama e os resultados das duas instalações descartáveis. O ensaio verificou consultas, exportações e restauros com o mesmo código de produto e valores distintos. A instalação principal ficou fora do ensaio.

### O que entra na versão final

- **Obrigatório.** Preservar os 15 critérios, realizar a avaliação, corrigir erros que impeçam as tarefas ou alterem os resultados, garantir a instalação e recuperação, atualizar os materiais e preparar a defesa.
- **Condicional até março.** Melhorar legibilidade, navegação e acessibilidade onde haja dificuldade observada. Usar imagens com origem documentada nos exemplos apresentados. Limitar a análise inteligente a uma avaliação conhecida e preparar o mesmo percurso sem o modelo local.
- **Depois da defesa.** Plataforma partilhada, faturação por cliente, múltiplos armazéns, fornecedores, execução de compras, integrações ERP, assistente geral, autenticação multifator e exploração pública. A [revisão local](security/revisao-2026-12-23.md) não certifica uma instalação pública.

### Regra para evitar atrasos

Uma funcionalidade nova só entra se resolver um critério em falta ou um bloqueio observado. Registar a evidência, o responsável e o teste de aceitação. A partir de abril, aceitar apenas correções indispensáveis e repetir os ensaios afetados. Em caso de atraso, retirar primeiro o trabalho condicional.

## Entrega e demonstração final

**Pergunta para a defesa** · Como se passa de uma previsão a uma decisão justificada e como se verifica depois se a decisão melhorou o resultado?

### Percurso para as apresentações

1. Abrir a Visão geral da Atlântico Distribuição e selecionar o plano n.º 37. Mostrar o período e escolher um produto com procura positiva e um ajuste visível.
2. Seguir a origem da previsão, comparar os cenários e mostrar a justificação do ajuste. Distinguir quem propôs de quem aprovou. Usar uma cópia descartável para decisões que alterem a fila.
3. Explicar uma consequência na capacidade, no stock ou na margem. Abrir a monitorização, comparar base e aprovado com a procura observada e indicar a cobertura. Terminar com uma ação concreta.
4. Manter um PDF e uma gravação curta disponíveis se a aplicação falhar. Se o tempo for reduzido, preservar a decisão e a medição do resultado. O catálogo de funcionalidades pode ficar em anexo.

### Dados certos em cada data

O [guião do semestre](validacao/semestre-2027.md) identifica os sete pares cumulativos de CSV. Entre janeiro e abril, usar o último mês completo. Na defesa em maio, usar os dados até abril. A partir de 1 de junho, após a disponibilização do lote, podem usar-se os dados até maio. Junho completo só fica disponível em julho. Confirmar previamente os lotes, o corte e a avaliação. Evitar importações duplicadas.

### Critérios para fechar a Atlas 1.0

- [ ] **Código.** Identificar a versão entregue, guardar a ligação à execução aprovada do GitHub e verificar a instalação limpa. Registar limitações e manter fora do pacote credenciais, dados de participantes e cópias privadas.
- [ ] **Relatório.** Problema, objetivos, trabalho relacionado, evolução de NexoPlan para Atlas, arquitetura e modelo de dados, implementação, método, resultados, limitações, conclusões, bibliografia e anexos. Cada requisito tem estado e evidência, incluindo eventuais resultados negativos.
- [ ] **Demonstração.** Preparar manual, dados sintéticos, cópia recuperável, apresentação editável e PDF. Ensaiar sem rede e com o projetor. Confirmar que os números dos diapositivos coincidem com o período escolhido.
- [ ] **Defesa.** Tiago deve conseguir explicar a escolha do modelo, o tratamento dos zeros no MAPE, a aprovação independente, os limites da amostra e a opção de isolamento por instalação. Registar o tempo dos ensaios e preservar a versão submetida.
