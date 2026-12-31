# Atlas

A aplicação passou de NexoPlan a Atlas. Os comandos `./nexoplan`, os volumes Docker e as preferências locais mantêm os identificadores originais.

A Atlas apoia o planeamento estratégico de vendas e operações (S&OP). Uma equipa pode importar o histórico de vendas, comparar métodos de previsão, ajustar cenários e publicar um plano após aprovação independente. Na monitorização, pode verificar se os ajustes reduziram o erro face à procura observada.

[Manual de utilização](docs/manual-utilizacao.md) · [Arquitetura](docs/arquitetura.md) · [Demonstração](docs/simulacao-empresa.md) · [Índice da documentação](docs/README.md)

[Plano de trabalho de Projeto II e preparação da defesa](docs/plano-final.md) · [PDF](docs/plano-final.pdf)

## Primeira instalação

Requer Docker com Docker Compose, Python 3 e Bash. Executa os comandos na raiz do projeto.

1. Cria o ficheiro de configuração local. O comando preserva um `.env` já existente.

   ```bash
   cp -n .env.example .env
   chmod 600 .env
   ```

2. Define `MYSQL_PASSWORD` e `MYSQL_ROOT_PASSWORD` no `.env`. Inicia a aplicação e aguarda a confirmação de que o serviço está pronto.

   ```bash
   ./nexoplan
   ```

3. Numa base nova, cria a primeira conta de administrador e introduz os dados pedidos no terminal.

   ```bash
   bash scripts/criar_admin.sh
   ```

4. Abre a [Atlas local](http://127.0.0.1:8080/) e entra com essa conta. O lançador indica o endereço se a porta for diferente.

O arranque deixa a importação de dados e a criação de contas a cargo do administrador. Para experimentar o sistema, escolhe um dos [conjuntos de dados fictícios](docs/README.md#dados-de-demonstração).

## Utilização diária

| Comando | Resultado |
| --- | --- |
| `./nexoplan` | Compila as alterações, inicia os serviços e abre o navegador |
| `./nexoplan --sem-navegador` | Inicia os serviços sem abrir a página |
| `./nexoplan estado` | Mostra o estado dos serviços |
| `./nexoplan logs` | Mostra os registos de diagnóstico até premir Ctrl+C |
| `./nexoplan parar` | Para os serviços e conserva os volumes de dados |
| `./nexoplan instalar-atalho` | Cria uma entrada no menu de aplicações do Linux |

As portas são configuráveis através de `BACKEND_PORT` e `MYSQL_PORT` no `.env`. Se a instalação tiver `compose.override.yaml` e `.nexoplan-local.json`, conserva-os com a configuração privada. Identificam os volumes usados nessa máquina. Consulta o [guia de cópia de segurança e restauro](docs/backup-restauro.md) antes de mudar de instalação.

### Análise Inteligente opcional

Para ativar a análise local, executa uma vez `./nexoplan preparar-ia`. O comando descarrega o modelo de cerca de 3,3 GB, além da imagem Docker, ativa `SOP_AI_ENABLED` no `.env` e inicia a aplicação. O modelo fica guardado num volume local. A geração utiliza CPU e memória do computador e pode demorar alguns minutos.

Em **Monitorização → Analisar → Análise Inteligente**, a aplicação apresenta os indicadores calculados pelo servidor. O modelo local ordena recomendações compatíveis com os dados. O [guia da análise](docs/analise-inteligente.md) descreve os critérios, as limitações e a informação de apoio.

## Estrutura do repositório

| Diretório | Conteúdo |
| --- | --- |
| [backend/](backend/) | Aplicação Java 17 com Spring Boot, API REST, [interface web](backend/src/main/resources/static/), migrações Flyway e testes |
| [data/](data/) | Exemplos CSV, dados sintéticos e imagens de demonstração |
| [docs/](docs/README.md) | Guias, especificações e evidência de validação, incluindo o [notebook](docs/validacao/) |
| [frontend-tests/](frontend-tests/) | Testes unitários da interface, percursos Playwright e ensaios de desempenho |
| [scripts/](scripts/) | Instalação, gestão de dados, demonstrações, testes e cópias de segurança |

O Spring Boot serve a interface e a API. O MySQL guarda os dados e o Flyway aplica as [migrações SQL](backend/src/main/resources/db/migration/). Para alterar o esquema, acrescenta uma migração numerada. A [adoção de bases anteriores ao Flyway](docs/flyway.md) tem um procedimento próprio.

## Ensaios de usabilidade

O [guia das sessões de usabilidade](docs/usabilidade/ambiente.md) explica como
preparar o piloto e as cinco cópias independentes para os participantes.

## Desenvolvimento e testes

Os testes do servidor requerem Java 17 e Docker. Para os testes da interface, usa Node.js 20 ou superior. A validação dos scripts usa Python 3.11 ou superior com Pillow e bcrypt num ambiente virtual local.

```bash
(cd backend && ./mvnw verify)
(cd frontend-tests && npm ci && npm test)
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements.txt
.venv/bin/python -m unittest discover -s scripts -p 'test_*.py'
```

Para testar o percurso completo, usa o JAR produzido pelo Maven. Se não tiveres o Chrome local, instala o Chromium com `(cd frontend-tests && npx playwright install chromium)`.

```bash
python3 scripts/testar_interface.py
```

O ensaio cria uma aplicação e uma base de dados temporárias. O [guia da interface](docs/interface-web.md) explica como selecionar outro navegador. A [integração contínua](.github/workflows/ci.yml) verifica o servidor, a interface, as cópias de segurança e os dados sintéticos em alterações e pedidos de integração para `main`.

## Projeto

Desenvolvido por Tiago Dias. A [descrição do produto](PRODUCT.md) apresenta os objetivos e perfis de utilização. O [guia visual](DESIGN.md) documenta a identidade Margem, os dois temas e as interações.
