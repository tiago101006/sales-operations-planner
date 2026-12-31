# NexoPlan • Medição de desempenho

## Projeto II • 4.3 • Desempenho, carga e escalabilidade

[Relatório em PDF](validacao/desempenho.pdf) · [Caderno de análise](validacao/desempenho.ipynb) · [Amostras do RNF03](resultados/desempenho-2026-12-31.json) · [Amostras das três execuções](resultados/carga-2026-12-31.json)

Em 31 de dezembro de 2026, o ensaio do **RNF03** na versão `705d6e8` registou uma mediana de **77,95 ms**, p95 de **94,90 ms** e máximo de **95,20 ms**. O limite de 2 000 ms aplica-se à gravação e apresentação do ajuste em 300 células, com um utilizador. Os restantes ensaios são exploratórios.

### Repetir o ensaio

Em Linux com acesso ao Docker local, Java 17, Python 3.12 ou posterior, Node 24 e Chrome ou Chromium instalado, executar na raiz do repositório. O script lê os processos da aplicação e do MySQL em `/proc`, pelo que a medição de recursos requer que esses processos estejam visíveis no mesmo anfitrião. Instalar o Chromium com `npx playwright install chromium` em `frontend-tests` se não houver Chrome em `/usr/bin/google-chrome`.

```bash
(cd backend && ./mvnw -DskipTests package)
(cd frontend-tests && npm ci)
python3 scripts/medir_desempenho.py
for repeticao in 1 2 3; do
  python3 scripts/medir_carga.py || break
done
```

O [ensaio de carga](../scripts/medir_carga.py) e o [percurso no navegador](../frontend-tests/medir-escala.mjs) usam a infraestrutura de testes locais. Cada execução cria um MySQL 8.4 e um servidor Spring Boot temporários em portas próprias, com contas fictícias e armazenamento separado. No fim, são removidos. Os registos locais ficam em `tmp/performance-tests/<execução>/`. Apenas os resultados numéricos e os metadados do ambiente são necessários para análise.

O ficheiro `result.json` contém o ensaio individual. Cada `escala.json` contém uma execução de carga. Para obter a estrutura dos dados publicados, reunir os três objetos completos numa lista JSON pela ordem de execução. Só utilizar execuções com o campo `end`. O caderno lê os dois ficheiros de resultados publicados, verifica o identificador da versão e a soma de verificação do JAR e refaz os cálculos. Uma nova execução deve conservar os seus próprios ficheiros e data.

### O que foi medido

1. **Ajustes no navegador.** Cinco operações de aquecimento e 30 medições com os mesmos critérios do ensaio anterior. Os tempos incluem a gravação, a releitura, a atualização da tabela, do gráfico e da auditoria e dois ciclos de desenho. O valor de referência é a 29.ª amostra ordenada.
2. **Escala na API.** Cada execução parte de uma base vazia. O catálogo cresce de 100 para 500 e 1 000 produtos. Em cada dimensão importam-se históricos de 12, 24 e 36 meses de vendas, terminados em novembro de 2026. A quantidade depende do produto e de uma sequência que se repete de sete em sete meses. A última importação tem 36 000 registos. Os tempos incluem a resposta HTTP e, nas operações de escrita, o pedido de token CSRF. A preparação do catálogo e do conteúdo CSV fica fora da medição.
3. **Previsão e decisão.** A média móvel recursiva usa três meses. O ETS usa a janela disponível. Ambos preveem três meses. A comparação retrospetiva usa os dois cortes a quatro e três meses do fim do histórico, com janela ETS igual à duração do histórico menos quatro meses. Criam-se um cenário otimista com fator 1,10 sobre o ETS, um ajuste confirmado por releitura e um PDF detalhado da revisão. A verificação do PDF neste ensaio cobre o início e o fim do ficheiro. A validação numérica do conteúdo é tratada no [ponto 4.2](validacao/README.md).
4. **Navegador.** Um segundo perfil aprova o cenário relativo aos 36 meses de cada dimensão. Após iniciar sessão, o Chrome recarrega a visão geral cinco vezes, até aparecer o gráfico com o plano correto, as fontes estarem carregadas e decorrerem dois ciclos de desenho. No simulador, após uma alteração de aquecimento, a procura sobe de 6% a 15%, com dez medições. Confirma-se a quantidade de produtos em risco. A medição começa ao atualizar o controlo e inclui o recálculo e dois ciclos de desenho.
5. **Concorrência.** Grupos de 5, 10 e 20 contas distintas de planeador iniciam em simultâneo 25 pedidos por sessão, sem pausas. Cada sessão consulta cinco vezes os produtos, planos, previsões, linhas da revisão e cenários, com paginação. O débito conta apenas as leituras. O p95 usa a posição superior de 95% dos tempos ordenados das três execuções para essa carga. A mediana do débito é calculada a partir das três execuções separadas.
6. **Conflitos.** Em cada grupo todos tentam alterar a mesma célula da revisão com 1 000 produtos e 24 meses de histórico. Os pedidos partem da mesma versão e propõem valores diferentes. O teste exige um único sucesso, resposta HTTP 409 nas restantes tentativas e confirmação da versão, quantidade final e contagem da auditoria. As tentativas de escrita ficam fora dos percentis de leitura.
7. **Recursos.** Cada caso da API e cada ronda de concorrência, incluindo a verificação de conflitos, têm contadores próprios. O CPU médio é calculado a partir do tempo de processador de Java e MySQL, com 100% por processador lógico. A memória residente (RSS) é amostrada a cada 100 ms e no início e fim do bloco. Picos mais curtos podem escapar. As diferenças de contadores globais do MySQL incluem as verificações auxiliares. O limiar de consulta lenta é 10 s por instrução. Uma operação pode demorar vários segundos por acumular muitas instruções curtas.

### Limites da interpretação

A ordem é fixa e a aplicação aquece ao longo da execução. Um valor mais baixo com mais produtos pode refletir a cache ou a compilação da JVM. Três repetições por combinação permitem comparar medianas, mas não caracterizam a latência extrema das importações. A carga é local e breve. Medem-se sessões HTTP concorrentes e, em separado, uma janela de navegador. Estes testes não determinam a lotação máxima, a estabilidade ao longo de um dia ou a experiência de utilizadores reais.

## Verificação do RNF03 em 23 de dezembro de 2026

Com 100 produtos, três meses, cinco ajustes de aquecimento e 30 medições, o p95 foi de **146,1 ms**, abaixo do limite de 2 000 ms. A mediana foi de 125,1 ms e o máximo de 158,5 ms. O [registo desta execução](resultados/desempenho-2026-12-23.json) identifica a versão local com alterações ainda por publicar.

O teste passou a contar as linhas apresentadas (10 nesta execução). Além da quantidade, versão e fecho do formulário, confirma a atualização da tabela, os três meses da série final do gráfico, o valor do primeiro mês e o total da auditoria. Aguarda dois ciclos de desenho do navegador. A auditoria é paginada, pelo que o ajuste mais recente pode ficar noutra página. O teste final verifica 35 ajustes e a conservação da previsão base. O ensaio cobre uma sessão local e não mede a carga de vários utilizadores.

## Resultado histórico de novembro

Na execução de **10 de novembro de 2026, às 23:15 UTC**, a meta local de p95 ≤ 2 000 ms
foi atingida para guardar e apresentar um ajuste numa revisão com 300 células.
O [registo completo](resultados/desempenho-2026-11-10.json) conserva todas as amostras,
configuração, versões e hashes dos recursos executados. A documentação foi concluída
na retoma de 11 de novembro, sem substituir essa execução por novos resultados.

| Medida | Resultado |
|---|---:|
| Amostras medidas | 30 |
| Aquecimento anterior, excluído por definição | 5 ajustes |
| Mínimo | 64,5 ms |
| Mediana | 76,25 ms |
| Média | 77,09 ms |
| p95 | **95,2 ms** |
| Máximo | 128,9 ms |
| Meta | ≤ 2 000 ms |
| Erros JavaScript observados | 0 |

O p95 usa *nearest rank*: ordenar as 30 durações e selecionar a posição
`ceil(0,95 × 30) = 29`, com posições a começar em 1. A mediana é a média das posições
15 e 16. Nenhuma amostra medida é removida, incluindo a mais lenta. Os testes do
resumo estatístico verificam também a conservação de valores extremos.

## O que foi medido em novembro

A contagem começa no evento de clique em **Guardar ajuste**, já com o formulário
preenchido. Termina depois de a quantidade e a versão esperadas aparecerem no DOM,
o diálogo fechar e decorrerem dois `requestAnimationFrame`. Este é um indicador de
atualização do ecrã, não uma medição da perceção humana nem do instante físico de
apresentação de cada píxel.

Inclui obtenção de CSRF, POST autenticado, transação SQL com auditoria, releituras
dos dados e atualização da interface. Exclui o tempo humano para abrir/preencher o
formulário, login, geração de previsões e arranque dos serviços.

**Dimensão e paginação:** 100 produtos × 3 meses = 300 células na revisão. A página
utilizada foi descrita no registo de novembro com **20 linhas visíveis** (valor fixo no teste antigo); não se afirma que as 300 são renderizadas de
uma vez. O ensaio usa um único utilizador e 35 substituições sequenciais da mesma
célula (5 aquecimentos + 30 medições), com quantidades distintas e motivo obrigatório.
Ao terminar, confirma versão 35, 35 ajustes auditados, 300 células e previsão base
preservada. Não simula acessos concorrentes ou conflitos entre vários utilizadores.

## Dados e ambiente

O script cria um MySQL e um backend temporários, conta ADMIN efémera, 100 produtos
`PERF001` a `PERF100` e 24 meses fechados de histórico por produto (2 400 observações).
Todos os registos são criados pelas APIs. Uma Média Móvel recursiva de janela 3
gera o horizonte de três meses; o cenário otimista aplica fator 1,10.
Estas fixtures são exclusivas do ensaio: o conjunto de demonstração para a base
principal continua reservado para a fase final.

| Componente | Ambiente registado |
|---|---|
| CPU | AMD Ryzen 7 7730U; 16 processadores lógicos |
| Memória total do sistema | 15 692 708 KiB (aprox. 15 GiB) |
| Sistema | Linux 7.2.13-200.fc44.x86_64; glibc 2.43 |
| Backend | JAR Spring Boot executado localmente com OpenJDK 17.0.11 |
| Limite de heap JVM | 384 MiB |
| MySQL | 8.4.13 em Docker; buffer pool 128 MiB; Performance Schema ligado |
| Navegador | Chrome 156.0.8078.79, headless, 1440 × 1000 |
| Node | 24.14.1 |
| Rede | Loopback no mesmo computador; portas temporárias |
| Concorrência | 1 |

A aplicação de desenvolvimento pode continuar ligada durante o ensaio; não há
reserva exclusiva de CPU ou RAM. A carga média registada antes do navegador foi
aproximadamente 2,02 / 1,16 / 1,22. As durações podem variar entre execuções e
computadores. O resultado não constitui um SLA de produção, uma medição em rede
remota, um teste de carga ou validação de todas as operações da aplicação.

## Repetir

Requisitos: Linux, Docker, JDK 17, Python 3 e Node, dependências de `frontend-tests`
instaladas e um JAR compilado. Se necessário, preparar as dependências com `npm ci`
em `frontend-tests/` e compilar com `./mvnw verify` em `backend/`.

Na raiz do repositório:

```bash
python3 scripts/medir_desempenho.py
```

O script utiliza um MySQL novo, portas temporárias diferentes de 8080/3307,
diretório de originais temporário e configuração explícita da ligação. O JAR vem da
última compilação; os recursos web são servidos a partir dos ficheiros atuais do
checkout. Os hashes de ambos ficam registados. O SHA do commit é acompanhado da
indicação de alterações locais: o commit, sozinho, não identifica essas alterações.

Cada execução escreve uma pasta nova em `tmp/performance-tests/` com:

- `context.json`: dimensão, parâmetros, ambiente e hashes.
- `result.json`: amostras de aquecimento/medição, estatísticas e resultado da meta.
- `samples.csv`: durações brutas para análise posterior.
- Logs e artefactos do navegador para diagnóstico.

As passwords temporárias não entram no relatório. A base, os originais e o processo
Java temporários são removidos no `finally`. O comando termina com erro se o fluxo
falhar ou se o p95 exceder a meta. Só um relatório com `completed: true` corresponde
a uma medição completa; `passedTarget` identifica o cumprimento do limite.

Para verificar os cálculos e os outros auxiliares JavaScript:

```bash
cd frontend-tests
npm test
```

O percurso funcional normal continua separado e pode ser verificado com
`python3 scripts/testar_interface.py`, na raiz. O modo de desempenho não substitui
os testes de autorização, importação, publicação ou concorrência.

## Limites da evidência

Este ensaio documenta a meta de ajuste no cenário local descrito. Continuam por
medir as tarefas com utilizadores, conforto em utilização prolongada e aceitação.
Essas medições exigem participantes reais; os resultados automáticos não as substituem.

Referências do mecanismo de medição:
[Performance.now](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now)
e [execução de JavaScript no navegador com Playwright](https://playwright.dev/docs/evaluating).

## Verificações de desempenho da interface

O comando `npm test` em `frontend-tests` inclui ensaios com 500 e 2 000 produtos, com 12 meses por produto. Os testes usam respostas simuladas para confirmar a ordem das linhas, o limite de três páginas em simultâneo e a seleção do último produto. Verificam também a recuperação após falhas e a separação entre sessões. O teste de navegador em `scripts/testar_interface.py` verifica o carregamento inicial, o indicador de espera e a paginação de um catálogo simulado com 2 000 produtos. Estas verificações fazem parte da execução normal do GitHub Actions.

A aplicação pede sempre ao servidor a primeira página de linhas de cada plano publicado. Pode reutilizar as restantes durante 60 segundos se a primeira página e a dimensão coincidirem. Guarda apenas um plano com até 30 000 linhas em memória no separador atual. As gravações, as recusas de acesso e a saída da conta invalidam estes dados. As revisões editáveis não usam esta cache.

O ensaio com a aplicação e a base de dados temporárias descrito acima mede o tempo de gravação. Os testes com dados simulados não medem a capacidade do servidor nem o número de utilizadores em simultâneo.
