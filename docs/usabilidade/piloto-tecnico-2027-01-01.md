# Atlas · Piloto técnico de 1 de janeiro de 2027

**Resultado do ponto 4.3.** As três tarefas do [guião 4.2](guiao-participante.md)
foram executadas no navegador, sem bloqueios. O ensaio foi automatizado e fica
excluído da amostra. Não permite classificar a autonomia, a compreensão dos
conceitos, o tempo de execução por uma pessoa ou o conforto visual.

## Condições e isolamento

- Aplicação no commit `a02609285e51a0cc201f144e602c144c563c6fb4`, imagem
  `sha256:bdd8a73fd362327c5f1ece0bde41a2bbfa5b44b596dd3721922e5b0ca0f9f187`.
  Os materiais da versão 4.2 foram revistos localmente após esse commit.
- Cópia temporária independente na porta 8180, com as mesmas imagens da Atlas e
  do MySQL e a mesma referência de dados de P01 a P05. O piloto anterior ficou
  parado e preservado. Foram comparados os ficheiros das sessões originais e
  os identificadores, estados, imagens e últimos arranques dos contentores.
- Orla Norte, conta PILOTO com perfil de planeador. Seis produtos, três lotes,
  previsão #1, duas revisões em rascunho sem ajustes e nenhum plano publicado.
- Chrome 159 em Linux via Playwright, 1440 × 900, tema claro. O guia inicial
  foi dispensado no «Espaço de planeamento». Os cartões coincidiram com os de
  P01 após substituição do código e da porta. As ações foram efetuadas na
  interface. A API serviu de controlo independente das quantidades apresentadas.

## Evidências

**U01 · Importar vendas.** Em Dados → Importações, o ficheiro
`historico_sku001_valido.csv` foi importado com a origem «Ensaio UT».
O lote #4 apresentou o estado «Validado», 24 registos e zero erros.
O histórico #1 conservou os 144 registos e os outros dois lotes mantiveram-se.

**U02 · Comparar a procura.** Em Planeamento → Cenários, selecionaram-se
as duas revisões da previsão #1. Na página 1 de 2, para SKU001 em novembro
de 2026, o UT-Otimista apresentou a maior procura e o UT-Conservador a menor.

| Série | Gráfico inicial | Tabela inicial | Gráfico após U03 | Tabela após U03 |
| --- | ---: | ---: | ---: | ---: |
| Previsão base | 22,33 | 22,3333 | 22,33 | 22,3333 |
| UT-Otimista #1 | 24,57 | 24,5666 | 30 | 30,0000 |
| UT-Conservador #2 | 20,1 | 20,1000 | 20,1 | 20,1000 |

A legenda arredondou a duas casas decimais, omitindo zeros finais.
A descrição acessível de novembro apresentou as quatro casas da tabela.

**U03 · Ajustar a quantidade.** Após guardar e recarregar a revisão #1,
«Auditoria dos ajustes» identificou SKU001, 11/2026, PILOTO, o motivo
«Campanha de ensaio confirmada» e a passagem de 24,5666 para 30,0000.
As revisões permaneceram em rascunho. Ao regressar a Cenários, foi necessário
voltar a selecionar as duas alternativas. A tabela final coincidiu com a API
nas 18 linhas das duas páginas. Das 54 quantidades analisadas antes e depois
(seis produtos × três meses × três séries), apenas a indicada em U03 mudou.

## Material e decisão

Os seis testes de preparação passaram. Verificaram-se os 15 cartões individuais,
as cinco fichas e os 88 campos do [modelo PDF](ficha-sessao.pdf). Uma cópia
separada do piloto conservou os 55 valores preenchidos após reabertura.
As respostas subjetivas ficaram por recolher. Não foram atribuídos estados
de desempenho humano nem preenchida a síntese de participantes.

A ficha do piloto está em `tmp/usabilidade/PILOTO-2027-01-01.pdf` e as capturas
em `output/playwright/atlas43/`, fora do Git. A cópia deste ensaio foi parada
com os dados conservados. A instalação PILOTO anterior continua separada.

Pode avançar-se para a fixação da versão e dos materiais antes da recolha.
Na observação, registar se a pessoa consegue retomar a comparação após o ajuste
e se distingue a legenda arredondada do valor da tabela. Evitar antecipar estas
ações nos cartões. O piloto automatizado não valida a duração prevista de 35 a
45 minutos nem demonstra o cumprimento do RNF01.
