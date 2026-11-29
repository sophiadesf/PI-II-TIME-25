# 🚀 Sistema de Acompanhamento de Demandas de Desenvolvimento
---
  Projeto Integrador II • Engenharia de Software • 2º Semestre de 2026
---

## 👥 Integrantes (Grupo 25)

- **Arthur Cavallaro Paioli**
- **João Felipe Bodo Pinheiro**
- **Pedro Henrique Tafner Reck**
- **Sophia Dalla Bernardina Lopes**
- **Sophia de Souza Fabri**

---

## 🏫 Dados Acadêmicos

- **Curso:** Engenharia de Software
- **Projeto Integrador:** II
- **Semestre / Ano:** 2º Semestre / 2026
- **Professora Orientadora:** Renata Arantes

---

## 💡 Sobre o Projeto

O **Sistema de Acompanhamento de Demandas de Desenvolvimento** é uma aplicação voltada para o registro, gerenciamento e acompanhamento de demandas de equipes de desenvolvimento (como tarefas, defeitos, melhorias e documentação). 

Nesta etapa do projeto, a aplicação conta com:
- **Frontend** estruturado em telas interativas utilizando tecnologias web padrão.
- **Backend (API REST)** desenvolvido em Node.js com TypeScript para gerenciamento das regras de negócio.
- **Persistência:** as principais rotas utilizam Oracle Database; parte das rotas de comentários ainda utiliza dados de teste em memória.

---

## 🛠️ Tecnologias

As seguintes ferramentas e tecnologias foram utilizadas no desenvolvimento do projeto:

- **Frontend:** HTML5, CSS, JavaScript
- **Backend:** 
  - Node.js (Ambiente de execução JavaScript)
  - Express (Framework web)
  - TypeScript (Superset JavaScript tipado)
  - Oracle Database (driver oracledb)
  - express-session e bcryptjs (autenticação e sessões, Aula 11)
- **Ferramentas de Apoio:** Git, GitHub, tsc-watch

---

## 📂 Estrutura do Repositório

```text
PI-II-TIME-25/
├── Codigo/
│   ├── frontend/        # Telas HTML, css/ e js/
│   └── backend/         # API Node.js + TypeScript
│       ├── src/         # Código-fonte, rotas e conexão Oracle
│       ├── .env.example # Modelo de configuração do banco
│       ├── package.json
│       └── tsconfig.json
├── Documentos/          # Modelo e scripts SQL
└── README.md
```

## Como executar

1. Instale o Node.js LTS e conecte-se à rede/VPN da PUC para acessar o Oracle, se necessário.
2. Na pasta `Codigo/backend`, confira o arquivo `.env`. Se não existir, copie `.env.example` para `.env` e preencha as credenciais do seu schema. Não publique o `.env` no GitHub.
3. Caso o banco ainda não esteja preparado, execute `Documentos/script.sql` e depois `Documentos/dados.sql` no schema correto. Não repita os scripts em um banco já inicializado sem verificar os dados existentes.
4. A partir da raiz do repositório, execute:

```bash
cd Codigo/backend
npm ci
npm start
```

A API fica na porta 3000. Teste `http://localhost:3000/` e `http://localhost:3000/banco`.

5. Abra `Codigo/frontend/login.html` com a extensão Live Server do VS Code. Se o Live Server estiver aberto na raiz do repositório, o endereço padrão será `http://localhost:5500/Codigo/frontend/login.html`. Se estiver aberto diretamente na pasta `frontend`, será `http://localhost:5500/login.html`. Ajuste a porta conforme o Live Server.

O frontend é servido pelo Live Server; o Express na porta 3000 disponibiliza somente a API. Use o mesmo hostname `localhost` nas duas origens para manter os cookies da sessão compatíveis. Se o Live Server abrir `127.0.0.1`, a página redireciona para `localhost` na mesma porta. Não abra o HTML diretamente (`file://`), pois o navegador pode bloquear as requisições e os componentes HTML. Faça login novamente após reiniciar o backend.

A pasta `backend/lib` é gerada automaticamente pelo TypeScript; `node_modules` é instalado pelo npm. Nenhuma dessas pastas deve ser versionada.

## Autenticação e listagem

Após atualizar os arquivos, execute `npm i` em `Codigo/backend` antes de reiniciar. O login usa `express-session` e `bcryptjs`. Na primeira autenticação válida de uma conta antiga, sua senha em texto é convertida para hash na coluna `USUARIOS.SENHA` (que já comporta esse formato). Isso altera o registro no banco; versões antigas que comparam senha em texto não conseguem autenticar essa conta depois da conversão. Faça backup e alinhe a atualização do backend com a equipe antes de testar no banco compartilhado. A criação de contas pela API exige sessão de administrador e usa o perfil Membro da Equipe; a tela de autocadastro ainda não foi adaptada a essa regra.

A configuração opcional `SESSION_SECRET` pode ser definida no `.env` local com uma string aleatória de pelo menos 32 caracteres. A sessão em memória expira em 30 minutos e é perdida quando o servidor reinicia. O frontend precisa ser servido por HTTP (Live Server), com hostname localhost; a abertura direta por `file://` não é compatível com a sessão por cookies da Aula 11.

A listagem exibe projeto, responsável e datas, além das demais informações obrigatórias, e permite ordenar por título, prioridade, data de criação, prazo ou status. Os filtros podem ser usados individualmente ou em conjunto. A API continua separada do frontend.
