<!--
    README do repositório PI-II-TIME-25 (apresentação do projeto e instruções de execução)

    Autor: Sophia de Souza Fabri
-->

# Sistema de Acompanhamento de Demandas de Desenvolvimento

Projeto Integrador II do curso de Engenharia de Software da PUC-Campinas, 2º semestre de 2026, grupo 25. Orientadora: Profa. Dra. Renata Arantes.

O sistema registra e acompanha as demandas de equipes de desenvolvimento (tarefas, defeitos, melhorias e documentação). Cada demanda pertence a um projeto, tem tipo, prioridade, status, responsável e prazo, e o que cada usuário pode fazer depende do perfil dele: Administrador, Líder de Projeto ou Membro da Equipe.

## Equipe

| Integrante | Parte principal |
|---|---|
| Arthur Cavallaro Paioli | Detalhes da demanda, comentários e histórico |
| João Felipe Bodo Pinheiro | Listagem de demandas, filtros, busca e sessão |
| Pedro Henrique Tafner Reck | Servidor, conexão com o Oracle, cadastro de demandas e API de feriados |
| Sophia Dalla Bernardina Lopes | Dashboard, layout, menu e barra superior |
| Sophia de Souza Fabri | Login, cadastro de usuário e recuperação de senha |

O autor de cada arquivo está indicado no topo dele.

## Tecnologias

- Frontend: HTML5, CSS3, JavaScript e Bootstrap 5.3
- Backend: Node.js (LTS) com TypeScript e Express 5
- Banco de dados: Oracle, acessado pelo driver `oracledb`
- Sessão e senhas: `express-session` (cookie de sessão) e `bcryptjs` (hash das senhas, veja abaixo)
- Prazo de finalização: a [BrasilAPI](https://brasilapi.com.br/docs#tag/Feriados-Nacionais) informa os feriados nacionais, e o sistema recusa prazos que caem em um deles

## Estrutura do repositório

```text
PI-II-TIME-25/
├── Codigo/
│   ├── backend/            API em Node.js + TypeScript
│   │   ├── src/
│   │   │   ├── index.ts        inicia o servidor e registra as rotas
│   │   │   ├── db.ts           pool de conexões com o Oracle
│   │   │   ├── autenticacao.ts sessão e middleware exigirLogin
│   │   │   ├── feriados.ts     consulta à BrasilAPI
│   │   │   ├── senhas.ts       hash das senhas com bcrypt
│   │   │   ├── scripts/        hashSenhas.ts (criptografa senhas antigas do banco)
│   │   │   └── rotas/          uma rota por funcionalidade
│   │   ├── .env.example    modelo das configurações do banco
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── frontend/           páginas HTML, css/ e js/
├── Documentos/
│   ├── script.sql          criação das tabelas
│   ├── dados.sql           dados de teste
│   └── brModelo.jpeg       modelo do banco
└── README.md
```

## Como executar

Você vai precisar do Node.js na versão LTS e de acesso ao Oracle da PUC (pela rede da universidade ou pela VPN).

### 1. Banco de dados

Num schema vazio, execute `Documentos/script.sql` e depois `Documentos/dados.sql`. Se o banco já estiver preparado, pule este passo: rodar os scripts de novo duplica ou quebra os dados.

### 2. Configuração

Em `Codigo/backend`, copie o `.env.example` para um arquivo `.env` e preencha `ORACLE_HOST`, `ORACLE_SERVICE`, `ORACLE_USER` e `ORACLE_PASSWORD` com os dados do seu schema. O `.env` está no `.gitignore` e não deve ir para o GitHub.

`SESSION_SECRET` é opcional. Se ficar vazio, o servidor gera um segredo novo a cada vez que liga, e todo mundo precisa fazer login de novo depois de reiniciar a API.

### 3. Servidor (API + telas)

```bash
cd Codigo/backend
npm ci
npm start
```

O `npm start` compila o TypeScript para a pasta `lib/` e sobe o servidor na porta 3000. O mesmo servidor entrega a API e as telas do frontend:

- `http://localhost:3000/login.html`: tela de login (abra o sistema por aqui);
- `http://localhost:3000/status`: confirma que a API está no ar;
- `http://localhost:3000/banco`: data e hora lidas do Oracle, confirma a conexão com o banco.

Cuidados:

- Use sempre `localhost` (e não `127.0.0.1`). A sessão é um cookie, e o navegador só o envia para o mesmo nome de host. Se a página abrir em `127.0.0.1`, ela troca sozinha para `localhost`.
- Não abra o HTML direto pelo explorador de arquivos (`file://`): sem servidor HTTP não há cookie de sessão.
- O frontend chama `http://localhost:3000`. Se mudar a porta no `.env`, mude também nos arquivos de `Codigo/frontend/js/`.
- O Live Server também funciona (ex: `http://localhost:5500/Codigo/frontend/login.html`), desde que a API esteja ligada.

### 4. Senhas antigas (só se o banco foi criado com uma versão antiga do `dados.sql`)

```bash
cd Codigo/backend
npm run hash-senhas
```

O script troca toda senha que ainda estiver em texto pelo hash bcrypt. Pode rodar mais de uma vez sem problema.

## Usuários de teste

Criados pelo `dados.sql`:

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | ana@empresa.com | Admin@123 |
| Líder de Projeto | bruno@empresa.com | Lider@123 |
| Líder de Projeto | diego@empresa.com | Lider@123 |
| Membro da Equipe | carla@empresa.com | Membro@123 |
| Membro da Equipe | carlos@empresa.com | Membro@123 |
| Membro da Equipe | fernanda@empresa.com | Membro@123 |

## Senhas criptografadas (funcionalidade extra)

Autor: Pedro Tafner

As senhas nunca ficam em texto no banco. A coluna `USUARIOS.SENHA` guarda o hash gerado pelo bcrypt (biblioteca `bcryptjs`, custo 10), por exemplo `$2b$10$uXPvUChC...`. O hash é de mão única: não dá para recuperar a senha a partir dele.

- Cadastro de usuário (`POST /usuarios`): a API gera o hash antes do `INSERT` (`gerarHash` em `src/senhas.ts`).
- Login (`POST /login`): a API compara a senha digitada com o hash usando `bcrypt.compare` (`conferirSenha`).
- `dados.sql`: os usuários de teste já são inseridos com o hash.
- Contas antigas com senha em texto: o script `npm run hash-senhas` converte todas de uma vez. Por segurança, o login também converte a conta na primeira entrada.

## Permissões por perfil

A API confere o login e o perfil em cada requisição, usando o usuário da sessão. Ela nunca usa um id de usuário enviado pelo navegador.

| Ação | Administrador | Líder de Projeto | Membro da Equipe |
|---|---|---|---|
| Ver projetos e demandas | todos | dos projetos em que está vinculado | dos projetos em que está vinculado e as atribuídas a ele |
| Ver e cadastrar usuários | sim | não | não |
| Cadastrar demanda | sim | só nos projetos dele | não |
| Editar, atribuir responsável, mudar prioridade e prazo | sim | só nos projetos dele | não |
| Mudar status | todas as transições | todas as transições | Aberta → Em andamento e Em andamento → Em revisão, só nas demandas dele |
| Cancelar | sim | sim | não |
| Comentar e ver histórico | sim | sim | sim |

Demandas não são apagadas do banco. Quando uma não é mais necessária, ela passa para o status Cancelada, e o histórico continua guardado. O prazo de finalização não pode cair em feriado nacional: a API consulta a BrasilAPI no cadastro e na edição.

## Rotas da API

| Método e rota | O que faz |
|---|---|
| `POST /login` e `POST /logout` | abre e encerra a sessão |
| `GET /sessao` | devolve o usuário logado |
| `GET /usuarios` e `POST /usuarios` | lista e cadastra usuários (Administrador; a senha é gravada como hash) |
| `GET /dashboard?periodo=7, 30 ou 90` | indicadores do dashboard |
| `GET /demandas` | lista as demandas, com filtros (`status`, `prioridade`, `tipo`), busca (`busca`) e ordenação (`ordenar`) |
| `POST /demandas` | cadastra uma demanda (Administrador ou Líder) |
| `GET /demandas/:id` | detalhes de uma demanda |
| `PUT /demandas/:id` | edita a demanda e altera o status (inclusive cancelar), registrando o histórico |
| `GET /demandas/:id/historico` | histórico de alterações |
| `GET` e `POST /demandas/:id/comentarios` | lista e registra comentários |
| `GET /projetos` | projetos que o usuário logado pode ver |
| `GET /projetos/:id/usuarios` | participantes de um projeto, para escolher o responsável |

Todas as rotas acima, exceto `POST /login` e `POST /logout`, respondem 401 quando não há login. `GET /status` e `GET /banco` são públicas e servem só para testar se a API e o banco estão no ar.
