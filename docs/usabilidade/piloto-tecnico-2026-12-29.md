# Ensaio técnico do guião de usabilidade

**29 de dezembro de 2026 • NexoPlan • Projeto II**

O percurso U01 a U03 funcionou na cópia PILOTO. A sessão foi automatizada no
navegador e usou dados fictícios da Orla Norte. O ensaio verificou se as tarefas
eram executáveis e se a ficha permitia registar as evidências. A compreensão das
instruções, a autonomia, a duração e o conforto continuam por avaliar com pessoas.

## Condições do ensaio

- [Guião de 24 de dezembro](guiao-participante.md), conta PILOTO com perfil
  PLANEADOR, sessão isolada na porta 8180. Início na Visão geral, com o guia
  de boas-vindas dispensado.
- Chrome 159 em Linux, via Playwright, área de visualização de 1440 × 900,
  escala 1. Revisão local `7512676` com alterações ao material de usabilidade.
- Local de trabalho da cópia PILOTO em `tmp/usabilidade/sessoes/PILOTO/`.
  A aplicação habitual e as contas P01 a P05 ficaram fora do percurso.
- As imagens Docker da aplicação tinham identificadores diferentes
  (`1ad134a28479` no piloto e `3c66a3fe51a3` nas cinco cópias). A comparação
  dos 582 ficheiros dentro de cada JAR confirmou conteúdo idêntico. As cópias
  tinham a mesma imagem MySQL e a mesma referência de dados iniciais.

## Resultados observados

**U01 • Histórico de vendas.** A importação de `historico_sku001_valido.csv`
com a origem "Ensaio UT" criou o lote #4. O detalhe indicou "Validado", 24
registos e zero erros. O lote de referência #1, com 144 registos, já existia
antes da tarefa. A previsão #1 estava preparada para permitir continuar mesmo
que a pessoa não conseguisse concluir U01.

**U02 • Comparação.** Em Cenários, selecionaram-se as duas revisões da
previsão #1. Para SKU001 em novembro de 2026, a procura mais alta correspondia ao
UT-Otimista e a mais baixa ao UT-Conservador. A tabela estava na página 1 de 2.

| Série | Gráfico em U02 | Tabela em U02 | Gráfico após U03 | Tabela após U03 |
| --- | ---: | ---: | ---: | ---: |
| Previsão base | 22,33 | 22,3333 | 22,33 | 22,3333 |
| UT-Otimista, revisão #1 | 24,57 | 24,5666 | 30 | 30,0000 |
| UT-Conservador, revisão #2 | 20,1 | 20,1000 | 20,1 | 20,1000 |

A legenda usa até duas casas decimais. Os valores do gráfico coincidiram com
a tabela após arredondamento. A descrição acessível de novembro continha os
valores com quatro casas decimais. A explicação dos conceitos cabe à pessoa
durante a sessão e ficou por recolher.

**U03 • Ajuste e auditoria.** A conta PILOTO guardou 30 unidades na revisão #1,
com o motivo "Campanha de ensaio confirmada". Depois de recarregar a página,
a auditoria mantinha o autor, o motivo e a passagem de 24,5666 para 30,0000.
A nova comparação confirmou que a base e o UT-Conservador se mantiveram.

Como controlo adicional, compararam-se os dados da API antes e depois do ajuste.
Das 54 quantidades finais ou de base (6 produtos × 3 meses × 3 séries), mudou
apenas a quantidade indicada na tarefa. Os desvios dessa célula foram recalculados.
Conferiram-se ainda as 18 linhas das duas páginas da tabela final com a API.

## Verificação do material de avaliação

Os seis testes de preparação dos ambientes passaram. Conferiram-se os três
cartões de cada cópia com o guião e os respetivos ficheiros PDF. Os 30 ficheiros
do pacote de distribuição corresponderam aos originais.

Numa cópia temporária da ficha em PDF, preencheram-se os 85 campos com dados
de controlo. Após guardar e reabrir, todos os valores se mantiveram. Conferiram-se
as opções de classificação das tarefas, a escala de incómodo de 0 a 10, as cinco
perguntas de 1 a 5 e a opção NR para respostas em falta. A ficha distribuída
ficou em branco. Os dados de controlo não fazem parte da síntese.

## Decisões para as próximas sessões

- Entregar um cartão de cada vez. Os 18 cartões das seis cópias coincidiram
  com o guião e os identificadores de cada sessão. O pacote com os cartões
  e os CSV não contém acessos nem ficheiros de controlo. Para a importação,
  disponibilizar apenas o CSV numa pasta separada.
- Registar os valores tal como aparecem. Distinguir um arredondamento de
  uma divergência real. Separar a comparação numérica em U02 da explicação
  da diferença entre previsão, cenário e plano publicado.
- Verificar se a pessoa encontra o produto e o mês do ajuste na auditoria
  e registar qualquer pista dada pelo moderador.
- Reservar até cinco minutos para acolhimento, até dez minutos de atividade por
  tarefa e cinco a dez minutos para as perguntas finais. Os 35 a 45 minutos
  são uma estimativa de agenda. Cronometrar o primeiro ensaio humano e guardar
  as pausas em separado. Se a sessão acabar antes dos 20 minutos, registar
  apenas o início e o fim.
- Conservar em separado os registos de teste. A cópia PILOTO ficou parada
  com o ajuste guardado. Para repetir o percurso desde o início, preservar as
  evidências e seguir a [reposição apenas do PILOTO](ambiente.md#repor-ou-eliminar).
  As cinco cópias dos participantes mantêm os dados de partida.

## Correção após o ensaio

Na versão ensaiada, a auditoria mostrava "Produto #1" e a revisão apresentava
"SKU001". As [capturas do ensaio](piloto-tecnico-2026-12-29.pdf) documentam
essa versão. A correção passou a mostrar o código do catálogo e o mês em
ambas as tabelas. Os testes cobrem ajustes locais e herdados. Antes das
sessões com participantes, confirmar que todas as cópias usam a versão corrigida.

## Alcance

O [RNF01](../matriz-requisitos.md) permanece parcial. Este ensaio e o piloto
guiado de novembro não entram na contagem de participantes. A confirmação da
meta de quatro em cinco exige observações independentes com pessoas do perfil
previsto. As sessões com colegas constituem uma avaliação exploratória se a
representatividade não estiver demonstrada.

Ver [protocolo](../usabilidade.md), [ficha de observação](ficha-sessao.md) e
[síntese dos resultados](sintese-resultados.md).
