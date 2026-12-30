# Validação numérica da NexoPlan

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
