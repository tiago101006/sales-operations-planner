# NexoPlan • Matriz de cumprimento dos requisitos

**Projeto II · 29 de dezembro de 2026 · Versão local com a migração V22**

A referência é o relatório de Projeto I de Tiago Dias, tabelas 3 e 4 (pp. 6 e 7), tabela 12 (p. 26) e anexo B. A coluna «Projeto I» preserva a classificação do relatório entregue. A coluna «Atual» reflete o que foi possível demonstrar nesta revisão. A prioridade 1 ou 2 é a original. Cada requisito conta uma vez.

**14 de 15 realizados (93,3%)**. No final de Projeto I estavam realizados 11 de 15 (73,3%). RF01, RNF03 e RNF06 passaram de parciais a realizados. Os nove requisitos funcionais estão cumpridos. Dos seis não funcionais, falta concluir a avaliação de usabilidade (RNF01). Esta percentagem mede apenas o cumprimento dos requisitos originais.

## Requisitos funcionais

| Código | Prioridade | Critério de aceitação | Projeto I | Atual | Evidência verificada |
| --- | --- | --- | --- | --- | --- |
| RF01 | 1 | Importar vendas ou consumo, calendários e promoções. Identificar linha, campo e motivo dos erros e excluir lotes inválidos da previsão. | Parcial | Realizado | A importação rejeita o lote inteiro em caso de erro. O teste com uma campanha de fevereiro a março confirma a associação aos dois meses. A previsão recusa lotes de tipo errado ou validados após o corte. [Importações][I] · [Previsão][F] · [Navegador][W] |
| RF02 | 1 | Repetir a previsão com o mesmo histórico e parâmetros por média móvel ou ETS. Guardar a configuração e avisar quando faltam dados. | Realizado | Realizado | Os testes repetem os cálculos, comparam as quantidades e verificam os parâmetros guardados, as séries curtas e as lacunas. [Média móvel][F] · [ETS][E] |
| RF03 | 1 | Comparar lado a lado os desvios dos cenários da mesma execução. Alterar um sem modificar os restantes. | Realizado | Realizado | O ajuste para 120 unidades no cenário otimista manteve o conservador em 90 e preservou a previsão base. A comparação também cobre bases iguais a zero. [Cenários][S] |
| RF04 | 1 | Exigir um motivo para cada ajuste de produto e mês e conservar o histórico da célula. | Realizado | Realizado | O teste rejeita ajustes inválidos e verifica, em alterações sucessivas, a autoria, o motivo e os valores anterior e final. [Ajustes][S] |
| RF05 | 1 | Apresentar MAE, MAPE, cobertura e indicadores operacionais. Identificar os pares usados, os zeros excluídos e os dados em falta. | Realizado | Realizado | No caso de referência, o MAE usa dois pares e o MAPE usa um. O teste verifica a exclusão do zero e distingue valores em falta de quantidades iguais a zero. [Monitorização][M] |
| RF06 | 1 | Distribuir o plano aprovado por CSV e API de leitura com as mesmas linhas e quantidades. | Realizado | Realizado | O teste compara as 213 linhas do CSV com duas páginas da API e verifica que o plano publicado permanece inalterado. [Publicação][P] |
| RF07 | 1 | Bloquear a edição após submissão, identificar quem decide e exigir motivo na devolução. | Realizado | Realizado | Os testes cobrem bloqueio, aprovação independente, devolução fundamentada e correção numa nova revisão. [Aprovação][P] · [Navegador][W] |
| RF08 | 1 | Avaliar o plano com procura observada e dados operacionais. Guardar os lotes e a data de corte sem alterar a publicação. | Realizado | Realizado | A correção origina uma avaliação distinta. Os testes verificam a conservação do resultado anterior e a exclusão de dados posteriores ao corte. [Avaliações][M] |
| RF09 | 2 | Consultar versões e decisões e reconstituir a origem do plano e os motivos dos ajustes. | Realizado | Realizado | A revisão de origem fica ligada à publicação. A cópia preserva os ajustes herdados mesmo que o rascunho original mude. [Revisões][S] · [Ciclo e publicação][P] |

## Requisitos não funcionais

| Código | Prioridade | Critério de aceitação | Projeto I | Atual | Evidência verificada |
| --- | --- | --- | --- | --- | --- |
| RNF01 | 1 | Pelo menos quatro em cinco planeadores importam dados, comparam cenários e justificam um ajuste sem ajuda. Os valores dos gráficos também constam de tabelas. | Parcial | Parcial | O [ensaio técnico][T] confirmou a correspondência entre o gráfico e a tabela para SKU001 em novembro de 2026, antes e depois do ajuste. Faltam as cinco sessões independentes. [Protocolo][U] · [Ensaio do autor][A] |
| RNF02 | 1 | Gravar ajuste e evento em conjunto. Impedir a edição e a eliminação do histórico pela API. | Realizado | Realizado | Uma falha simulada anula a alteração da célula, da versão e do registo de auditoria. Os pedidos de alteração do histórico são recusados. [Auditoria][S] |
| RNF03 | 1 | Em 30 medições após aquecimento, obter p95 até 2 000 ms entre guardar o ajuste e ver o cenário recalculado, com 100 produtos e três meses. | Parcial | Realizado | O p95 foi de 146,1 ms e a mediana de 125,1 ms. O navegador confirmou a versão, a tabela paginada, o gráfico e a contagem de ajustes após a gravação. [Ensaio][D] |
| RNF04 | 1 | Recusar pedidos sem sessão ou sem autorização, incluindo o acesso direto a identificadores no endereço. | Realizado | Realizado | Os testes enviam pedidos diretamente à API. Um consumidor pode ler o plano publicado e não pode consultar a revisão interna. Também se verificam pedidos anónimos e ações reservadas a outros perfis. [Perfis][P] · [Sessões][I] |
| RNF05 | 1 | Duas aprovações simultâneas da mesma revisão só podem criar um plano e um evento de aprovação. | Realizado | Realizado | Duas aprovações concorrentes devolveram HTTP 201 e 409. A consulta à base confirmou um plano e um evento. O teste de falha confirma a reversão da operação. [Concorrência][P] |
| RNF06 | 2 | Restaurar em ambiente isolado e preservar o plano, as linhas, as revisões, os eventos e os ficheiros importados. | Parcial | Realizado | O restauro conferiu 44 tabelas e 15 ficheiros. Preservou 5 planos, 666 linhas de plano, 13 revisões e 111 eventos. O servidor arrancou e recusou a consulta sem sessão. [Restauro][B] |

## Como interpretar a revisão

O anexo B de Projeto I organiza os ensaios de V01 a V07. Esta matriz mantém as referências originais e acrescenta testes da versão local. A bateria de 23 de dezembro terminou com 172 testes do servidor, 155 testes unitários da interface e 19 testes no navegador aprovados. As contagens dizem respeito à aplicação inteira. A aceitação de cada requisito depende do critério da sua linha.

| Ensaio | Requisitos relacionados | Verificação a consultar |
| --- | --- | --- |
| V01 | RF01, RF02 | [ImportTests][I] · `calendarAndPromotionsAreAtomicAndLinkedToForecast`, `rejectsDuplicateAndPublishesNoPartialData`. [ForecastTests][F] · `contextRequiresTheRightLotValidatedByTheCutoff`, `reproducesForecastAndPreservesVersionsAndSource`. [EtsForecastTests][E] · `fitsEtsAndPreservesLearnedParametersAndReproducibility`. |
| V02 | RF03, RF04, RNF02 | [ScenarioTests][S] · `preservesBaselineAndOtherScenarioAndAuditsSequentialOverrides`, `comparesSameExecutionAndHandlesZeroBaselinesWithoutDivisionByZero`, `rollsBackAuditCellAndVersionWhenFinalWriteFails` e `enforcesProfilesCsrfAndReadOnlyAuditEndpoints`. |
| V03 | RF07, RF09, RNF05 | [PlanWorkflowTests][P] · `submitsFreezesAndPublishesExactSnapshotOnce`, `returnsWithReasonAndCorrectsInANewRevision`, `concurrentApprovalsPublishExactlyOnePlan` e `monthlyCycleUsesLinkedEvidenceAndFreezesOnClosure`. |
| V04 | RF06, RNF04 | [PlanWorkflowTests][P] · `csvMatchesEveryApiPageEscapesTextAndUsesImmutableSnapshot` e `consumerCanDownloadPublishedPlanButNotInternalRevision`. [ImportTests][I] · `enforcesRolesCsrfAndPagination`. |
| V05 | RF05, RF08 | [MonitoringTests][M] · `calculatesAcceptanceCaseOnCommonPairsAndSeparatesHorizons`, `weightsOperationalRatiosAndKeepsMissingFieldsNullIndependentlyOfActuals` e `correctionsProduceSeparateEvaluationsAndPreservePreviousResults`. |
| V06 | RNF01, RNF03 | [Sessões de usabilidade por realizar][U]. [Ensaio no navegador][D] e [medições de 23 de dezembro][R]. |
| V07 | RNF06 | [Procedimento de restauro][B] e [resultado de 23 de dezembro][V]. |

### Alcance dos ensaios de 23 de dezembro

- **RNF03.** O ensaio usou 300 células, um utilizador, cinco ajustes de aquecimento e 30 ajustes medidos. A página apresentava 10 linhas. O cronómetro terminou após a atualização da vista e dois ciclos de desenho do navegador. O p95 corresponde ao 29.º tempo por ordem crescente. O ensaio mede a atualização da revisão paginada, sem exigir que as 300 células apareçam simultaneamente ou que terminem as animações decorativas. Ver [método e resultados](desempenho.md).
- **RNF06.** A cópia temporária foi verificada antes e depois da extração. O restauro decorreu numa base MySQL e num volume novos. Compararam-se os esquemas, as contagens, o conteúdo dos dados e os originais. A cópia restaurada foi removida após a verificação. As tabelas de calendário e promoção estavam vazias neste conjunto. A importação desses dados foi ensaiada separadamente no RF01.

### O que falta demonstrar no RNF01

1. Recrutar cinco planeadores distintos e registar a sua experiência. Se a amostra for composta por colegas sem esse perfil, apresentar o exercício como exploratório e explicitar a limitação.
2. Usar o mesmo [guião](usabilidade/guiao-participante.md) e dados equivalentes em cada sessão. Observar a importação (U01), a comparação (U02) e a justificação de um ajuste (U03). Assinalar a ajuda prestada na [ficha de sessão](usabilidade/ficha-sessao.md).
3. Conferir, por produto e mês, se os valores dos gráficos têm correspondência nas tabelas. Registar a página, a série e qualquer diferença de arredondamento.
4. Contar uma única vez cada participante que conclua as três tarefas sem ajuda na primeira sessão medida. Registar os resultados na [síntese](usabilidade/sintese-resultados.md). O limiar é de quatro pessoas em cinco. O inquérito inicial, o piloto guiado e o ensaio técnico ficam fora da contagem.

### Funcionalidades adicionais

A comparação automática de modelos (EX01) e a análise inteligente (EX02) permanecem fora dos 15 requisitos. Também ficaram fora da contagem as extensões posteriores de qualidade e classificação ABC/XYZ, simulação, capacidade, stocks, finanças, reuniões, calendário, ciclos mensais, alertas, notificações, exportação em PDF, pesquisa, acessibilidade e personalização. A importação de calendários e promoções integra o RF01. O calendário de reuniões tem outra finalidade.

[I]: ../backend/src/test/java/pt/tiagodias/sop/ImportTests.java
[F]: ../backend/src/test/java/pt/tiagodias/sop/ForecastTests.java
[E]: ../backend/src/test/java/pt/tiagodias/sop/EtsForecastTests.java
[S]: ../backend/src/test/java/pt/tiagodias/sop/ScenarioTests.java
[M]: ../backend/src/test/java/pt/tiagodias/sop/MonitoringTests.java
[P]: ../backend/src/test/java/pt/tiagodias/sop/PlanWorkflowTests.java
[W]: ../frontend-tests/workflow.spec.mjs
[U]: usabilidade.md
[A]: usabilidade/piloto-autor.md
[T]: usabilidade/piloto-tecnico-2026-12-29.md
[D]: ../frontend-tests/performance.spec.mjs
[B]: ../scripts/backup.py
[V]: resultados/restauro-2026-12-23.json
[R]: resultados/desempenho-2026-12-23.json
