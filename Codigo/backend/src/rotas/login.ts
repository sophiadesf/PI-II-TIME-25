/*
    Rotas de login e usuários

    Autor: Sophia de Souza Fabri
*/

import { Router, Request, Response } from "express";
import oracledb from "oracledb";
import { getConn } from "../db";
import bcrypt from "bcryptjs";
import { iniciarSessao, encerrarSessao, exigirLogin, UsuarioSessao, perfis } from "../autenticacao";

const rotasLogin = Router();

// POST /login - confere o e-mail e a senha no banco de dados e devolve o usuário
rotasLogin.post("/login", async (req: Request, res: Response) => {
    // Se a requisição vier sem corpo, usa um objeto vazio para não dar erro
    const { email, senha } = req.body || {};

    // Validar campos obrigatórios
    if (typeof email !== "string" || typeof senha !== "string" || !email.trim() || !senha || bcrypt.truncates(senha)) {
        return res.status(400).json({ erro: "E-mail e senha são campos obrigatórios." });
    }

    let conexao;

    try {
        conexao = await getConn();

        // Recupera o usuário ativo para verificar a senha no servidor, como na Aula 11.
        const resultado = await conexao.execute<UsuarioSessao & { senha: string }>(
            `SELECT ID_USUARIO AS "id", 
                    NOME AS "nome", 
                    EMAIL AS "email", 
                    PERFIL AS "perfil", 
                    ATIVO AS "ativo", SENHA AS "senha"
               FROM USUARIOS 
              WHERE EMAIL = :email 
                AND ATIVO = 'S'`,
            { email: email.trim() },
            { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );

        // Se não encontrou usuário ativo com essas credenciais
        if (!resultado.rows || resultado.rows.length === 0) {
            return res.status(401).json({ erro: "Credenciais inválidas." });
        }

        const registro = resultado.rows[0];
        // Compatibilidade com as contas antigas: após login válido, substitui a senha em texto pelo hash.
        const jaTemHash = /^\$2[aby]\$/.test(registro.senha);
        const senhaCorreta = jaTemHash ? await bcrypt.compare(senha, registro.senha) : senha === registro.senha;
        if (!senhaCorreta || !perfis.includes(registro.perfil)) {
            return res.status(401).json({ erro: "Credenciais inválidas." });
        }
        if (!jaTemHash) {
            const hash = await bcrypt.hash(senha, 10);
            await conexao.execute("UPDATE USUARIOS SET SENHA = :hash WHERE ID_USUARIO = :id AND SENHA = :anterior",
                { hash, id: registro.id, anterior: registro.senha }, { autoCommit: true });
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

// GET /usuarios - lista os usuários ativos pré-cadastrados, sem as senhas
rotasLogin.get("/usuarios", exigirLogin, async (req: Request, res: Response) => {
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
              WHERE ATIVO = 'S'`,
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

// POST /usuarios - Cadastra um novo usuário no banco de dados
rotasLogin.post("/usuarios", exigirLogin, async (req: Request, res: Response) => {
    // Apenas o administrador pode criar contas; o perfil inicial não concede privilégios de gestão.
    if (res.locals.usuario.perfil !== "Administrador") {
        return res.status(403).json({ erro: "Apenas administradores podem cadastrar usuários." });
    }
    const { nome, email, senha } = req.body || {};

    if (typeof nome !== "string" || typeof email !== "string" || typeof senha !== "string" || !nome.trim() || !email.trim() || !senha || bcrypt.truncates(senha)) {
        return res.status(400).json({ erro: "Nome, e-mail e senha são obrigatórios." });
    }

    let conexao;
    try {
        conexao = await getConn();

        // Insere o novo usuário com hash de senha e perfil válido do banco.
        await conexao.execute(
            `INSERT INTO USUARIOS (NOME, EMAIL, SENHA, PERFIL, ATIVO) 
             VALUES (:nome, :email, :senha, 'Membro da Equipe', 'S')`,
            { 
                nome: String(nome).trim(), 
                email: String(email).trim(), 
                senha: await bcrypt.hash(senha, 10) 
            },
            { autoCommit: true }
        );

        return res.status(201).json({ mensagem: "Usuário cadastrado com sucesso!" });
    } catch (erro) {
        console.error("Erro ao cadastrar usuário:", erro);
        return res.status(500).json({ erro: "Erro ao cadastrar usuário no banco de dados." });
    } finally {
        if (conexao) {
            await conexao.close();
        }
    }
});

rotasLogin.post("/logout", async (req: Request, res: Response) => {
    await encerrarSessao(req, res);
    res.status(200).json({ mensagem: "Sessão encerrada." });
});

export default rotasLogin;
