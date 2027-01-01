# Atlas • Avaliação exploratória de usabilidade e conforto

**Guião 4.2 · 1 de janeiro de 2027.** O [piloto técnico da Atlas](usabilidade/piloto-tecnico-2027-01-01.md)
confirmou o percurso U01 a U03 no navegador. A avaliação com participantes continua pendente.
O [ensaio de dezembro](usabilidade/piloto-tecnico-2026-12-29.md) e o
[piloto funcional de novembro](validacao-piloto.md) usaram versões anteriores.

## Objetivo e amostra

Observar se as pessoas encontram as funções, compreendem os estados e conseguem
importar um histórico, comparar cenários e justificar um ajuste. Observar também
legibilidade, densidade e conforto durante uma sessão de trabalho.

O RNF01 do relatório preliminar propõe que pelo menos quatro de cinco participantes
representativos do perfil de planeador concluam esse guião sem intervenção do
moderador. O V06 prevê registos por tarefa e interpretação da base, cenário e plano.

O estudante indicou que os participantes serão sobretudo **colegas de curso**.
Nesta etapa, usar uma amostra de conveniência e apresentar os resultados como
**exploratórios**. Registar experiência em planeamento e familiaridade com a
aplicação. Mesmo que quatro de cinco colegas terminem autonomamente, isso não
comprova, por si só, o RNF01 no público profissional pretendido. Essa validação e a
adequação da amostra à avaliação académica continuam por confirmar com a tutoria.

O autor pode ensaiar o guião antes das sessões medidas. Procurar cinco participantes
distintos, identificados como P01 a P05. O piloto não entra na contagem. Não contar a
mesma pessoa duas vezes como participantes independentes nem substituir resultados
fracos por novas tentativas. Com menos de cinco participantes, reportar o número
real e deixar a comparação com a meta de cinco por avaliar.

## Material

Antes da primeira sessão de cada pessoa, verificar a [série fixada em 1 de janeiro](usabilidade/serie-2027-01-01.md).

- [Piloto guiado para o próprio autor](usabilidade/piloto-autor.md).
- [Cartões de tarefa para o participante](usabilidade/guiao-participante.md).
- Ficha individual de sessão em [Markdown](usabilidade/ficha-sessao.md) ou [PDF preenchível](usabilidade/ficha-sessao.pdf).
- [Síntese dos resultados e problemas](usabilidade/sintese-resultados.md).
- CSV existente `data/exemplos/historico_sku001_valido.csv`.
- Cronómetro, navegador e uma cópia independente por sessão.

Copiar as fichas para `tmp/usabilidade/`, já ignorado pelo Git. Os modelos em `docs/`
devem continuar vazios. Guardar apenas códigos de participante, sem nomes reais,
contactos ou palavras-passe. Não gravar áudio/vídeo por omissão. Uma eventual gravação
exige autorização específica e deve seguir as orientações da instituição.

## Preparação do moderador

Fazer este trabalho **antes** de receber cada participante. As instruções de
preparação e os critérios de observação não devem ser mostrados durante as tarefas.

1. Identificar a versão instalada pelo commit e pela imagem em `referencia.json`. O repositório pode já estar noutra versão. Registar
   navegador, resolução, zoom, duração prevista e a referência da cópia.
2. Seguir o [guia do ambiente de ensaio](usabilidade/ambiente.md). Cada participante
   tem um ambiente próprio, criado a partir de dados fictícios e separado da
   instalação habitual. Reservar PILOTO para o autor.
3. Abrir a sessão indicada numa janela privada nova. Disponibilizar apenas o
   cartão atual, uma cópia do CSV numa pasta separada e o acesso individual. O ficheiro
   de referência contém as respostas de controlo e fica com o moderador.
4. Deixar o participante entrar com o perfil PLANEADOR. Registar os resultados
   na ficha individual fora da pasta da cópia.

Os cenários são preparados antecipadamente para U02/U03 poderem ser realizados
mesmo se U01 falhar. Assim, uma falha de importação não determina as tarefas
seguintes. Não limpar resultados nem corrigir silenciosamente ações do participante.

Parar a cópia no final. Conservar as evidências necessárias antes de repor ou
eliminar uma sessão. Fechar todas as janelas privadas entre participantes.

Se forem atribuídos os cartões complementares, criar na cópia contas com apenas
APROVADOR ou CONSUMIDOR. Para O01, o moderador prepara e submete outra revisão,
com pressupostos e um ajuste justificado que o participante não tenha preparado.
Não usar a revisão U03 da própria pessoa e trocar-lhe a conta para contornar a
independência. Para O02, indicar os IDs de um plano publicado e de uma avaliação
existentes na cópia; se faltarem, preparar o fluxo completo ou não atribuir a tarefa.
Conservar datas reais e os motivos de indisponibilidade das métricas.

## Condução da sessão

Reserva 35 a 45 minutos por pessoa, incluindo a apresentação, as três tarefas e
as perguntas finais. Ajusta a duração após o piloto. Confirma a participação
voluntária antes de começar. Se a pessoa não aceitar, termina a sessão.
Regista o incómodo visual inicial antes de entregar a primeira tarefa.

### Apresentação comum

> Imagina que fazes parte da equipa de planeamento da Orla Norte. Vais trabalhar
> com dados fictícios. Estamos a avaliar a aplicação e podes parar ou pedir uma
> pausa a qualquer momento. Vou entregar-te uma tarefa de cada vez. Podes comentar
> o que estás a pensar, se quiseres. Avisa-me quando terminares ou se ficares sem
> saber como avançar.

Reserva até cinco minutos para abrir a sessão e conhecer o contexto. Começa na
Visão geral, com o título **Espaço de planeamento** para o perfil de planeador. Se surgir o guia de boas-vindas, deixa a pessoa decidir se o usa e
regista a escolha. Evita demonstrações, definições dos conceitos de U02 e exemplos
de respostas. A utilização autónoma da ajuda da aplicação é permitida.

### Durante cada tarefa

1. Entrega só o cartão atual. Inicia o cronómetro no momento da entrega.
2. Observa o percurso. Podes reler o cartão ou repetir os dados fornecidos.
   Uma indicação de menu, botão, sequência de ações ou resposta conta como ajuda.
3. Termina a medição quando a pessoa apresentar o resultado, desistir ou atingir
   dez minutos de atividade. Regista o tempo total e as pausas separadamente.
   O limite serve apenas para organizar a sessão.
4. Regista o que observaste antes de passar à tarefa seguinte. Se U01 falhar,
   continua com a previsão preparada. Se U02 falhar, entrega U03 sem revelar
   os valores da comparação. Se o estado dos dados impedir uma tarefa, regista
   a causa e preserva as evidências antes de qualquer reposição.

Para planear a sessão, reserva até cinco minutos para a introdução, até 30 para
as tarefas e cinco a dez para o fecho. A duração real pode ser menor ou incluir
pausas. Regista o tempo de atividade de cada tarefa descontando as pausas do
tempo total. Se o pedido de avaliação do conforto interromper uma tarefa,
desconta também essa interrupção.

### Classificação da primeira tentativa

| Estado | Quando usar |
| --- | --- |
| AUTONOMA | A pessoa cumpriu os critérios sem pistas do moderador, mesmo que tenha corrigido um erro sozinha. |
| COM_AJUDA | Concluiu a tarefa depois de uma pista. Regista quando e o que foi dito. |
| NAO_CONCLUIDA | Começou, mas não concluiu todos os critérios dentro do tempo ou decidiu parar. Regista também eventual ajuda. |
| NAO_EXECUTADA | Não chegou a iniciar a tarefa. Indica o motivo. |

## Critérios do moderador

### Conferência privada da interface

- **U01.** Em «Importar dados CSV», o tipo é «Histórico de vendas / consumo». A origem é «Ensaio UT». O campo «Corrige um lote anterior» fica vazio. Conferir o novo lote em «Lotes recebidos» ou no detalhe.
- **U02.** A «Previsão de origem» é a indicada no cartão, preparada antes de U01. A comparação usa a última revisão de cada cenário. Confirmar o produto e o mês, mesmo que o gráfico abra noutra seleção. Não é necessário publicar um plano.
- **U03.** Na revisão em rascunho, distinguir «Calculada» de «Final» em «Quantidades por mês». Confirmar a gravação em «Auditoria dos ajustes», incluindo produto e mês. Um rascunho local do formulário não comprova a gravação. Voltar à comparação para verificar a base e o outro cenário. Registar apenas o código do autor fictício.

Aceita percursos equivalentes, incluindo a pesquisa global e os atalhos. Se o moderador sugerir um deles, regista a pista. Não leias esta secção à pessoa.

### Valores de controlo

Consulta estes valores em privado. Aceita o arredondamento apresentado pela
interface. Por exemplo, a legenda pode apresentar 24,57 e a tabela 24,5666.
Em U03, verifica se a pessoa encontra o código SKU001 e o mês 11/2026 na
auditoria, bem como o autor, os valores e o motivo. Regista eventuais diferenças
entre o gráfico e a tabela como observações da aplicação, separadas da avaliação
do participante.

| Tarefa | Evidência a recolher |
|---|---|
| U01 | Encontra o novo lote de histórico com origem "Ensaio UT", estado Validado e 24 registos de SKU001. Anota o número do lote para o distinguir do histórico inicial de 144 registos. |
| U02 | Compara os dois cenários de SKU001 para novembro de 2026. Identifica a base de 22,3333 unidades, UT-Otimista com 24,5666 e UT-Conservador com 20,1000. Distingue a maior e a menor procura e explica os três conceitos. Regista os valores mostrados no gráfico e na tabela. |
| U03 | Guarda 30 unidades no UT-Otimista de SKU001 em novembro de 2026 com o motivo "Campanha de ensaio confirmada". Mostra o autor, o motivo e a passagem de 24,5666 para 30 no histórico. Confirma que a base e UT-Conservador continuam em 22,3333 e 20,1000. |

Se a interpretação conceptual estiver incompleta, regista separadamente a
comparação numérica conseguida. Se o gráfico ou a tabela não estiver disponível,
indica o que faltou verificar. Não assumas que os valores coincidem.

Concluir o guião autonomamente exige **U01, U02 e U03 todas AUTONOMA** na primeira
sessão medida. A resposta conceptual em U02 deve distinguir cálculo base,
alternativas de planeamento e versão aprovada; não exigir terminologia decorada.
Se alguém concluir os cliques mas não compreender os valores, registar a dificuldade.

Os [cartões O01/O02](usabilidade/tarefas-complementares.md) são complementares
e podem ficar para outras sessões. Não entram
na contagem principal nem tornam alguém um segundo participante. Contas de
APROVADOR devem ser independentes dos autores da revisão/ajustes. Se faltarem os
dados necessários, preparar o cenário ou marcar NAO_EXECUTADA por falta de preparação.

## Conforto e questionário

Registar desconforto visual percebido de 0 (nenhum) a 10 (muito elevado) no início,
aproximadamente aos 20 minutos e no fim, com o instante real. É uma opinião
subjetiva, não uma escala clínica. Registar alterações de zoom, brilho, pausas,
aproximação ao ecrã e locais onde a pessoa precisa de reler ou perde a posição.
Se a sessão terminar antes dos 20 minutos, assinalar a medição intermédia
como NÃO_RECOLHIDA (NR na ficha em PDF). Não prolongar o ensaio apenas para a recolher.

No final, recolher as respostas às cinco perguntas numa escala de 1 a 5 e os
comentários da ficha. Se a pessoa não chegou a guardar o ajuste, assinalar
NÃO_RECOLHIDA na pergunta sobre a confiança na gravação e anotar o motivo.
Este questionário é próprio do projeto: **não é SUS ou outra escala validada**.
Apresentar respostas por pergunta, sem inventar uma pontuação padronizada global.

Uma sessão de 40 minutos não comprova conforto após várias horas. Se for possível,
recolher depois um diário de utilização em sessões habituais mais longas, com
pausas escolhidas pelo participante. Registar duração, tarefa e opinião; analisar
esses relatos separadamente do ensaio principal. Não exigir permanência desconfortável.

## Análise e decisões

Completar a matriz com todos os participantes, incluindo desistências, ajuda e
interrupções. Calcular por tarefa: conclusões autónomas / participantes a quem a
tarefa foi atribuída. Para o guião completo, contar quem terminou as três tarefas
autonomamente. Explicitar numerador, denominador e dados ausentes; não contar
NAO_EXECUTADA como sucesso. Sem cinco registos completos, deixar a apreciação da
meta de cinco como inconclusiva. Resultados com colegas permanecem exploratórios,
mesmo se forem 5/5. Não inferir significância estatística com esta pequena amostra.

Apresentar tempos individuais e mediana por tarefa, indicando se incluem ajuda.
Comparar início/fim do desconforto apenas nas sessões com ambos os valores, junto
das condições observadas. Não atribuir automaticamente qualquer mudança à interface.

Classificar problemas observados como bloqueantes, altos, médios ou baixos, com
tarefa, participantes afetados e evidência. Priorizar obstáculos à conclusão,
interpretações erradas e ilegibilidade antes de preferências decorativas. Manter
as decisões coerentes com a direção visual aprovada: fundos neutros, cor pontual,
contraste e espaçamento consistente. Guardar proposta, alteração, commit e resultado
de nova verificação. Repetições após correções devem ser reportadas à parte, pois
os participantes já conhecem o fluxo.

## Estado a apresentar no relatório

Distinguir a revisão documental, o piloto técnico da versão em estudo e as sessões reais. Até recolher as fichas, a avaliação com participantes continua pendente.
Depois: descrever recrutamento, experiência dos colegas, familiarização, tarefas,
resultados reais, problemas e limitações. Separar observações de utilizadores dos
[testes automáticos](interface-web.md) e da [medição de desempenho](desempenho.md).

Referência do projeto: Tiago Dias, *Relatório preliminar de engenharia de requisitos*,
9 de novembro de 2026, Tabela 5 / RNF01 (p. 12) e Tabela 9 / V06 (p. 25), PDF
fornecido pelo estudante. A meta é proposta e o perfil dos participantes é condição
a explicitar; este documento não altera silenciosamente esses critérios.
