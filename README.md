<!--
    README do repositório PI-II-TIME-25
    Autora: Sophia de Souza Fabri
    Revisão: Pedro Tafner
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
- Sessão e senhas: `express-session` (cookie de sessão) e `bcryptjs` (hash das senhas)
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

Você vai precisar do Node.js na versão LTS, do VS Code com a extensão Live Server e de acesso ao Oracle da PUC (pela rede da universidade ou pela VPN).

### 1. Banco de dados

Num schema vazio, execute `Documentos/script.sql` e depois `Documentos/dados.sql`. Se o banco já estiver preparado, pule este passo: rodar os scripts de novo duplica ou quebra os dados.

### 2. Configuração

Em `Codigo/backend`, copie o `.env.example` para um arquivo `.env` e preencha `ORACLE_USER` e `ORACLE_PASSWORD` com o usuário e a senha do seu schema. O `.env` está no `.gitignore` e não deve ir para o GitHub.

`SESSION_SECRET` é opcional. Se ficar vazio, o servidor gera um segredo novo a cada vez que liga, e todo mundo precisa fazer login de novo depois de reiniciar a API.

### 3. API

```bash
cd Codigo/backend
npm ci
npm start
```

O `npm start` compila o TypeScript para a pasta `lib/` e sobe a API na porta 3000. Para conferir, abra `http://localhost:3000/` (resposta da API) e `http://localhost:3000/banco` (data e hora lidas do Oracle).

### 4. Frontend

No VS Code, abra `Codigo/frontend/login.html` com o Live Server. Se o Live Server estiver aberto na raiz do repositório, o endereço será `http://localhost:5500/Codigo/frontend/login.html`.

Três cuidados:

- Não abra o HTML direto pelo explorador de arquivos (`file://`). A sessão funciona por cookie, e o navegador só envia o cookie quando a página vem de um servidor HTTP.
- O frontend e a API precisam usar o mesmo nome de host, `localhost`. Se o Live Server abrir em `127.0.0.1`, a página troca sozinha para `localhost`.
- A porta 3000 é da API. O frontend chama `http://localhost:3000` direto, então, se mudar a porta no `.env`, mude também nos arquivos de `js/`.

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

O `dados.sql` grava as senhas em texto. No primeiro login de cada conta, a API troca a senha gravada pelo hash bcrypt. Depois disso, versões antigas do backend, que comparavam o texto da senha, não conseguem mais autenticar essa conta. Avise a equipe antes de testar num banco compartilhado.

## Permissões por perfil

A API confere o login e o perfil em cada requisição, usando o usuário da sessão. Ela nunca usa um id de usuário enviado pelo navegador.

| Ação | Administrador | Líder de Projeto | Membro da Equipe |
|---|---|---|---|
| Ver projetos e demandas | todos | dos projetos em que está vinculado | dos projetos em que está vinculado e as atribuídas a ele |
| Cadastrar demanda | sim | só nos projetos dele | não |
| Editar, atribuir responsável, mudar prioridade | sim | só nos projetos dele | não |
| Mudar status | todas as transições | todas as transições | Aberta → Em andamento e Em andamento → Em revisão, só nas demandas dele |
| Cancelar | sim | sim | não |
| Comentar e ver histórico | sim | sim | sim |

Demandas não são apagadas do banco. Quando uma não é mais necessária, ela passa para o status Cancelada, e o histórico continua guardado.

## Rotas da API

| Método e rota | O que faz |
|---|---|
| `POST /login` e `POST /logout` | abre e encerra a sessão |
| `GET /sessao` | devolve o usuário logado |
| `GET /dashboard?periodo=7, 30 ou 90` | indicadores do dashboard |
| `GET /demandas` | lista as demandas, com filtros (`status`, `prioridade`, `tipo`), busca (`busca`) e ordenação (`ordenar`) |
| `POST /demandas` | cadastra uma demanda (Administrador ou Líder) |
| `GET /demandas/:id` | detalhes de uma demanda |
| `GET` e `POST /demandas/:id/comentarios` | lista e registra comentários |
| `GET /projetos` | projetos que o usuário logado pode ver |
| `GET /projetos/:id/usuarios` | participantes de um projeto, para escolher o responsável |

As rotas de listagem, cadastro e detalhes de demandas e as de projetos respondem 401 quando não há login. `GET /` e `GET /banco` são públicas e servem só para testar se a API e o banco estão no ar.
