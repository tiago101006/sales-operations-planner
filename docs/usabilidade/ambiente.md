# Ambiente de ensaio da Atlas

O ensaio cobre as tarefas U01, U02 e U03 do [protocolo](../usabilidade.md).
O piloto serve para experimentar o percurso. Não conta como participante.

## Preparar o computador

Na raiz do projeto, com Docker e Python 3.11 ou superior, executa estes comandos.
A primeira preparação pode demorar vários minutos. A repetição preserva as
sessões já preparadas.

```bash
python3 scripts/usabilidade.py preparar todos
python3 scripts/usabilidade.py estado todos
```

A tabela descreve a primeira preparação. Se a cópia já existir, `preparar` e
`iniciar` conservam o trabalho anterior. Antes de medir uma sessão, confirma o
[ponto de partida](#verificar-o-ponto-de-partida). Se o cenário otimista já
estiver ajustado para 30, não uses essa cópia como uma nova tentativa.

A instalação habitual mantém-se em 8080. Cada cópia tem a sua própria rede
Docker, base MySQL sem porta publicada, volume de importações e conta de
planeador. A aplicação só está acessível no próprio computador. A IA local
fica desligada. As cópias paradas conservam os dados em disco.

| Cópia | Porta | Estado após a preparação |
| --- | ---: | --- |
| PILOTO | 8180 | Em execução |
| P01 a P05 | 8181 a 8185 | Paradas até à sessão respetiva |

## Receber um participante

1. Fecha todas as janelas privadas anteriores. Inicia apenas a cópia da pessoa.
   Substitui P01 pelo código correspondente.

   ```bash
   python3 scripts/usabilidade.py iniciar P01
   ```

2. Abre o endereço indicado numa **janela privada nova**. As portas do mesmo
   endereço podem partilhar cookies no mesmo perfil do navegador. Mantém a
   aplicação habitual numa janela normal. Para o piloto usa o código PILOTO.
3. Em `tmp/usabilidade/sessoes/P01/`, consulta `acesso.txt` em privado.
   Dá à pessoa apenas o seu acesso, um cartão de cada vez (`U01.md`, `U02.md`, `U03.md`) e o ficheiro
   `historico_sku001_valido.csv`. O cartão identifica a execução da previsão.
   Disponibiliza uma cópia do CSV numa pasta separada, por exemplo
   `tmp/usabilidade/entrega/P01/`. Se usares os cartões em PDF, entrega
   apenas a página correspondente. A pasta da sessão contém credenciais e
   respostas de controlo e fica reservada ao moderador.
4. Guarda as observações reais numa cópia da [ficha de sessão](ficha-sessao.md)
   em `tmp/usabilidade/P01.md` ou na [ficha preenchível](ficha-sessao.pdf) guardada localmente como `tmp/usabilidade/P01.pdf`. Escolhe um formato por sessão. Não registes credenciais. Identifica a versão da cópia
   pelos campos `imagem`, `mysql` e `dados` de `referencia.json`.
5. Termina a sessão, fecha todas as janelas privadas e para a cópia.

   ```bash
   python3 scripts/usabilidade.py parar P01
   ```

## Atualizar os cartões

O ficheiro `tarefas.md` reúne os três cartões para o moderador. Depois de rever
o [guião](guiao-participante.md), atualiza os cartões das cópias existentes com
`python3 scripts/usabilidade.py cartoes todos`. Para uma única cópia, substitui
`todos` pelo código da sessão. O comando apenas reescreve os quatro ficheiros
Markdown. Os PDF são cópias independentes e devem ser atualizados em separado. Preserva as contas, as observações e os dados de cada ensaio.

## Verificar o ponto de partida

A Orla Norte é uma distribuidora alimentar fictícia com seis produtos.
O histórico tem 144 registos de novembro de 2024 a outubro de 2026.
Inclui as 24 linhas de SKU001 do CSV da tarefa. A pessoa recebe apenas
esse ficheiro para fazer uma importação independente.

A previsão usa uma média móvel recursiva de três meses e cobre novembro de
2026 a janeiro de 2027. O calendário e as campanhas de outono e Natal dão
contexto à decisão. Os fatores dos cenários são hipóteses da equipa.

| SKU001 em novembro de 2026 | Quantidade inicial |
| --- | ---: |
| Previsão base | 22,3333 |
| UT-Otimista (+10%) | 24,5666 |
| UT-Conservador (-10%) | 20,1000 |

Os dois cenários começam em rascunho, sem ajustes. O histórico e a previsão
já existem para que U02 e U03 possam avançar mesmo se U01 falhar. A preparação
não inclui as tarefas opcionais de aprovação e consulta de um plano publicado.

## Repor ou eliminar

Uma suspensão com `parar` permite continuar mais tarde com `iniciar`.
Para voltar aos dados iniciais, guarda primeiro as evidências e fecha as janelas
privadas. O comando seguinte elimina os dados desta cópia, volta a criá-la e
gera uma nova palavra-passe. O piloto fica ativo. P01 a P05 ficam paradas.

```bash
python3 scripts/usabilidade.py repor P01 --confirmar
```

Para remover definitivamente uma cópia e os ficheiros gerados, usa
`python3 scripts/usabilidade.py eliminar P01 --confirmar`. Não há reposição
ou eliminação coletiva. As fichas externas são preservadas. Não removas as
imagens Docker de referência durante o estudo. A reposição requer a imagem
guardada e o mesmo conjunto de dados. Se mudares o código da aplicação,
prepara uma nova série de ensaios e regista a versão utilizada.
