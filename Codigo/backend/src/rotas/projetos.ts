/*
    Rotas de projetos

    Autor: Pedro Tafner
*/

/*
    As duas rotas exigem login. O usuário considerado é sempre o da sessão:
    o Administrador vê todos os projetos ativos (item 2.1.1); Líder de Projeto
    e Membro da Equipe veem só os projetos aos quais estão vinculados (itens 2.1.2 e 2.1.3).
*/

import { Router, Request, Response } from "express";
import { getConn } from "../db";
import { exigirLogin, UsuarioSessao } from "../autenticacao";

const rotasProjetos = Router();

const PERFIL_ADMINISTRADOR = "Administrador";

// GET /projetos - lista os projetos ativos que o usuário logado pode ver
// Obs: versões antigas do frontend mandavam ?idUsuario=; esse parâmetro agora é ignorado,
// porque confiar nele permitiria ver os projetos de outra pessoa.
rotasProjetos.get("/", exigirLogin, async (req: Request, res: Response) => {
    const usuario: UsuarioSessao = res.locals.usuario;
    let conexao;

    try {
        // Pega uma conexão emprestada do pool
        conexao = await getConn();

        // Os apelidos entre aspas ("id", "nome") fazem o JSON sair com esses nomes
        const resultado = usuario.perfil === PERFIL_ADMINISTRADOR
            ? await conexao.execute(
                `SELECT ID_PROJETO AS "id", NOME AS "nome", DESCRICAO AS "descricao"
                   FROM PROJETOS
                  WHERE ATIVO = 'S'
                  ORDER BY NOME`
            )
            : await conexao.execute(
                `SELECT P.ID_PROJETO AS "id", P.NOME AS "nome", P.DESCRICAO AS "descricao"
                   FROM PROJETOS P
                   JOIN PROJETO_USUARIO PU ON PU.ID_PROJETO = P.ID_PROJETO
                  WHERE P.ATIVO = 'S'
                    AND PU.ID_USUARIO = :idUsuario
                  ORDER BY P.NOME`,
                { idUsuario: usuario.id }
            );

        res.status(200).json(resultado.rows || []);
    } catch (erro) {
        console.error("Erro ao listar projetos:", erro);
        res.status(500).json({ erro: "Erro ao consultar os projetos no banco de dados." });
    } finally {
        // Devolve a conexão para o pool (mesmo se der erro)
        if (conexao) {
            await conexao.close();
        }
    }
});

// GET /projetos/:id/usuarios - lista os usuários que participam do projeto
// (usado no cadastro e na edição para escolher o responsável da demanda)
// Só quem pode ver o projeto pode ver os participantes dele.
rotasProjetos.get("/:id/usuarios", exigirLogin, async (req: Request, res: Response) => {
    const usuario: UsuarioSessao = res.locals.usuario;
    const idProjeto = Number(req.params.id);

    //Validar id do projeto
    if (!Number.isInteger(idProjeto) || idProjeto <= 0) {
        res.status(400).json({ erro: "O id do projeto deve ser um número inteiro." });
        return;
    }

    let conexao;

    try {
        conexao = await getConn();

        // Quem não é Administrador precisa estar vinculado ao projeto
        if (usuario.perfil !== PERFIL_ADMINISTRADOR) {
            const vinculado = await conexao.execute(
                `SELECT ID_USUARIO FROM PROJETO_USUARIO WHERE ID_PROJETO = :idProjeto AND ID_USUARIO = :idUsuario`,
                { idProjeto: idProjeto, idUsuario: usuario.id }
            );

            // 404 em vez de 403 para não confirmar que o projeto existe
            if (!vinculado.rows || vinculado.rows.length === 0) {
                res.status(404).json({ erro: "Projeto não encontrado." });
                return;
            }
        }

        // O :idProjeto é preenchido pelo valor do segundo parâmetro (evita SQL Injection)
        const resultado = await conexao.execute(
            `SELECT U.ID_USUARIO AS "id", U.NOME AS "nome", U.PERFIL AS "perfil"
               FROM USUARIOS U
               JOIN PROJETO_USUARIO PU ON PU.ID_USUARIO = U.ID_USUARIO
               JOIN PROJETOS P ON P.ID_PROJETO = PU.ID_PROJETO
              WHERE PU.ID_PROJETO = :idProjeto
                AND P.ATIVO = 'S'
                AND U.ATIVO = 'S'
              ORDER BY U.NOME`,
            { idProjeto: idProjeto }
        );

        res.status(200).json(resultado.rows || []);
    } catch (erro) {
        console.error("Erro ao listar usuários do projeto:", erro);
        res.status(500).json({ erro: "Erro ao consultar os usuários do projeto no banco de dados." });
    } finally {
        if (conexao) {
            await conexao.close();
        }
    }
});

export default rotasProjetos;
