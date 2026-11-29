/*
    Rotas de consulta da Listagem de Demandas
    Autor: João Felipe Bodo Pinheiro
*/

// Importa o Express e os tipos utilizados nas requisições e respostas da API.
import express, { Request, Response } from "express";
import { getConn } from "../db"; // Importa a função que pega a conexão do pool

// Utiliza o middleware de autenticação para proteger as consultas.
import { exigirLogin } from "../autenticacao";

// Cria o roteador responsável pelas consultas de demandas.
const router = express.Router();

// Mesma regra da rota de projetos: administrador vê tudo; demais, seus vínculos.
function condicaoAcesso(indice: number) {
    return `EXISTS (SELECT 1 FROM PROJETO_USUARIO PU WHERE PU.ID_PROJETO = D.ID_PROJETO AND PU.ID_USUARIO = :${indice})`;
}

// Aceita os valores do banco e suas formas acentuadas usadas na interface.
function normalizarFiltro(valor: string) {
    const equivalencias: Record<string, string> = {
        "em revisão": "em revisao", "concluída": "concluida",
        "crítica": "critica", "média": "media", "documentação": "documentacao"
    };
    const texto = valor.trim().toLowerCase();
    return equivalencias[texto] || texto;
}

// Parâmetros repetidos ou separados por vírgula são aceitos; outros formatos são inválidos.
function lerFiltro(param: unknown, permitidos: string[]): string[] | null {
    if (param === undefined) return [];
    const valores = Array.isArray(param) ? param : [param];
    const resultado: string[] = [];
    for (const valor of valores) {
        if (typeof valor !== "string") return null;
        for (const parte of valor.split(",")) {
            const item = normalizarFiltro(parte);
            if (!permitidos.includes(item)) return null;
            if (!resultado.includes(item)) resultado.push(item);
        }
    }
    return resultado;
}

// Apenas estas opções podem compor o ORDER BY; nunca inserir texto da URL no SQL.
const ordenacoes: Record<string, string> = {
    titulo: "LOWER(D.TITULO) ASC",
    prioridade: "CASE D.PRIORIDADE WHEN 'Critica' THEN 1 WHEN 'Alta' THEN 2 WHEN 'Media' THEN 3 WHEN 'Baixa' THEN 4 ELSE 5 END",
    dataCriacao: "D.DATA_CRIACAO DESC",
    prazo: "D.PRAZO_FINALIZACAO ASC NULLS LAST",
    status: "CASE D.STATUS WHEN 'Aberta' THEN 1 WHEN 'Em andamento' THEN 2 WHEN 'Em revisao' THEN 3 WHEN 'Concluida' THEN 4 WHEN 'Cancelada' THEN 5 ELSE 6 END"
};

// GET /demandas — lista apenas demandas autorizadas, com filtros opcionais.
router.get("/", exigirLogin, async (req: Request, res: Response) => {
    const status = lerFiltro(req.query.status, ["aberta", "em andamento", "em revisao", "concluida", "cancelada"]);
    const prioridade = lerFiltro(req.query.prioridade, ["critica", "alta", "media", "baixa"]);
    const tipo = lerFiltro(req.query.tipo, ["tarefa", "defeito", "melhoria", "documentacao"]);
    if (status === null || prioridade === null || tipo === null) {
        return res.status(400).json({ error: "Um dos filtros informados é inválido." });
    }
    if (req.query.busca !== undefined && typeof req.query.busca !== "string") {
        return res.status(400).json({ error: "Busca inválida." });
    }
    const busca = (req.query.busca || "").trim();
    if (busca && busca.length < 3) {
        return res.status(400).json({ error: "A busca deve ter no mínimo 3 caracteres." });
    }
    const ordenar = req.query.ordenar === undefined ? "titulo" : req.query.ordenar;
    if (typeof ordenar !== "string" || !["titulo", "prioridade", "dataCriacao", "prazo", "status"].includes(ordenar)) {
        return res.status(400).json({ error: "Ordenação inválida." });
    }

    let conn;
    try {
        conn = await getConn();
        // JOIN recupera o projeto; LEFT JOIN preserva demandas sem responsável.
        let sql = `SELECT D.ID_DEMANDA AS ID, D.TITULO, D.DESCRICAO, D.TIPO,
                   D.PRIORIDADE, D.STATUS, P.NOME AS PROJETO, R.NOME AS RESPONSAVEL,
                   TO_CHAR(D.DATA_CRIACAO, 'YYYY-MM-DD') AS DATACRIACAO,
                   TO_CHAR(D.PRAZO_FINALIZACAO, 'YYYY-MM-DD') AS PRAZO
                   FROM DEMANDAS D
                   JOIN PROJETOS P ON P.ID_PROJETO = D.ID_PROJETO
                   LEFT JOIN USUARIOS R ON R.ID_USUARIO = D.ID_RESPONSAVEL`;
        const condicoes: string[] = [];
        const binds: (string | number)[] = [];
        const usuario = res.locals.usuario;
        // Administrador vê tudo; líder vê seus projetos; membro vê também suas atribuições.
        if (usuario.perfil !== "Administrador") {
            binds.push(usuario.id);
            // A chave primária (projeto, usuário) impede duplicação dos cards neste JOIN.
            sql += ` LEFT JOIN PROJETO_USUARIO PU ON PU.ID_PROJETO = D.ID_PROJETO AND PU.ID_USUARIO = :${binds.length}`;
            let acesso = "PU.ID_USUARIO IS NOT NULL";
            if (usuario.perfil === "Membro da Equipe") {
                binds.push(usuario.id);
                acesso = `(${acesso} OR D.ID_RESPONSAVEL = :${binds.length})`;
            }
            condicoes.push(acesso);
        }
        // Os valores nunca são concatenados no SQL; apenas os marcadores são montados.
        function adicionarFiltro(campo: string, valores: string[]) {
            if (!valores.length) return;
            const marcadores: string[] = [];
            for (const valor of valores) {
                binds.push(valor);
                marcadores.push(`:${binds.length}`);
            }
            condicoes.push(`LOWER(${campo}) IN (${marcadores.join(",")})`);
        }
        adicionarFiltro("D.STATUS", status);
        adicionarFiltro("D.PRIORIDADE", prioridade);
        adicionarFiltro("D.TIPO", tipo);
        if (busca) {
            binds.push("%" + busca.toLowerCase() + "%");
            const titulo = binds.length;
            binds.push("%" + busca.toLowerCase() + "%");
            condicoes.push(`(LOWER(D.TITULO) LIKE :${titulo} OR LOWER(D.DESCRICAO) LIKE :${binds.length})`);
        }
        if (condicoes.length) sql += " WHERE " + condicoes.join(" AND ");
        // Desempata por título e ID para manter a ordem estável após qualquer filtro.
        sql += " ORDER BY " + ordenacoes[ordenar] + ", LOWER(D.TITULO) ASC, D.ID_DEMANDA ASC";
        const resultado = await conn.execute(sql, binds);
        return res.status(200).json(resultado.rows ?? []);
    } catch (erro) {
        console.error("Erro ao buscar demandas:", erro);
        return res.status(500).json({ error: "Erro interno ao consultar o banco de dados." });
    } finally {
        if (conn) {
            try { await conn.close(); }
            catch (erro) { console.error("Erro ao fechar conexão:", erro); }
        }
    }
});

// GET /demandas/:id
// Consulta uma demanda específica, exigindo sessão válida e autorização sobre o projeto.
router.get("/:id", exigirLogin, async (req: Request, res: Response) => {
    // Valida se o identificador recebido pela URL é um inteiro positivo.
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "ID inválido." });
    }

    let conn;
    try {
        conn = await getConn();
        const usuario = res.locals.usuario;
        // Monta a condição de acesso e os binds conforme o perfil autenticado.
        const acesso = usuario.perfil === "Administrador" ? "" : " AND " + condicaoAcesso(2);
        const binds = usuario.perfil === "Administrador" ? [id] : [id, usuario.id];
        // Busca também os nomes do projeto e do responsável e as datas necessárias à tela de detalhes.
        const result = await conn.execute(
            `SELECT D.ID_DEMANDA AS "id",
                    D.TITULO AS "titulo",
                    D.DESCRICAO AS "descricao",
                    D.TIPO AS "tipo",
                    D.PRIORIDADE AS "prioridade",
                    D.STATUS AS "status",
                    P.NOME AS "projeto",
                    R.NOME AS "responsavel",
                    D.PRAZO_FINALIZACAO AS "prazo",
                    D.DATA_CRIACAO AS "dataCriacao",
                    D.DATA_ATUALIZACAO AS "dataAtualizacao"
               FROM DEMANDAS D
               JOIN PROJETOS P ON P.ID_PROJETO = D.ID_PROJETO
               LEFT JOIN USUARIOS R ON R.ID_USUARIO = D.ID_RESPONSAVEL
              WHERE D.ID_DEMANDA = :1${acesso}`,
            binds
        );

        // Retorna o registro autorizado ou informa que a demanda não foi encontrada.
        if (result.rows && result.rows.length > 0) {
            return res.status(200).json(result.rows[0]);
        } else {
            return res.status(404).json({ error: "Demanda não encontrada" });
        }
    } catch (error) {
        console.error("Erro ao consultar demanda:", error);
        return res.status(500).json({ error: "Erro ao consultar banco de dados." });
    } finally {
        if (conn) {
            try {
                await conn.close();
            } catch (error) {
                console.error("Erro ao fechar conexão:", error);
            }
        }
    }
});

// Protege também as leituras auxiliares da tela de detalhes, antes das outras rotas.
router.get(["/:id/comentarios", "/:id/historico"], exigirLogin, async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "ID inválido." });
        return;
    }
    let conn;
    try {
        conn = await getConn();
        const usuario = res.locals.usuario;
        // Verifica se o usuário pode consultar os comentários e o histórico da demanda.
        const admin = usuario.perfil === "Administrador";
        const resultado = await conn.execute(
            "SELECT D.ID_DEMANDA FROM DEMANDAS D WHERE D.ID_DEMANDA = :1" + (admin ? "" : " AND " + condicaoAcesso(2)),
            admin ? [id] : [id, usuario.id]);
        if (!resultado.rows?.length) {
            res.status(404).json({ error: "Demanda não encontrada." });
            return;
        }
    } catch (erro) {
        next(erro);
        return;
    } finally {
        if (conn) await conn.close();
    }
    // Após verificar o acesso e devolver a conexão ao pool, encaminha a requisição à rota correspondente.
    next();
});

// Exporta o roteador para ser registrado no servidor Express.
export default router;