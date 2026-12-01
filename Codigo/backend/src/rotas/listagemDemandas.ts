/*
    Rotas de consulta da Listagem de Demandas (filtros, busca e ordenação)

    Autor: João Felipe Bodo Pinheiro
*/

// Importa o Express e os tipos utilizados nas requisições e respostas da API.
import express, { Request, Response } from "express";
import { getConn } from "../db"; // Importa a função que pega a conexão do pool

// Utiliza o middleware de autenticação para proteger as consultas.
import { exigirLogin } from "../autenticacao";

// Cria o roteador responsável pelas consultas de demandas.
const router = express.Router();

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

// Obs: GET /demandas/:id, comentários e histórico ficam em detalhesdemanda.ts.
// Esta rota não pode ter um GET /:id próprio: como é registrada antes no index.ts,
// ela responderia no lugar da rota de detalhes, sem os campos que a tela de detalhes usa.

// Exporta o roteador para ser registrado no servidor Express.
export default router;
