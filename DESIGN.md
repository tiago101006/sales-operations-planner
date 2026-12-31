---
name: Atlas · Margem
description: Planeamento estratégico de vendas e operações
colors:
  primary: "#136b62"
  primary-hover: "#10564f"
  on-primary: "#fffefa"
  paper: "#f7f6f0"
  surface: "#fffefa"
  title: "#203935"
  ink: "#203935"
  muted: "#566863"
  rule: "#e4e6dd"
  accent: "#28665d"
  hover: "#eef2ea"
  link: "#136b62"
  leaf: "#f8d59f"
  selection: "#e0eee8"
  baseline: "#136b62"
  approved: "#ae5434"
  actual: "#566b83"
  positive: "#e4f1ea"
  good: "#166154"
  warning: "#8a520f"
  caution: "#fbf0d8"
  warning-mark: "#c78a35"
  bad: "#ae5434"
  negative: "#f9eadf"
  bad-on-tint: "#a64e2f"
  summary: "#153f3b"
  on-summary: "#fffefa"
  dark-primary: "#84cebb"
  dark-primary-hover: "#a1decf"
  dark-on-primary: "#13332d"
  dark-paper: "#1e1e1b"
  dark-surface: "#292a25"
  dark-title: "#fbf5e8"
  dark-ink: "#eae7dc"
  dark-muted: "#c0beb0"
  dark-rule: "#41443b"
  dark-accent: "#83c8b7"
  dark-hover: "#303b34"
  dark-link: "#91d6c3"
  dark-leaf: "#f5d09c"
  dark-selection: "#233f39"
  dark-baseline: "#84cebb"
  dark-approved: "#ff9e74"
  dark-actual: "#abbfdb"
  dark-positive: "#203e34"
  dark-good: "#9cdbbc"
  dark-warning: "#f9cd86"
  dark-caution: "#45351e"
  dark-warning-mark: "#e3a652"
  dark-bad: "#ffad8b"
  dark-negative: "#4b3027"
  dark-bad-on-tint: "#ffad8b"
  dark-summary: "#143833"
  dark-on-summary: "#fff9ed"
typography:
  display:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "55px"
    fontWeight: 690
    lineHeight: 1.055
    letterSpacing: "-0.036em"
  title:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 690
    lineHeight: 1.14
    letterSpacing: "-0.043em"
  body:
    fontFamily: "Public Sans, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  action:
    fontFamily: "Public Sans, system-ui, sans-serif"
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
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    typography: "{typography.action}"
    padding: "9px 16px"
  primary-button-hover:
    backgroundColor: "{colors.primary-hover}"
  secondary-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.title}"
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
    textColor: "{colors.bad-on-tint}"
  link-button:
    textColor: "{colors.link}"
    rounded: "{rounded.control}"
    typography: "{typography.action}"
    padding: "9px 6px"
  icon-button:
    textColor: "{colors.title}"
    size: "40px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "9px 12px"
  active-nav:
    textColor: "{colors.accent}"
    height: "48px"
  status-good:
    backgroundColor: "{colors.positive}"
    textColor: "{colors.good}"
    rounded: "{rounded.small}"
    padding: "4px 8px"
  product-card:
    textColor: "{colors.title}"
  summary:
    backgroundColor: "{colors.summary}"
    textColor: "{colors.on-summary}"
    typography: "{typography.display}"
  selected-month:
    backgroundColor: "{colors.selection}"
    textColor: "{colors.link}"
---

# Atlas · Margem

A assinatura Atlas usa o desenho vetorial F de `atlas.svg`, com o A inclinado em verde e laranja. Usa `brand.svg` como ícone e a assinatura completa no cabeçalho, na entrada e nos relatórios.

## Overview

**Creative North Star: "Margem"**

Na Atlas, a equipa começa pela conclusão e pode conferir os valores que a sustentam. A composição da Monitorização aproxima o gráfico e a tabela para permitir a leitura de um mês nas duas representações.

A hierarquia dos títulos e o alinhamento das colunas permitem passar de uma apresentação do plano para a consulta diária dos dados.

**Key Characteristics:**

- Títulos em Bricolage Grotesque, com o resultado destacado a cor.
- Números tabulares e unidades explícitas.
- Margens comuns ao cabeçalho, aos gráficos e às tabelas.

## Colors

A paleta Petróleo e areia combina um fundo de areia clara com verde-petróleo nas ações e terracota nos cenários. O verde mais escuro identifica o menu e serve de fundo à ilustração da entrada e às faixas de resumo da Visão geral e da Monitorização.

### Primary

No menu, a secção ativa distingue-se pelo tom de verde, pelo peso da letra e pelo sublinhado. Nas faixas de resumo, o tom de areia dourada destaca a conclusão e os valores principais. Ao selecionar um mês, o gráfico e a tabela realçam o mesmo período.

### Secondary

O gráfico usa verde-petróleo para a previsão base, terracota para o plano aprovado ou o cenário alternativo e azul ardósia para a procura realizada. Na coluna do ganho, as melhorias aparecem a verde com o sinal «+» e as perdas a terracota com o sinal «-». O zero e a ausência de dados usam uma cor neutra e distinguem-se pelo valor apresentado.

**Regra da leitura sem cor.** Combinar a cor com uma forma no gráfico, um sinal nos ganhos ou uma palavra nos estados.

### Neutral

No modo claro, o fundo de areia distingue as áreas de trabalho das superfícies em branco marfim. Os títulos e o texto usam o mesmo verde escuro. As legendas usam um tom mais suave.

No modo escuro, o fundo é carvão quente e o texto é marfim. As ações principais usam verde-petróleo claro com texto escuro. Os avisos mantêm o âmbar e os erros mantêm o terracota.

## Typography

Os tipos de letra são locais. Os títulos e os indicadores usam Bricolage Grotesque com peso 690. Public Sans identifica os comandos, as células, as legendas e os textos de apoio. Os tamanhos dos títulos ajustam-se ao ecrã. Os tamanhos de referência correspondem a um ecrã de 1440 px, arredondados ao píxel.

- A conclusão usa Bricolage Grotesque entre 39 e 65 px. Até 800 px de largura, ajusta-se entre 32 e 43 px.
- Os títulos de secção usam a mesma família entre 25 e 31 px. A legenda do gráfico pode reduzir o espaço disponível para o título.
- O texto corrido usa Public Sans regular a 15 px. Os botões usam peso 600 a 14 px.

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

A ação principal tem fundo sólido. A ação secundária usa um contorno fino e um fundo claro no tema diurno. Os botões de eliminação usam um contorno terracota. O foco do teclado assinala o controlo com uma linha de 2 px, em areia dourada nas faixas de fundo verde-petróleo.

Os campos de texto têm uma altura mínima de 44 px e uma etiqueta acima do campo. No modo claro, o texto dos erros usa um terracota ligeiramente mais escuro sobre fundo pêssego para garantir o contraste.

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
