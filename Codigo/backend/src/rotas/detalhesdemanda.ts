/*
    Rotas de detalhes, edição, histórico e comentários das demandas

    Autor: Arthur Cavallaro Paioli
*/

/*
    A persistência destas funcionalidades é feita diretamente no Oracle.

    Regras aplicadas (Documento de Visão, itens 2.1, 2.2.4, 2.2.5, 2.2.6 e 2.2.7):
    - Todas as rotas exigem login. O autor de comentários e alterações é sempre o
      usuário da sessão, nunca o idUsuario enviado no corpo da requisição.
    - Administrador vê todas as demandas; os demais perfis só veem demandas de projetos
      aos quais estão vinculados.
    - Cada perfil altera apenas o que o escopo permite (ver regras no PUT).
    - Transições de status seguem o ciclo de vida da demanda.
    - Prazo em feriado nacional é recusado (API externa).
*/
import { Router, Request, Response } from "express";
import oracledb from "oracledb";
import { getConn } from "../db";
import { exigirLogin, UsuarioSessao } from "../autenticacao";
import { buscarFeriado, ErroApiFeriados } from "../feriados";

const rotasDetalhesDemanda = Router();

type Conexao = Awaited<ReturnType<typeof getConn>>;

const ADMINISTRADOR = "Administrador";
const LIDER = "Lider de Projeto";
const MEMBRO = "Membro da Equipe";

// Ciclo de vida da demanda (item 2.2.4): transições permitidas a partir de cada status.
// "Qualquer status -> Cancelada" vale enquanto a demanda não estiver concluída.
const TRANSICOES: { [statusAtual: string]: string[] } = {
    "Aberta": ["Em andamento", "Cancelada"],
    "Em andamento": ["Em revisao", "Cancelada"],
    "Em revisao": ["Em andamento", "Concluida", "Cancelada"],
};

// Membro da Equipe (item 2.1.3) só pode avançar a demanda até "Em revisao".
const TRANSICOES_MEMBRO: { [statusAtual: string]: string[] } = {
    "Aberta": ["Em andamento"],
    "Em andamento": ["Em revisao"],
};

function converterId(valor: any): number | null {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function textoValido(valor: any, maximo: number): boolean {
    return typeof valor === "string" && valor.trim().length > 0 && valor.trim().length <= maximo;
}

function statusValido(status: any): boolean {
    return ["Aberta", "Em andamento", "Em revisao", "Concluida", "Cancelada"].includes(status);
}

function prazoValido(prazo: any): boolean {
    if (typeof prazo !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) return false;
    const [ano, mes, dia] = prazo.split("-").map(Number);
    const data = new Date(ano, mes - 1, dia);
    return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
}

function usuarioDaSessao(res: Response): UsuarioSessao {
    return res.locals.usuario as UsuarioSessao;
}

// Confere se a demanda existe e se o usuário pode vê-la.
// Administrador vê tudo; os demais precisam estar vinculados ao projeto da demanda.
// O Membro da Equipe também vê as demandas atribuídas a ele (item 2.1.3), a mesma regra
// usada na listagem e no dashboard.
async function verificarAcesso(
    conexao: Conexao, usuario: UsuarioSessao, idDemanda: number
): Promise<"ok" | "nao-encontrada" | "sem-acesso"> {
    const resultado = await conexao.execute(
        `SELECT CASE WHEN EXISTS (
                    SELECT 1 FROM PROJETO_USUARIO PU
                     WHERE PU.ID_PROJETO = D.ID_PROJETO AND PU.ID_USUARIO = :idUsuario
                ) THEN 1 ELSE 0 END AS "vinculado",
                D.ID_RESPONSAVEL AS "idResponsavel"
           FROM DEMANDAS D
          WHERE D.ID_DEMANDA = :idDemanda`,
        { idUsuario: usuario.id, idDemanda }
    );
    const linha = resultado.rows?.[0] as any;
    if (!linha) return "nao-encontrada";
    if (usuario.perfil === ADMINISTRADOR) return "ok";
    if (Number(linha.vinculado) === 1) return "ok";
    if (usuario.perfil === MEMBRO && Number(linha.idResponsavel) === usuario.id) return "ok";
    return "sem-acesso";
}

async function recusar(conexao: Conexao, res: Response, codigo: number, erro: string) {
    try { await conexao.rollback(); } catch {}
    return res.status(codigo).json({ erro });
}

// GET /demandas/:id - detalhes consultados no Oracle
rotasDetalhesDemanda.get("/:id", exigirLogin, async (req: Request<{ id: string }>, res: Response) => {
    const id = converterId(req.params.id);
    if (!id) return res.status(400).json({ erro: "ID da demanda inválido." });

    let conexao;
    try {
        conexao = await getConn();
        const acesso = await verificarAcesso(conexao, usuarioDaSessao(res), id);
        if (acesso === "nao-encontrada") return res.status(404).json({ erro: "Demanda não encontrada." });
        if (acesso === "sem-acesso") return res.status(403).json({ erro: "Você não participa do projeto desta demanda." });

        const resultado = await conexao.execute(
            `SELECT D.ID_DEMANDA AS "id",
                    D.TITULO AS "titulo",
                    D.DESCRICAO AS "descricao",
                    D.TIPO AS "tipo",
                    D.PRIORIDADE AS "prioridade",
                    D.STATUS AS "status",
                    D.ID_PROJETO AS "idProjeto",
                    P.NOME AS "projeto",
                    D.ID_RESPONSAVEL AS "idResponsavel",
                    U.NOME AS "responsavel",
                    S.NOME AS "solicitante",
                    TO_CHAR(D.PRAZO_FINALIZACAO, 'YYYY-MM-DD') AS "prazo",
                    TO_CHAR(D.DATA_CRIACAO, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataCriacao",
                    TO_CHAR(D.DATA_ATUALIZACAO, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataAtualizacao"
               FROM DEMANDAS D
               JOIN PROJETOS P ON P.ID_PROJETO = D.ID_PROJETO
               JOIN USUARIOS S ON S.ID_USUARIO = D.ID_SOLICITANTE
          LEFT JOIN USUARIOS U ON U.ID_USUARIO = D.ID_RESPONSAVEL
              WHERE D.ID_DEMANDA = :id`,
            { id }
        );
        const detalhe = resultado.rows?.[0];
        if (!detalhe) return res.status(404).json({ erro: "Demanda não encontrada." });
        return res.status(200).json(detalhe);
    } catch (erro) {
        console.error("Erro ao consultar detalhes da demanda:", erro);
        return res.status(500).json({ erro: "Erro ao consultar a demanda no banco de dados." });
    } finally {
        if (conexao) await conexao.close();
    }
});

// GET /demandas/:id/historico - histórico persistido no Oracle
rotasDetalhesDemanda.get("/:id/historico", exigirLogin, async (req: Request<{ id: string }>, res: Response) => {
    const id = converterId(req.params.id);
    if (!id) return res.status(400).json({ erro: "ID da demanda inválido." });
    let conexao;
    try {
        conexao = await getConn();
        const acesso = await verificarAcesso(conexao, usuarioDaSessao(res), id);
        if (acesso === "nao-encontrada") return res.status(404).json({ erro: "Demanda não encontrada." });
        if (acesso === "sem-acesso") return res.status(403).json({ erro: "Você não participa do projeto desta demanda." });

        const resultado = await conexao.execute(
            `SELECT H.CAMPO_ALTERADO AS "campo",
                    H.VALOR_ANTERIOR AS "valorAnterior",
                    H.VALOR_NOVO AS "valorNovo",
                    TO_CHAR(H.DATA_ALTERACAO, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataHora",
                    U.NOME AS "nomeUsuario"
               FROM HISTORICOS H
               JOIN USUARIOS U ON U.ID_USUARIO = H.ID_USUARIO
              WHERE H.ID_DEMANDA = :id
              ORDER BY H.DATA_ALTERACAO DESC, H.ID_HISTORICO DESC`,
            { id }
        );
        return res.status(200).json(resultado.rows || []);
    } catch (erro) {
        console.error("Erro ao consultar histórico:", erro);
        return res.status(500).json({ erro: "Erro ao consultar o histórico no banco de dados." });
    } finally {
        if (conexao) await conexao.close();
    }
});

// GET /demandas/:id/comentarios - comentários persistidos no Oracle
rotasDetalhesDemanda.get("/:id/comentarios", exigirLogin, async (req: Request<{ id: string }>, res: Response) => {
    const id = converterId(req.params.id);
    if (!id) return res.status(400).json({ erro: "ID da demanda inválido." });
    let conexao;
    try {
        conexao = await getConn();
        const acesso = await verificarAcesso(conexao, usuarioDaSessao(res), id);
        if (acesso === "nao-encontrada") return res.status(404).json({ erro: "Demanda não encontrada." });
        if (acesso === "sem-acesso") return res.status(403).json({ erro: "Você não participa do projeto desta demanda." });

        const resultado = await conexao.execute(
            `SELECT C.ID_COMENTARIO AS "id",
                    C.ID_DEMANDA AS "idDemanda",
                    C.ID_USUARIO AS "idUsuario",
                    C.TEXTO AS "texto",
                    TO_CHAR(C.DATA_HORA, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataHora",
                    U.NOME AS "nomeUsuario"
               FROM COMENTARIOS C
               JOIN USUARIOS U ON U.ID_USUARIO = C.ID_USUARIO
              WHERE C.ID_DEMANDA = :id
              ORDER BY C.DATA_HORA ASC, C.ID_COMENTARIO ASC`,
            { id }
        );
        return res.status(200).json(resultado.rows || []);
    } catch (erro) {
        console.error("Erro ao consultar comentários:", erro);
        return res.status(500).json({ erro: "Erro ao consultar os comentários no banco de dados." });
    } finally {
        if (conexao) await conexao.close();
    }
});

// POST /demandas/:id/comentarios - o autor é o usuário logado (sessão), não o corpo da requisição
rotasDetalhesDemanda.post("/:id/comentarios", exigirLogin, async (
    req: Request<{ id: string }, {}, { texto: string }>, res: Response
) => {
    const idDemanda = converterId(req.params.id);
    if (!idDemanda) return res.status(400).json({ erro: "ID da demanda inválido." });
    const usuario = usuarioDaSessao(res);
    const corpo = req.body || {};
    if (!textoValido(corpo.texto, 2000)) {
        return res.status(400).json({ erro: "O comentário é obrigatório e deve ter até 2000 caracteres." });
    }

    let conexao;
    try {
        conexao = await getConn();
        const acesso = await verificarAcesso(conexao, usuario, idDemanda);
        if (acesso === "nao-encontrada") return res.status(404).json({ erro: "Demanda não encontrada." });
        if (acesso === "sem-acesso") return res.status(403).json({ erro: "Você não participa do projeto desta demanda." });

        const insercao = await conexao.execute(
            `INSERT INTO COMENTARIOS (ID_DEMANDA, ID_USUARIO, TEXTO, DATA_HORA)
             VALUES (:idDemanda, :idUsuario, :texto, SYSDATE)
             RETURNING ID_COMENTARIO INTO :idComentario`,
            {
                idDemanda, idUsuario: usuario.id, texto: corpo.texto.trim(),
                idComentario: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            }
        );
        await conexao.commit();

        const idComentario = (insercao.outBinds as any).idComentario[0];
        const salvo = await conexao.execute(
            `SELECT C.ID_COMENTARIO AS "id", C.ID_DEMANDA AS "idDemanda",
                    C.ID_USUARIO AS "idUsuario", C.TEXTO AS "texto",
                    TO_CHAR(C.DATA_HORA, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataHora",
                    U.NOME AS "nomeUsuario"
               FROM COMENTARIOS C JOIN USUARIOS U ON U.ID_USUARIO = C.ID_USUARIO
              WHERE C.ID_COMENTARIO = :id`,
            { id: idComentario }
        );
        return res.status(201).json(salvo.rows?.[0]);
    } catch (erro) {
        if (conexao) { try { await conexao.rollback(); } catch {} }
        console.error("Erro ao cadastrar comentário:", erro);
        return res.status(500).json({ erro: "Erro ao gravar o comentário no banco de dados." });
    } finally {
        if (conexao) await conexao.close();
    }
});

// PUT /demandas/:id - edição dos campos e/ou alteração de status, com histórico
//
// Permissões por perfil (item 2.1):
// - Administrador: qualquer campo e qualquer transição de status válida.
// - Líder de Projeto: qualquer campo, em demandas de projetos aos quais está vinculado;
//   só move a demanda para projetos aos quais também está vinculado. Qualquer transição válida.
// - Membro da Equipe: somente o status, somente em demandas atribuídas a ele, e somente
//   Aberta -> Em andamento e Em andamento -> Em revisao.
rotasDetalhesDemanda.put("/:id", exigirLogin, async (req: Request<{ id: string }>, res: Response) => {
    const idDemanda = converterId(req.params.id);
    if (!idDemanda) return res.status(400).json({ erro: "ID da demanda inválido." });
    const usuario = usuarioDaSessao(res);

    const corpo = req.body || {};

    const camposPermitidos: { [chave: string]: string } = {};
    const valores: { [chave: string]: any } = {};
    if (corpo.titulo !== undefined) {
        if (!textoValido(corpo.titulo, 150)) return res.status(400).json({ erro: "O título é obrigatório e deve ter até 150 caracteres." });
        camposPermitidos.TITULO = "Titulo"; valores.TITULO = corpo.titulo.trim();
    }
    if (corpo.descricao !== undefined) {
        if (typeof corpo.descricao !== "string" || corpo.descricao.length > 2000) return res.status(400).json({ erro: "A descrição deve ter até 2000 caracteres." });
        camposPermitidos.DESCRICAO = "Descricao"; valores.DESCRICAO = corpo.descricao.trim();
    }
    if (corpo.tipo !== undefined) {
        if (!["Tarefa", "Defeito", "Melhoria", "Documentacao"].includes(corpo.tipo)) return res.status(400).json({ erro: "Tipo de demanda inválido." });
        camposPermitidos.TIPO = "Tipo"; valores.TIPO = corpo.tipo;
    }
    if (corpo.prioridade !== undefined) {
        if (!["Critica", "Alta", "Media", "Baixa"].includes(corpo.prioridade)) return res.status(400).json({ erro: "Prioridade inválida." });
        camposPermitidos.PRIORIDADE = "Prioridade"; valores.PRIORIDADE = corpo.prioridade;
    }
    if (corpo.status !== undefined) {
        if (!statusValido(corpo.status)) return res.status(400).json({ erro: "Status inválido." });
        camposPermitidos.STATUS = "Status"; valores.STATUS = corpo.status;
    }
    if (corpo.idProjeto !== undefined) {
        const idProjeto = converterId(corpo.idProjeto);
        if (!idProjeto) return res.status(400).json({ erro: "Projeto inválido." });
        camposPermitidos.ID_PROJETO = "Projeto"; valores.ID_PROJETO = idProjeto;
    }
    if (corpo.idResponsavel !== undefined) {
        if (corpo.idResponsavel === null || corpo.idResponsavel === "") {
            camposPermitidos.ID_RESPONSAVEL = "Responsavel"; valores.ID_RESPONSAVEL = null;
        } else {
            const idResponsavel = converterId(corpo.idResponsavel);
            if (!idResponsavel) return res.status(400).json({ erro: "Responsável inválido." });
            camposPermitidos.ID_RESPONSAVEL = "Responsavel"; valores.ID_RESPONSAVEL = idResponsavel;
        }
    }
    if (corpo.prazo !== undefined) {
        if (corpo.prazo !== null && corpo.prazo !== "" && !prazoValido(corpo.prazo)) {
            return res.status(400).json({ erro: "Prazo inválido. Use o formato AAAA-MM-DD." });
        }
        camposPermitidos.PRAZO_FINALIZACAO = "Prazo";
        valores.PRAZO_FINALIZACAO = corpo.prazo ? corpo.prazo : null;
    }

    if (Object.keys(camposPermitidos).length === 0) {
        return res.status(400).json({ erro: "Nenhum campo foi enviado para alteração." });
    }

    // Membro da Equipe altera apenas o status
    if (usuario.perfil === MEMBRO && Object.keys(camposPermitidos).some((campo) => campo !== "STATUS")) {
        return res.status(403).json({ erro: "O Membro da Equipe só pode alterar o status das demandas atribuídas a ele." });
    }

    let conexao;
    try {
        conexao = await getConn();

        const acesso = await verificarAcesso(conexao, usuario, idDemanda);
        if (acesso === "nao-encontrada") return res.status(404).json({ erro: "Demanda não encontrada." });
        if (acesso === "sem-acesso") return res.status(403).json({ erro: "Você não participa do projeto desta demanda." });

        const atualResult = await conexao.execute(
            `SELECT ID_DEMANDA AS "id", TITULO AS "titulo", DESCRICAO AS "descricao",
                    TIPO AS "tipo", PRIORIDADE AS "prioridade", STATUS AS "status",
                    ID_PROJETO AS "idProjeto", ID_RESPONSAVEL AS "idResponsavel",
                    TO_CHAR(PRAZO_FINALIZACAO, 'YYYY-MM-DD') AS "prazo"
               FROM DEMANDAS WHERE ID_DEMANDA = :id FOR UPDATE`,
            { id: idDemanda }
        );
        const atual = atualResult.rows?.[0] as any;
        if (!atual) return recusar(conexao, res, 404, "Demanda não encontrada.");

        if (["Concluida", "Cancelada"].includes(atual.status)) {
            return recusar(conexao, res, 409, "Demandas concluídas ou canceladas não podem mais ser alteradas.");
        }

        // Membro só mexe em demandas atribuídas a ele
        if (usuario.perfil === MEMBRO && Number(atual.idResponsavel) !== usuario.id) {
            return recusar(conexao, res, 403, "Você só pode alterar o status das demandas atribuídas a você.");
        }

        // Transições de status conforme o ciclo de vida e o perfil
        if (valores.STATUS !== undefined && valores.STATUS !== atual.status) {
            const tabela = usuario.perfil === MEMBRO ? TRANSICOES_MEMBRO : TRANSICOES;
            const permitidos = tabela[atual.status] || [];
            if (!permitidos.includes(valores.STATUS)) {
                return recusar(conexao, res, 409, `Não é permitido alterar o status de "${atual.status}" para "${valores.STATUS}".`);
            }
        }

        if (valores.ID_PROJETO !== undefined) {
            const projeto = await conexao.execute(
                "SELECT ID_PROJETO FROM PROJETOS WHERE ID_PROJETO = :id AND ATIVO = 'S'",
                { id: valores.ID_PROJETO }
            );
            if (!projeto.rows || projeto.rows.length === 0) return recusar(conexao, res, 400, "O projeto informado não existe ou está inativo.");

            // Líder só move a demanda para projetos aos quais está vinculado
            if (usuario.perfil === LIDER) {
                const vinculo = await conexao.execute(
                    "SELECT ID_PROJETO FROM PROJETO_USUARIO WHERE ID_PROJETO = :idProjeto AND ID_USUARIO = :idUsuario",
                    { idProjeto: valores.ID_PROJETO, idUsuario: usuario.id }
                );
                if (!vinculo.rows || vinculo.rows.length === 0) {
                    return recusar(conexao, res, 403, "Você não participa do projeto informado.");
                }
            }
        }
        const idProjetoFinal = valores.ID_PROJETO ?? atual.idProjeto;
        if (valores.ID_RESPONSAVEL !== undefined && valores.ID_RESPONSAVEL !== null) {
            const responsavel = await conexao.execute(
                `SELECT ID_USUARIO FROM PROJETO_USUARIO
                  WHERE ID_PROJETO = :idProjeto AND ID_USUARIO = :idUsuario`,
                { idProjeto: idProjetoFinal, idUsuario: valores.ID_RESPONSAVEL }
            );
            if (!responsavel.rows || responsavel.rows.length === 0) return recusar(conexao, res, 400, "O responsável informado não participa desse projeto.");
        }

        const mudancas: { campo: string; anterior: string | null; novo: string | null }[] = [];
        for (const coluna of Object.keys(camposPermitidos)) {
            let anterior: any = (atual as any)[coluna === "PRAZO_FINALIZACAO" ? "prazo" : coluna === "ID_PROJETO" ? "idProjeto" : coluna === "ID_RESPONSAVEL" ? "idResponsavel" : coluna.toLowerCase()];
            let novo: any = valores[coluna];
            if (coluna === "PRAZO_FINALIZACAO") novo = novo || null;
            if (anterior === null || anterior === undefined) anterior = null;
            if (String(anterior ?? "") !== String(novo ?? "")) {
                mudancas.push({ campo: camposPermitidos[coluna], anterior: anterior === null ? null : String(anterior), novo: novo === null ? null : String(novo) });
            }
        }
        if (mudancas.length === 0) {
            await conexao.rollback();
            return res.status(200).json({ mensagem: "Nenhuma alteração foi necessária." });
        }

        // Prazo novo e diferente do atual não pode cair em feriado nacional (item 2.2.5)
        const prazoAlterado = mudancas.find((mudanca) => mudanca.campo === "Prazo");
        if (prazoAlterado && prazoAlterado.novo !== null) {
            try {
                const feriado = await buscarFeriado(prazoAlterado.novo);
                if (feriado !== null) {
                    return recusar(conexao, res, 400, `O prazo de finalização não pode ser em um feriado nacional (${feriado}). Escolha outra data.`);
                }
            } catch (erro) {
                if (erro instanceof ErroApiFeriados) {
                    console.error("Erro ao consultar feriados:", erro.message);
                    return recusar(conexao, res, 503, "Não foi possível verificar se o prazo é feriado nacional agora. Tente novamente em instantes.");
                }
                throw erro;
            }
        }

        const atribuicoes = Object.keys(camposPermitidos).map((coluna) =>
            `${coluna} = :${coluna}`
        );
        const binds: any = { id: idDemanda, ...valores };
        if (valores.PRAZO_FINALIZACAO !== undefined) {
            binds.PRAZO_FINALIZACAO = valores.PRAZO_FINALIZACAO;
            atribuicoes[Object.keys(camposPermitidos).indexOf("PRAZO_FINALIZACAO")] = "PRAZO_FINALIZACAO = TO_DATE(:PRAZO_FINALIZACAO, 'YYYY-MM-DD')";
        }
        atribuicoes.push("DATA_ATUALIZACAO = SYSDATE");

        await conexao.execute(
            `UPDATE DEMANDAS SET ${atribuicoes.join(", ")} WHERE ID_DEMANDA = :id`,
            binds
        );

        // Cada alteração relevante fica no histórico, com o usuário da sessão como autor
        for (const mudanca of mudancas) {
            await conexao.execute(
                `INSERT INTO HISTORICOS
                    (CAMPO_ALTERADO, VALOR_ANTERIOR, VALOR_NOVO, ID_DEMANDA, ID_USUARIO, DATA_ALTERACAO)
                 VALUES (:campo, :anterior, :novo, :idDemanda, :idUsuario, SYSDATE)`,
                {
                    campo: mudanca.campo, anterior: mudanca.anterior, novo: mudanca.novo,
                    idDemanda, idUsuario: usuario.id
                }
            );
        }
        await conexao.commit();
        return res.status(200).json({ mensagem: "Demanda atualizada com sucesso." });
    } catch (erro) {
        if (conexao) { try { await conexao.rollback(); } catch {} }
        console.error("Erro ao atualizar demanda:", erro);
        return res.status(500).json({ erro: "Erro ao atualizar a demanda no banco de dados." });
    } finally {
        if (conexao) await conexao.close();
    }
});

export default rotasDetalhesDemanda;
