/*
    Rotas de login e usuários

    Autor: Sophia de Souza Fabri
*/

/*
    O hash das senhas (bcrypt) fica no arquivo src/senhas.ts. Esta rota só chama
    gerarHash() ao cadastrar e conferirSenha() ao fazer login, então a senha
    nunca é gravada em texto no banco.
*/

import { Router, Request, Response } from "express";
import oracledb from "oracledb";
import { getConn } from "../db";
import { iniciarSessao, encerrarSessao, exigirLogin, UsuarioSessao, perfis } from "../autenticacao";
import { gerarHash, conferirSenha, ehHash, senhaMuitoLonga } from "../senhas";

const rotasLogin = Router();

// Tamanhos máximos das colunas da tabela USUARIOS
const TAMANHO_MAXIMO_NOME = 120;
const TAMANHO_MAXIMO_EMAIL = 150;

// Mesma regra de senha forte da tela de cadastro:
// 8 caracteres ou mais, com maiúscula, minúscula, número e símbolo
const SENHA_FORTE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /login - confere o e-mail e a senha no banco de dados e abre a sessão
rotasLogin.post("/login", async (req: Request, res: Response) => {
    // Se a requisição vier sem corpo, usa um objeto vazio para não dar erro
    const { email, senha } = req.body || {};

    // Validar campos obrigatórios
    if (typeof email !== "string" || typeof senha !== "string" || !email.trim() || !senha || senhaMuitoLonga(senha)) {
        return res.status(400).json({ erro: "E-mail e senha são campos obrigatórios." });
    }

    let conexao;

    try {
        conexao = await getConn();

        // Recupera o usuário ativo (com o hash da senha) para conferir a senha no servidor
        const resultado = await conexao.execute<UsuarioSessao & { senha: string }>(
            `SELECT ID_USUARIO AS "id",
                    NOME AS "nome",
                    EMAIL AS "email",
                    PERFIL AS "perfil",
                    ATIVO AS "ativo", SENHA AS "senha"
               FROM USUARIOS
              WHERE LOWER(EMAIL) = LOWER(:email)
                AND ATIVO = 'S'`,
            { email: email.trim() },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );

        // Se não encontrou usuário ativo com esse e-mail
        if (!resultado.rows || resultado.rows.length === 0) {
            return res.status(401).json({ erro: "Credenciais inválidas." });
        }

        const registro = resultado.rows[0];

        // A senha guardada deve ser um hash do bcrypt. Contas antigas, cadastradas antes
        // do hash, ainda podem ter a senha em texto: nesse caso o login confere o texto
        // uma única vez e já troca a senha gravada pelo hash (veja também npm run hash-senhas).
        const jaTemHash = ehHash(registro.senha);
        const senhaCorreta = jaTemHash ? await conferirSenha(senha, registro.senha) : senha === registro.senha;

        if (!senhaCorreta || !perfis.includes(registro.perfil)) {
            return res.status(401).json({ erro: "Credenciais inválidas." });
        }

        if (!jaTemHash) {
            await conexao.execute(
                "UPDATE USUARIOS SET SENHA = :hash WHERE ID_USUARIO = :id AND SENHA = :anterior",
                { hash: await gerarHash(senha), id: registro.id, anterior: registro.senha },
                { autoCommit: true }
            );
        }

        const usuarioEncontrado: UsuarioSessao = { id: registro.id, nome: registro.nome,
            email: registro.email, perfil: registro.perfil, ativo: registro.ativo };
        await iniciarSessao(req, usuarioEncontrado);

        // Devolve os dados do usuário (sem a senha)
        return res.status(200).json({
            mensagem: "Login efetuado com sucesso!",
            usuario: usuarioEncontrado
        });
    } catch (erro) {
        console.error("Erro ao efetuar login:", erro);
        return res.status(500).json({ erro: "Erro ao realizar autenticação no banco de dados." });
    } finally {
        if (conexao) {
            await conexao.close();
        }
    }
});

// GET /sessao - identifica o usuário autenticado para preencher a barra superior.
rotasLogin.get("/sessao", exigirLogin, (req: Request, res: Response) => {
    res.status(200).json({ usuario: res.locals.usuario });
});

// GET /usuarios - lista os usuários ativos, sem as senhas
// Só o Administrador visualiza todos os usuários (item 2.1.1)
rotasLogin.get("/usuarios", exigirLogin, async (req: Request, res: Response) => {
    if (res.locals.usuario.perfil !== "Administrador") {
        return res.status(403).json({ erro: "Apenas administradores podem visualizar os usuários." });
    }

    let conexao;

    try {
        conexao = await getConn();

        const resultado = await conexao.execute(
            `SELECT ID_USUARIO AS "id",
                    NOME AS "nome",
                    EMAIL AS "email",
                    PERFIL AS "perfil",
                    ATIVO AS "ativo"
               FROM USUARIOS
              WHERE ATIVO = 'S'
              ORDER BY NOME`,
            [],
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );

        return res.status(200).json(resultado.rows || []);
    } catch (erro) {
        console.error("Erro ao listar usuários:", erro);
        return res.status(500).json({ erro: "Erro ao buscar usuários no banco de dados." });
    } finally {
        if (conexao) {
            await conexao.close();
        }
    }
});

// POST /usuarios - cadastra um novo usuário (somente Administrador)
// A senha recebida vira hash antes de ir para o banco.
rotasLogin.post("/usuarios", exigirLogin, async (req: Request, res: Response) => {
    if (res.locals.usuario.perfil !== "Administrador") {
        return res.status(403).json({ erro: "Apenas administradores podem cadastrar usuários." });
    }

    const { nome, email, senha } = req.body || {};
    // Se o perfil não for enviado, o usuário entra como Membro da Equipe (o perfil com menos permissões)
    const perfil = req.body?.perfil || "Membro da Equipe";

    if (typeof nome !== "string" || typeof email !== "string" || typeof senha !== "string" || !nome.trim() || !email.trim() || !senha) {
        return res.status(400).json({ erro: "Nome, e-mail e senha são obrigatórios." });
    }
    if (nome.trim().length > TAMANHO_MAXIMO_NOME) {
        return res.status(400).json({ erro: `O nome pode ter no máximo ${TAMANHO_MAXIMO_NOME} caracteres.` });
    }
    if (email.trim().length > TAMANHO_MAXIMO_EMAIL || !EMAIL_VALIDO.test(email.trim())) {
        return res.status(400).json({ erro: "Informe um e-mail válido." });
    }
    if (!SENHA_FORTE.test(senha) || senhaMuitoLonga(senha)) {
        return res.status(400).json({ erro: "A senha deve ter pelo menos 8 caracteres, com letras maiúsculas, minúsculas, números e símbolos." });
    }
    if (typeof perfil !== "string" || !perfis.includes(perfil)) {
        return res.status(400).json({ erro: "Perfil inválido. Use: Administrador, Lider de Projeto ou Membro da Equipe." });
    }

    let conexao;
    try {
        conexao = await getConn();

        // E-mail é único na tabela USUARIOS (sem diferenciar maiúsculas e minúsculas)
        const existente = await conexao.execute(
            "SELECT ID_USUARIO FROM USUARIOS WHERE LOWER(EMAIL) = LOWER(:email)",
            { email: email.trim() }
        );
        if (existente.rows && existente.rows.length > 0) {
            return res.status(409).json({ erro: "Já existe um usuário com esse e-mail." });
        }

        // Grava o hash da senha, nunca a senha digitada
        await conexao.execute(
            `INSERT INTO USUARIOS (NOME, EMAIL, SENHA, PERFIL, ATIVO)
             VALUES (:nome, :email, :senha, :perfil, 'S')`,
            {
                nome: nome.trim(),
                email: email.trim(),
                senha: await gerarHash(senha),
                perfil
            },
            { autoCommit: true }
        );

        return res.status(201).json({ mensagem: "Usuário cadastrado com sucesso!" });
    } catch (erro: any) {
        // ORA-00001: outro cadastro com o mesmo e-mail entrou ao mesmo tempo (regra UNIQUE)
        if (erro?.errorNum === 1) {
            return res.status(409).json({ erro: "Já existe um usuário com esse e-mail." });
        }
        console.error("Erro ao cadastrar usuário:", erro);
        return res.status(500).json({ erro: "Erro ao cadastrar usuário no banco de dados." });
    } finally {
        if (conexao) {
            await conexao.close();
        }
    }
});

// POST /logout - encerra a sessão no servidor e apaga o cookie
rotasLogin.post("/logout", async (req: Request, res: Response) => {
    try {
        await encerrarSessao(req, res);
        res.status(200).json({ mensagem: "Sessão encerrada." });
    } catch (erro) {
        console.error("Erro ao encerrar sessão:", erro);
        res.status(500).json({ erro: "Não foi possível encerrar a sessão." });
    }
});

export default rotasLogin;
