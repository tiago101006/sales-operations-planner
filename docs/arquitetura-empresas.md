# Atlas 1.0 · Decisão de arquitetura para várias empresas

**Decisão 01 · 31 de dezembro de 2026 · Projeto II**

Adotar uma instalação independente por organização para a versão académica. Distribuir o mesmo código, sem criar variantes por cliente. Manter a Atlântico Distribuição na porta 8080. Ao demonstrar uma segunda empresa, atribuir-lhe um espaço de execução e dados próprios.

O objetivo é conseguir explicar e repetir o isolamento de duas empresas, incluindo a recuperação de uma delas. A gestão central de organizações, a troca de empresa dentro da sessão e a exploração comercial ficam fora desta versão.

## 1. O que observámos

| Componente | Evidência | Consequência |
| --- | --- | --- |
| Instalação | [Compose](../compose.yaml) liga o servidor a um serviço MySQL, guarda os originais em /app/imports e admite IA local opcional. | Um projeto Compose por organização separa redes e volumes quando se usa a configuração base. Confirmar sempre a configuração efetiva. |
| Identidade e catálogo | O [esquema inicial](../backend/src/main/resources/db/migration/V1__schema_inicial.sql) define unicidade de email e código de produto na base. | Duas bases aceitam o mesmo email e o mesmo SKU sem alterar as 22 migrações existentes. |
| Permissões | A [configuração de acesso](../backend/src/main/java/pt/tiagodias/sop/security/SecurityConfiguration.java) usa perfis dentro da instalação. | Um administrador gere a sua instalação. Não existe um administrador global de clientes. |
| Navegador | A sessão usa JSESSIONID. Os [rascunhos](../backend/src/main/resources/static/assets/drafts.mjs) e as preferências usam armazenamento local. | Portas distintas separam origens de armazenamento local. Os cookies do mesmo anfitrião podem coincidir entre portas. Para demonstrações simultâneas usar perfis de navegador separados ou clientes independentes. |
| Recuperação | A [rotina de cópia](../scripts/backup.py) suspende o servidor do projeto selecionado e conserva a base e os originais. | Selecionar explicitamente o projeto e a pasta da empresa. Conferir o manifesto e restaurar num destino novo antes de qualquer substituição. |

## 2. Comparação das alternativas

| Critério | A · Instalações separadas | B · Aplicação comum e bases separadas | C · Aplicação e base comuns |
| --- | --- | --- | --- |
| Separação | Processo, rede, base e ficheiros próprios | Encaminhamento por organização, base e ficheiros próprios | Organização obrigatória em cada operação e relação entre dados |
| Custo operacional para N empresas | N servidores de aplicação e N serviços MySQL na configuração atual | Um serviço de aplicação partilhado e N bases. Dimensionar ligações e migrações | Um serviço e uma base lógica. A carga agregada e a recuperação seletiva exigem gestão adicional |
| Atualizações | Uma distribuição por instalação, com possibilidade de avançar por fases | Uma distribuição do servidor e migração de cada base | Distribuição e migração comuns, com impacto potencial em todas as empresas |
| Restauro individual | Reutiliza a cópia integral de uma instalação | Exige localizar a base, os ficheiros e as identidades corretas | Exige extrair e reconciliar só a organização afetada, incluindo o histórico |
| Alteração necessária | Procedimento de instalação e validação | Diretório de empresas, associação de contas, encaminhamento e gestão de versões | Reformulação das tabelas, índices, chaves, consultas e controlos de acesso |
| Adequação | Demonstração e primeiros pilotos | Próxima opção se houver gestão central contratada | Reavaliar apenas com necessidades de escala medidas |

A comparação descreve recursos e trabalho operacional. Não há medições de B ou C que permitam atribuir custos em euros, tempos de resposta ou um número máximo de clientes. Em A, empresas no mesmo computador continuam a depender do mesmo anfitrião, disco e motor Docker. Uma falha do anfitrião pode afetar ambas.

## 3. Topologia escolhida

![Dois projetos independentes com o mesmo produto e quantidades distintas](arquitetura-empresas.svg)

As duas instalações funcionam em paralelo. Cada restauro é temporário e executado à vez.

## 4. Ensaio reproduzível

Na raiz do repositório, com Linux, Python 3.11 ou superior e Docker Compose disponível para o utilizador atual, executar os dois comandos. A primeira execução precisa das imagens e dependências da compilação. Reservar espaço para duas instalações e um restauro simultâneo.

```bash
python3 -m unittest discover -s scripts -p 'test_validar_empresas.py'
python3 scripts/validar_empresas.py
```

O [programa de validação](../scripts/validar_empresas.py) cria os próprios projetos com nomes aleatórios, sem aceitar instalações existentes como argumento. Usa o ficheiro Compose base, portas dinâmicas locais e contas de teste com palavras-passe temporárias. A IA fica desligada. As credenciais e os endereços temporários não fazem parte do resultado.

| Critério | Norte | Sul |
| --- | --- | --- |
| Produto e ficheiro | SKU001, vendas.csv | SKU001, vendas.csv |
| Nome no catálogo | Arroz Norte | Arroz Sul |
| Histórico de 24 meses | 120 un/mês | 350 un/mês |
| Média móvel de três meses | 120 un/mês | 350 un/mês |
| Plano n.º 1, novembro de 2026 a janeiro de 2027 | 360 un no trimestre | 1 050 un no trimestre |

1. Conferir os projetos, as redes e os volumes de dados e originais. Cada empresa começa com um catálogo vazio. Os endereços de email de teste coincidem nas duas bases.
2. Criar o produto, importar as vendas e gerar a previsão recursiva. Submeter o cenário base e usar uma segunda conta para aprovar. O histórico constante torna o resultado esperado verificável à mão.
3. Ler o catálogo e o plano com clientes separados. Exigir exatamente três períodos, uma unidade de medida coerente e os valores esperados na base e na quantidade publicada, tanto na API como no CSV.
4. Copiar uma empresa de cada vez. A [verificação do restauro](backup-restauro.md) compara esquema, dados e originais e arranca outra instância. Nessa cópia, repetir as consultas e comparar a exportação byte a byte com a inicial. Repetir a leitura das duas originais após cada restauro.
5. O programa pede ao Docker a remoção dos projetos descartáveis no final, inclusive em caso de erro normal. O resultado de uma execução concluída fica em `tmp/isolamento-empresas.json`. Os relatórios técnicos privados ficam em `tmp/verificacoes-backup/`. Uma interrupção abrupta exige conferir os recursos do ensaio antes de o repetir.

Os [testes unitários](../scripts/test_validar_empresas.py) exercitam também dados artificialmente trocados ou em falta. A bateria Python do GitHub descobre estes testes. O ensaio completo em Docker é executado à parte. A experiência verifica o percurso definido com dados sintéticos. Não mede carga simultânea, disponibilidade contínua durante cópias, troca de empresa numa sessão ou isolamento de clientes numa aplicação partilhada.

### Resultado de 31 de dezembro de 2026

[Resumo em PDF](validacao/arquitetura-empresas.pdf) · [Dados da execução](resultados/isolamento-empresas-2026-12-31.json)

A execução completa passou nas duas instalações. Cada cópia abrangeu 44 tabelas e um original. A API e o CSV confirmaram 120 e 350 unidades por mês, respetivamente. As exportações das duas instalações iniciais mantiveram-se idênticas depois de cada restauro. Os projetos de teste foram removidos.

Na primeira tentativa o Docker atribuiu outra porta à aplicação Norte após a pausa da cópia. O programa de ensaio passou a consultar a porta em cada leitura. Um teste reproduz esta mudança. Os resultados publicados pertencem à repetição integral com essa correção.

## 5. Preparação de uma instalação independente

- Atribuir um identificador estável à organização. Manter um registo privado com responsável, projeto Compose, versão da aplicação, versão Flyway, volumes, endereço, diretório de cópias e data do último restauro verificado. Guardar credenciais separadamente.
- Provisionar a mesma versão validada com projeto próprio, configuração privada, portas livres, credenciais e volumes exclusivos. Usar explicitamente o ficheiro Compose de base e o projeto escolhido, incluindo nas tarefas de cópia. Não reutilizar o atalho da demonstração principal para outra organização.
- Confirmar o destino antes da primeira importação. Validar o nome da organização nos materiais, criar as contas locais e confirmar quem pode publicar. Testar a exportação de um pequeno plano antes de introduzir mais dados.
- Antes de atualizar, guardar uma cópia consistente e a imagem compatível. Testar o restauro numa instalação nova e verificar um plano conhecido. Se falhar, manter o destino anterior, sem aplicar migrações às restantes empresas. Os procedimentos para exposição externa exigem uma [revisão própria](seguranca.md).

## 6. Se a gestão central se tornar necessária

Reabrir esta decisão se existir uma necessidade confirmada de administrar vários clientes num único serviço ou se os custos medidos de atualização e operação justificarem a mudança. Começar por um protótipo separado da alternativa B.

1. Definir o diretório de organizações, as associações entre contas e empresas e os papéis por organização. Fazer a seleção no servidor antes de abrir a transação. Não presumir uma empresa por omissão quando faltar contexto.
2. Inventariar as dependências fora de MySQL. Abranger originais, fotos, rascunhos, preferências, pesquisas, notificações, trabalho em segundo plano, IA, auditoria, exportações e cópias. Incluir a organização nas chaves locais, além do utilizador e da versão.
3. Migrar primeiro uma cópia sintética com uma organização por base. Conciliar identificadores, linhas, quantidades, autoria, ficheiros e decisões. Manter o original intacto para reversão.
4. Só propor a transição após repetir os casos Norte e Sul na arquitetura escolhida, provar o restauro de uma organização mantendo a outra operacional e comparar tempos e recursos com instalações independentes. Para C, exigir ainda chaves compostas coerentes e uma estratégia demonstrada de restauro seletivo.
