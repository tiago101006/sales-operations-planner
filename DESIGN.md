---
name: NexoPlan · Margem
description: Planeamento estratégico de vendas e operações
colors:
  primary: "#123d31"
  primary-hover: "#075a43"
  paper: "#f8f9f5"
  surface: "#fffefa"
  ink: "#18362e"
  muted: "#52675f"
  rule: "#cbd6cc"
  link: "#00694f"
  leaf: "#b4efbd"
  selection: "#e1ede1"
  baseline: "#657a73"
  approved: "#008767"
  actual: "#ba5332"
  positive: "#dff0e1"
  good: "#18613e"
  bad: "#9d3524"
  negative: "#f9e3dc"
  on-summary: "#fffdf6"
  dark-paper: "#141d1c"
  dark-primary: "#99e3b5"
  dark-ink: "#dfe9e3"
typography:
  display:
    fontFamily: "STIX Two Text, Georgia, serif"
    fontSize: "55px"
    fontWeight: 500
    lineHeight: 1.055
    letterSpacing: "-0.036em"
  title:
    fontFamily: "STIX Two Text, Georgia, serif"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: 1.14
    letterSpacing: "-0.029em"
  body:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  action:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  small: "4px"
  control: "6px"
  portrait: "12px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "18px"
  lg: "24px"
  xl: "36px"
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    typography: "{typography.action}"
    padding: "9px 16px"
  primary-button-hover:
    backgroundColor: "{colors.primary-hover}"
  secondary-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
    padding: "9px 16px"
    typography: "{typography.action}"
  secondary-button-hover:
    backgroundColor: "{colors.selection}"
  danger-button:
    textColor: "{colors.bad}"
    rounded: "{rounded.control}"
    typography: "{typography.action}"
    padding: "9px 16px"
  danger-button-hover:
    backgroundColor: "{colors.negative}"
  link-button:
    textColor: "{colors.link}"
    rounded: "{rounded.control}"
    typography: "{typography.action}"
    padding: "9px 6px"
  icon-button:
    textColor: "{colors.primary}"
    size: "40px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "9px 12px"
  active-nav:
    textColor: "{colors.link}"
    height: "48px"
  status-good:
    backgroundColor: "{colors.positive}"
    textColor: "{colors.good}"
    rounded: "{rounded.small}"
    padding: "4px 8px"
  product-card:
    textColor: "{colors.primary}"
  summary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-summary}"
    typography: "{typography.display}"
  selected-month:
    backgroundColor: "{colors.selection}"
    textColor: "{colors.link}"
---

# NexoPlan · Margem

## Overview

**Creative North Star: "Margem"**

Na NexoPlan, a equipa começa pela conclusão e pode conferir os valores que a sustentam. A composição da Monitorização aproxima o gráfico e a tabela para permitir a leitura de um mês nas duas representações.

O verde identifica a aplicação. A hierarquia dos títulos e o alinhamento das colunas permitem passar de uma apresentação do plano para a consulta diária dos dados.

**Key Characteristics:**

- Títulos em STIX Two Text, com o resultado em itálico.
- Números tabulares e unidades explícitas.
- Margens comuns ao cabeçalho, aos gráficos e às tabelas.

## Colors

O verde garrafa identifica as ações principais e a faixa de resultados. O fundo claro tem um tom de papel.

### Primary

O verde folha destaca o valor na faixa, incluindo aumentos do erro. A frase indica a direção da mudança. Nas tabelas, o verde menta marca o mês selecionado e o verde escuro identifica o texto da seleção.

### Secondary

O gráfico distingue a previsão base em cinzento esverdeado, o plano aprovado em verde esmeralda e a procura realizada em terracota. Uma perda de precisão surge na tabela com sinal negativo e texto vermelho.

**Regra da leitura sem cor.** Combinar a cor com uma forma no gráfico, um sinal nos ganhos ou uma palavra nos estados.

### Neutral

O texto principal usa um verde quase preto. As legendas têm um tom mais suave. As linhas de separação são cinzento-esverdeadas.

No modo escuro, o fundo é grafite com um tom esverdeado. As ações principais usam verde claro e texto escuro. Os estados de erro e os botões de eliminação conservam o tom vermelho ao passar o rato.

## Typography

Os tipos de letra são locais. A família STIX do CSS corresponde a STIX Two Text Medium, com itálico próprio. DM Sans identifica os comandos, as células, as legendas e os textos de apoio. Os tamanhos dos títulos ajustam-se ao ecrã. Os tamanhos de referência correspondem a um ecrã de 1440 px, arredondados ao píxel.

- A conclusão usa STIX Two Text Medium entre 39 e 65 px. Até 800 px de largura, ajusta-se entre 32 e 43 px.
- Os títulos de secção usam a mesma família entre 25 e 31 px. A legenda do gráfico pode reduzir o espaço disponível para o título.
- O texto corrido usa DM Sans regular a 15 px. Os botões usam peso 600 a 14 px.

**Regra das colunas.** Alinhar os valores à direita com algarismos tabulares para facilitar a comparação entre linhas.

## Layout

O cabeçalho separa a conta e a navegação em duas linhas. A 800 px ou menos, um botão abre o menu. Na avaliação, o gráfico e o detalhe mensal passam para linhas sucessivas a 1050 px. O seletor de produto atualiza o resumo, o gráfico, o detalhe mensal e os indicadores operacionais. A tabela «Detalhe e cobertura» mantém o conjunto do plano.

A galeria usa quatro colunas no computador. Passa a três até 1130 px, duas até 760 px e uma até 510 px. Os formulários agrupam os campos aos pares com 18 px de intervalo. Até 540 px, os campos passam para uma coluna e as margens da página medem 16 px.

Nas tabelas largas, a deslocação horizontal fica limitada à tabela. Até 800 px, o nome do mês permanece visível ao percorrer as colunas do detalhe mensal.

## Elevation & Depth

As secções distinguem-se por espaços e linhas finas. As sombras assinalam janelas de diálogo, avisos temporários e valores sobrepostos aos gráficos.

## Shapes

Os controlos têm cantos de 6 px. Os avatares pequenos são circulares. As fotografias de perfil maiores usam um enquadramento quadrado. No gráfico mensal, a previsão base usa um losango e um traço descontínuo, o plano aprovado um quadrado e o realizado um círculo.

## Components

### Botões e campos

A ação principal tem fundo sólido. A ação secundária usa um contorno fino e um fundo claro no tema diurno. Os botões de eliminação usam contorno vermelho. O foco do teclado marca o controlo com uma linha de 2 px, verde clara sobre o fundo verde garrafa.

Os campos de texto têm uma altura mínima de 44 px e uma etiqueta acima do campo. As mensagens de erro aparecem em vermelho sobre fundo de alerta.

### Navegação

A secção ativa da navegação tem um sublinhado de 4 px no computador. Ao mudar de secção com o rato, o realce recolhe em 90 ms e expande em 150 ms. A navegação por teclado é imediata. Respeitar a preferência de movimento reduzido nas novas interações.

### Catálogo e estados

Na galeria, a fotografia fica acima do nome, do código, da unidade e do estado do produto. Sem fotografia, o espaço mostra o desenho de uma caixa e o texto «Sem foto». Um ponto acompanha o nome do estado.

### Resumo e detalhe mensal

O resumo compara o MAE aprovado com o MAE base para os meses elegíveis. O ganho em unidades é a diferença entre os erros absolutos. Para consultar o mesmo mês no gráfico e na tabela, usar o rato, o toque ou o foco do teclado.

## Do's and Don'ts

### Do

- Identificar o período, o produto e a unidade junto dos resultados.
- Mostrar a cobertura sempre que se compara a precisão.
- Distinguir um zero de uma medição indisponível.
- Reservar «planeamento estratégico» para o objetivo global da aplicação. Manter a designação própria das tarefas operacionais.

### Don't

- Evitar percentagens de variação quando o erro inicial é zero.
- Evitar usar a cor como único sinal de uma alteração da precisão.
