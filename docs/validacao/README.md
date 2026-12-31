# Validação numérica da Atlas

Para verificar a separação de duas instalações, consultar o [ensaio Norte e Sul](../arquitetura-empresas.md).

## Projeto II • 4.1 • Validação dos modelos de previsão

[Relatório de quatro páginas](modelos-previsao.pdf) · [Notebook com gráficos](modelos-previsao.ipynb) · [Verificações em Python](../../scripts/validar_modelos.py)

Em 29 de dezembro de 2026, as **1 728 previsões** da versão `323f531` coincidiram com os valores de referência a quatro casas decimais. Os erros absolutos médios (MAE) e os erros percentuais absolutos médios (MAPE) também coincidiram nos 72 grupos de produto e horizonte. Cada modelo foi avaliado sobre os mesmos 864 pares.

| Horizonte | Produtos com menor MAE na Média Móvel | Produtos com menor MAE no ETS | Pares no MAE | Pares no MAPE |
| --- | ---: | ---: | ---: | ---: |
| 1 mês | 17 | 7 | 288 | 243 |
| 2 meses | 20 | 4 | 288 | 243 |
| 3 meses | 23 | 1 | 288 | 243 |
| Total de grupos ou pares | 60 | 12 | 864 | 729 |

Para a água mineral NX-003, o ETS teve menor MAE a um mês (207,17 contra 266,83 unidades). A três meses, a Média Móvel teve menor MAE (372,63 contra 528,43). A contagem de grupos indica a frequência com que cada método teve menor erro. A dimensão dessa diferença deve ser consultada por produto e horizonte.

### Amostra e limites

- O ensaio usa apenas a série VENDAS de [historico_atual.csv](../../data/empresa/historico_atual.csv) da distribuidora fictícia. O [manifesto](../../data/empresa/manifesto.json) identifica a origem e os cinco padrões de procura. Não se juntam os históricos sobrepostos. O ficheiro de realizados da monitorização é independente da avaliação retrospetiva.
- O treino termina em 12 meses sucessivos, de agosto de 2025 a julho de 2026. A avaliação reserva os três meses seguintes a cada corte. Os 864 pares cobrem **336 combinações distintas** de produto e mês, porque vários horizontes podem apontar para o mesmo mês. Os resultados são descritivos. A precisão com vendas reais continua por avaliar.
- O treino retrospetivo respeita a disponibilidade no início do mês seguinte em UTC. Avaliam-se as vendas disponíveis até 1 de novembro de 2026 às 00h00 UTC. As execuções operacionais usam uma data de corte posterior à importação e o mesmo último mês de treino. A igualdade é esperada neste histórico porque cada venda ficou disponível no fecho do respetivo mês.
- Um zero observado conta para o MAE. Os 135 pares com vendas nulas ficam fora do MAPE e concentram-se nos produtos intermitentes. Em cada grupo desses produtos, o MAPE assenta em três de doze cortes. Uma observação ausente ou sem previsão de um dos métodos fica fora de ambas as métricas. O MAE agregado mantém separadas as unidades, os quilogramas e os litros.

### O que foi verificado

1. A API registou duas avaliações retrospetivas idênticas nas previsões, estados, parâmetros, métricas e recomendações. As 24 execuções operacionais (12 por método) produziram as mesmas quantidades. Cada valor conta apenas uma vez, independentemente do número de repetições.
2. A referência da Média Móvel usa `Decimal`, uma janela recursiva de três meses e arredondamento `HALF_UP` a quatro casas em cada passo. Para o ETS(A,A,N), o [cálculo com Statsmodels](../../scripts/gerar_referencia_ets.py) pesquisou 81 pares de coeficientes em cada um dos 288 treinos, com 10 a 21 meses de histórico. A tolerância relativa usada para os parâmetros, estados e soma dos quadrados dos erros foi de 10⁻⁹ e a absoluta de 10⁻⁸. O modelo limitou a zero 48 previsões negativas.
3. A referência em Python recalculou o MAE, o MAPE, a cobertura, os denominadores, as exclusões e a recomendação para cada grupo. Usaram-se os valores a quatro casas antes de os arredondar para apresentação no PDF.
4. Outros 12 casos de controlo, separados da amostra principal, verificaram séries constantes, crescimento linear, queda até zero, zeros, lacunas, histórico curto, dados tardios, valores em falta e alteração de vendas futuras. Mudar apenas os três valores futuros de 20, 20 e 20 para 9 000, 0 e 600 manteve as previsões em 20.
5. Dois ensaios em instalações temporárias independentes produziram cinco CSV e um resumo JSON idênticos, byte a byte. Passaram os 48 testes Java selecionados e as 276 verificações do primeiro notebook. Os oito exemplos guardados de ETS foram também recalculados com Statsmodels 0.15.0.

### Como repetir

Na raiz do repositório, com Docker, Java 17, Node.js, npm e Python 3.12 disponíveis, executa os comandos seguintes. O ambiente Python fica separado do servidor. O programa usa o mesmo arranque temporário dos testes da interface e precisa das respetivas dependências. Não requer contas de utilizadores nem as cópias de ensaio.

```bash
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r docs/validacao/requirements.txt
(cd frontend-tests && npm ci)
(cd backend && ./mvnw -B -Dtest=EtsAanEngineTests,MovingAverageEngineTests,BacktestModelsTests,CommonMetricsTests,ForecastTests,EtsForecastTests,BacktestTests,MonitoringTests verify)
python scripts/validar_modelos.py
```

O último comando verifica a API e escreve os resultados em `output/validacao-modelos/`. Em alternativa, depois da compilação, abre o [notebook](modelos-previsao.ipynb) no VS Code ou Jupyter, escolhe o ambiente criado e executa as células pela ordem apresentada. O notebook repete o ensaio e gera também três gráficos em PNG a 300 ppp e SVG. Uma divergência interrompe a execução. Usa apenas os ficheiros de uma execução concluída com êxito.

| Ficheiro | Conteúdo |
| --- | --- |
| `previsoes.csv` | Vendas e previsões de cada método em Java e Python, por produto, corte e horizonte |
| `ajustes-ets.csv` | Coeficientes, dimensão do treino, soma dos quadrados dos erros e previsões limitadas a zero |
| `metricas.csv` | MAE, MAPE, contagens e método com menor MAE nos 72 grupos |
| `por-unidade.csv` | Erros por unidade e horizonte, calculados sobre os pares individuais |
| `controlos.csv` | Estados e denominadores dos 12 casos adicionais |
| `resumo.json` | Configuração, identificação do histórico, versões dos motores e contagens |

## Ensaio inicial de referência


O [notebook de validação](validacao-nexoplan.ipynb) verifica os ficheiros sintéticos de `data/empresa/` e compara referências Python com os motores e métricas Java reais. Não acede à base de dados nem altera dados da aplicação.

### Executar novamente

1. Na raiz do repositório, compila o backend:

   ```bash
   cd backend
   ./mvnw -q -DskipTests compile
   cd ..
   ```

2. Abre o notebook no Jupyter ou no VS Code com suporte a notebooks e executa **todas as células pela ordem apresentada**, com Python 3.10+ e Java 17+ disponíveis.

As células usam apenas a biblioteca padrão Python. Para uma verificação sem instalar Jupyter, executa este comando na raiz do repositório. Termina imediatamente se uma célula falhar:

```bash
python3 - <<'PY'
import json
from pathlib import Path

path = Path('docs/validacao/validacao-nexoplan.ipynb')
notebook = json.loads(path.read_text(encoding='utf-8'))
namespace = {'__name__': '__main__'}
for index, cell in enumerate(notebook['cells'], start=1):
    if cell['cell_type'] == 'code':
        exec(compile(''.join(cell['source']), f'cell-{index}', 'exec'), namespace)
PY
```

### Resultado registado

- **276 verificações passaram**; dez células Python executadas pela ordem apresentada.
- **111 resultados Java comparados:** 48 casos de Média Móvel, 32 de ETS, 29 de métricas e dois de indicadores operacionais.
- **24 produtos sintéticos**, com 72 candidatos de julho a setembro de 2026: 72 pares MAE, 61 pares MAPE e 11 realizados zero excluídos apenas do MAPE.
- Hashes, contagens, unidades, chaves únicas e as duas faltas intencionais do conjunto de dados confirmados.
- Previsões e métricas Java/Python coincidiram a quatro casas decimais; parâmetros e SSE do ETS coincidiram dentro das tolerâncias indicadas nas células.

Este primeiro notebook compara as referências ETS guardadas no repositório. O novo ensaio do ponto 4.1 executa o Statsmodels 0.15.0 diretamente.

### Limites

Em 29 de dezembro de 2026, as dez células de código foram também executadas num núcleo Jupyter com `nbclient` e passaram as 276 verificações.

O ensaio usa um único corte retrospetivo. Não certifica a qualidade preditiva em dados reais, nem verifica a base de dados em execução, as permissões REST, a publicação de planos, o desempenho ou a segurança. O MAE é apresentado por unidade, sem agregar `un`, `kg` e `L`.

## Projeto II • 4.2 • Cálculos e indicadores de S&OP

[Relatório](indicadores-sop.pdf) · [Caderno executado](indicadores-sop.ipynb) · [Verificação em Python](../../scripts/validar_indicadores.py) · [Adaptador da interface](../../scripts/indicadores.mjs)

O ensaio de 30 de dezembro de 2026 usa os [dados fictícios da empresa](../../data/empresa) em quatro planos trimestrais sobrepostos de 24 produtos. A data de corte da monitorização é 5 de novembro de 2026. Não se devem somar os totais dos vários planos.

| Área | Amostra | Regra verificada |
| --- | ---: | --- |
| Cenários e planos | 288 linhas aprovadas | Previsão × fator, ajustes e respetivo histórico, quantidades finais e publicação |
| Exportação | 4 CSV e 12 PDF | Todas as 288 linhas CSV e 864 linhas das tabelas de detalhe dos PDF de revisão, plano e avaliação |
| Capacidade | 24 combinações de centro e mês | Horas necessárias, saldo, utilização e défice por centro, incluindo capacidade nula |
| Stocks | 288 projeções mensais | Reserva, ponto de encomenda, reposição, data limite, saldo com e sem reposição, excesso e falta |
| Orçamento | 16 simulações, 48 meses de cálculo | Vendas, custos diretos, armazenagem, encomendas, horas extra, custos fixos, contribuição, resultado e margem |
| ABC/XYZ | 192 classificações | Participação no valor total e coeficiente de variação populacional das vendas a seis e doze meses |
| Monitorização | 4 avaliações, 96 grupos de produto por indicador | Cobertura, MAE, MAPE, ganho, serviço, rutura, excesso médio, perdas e alertas da visão geral |

### Método e limites

A aplicação cria os registos pela API. A preparação ajusta as datas da simulação no MySQL temporário. O [verificador da empresa](../../scripts/verificar_empresa.py) compara a base de dados, a API e os CSV. O Python lê as vendas de origem para o XYZ e usa aritmética decimal como referência para os módulos JavaScript executados em Node. A verificação dos PDF compara o texto das tabelas, sem avaliar o desenho dos gráficos.

- Os centros A e B recebem produtos alternados, com tempos entre 1,25 e 4,25 minutos. Os défices somam-se sem os compensar com folgas noutros centros. O custo das horas extra é arredondado ao cêntimo depois de apurar o défice mensal. O teste de regressão cobre duas frações de 15 minutos a 2,01 €/h.
- O stock inicial varia entre 0 e 2 000, com sete dias de reserva, 14 de prazo e dois meses de cobertura, limitados ao horizonte. A reserva e a procura no prazo são arredondadas por excesso, à unidade para «un» e a quatro casas nos restantes casos. A encomenda é sugerida quando o saldo após consumo fica abaixo da reserva.
- Ao plano aprovado juntam-se a previsão base, uma variação de +13% no volume, -7% no preço e +5% no custo, e um cenário sem volume. Neste último, a margem é indeterminada. Os pressupostos financeiros do relatório são simulados.
- Os montantes em cêntimos, as classes e as quantidades nos documentos têm de coincidir. Admite-se erro absoluto até 0,000001 na média e no coeficiente de variação do MySQL, 0,00005 pontos percentuais no MAPE ponderado a partir de grupos arredondados e, nos restantes cálculos numéricos aproximados, no máximo 0,00000001. A classificação ABC/XYZ é sempre comparada sem tolerância.
- As 190 observações elegíveis para o MAE incluem 30 zeros excluídos do MAPE. Há 96 meses de produto por fechar e dois valores realizados em falta. A ausência de métricas no plano 4 resulta da data de corte.

### Reprodução

Requer Docker com MySQL 8.4, Java e Node nas versões do projeto, Python 3.12 ou posterior e `pdftotext` do Poppler. A partir da raiz, com o Docker em execução, usar os comandos seguintes. O ambiente temporário tem portas próprias e é removido no final.

```bash
(cd backend && ./mvnw package)
(cd frontend-tests && npm ci && node --test unit.test.mjs)
python3 scripts/validar_indicadores.py
```

Uma diferença interrompe o processo. Após uma execução bem-sucedida, consultar `tmp/indicadores-sop/resultados.json`. Os PDF e as respostas intermédias ficam na mesma pasta local, excluída do Git. O caderno pode ser executado com o ambiente Jupyter do ponto 4.1.

## Projeto II • 4.3 • Desempenho, carga e escalabilidade

[Relatório de três páginas](desempenho.pdf) · [Caderno com gráficos](desempenho.ipynb) · [Protocolo e reprodução](../desempenho.md) · [Resultados de carga](../resultados/carga-2026-12-31.json) · [Ajustes no navegador](../resultados/desempenho-2026-12-31.json)

Em 31 de dezembro de 2026, a versão `705d6e8` cumpriu o RNF03. O p95 de 30 ajustes após aquecimento foi de 94,90 ms, com um limite de 2 000 ms. O ensaio de escala adicional abrangeu três execuções independentes das nove combinações de catálogo e histórico. A tabela mostra medianas, com 36 meses de histórico.

| Produtos | Importação CSV | Média móvel | ETS | Comparação | Criar cenário | PDF detalhado | Visão geral | Simulador |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 754,3 ms | 117,9 ms | 148,8 ms | 292,1 ms | 78,8 ms | 37,0 ms | 279,6 ms | 33,3 ms |
| 500 | 3 064,1 ms | 458,0 ms | 577,8 ms | 1 191,9 ms | 284,4 ms | 113,1 ms | 330,2 ms | 40,5 ms |
| 1 000 | 6 268,1 ms | 886,2 ms | 1 038,9 ms | 2 303,7 ms | 517,0 ms | 344,0 ms | 346,8 ms | 67,1 ms |

Cada grupo de planeadores fez 25 leituras por conta em cada execução. O p95 agrega as três execuções. O débito é a mediana dos três valores observados.

| Sessões | Leituras | Mediana | p95 | Máximo | Pedidos/s | Alterações aceites | Conflitos previstos |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 375 | 10,2 ms | 32,5 ms | 44,4 ms | 303,2 | 3 | 12 |
| 10 | 750 | 16,2 ms | 52,8 ms | 61,0 ms | 393,0 | 3 | 27 |
| 20 | 1 500 | 46,0 ms | 87,9 ms | 126,5 ms | 391,0 | 3 | 57 |

Com 20 sessões, o p95 por lista foi de 63,4 ms (produtos), 63,5 ms (planos), 103,6 ms (previsões), 89,4 ms (linhas da revisão), 52,8 ms (cenários). As listas têm tamanhos de página diferentes. As nove rondas de edição simultânea confirmaram sempre uma única alteração, com valor final, versão e contagem da auditoria coerentes.

Os picos observados de memória residente foram 657,9 MiB no processo Java e 564,9 MiB no MySQL. As médias máximas de CPU por bloco foram 427,0% e 715,1%, respetivamente, com 100% por processador lógico. O MySQL assinalou 0 instruções lentas com o limiar de 10 s.

**Prioridades de investigação.** A importação dos 36 000 registos variou entre 6,01 e 6,40 s. Convém medir separadamente a leitura do CSV, a validação e a escrita dos lotes. Depois, analisar a comparação retrospetiva e a listagem de previsões sob carga. Os contadores por bloco não permitem atribuir a demora a uma consulta específica.

Os testes medem uma instalação local com dados sintéticos e picos curtos de carga. Não demonstram a capacidade máxima em produção nem substituem a avaliação de usabilidade do RNF01.

## Projeto II • 4.4 • Validação integral do ciclo de S&OP

[Relatório técnico](ciclo-sop.pdf) · [Registo dos controlos](../resultados/ciclo-sop-2026-12-31.json) · [Ensaio reproduzível](../../scripts/validar_ciclo.py)

Em 31 de dezembro de 2026, o ensaio sobre a aplicação `b1f0fd8` acompanhou o ciclo fictício de junho e o plano de julho a setembro. A preparação cria quatro planos para manter o contexto de empresa. Os controlos integrados incidem no primeiro. As datas históricas são simuladas na base temporária. Os registos de negócio são criados pela API.

| Área | Critério de aceitação | Resultado observado |
| --- | --- | --- |
| Dados | Conciliar o catálogo com a qualidade das vendas e rejeitar ficheiros inválidos | 24 produtos, cobertura de 100% em junho. Duplicados e unidade incompatível rejeitados |
| Previsão | Obter três meses por produto em cada modelo e conservar o contexto | 72 linhas por método, média móvel e ETS. Calendário de julho e promoção NX-001 ligados à revisão |
| Comparação | Produzir 144 células e 72 comparações | Histórico até outubro para avaliação retrospetiva separada, sem intervir na escolha do modelo de junho |
| Cenários | Confirmar fatores, devolução, relação entre revisões e aprovação independente | Base, +10% e −10%. Revisão 1 devolvida, revisão 4 aprovada por outra pessoa |
| Segmentação | Recalcular ABC/XYZ com janelas de 6 e 12 meses | 48 classificações verificadas |
| Operações | Recalcular a carga de dois centros e as propostas de reposição com os dados guardados | Défice de 254,76 h em julho. 34 propostas no trimestre. Com 23 regras de stock, a etapa continuou pendente |
| Finanças | Comparar custos ao cêntimo com cálculo independente | Limite de 50 000 € excedido nos três meses. Verificados também o cenário de base, a variação de volume, preço e custo e o volume nulo |
| Simulação | Verificar o impacto da procura e a transferência da entrega de julho para agosto | No NX-001, com saldo inicial zero, faltaram 559,41 unidades com procura adicional de 20%, 966,95 com atraso e 1 160,34 com ambos |
| Reunião | Ligar uma tarefa à decisão, concluí-la com o perfil comercial e conferir o texto da ata em PDF | Decisão de antecipar a entrega de julho e tarefa de confirmação presentes |
| Fecho | Impedir o fecho prematuro, permitir o fecho com 7 etapas e impedir a alteração posterior da origem | Ambas as recusas previstas devolveram HTTP 409 |
| Publicação | Conciliar produto, mês, unidade, base e quantidade final entre revisão, plano e CSV do consumidor | 72 linhas coincidentes |
| Monitorização | Recalcular os indicadores a partir das células e resultados por produto | 61 pares válidos para MAPE, serviço médio de 91,67% em 23 produtos, 30 avisos e zero alertas críticos |

O MAPE aumentou de 16,55% para 16,63%. A aprovação não garante melhor precisão. Os imprevistos do simulador não alteram os realizados usados na avaliação. A aplicação requer um plano publicado para guardar capacidade, stocks e orçamento. A reunião deste ensaio é de acompanhamento após aprovação. O ensaio não mede a eficácia de uma reunião real nem substitui a avaliação com participantes.

### Reprodução

Com Docker, Java, Python 3, Node.js, npm e `pdftotext` disponíveis, executar na raiz do repositório, sem outros ensaios que usem a mesma pasta temporária.

```sh
(cd frontend-tests && npm ci)
(cd backend && ./mvnw -q -DskipTests package)
python3 scripts/validar_ciclo.py
```

O ensaio cria uma instalação temporária e escreve `tmp/ciclo-sop.json` apenas se todas as verificações passarem. A matriz apresenta os grupos de controlos. A lista completa inclui cada leitura do progresso. Os cálculos usam os módulos da interface em Node.js e as referências independentes do ponto 4.2. A bateria separada de 19 testes no navegador pode ser repetida com `python3 scripts/testar_interface.py` após instalar o Chromium do Playwright.

## Projeto II • 4.5 • Robustez e recuperação de falhas

[Relatório técnico](recuperacao.pdf) · [Resultados da execução](../resultados/recuperacao-2026-12-31.json) · [Ensaio em Docker](../../scripts/validar_recuperacao.py) · [Ensaio em Chromium](../../frontend-tests/recuperacao.mjs)

A execução de 31 de dezembro de 2026 usou o código da aplicação de `948c143` com os dados fictícios da empresa e os 29 controlos do ciclo do ponto 4.4. O ensaio criou um projeto Docker Compose próprio com portas locais dinâmicas, contas temporárias e volumes novos. O restauro decorreu numa segunda instalação. A referência funcional inclui os CSV dos quatro planos, a decisão e a tarefa da reunião e os eventos da revisão otimista.

| Ensaio | Critério de aceitação | Verificação |
| --- | --- | --- |
| Escrita concorrente | Apenas uma alteração à mesma versão pode ser aceite | Dois planeadores fazem 50 leituras e tentam gravar. Uma edição é aceite, a outra devolve HTTP 409. São conferidos o valor, a versão e a contagem de ajustes. |
| Interrupção do servidor | Preservar os dados já gravados | Paragem forçada do contentor, novo arranque, início de sessão e comparação com a referência. |
| Indisponibilidade do MySQL | Reverter uma transação por confirmar e recuperar a ligação | Alteração direta de um produto numa transação aberta, confirmação de uma linha afetada e paragem forçada do MySQL. Após o arranque, o resumo do conteúdo SQL e a referência funcional coincidem. |
| Falha do separador | Recuperar o texto depois da gravação automática | O Chromium termina o separador do editor. A recuperação está disponível apenas para a mesma conta e versão, no mesmo perfil do navegador. |
| Integridade da cópia | Recusar alterações nos dois arquivos | O ensaio acrescenta bytes a cada arquivo em separado, confirma a rejeição e repõe o original antes de restaurar. |
| Restauro | Repor a base de dados e todos os originais, arrancar a aplicação e consultar os registos | Conferência do esquema, contagens, conteúdo SQL, inventário dos CSV e referências de cada lote. Após o arranque, nova comparação SQL e consulta autenticada na instalação restaurada. |

### Reprodução

Requer Linux, Docker Compose, Python 3.11 ou superior, Node.js, npm, Chromium e `pdftotext`. Executar na raiz do repositório, sem outra execução dos pontos 4.4 ou 4.5 em simultâneo, pois partilham a saída temporária. O ensaio completo é local e independente da verificação habitual do GitHub.

```sh
(cd frontend-tests && npm ci && npx playwright install chromium)
python3 -m unittest discover -s scripts -p 'test_backup.py'
python3 scripts/validar_recuperacao.py
```

O resultado fica em `tmp/recuperacao.json`. O ensaio usa o procedimento de [cópia e restauro](../backup-restauro.md) e remove os recursos temporários quando termina. As medições de arranque começam no pedido de reinício e terminam quando a aplicação indica que está saudável. A medição do restauro inclui a validação, criação dos recursos, reposição, consultas e limpeza da segunda instalação.

O ensaio cobre uma falha de cada serviço em separado e uma transação SQL controlada. Não mede a recuperação automática de um anfitrião perdido. O teste de rascunhos usa o módulo real num formulário de teste e espera pela gravação local. Alterações anteriores a essa gravação podem perder-se. O restauro recupera apenas o estado existente na altura da cópia.

## Projeto II • 4.6 • Atlântico Distribuição

[Gerador da empresa](../../scripts/empresa_grande.py) · [Resultados e tempos da API](../resultados/empresa-2026-12-31.json) · [Estudo inicial de identidade da NexoPlan](../identidade-nexoplan.html)

A Atlântico Distribuição é uma empresa fictícia de distribuição alimentar e de produtos de higiene. As vendas, as pessoas, as aprovações e as decisões são simuladas. A instalação de demonstração usa uma base MySQL, volumes, contas e portas locais próprios. Não contém imagens de produtos.

| Área | Dimensão verificada em 31 de dezembro de 2026 |
| --- | --- |
| Equipa | 2 administradores, 12 planeadores, 16 comerciais, 5 aprovadores e 15 consumidores |
| Catálogo | 50 famílias, cinco marcas por família e quatro apresentações, num total de 1 000 referências |
| Vendas | 60 000 observações mensais entre dezembro de 2021 e novembro de 2026 |
| Contexto | 63 meses de calendário ilustrativo e 1 033 promoções. O calendário não desconta feriados nacionais. |
| Planeamento | 36 previsões trimestrais, 108 cenários, 36 ajustes e 36 planos publicados |
| Acompanhamento | 35 000 realizados, 35 000 observações operacionais e 35 avaliações, com 102 000 combinações de produto e mês |
| Reuniões | 60 reuniões concluídas, 180 decisões e 180 tarefas associadas |
| Operações | 2 ciclos encerrados com todas as etapas, 5 centros por plano, 2 000 políticas de stock e 2 orçamentos |

### Como explorar

- Na visão geral, escolher o plano 33 para analisar setembro a novembro de 2026 com quantidades observadas, capacidade, orçamento e stocks. Escolher AT-0002 para observar uma procura regular. A primeira referência, AT-0001, tem vendas intermitentes.
- No plano 36, analisar dezembro de 2026 a fevereiro de 2027. Ainda não há observações para avaliar esse período. Os avisos de rutura representam risco sem reposição.
- No calendário, abrir novembro de 2026 e consultar a reunião do dia 30. As primeiras 24 reuniões são anteriores ao primeiro plano. As restantes estão associadas aos 36 planos.
- Para o trabalho posterior sobre as fotografias, consultar o mapa local `tmp/empresa46/catalogo.csv`. A chave entre instalações é o código AT-0001 a AT-1000. O identificador numérico é próprio de cada instalação.

### Método e resultados

A simulação usa uma semente fixa para a procura. Inclui variação aleatória, tendências, sazonalidade, promoções, períodos sem vendas, atrasos e ruturas. As contas têm palavras-passe geradas localmente. Os registos passam pela API e o gerador atribui datas fictícias no projeto isolado. O histórico é reconstruído a partir de um lote único. A previsão limita as observações pelo mês de treino e pela disponibilidade de cada linha. A alternância entre média móvel e ETS serve para demonstrar os dois métodos. As avaliações usam horizontes sobrepostos e o último mês observado como limite.

As 108 000 linhas publicadas coincidiram com as revisões aprovadas. As 35 000 observações de procura realizada coincidiram com as vendas e as quantidades solicitadas. Os 2 000 saldos iniciais coincidiram com o stock de fecho anterior. As 180 tarefas estão associadas a decisões da mesma reunião.

O ensaio local mediu dez pedidos sequenciais em cada uma de oito operações da API. As medianas variaram de 3,44 ms na consulta de cenários a 86,99 ms na segmentação ABC/XYZ. O máximo observado foi de 111,76 ms. Estes tempos incluem a leitura da resposta e excluem a apresentação no navegador. As 50 contas são perfis disponíveis, sem pressupor 50 sessões em simultâneo. A navegação foi verificada separadamente em Chromium.

### Utilização local

Na raiz do projeto, com Docker Compose, Python 3.11 ou superior e o serviço Docker disponível, usar `python3 scripts/empresa_grande.py` seguido da ação pretendida.

| Ação | Efeito |
| --- | --- |
| `criar` | Criar uma instalação nova. Recusa a substituição da configuração local existente. |
| `endereco` | Mostrar o endereço local da instalação em execução. |
| `verificar` | Conferir as contagens e relações iniciais e consultar as medições guardadas durante a criação. As contagens podem mudar após a utilização. |
| `parar` | Parar a instalação de demonstração, preservando os volumes. |
| `iniciar` | Voltar a iniciar e mostrar a porta atribuída pelo Docker. |

Conservar a pasta privada `tmp/empresa46`, incluindo `compose.env` e `contas.json`, fora do Git. Não partilhar os ficheiros com credenciais. Para usar a demonstração ao mesmo tempo que outra instalação no mesmo anfitrião, utilizar perfis diferentes do navegador ou uma janela privada. A substituição da instalação habitual exige uma decisão separada.
