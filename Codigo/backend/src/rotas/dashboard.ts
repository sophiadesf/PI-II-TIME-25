/*
    Rotas do dashboard (resumo das demandas)

    Autor: Sophia Dalla Bernardina Lopes

    Arquivo responsável por consultar os indicadores do Dashboard diretamente no banco de dados
*/

import { Router, Request, Response } from "express";
import { getConn } from "../db";

const rotasDashboard = Router();

// GET /dashboard?periodo=30&idUsuario=2
// O Administrador visualiza todas as demandas.
// O Líder de Projeto e o Membro da Equipe visualizam as demandas dos projetos vinculados.
rotasDashboard.get("/", async (req: Request, res: Response) => {
    const idUsuarioTexto = req.query.idUsuario;

    //Validar se o usuário foi informado
    if (idUsuarioTexto === undefined) {
        res.status(401).json({ erro: "Você não está logado. Realize o login para acessar o Dashboard." });
        return;
    }

    const idUsuario = Number(idUsuarioTexto);

    //Validar id do usuário
    if (typeof idUsuarioTexto !== "string" || !Number.isInteger(idUsuario) || idUsuario <= 0) {
        res.status(400).json({ erro: "O id do usuário deve ser um número inteiro positivo." });
        return;
    }

    let conexao;

    try {
        const periodoRecebido = Number(req.query.periodo || 30);
        const periodo = [7, 30, 90].includes(periodoRecebido) ? periodoRecebido : 30;

        // Pega uma conexão emprestada do pool
        conexao = await getConn();

        // Consulta o perfil do usuário e verifica se ele está ativo.
        const usuario = await conexao.execute<{ PERFIL: string }>(
            `SELECT PERFIL FROM USUARIOS
              WHERE ID_USUARIO = :idUsuario
                AND ATIVO = 'S'`,
            { idUsuario }
        );

        if (!usuario.rows || usuario.rows.length === 0) {
            res.status(404).json({ erro: "Usuário não encontrado ou inativo." });
            return;
        }

        // Identifica se o usuário possui perfil de Administrador.
        const administrador = usuario.rows[0].PERFIL === "Administrador" ? 1 : 0;

        // O Administrador visualiza todas as demandas.
        // Os demais usuários visualizam apenas as demandas dos projetos vinculados.
        const demandasVisiveis = `
            WITH DEMANDAS_VISIVEIS AS (
                SELECT D.*
                FROM DEMANDAS D
                WHERE :administrador = 1
                   OR EXISTS (
                        SELECT 1
                        FROM PROJETO_USUARIO PU
                        WHERE PU.ID_PROJETO = D.ID_PROJETO
                          AND PU.ID_USUARIO = :idUsuario
                   )
            )
        `;

        const parametros = { administrador, idUsuario };

        // =====================================================
        // 1. CONSULTA DOS INDICADORES GERAIS
        // =====================================================

        const resultadoIndicadores = await conexao.execute(
            `${demandasVisiveis}
            SELECT
                COUNT(*) AS TOTAL,

                COUNT(CASE
                    WHEN STATUS = 'Aberta' THEN 1
                END) AS ABERTAS,

                COUNT(CASE
                    WHEN STATUS = 'Em andamento' THEN 1
                END) AS DESENVOLVIMENTO,

                COUNT(CASE
                    WHEN STATUS = 'Em revisao' THEN 1
                END) AS ANALISE,

                COUNT(CASE
                    WHEN STATUS = 'Concluida' THEN 1
                END) AS CONCLUIDAS,

                COUNT(CASE
                    WHEN STATUS = 'Cancelada' THEN 1
                END) AS CANCELADAS,

                COUNT(CASE
                    WHEN STATUS IN ('Aberta', 'Em andamento', 'Em revisao')
                    THEN 1
                END) AS ATIVAS,

                COUNT(CASE
                    WHEN PRIORIDADE = 'Critica'
                     AND STATUS IN ('Aberta', 'Em andamento', 'Em revisao')
                    THEN 1
                END) AS CRITICAS_ABERTAS,

                COUNT(CASE
                    WHEN STATUS IN ('Aberta', 'Em andamento', 'Em revisao')
                     AND PRAZO_FINALIZACAO >= TRUNC(SYSDATE)
                     AND PRAZO_FINALIZACAO < TRUNC(SYSDATE) + 8
                    THEN 1
                END) AS PROXIMAS_PRAZO,

                COUNT(CASE
                    WHEN STATUS = 'Concluida'
                     AND PRAZO_FINALIZACAO IS NOT NULL
                     AND DATA_ATUALIZACAO >= TRUNC(SYSDATE) - :periodo + 1
                     AND DATA_ATUALIZACAO < TRUNC(SYSDATE) + 1
                    THEN 1
                END) AS TOTAL_CONCLUIDAS,

                COUNT(CASE
                    WHEN STATUS = 'Concluida'
                     AND PRAZO_FINALIZACAO IS NOT NULL
                     AND DATA_ATUALIZACAO >= TRUNC(SYSDATE) - :periodo + 1
                     AND DATA_ATUALIZACAO < TRUNC(SYSDATE) + 1
                     AND TRUNC(DATA_ATUALIZACAO) <= TRUNC(PRAZO_FINALIZACAO)
                    THEN 1
                END) AS CONCLUIDAS_NO_PRAZO

            FROM DEMANDAS_VISIVEIS`,
            { ...parametros, periodo }
        );

        const indicadores = resultadoIndicadores.rows?.[0] as any;

        // Calcula a aderência considerando somente as demandas concluídas
        // no período que possuem prazo de finalização definido.
        const totalConcluidas = Number(indicadores.TOTAL_CONCLUIDAS || 0);
        const concluidasNoPrazo = Number(indicadores.CONCLUIDAS_NO_PRAZO || 0);

        const aderencia = totalConcluidas > 0
            ? Math.round((concluidasNoPrazo / totalConcluidas) * 100)
            : 0;

        // =====================================================
        // 2. CONSULTA DO FLUXO DAS ÚLTIMAS 8 SEMANAS
        // =====================================================

        const resultadoFluxo = await conexao.execute(
            `${demandasVisiveis},
            SEMANAS AS (
                SELECT TRUNC(SYSDATE, 'IW') - (7 * (LEVEL - 1)) AS INICIO
                FROM DUAL
                CONNECT BY LEVEL <= 8
            ),
            ABERTAS AS (
                SELECT TRUNC(DATA_CRIACAO, 'IW') AS SEMANA, COUNT(*) AS TOTAL
                FROM DEMANDAS_VISIVEIS
                WHERE DATA_CRIACAO >= TRUNC(SYSDATE, 'IW') - 49
                  AND DATA_CRIACAO < TRUNC(SYSDATE) + 1
                GROUP BY TRUNC(DATA_CRIACAO, 'IW')
            ),
            CONCLUIDAS AS (
                SELECT TRUNC(DATA_ATUALIZACAO, 'IW') AS SEMANA, COUNT(*) AS TOTAL
                FROM DEMANDAS_VISIVEIS
                WHERE STATUS = 'Concluida'
                  AND DATA_ATUALIZACAO >= TRUNC(SYSDATE, 'IW') - 49
                  AND DATA_ATUALIZACAO < TRUNC(SYSDATE) + 1
                GROUP BY TRUNC(DATA_ATUALIZACAO, 'IW')
            )
            SELECT
                TO_CHAR(S.INICIO, 'DD/MM') AS SEMANA,
                NVL(A.TOTAL, 0) AS ABERTAS,
                NVL(C.TOTAL, 0) AS CONCLUIDAS
            FROM SEMANAS S
            LEFT JOIN ABERTAS A ON A.SEMANA = S.INICIO
            LEFT JOIN CONCLUIDAS C ON C.SEMANA = S.INICIO
            ORDER BY S.INICIO`,
            parametros
        );

        // =====================================================
        // 3. CONSULTA DA DISTRIBUIÇÃO POR STATUS
        // =====================================================

        const resultadoDistribuicao = await conexao.execute(
            `${demandasVisiveis}
            SELECT STATUS, COUNT(*) AS TOTAL
            FROM DEMANDAS_VISIVEIS
            GROUP BY STATUS
            ORDER BY STATUS`,
            parametros
        );

        // =====================================================
        // 4. CONSULTA DA DISTRIBUIÇÃO POR PRIORIDADE
        // =====================================================

        const resultadoPrioridades = await conexao.execute(
            `${demandasVisiveis}
            SELECT PRIORIDADE, COUNT(*) AS TOTAL
            FROM DEMANDAS_VISIVEIS
            GROUP BY PRIORIDADE
            ORDER BY CASE PRIORIDADE
                WHEN 'Critica' THEN 1
                WHEN 'Alta' THEN 2
                WHEN 'Media' THEN 3
                WHEN 'Baixa' THEN 4
            END`,
            parametros
        );

        // =====================================================
        // 5. CONSULTA DA DISTRIBUIÇÃO POR TIPO
        // =====================================================

        const resultadoTipos = await conexao.execute(
            `${demandasVisiveis}
            SELECT TIPO, COUNT(*) AS TOTAL
            FROM DEMANDAS_VISIVEIS
            GROUP BY TIPO
            ORDER BY TIPO`,
            parametros
        );

        // =====================================================
        // 6. CONSULTA DAS DEMANDAS CRÍTICAS EM ABERTO
        // =====================================================

        const resultadoCriticas = await conexao.execute(
            `${demandasVisiveis}
            SELECT
                D.ID_DEMANDA,
                D.TITULO,
                D.STATUS,
                D.PRIORIDADE,
                NVL(U.NOME, 'Não atribuído') AS RESPONSAVEL,
                TO_CHAR(D.PRAZO_FINALIZACAO, 'DD/MM/YYYY') AS PRAZO
            FROM DEMANDAS_VISIVEIS D
            LEFT JOIN USUARIOS U ON D.ID_RESPONSAVEL = U.ID_USUARIO
            WHERE D.PRIORIDADE = 'Critica'
              AND D.STATUS IN ('Aberta', 'Em andamento', 'Em revisao')
            ORDER BY D.PRAZO_FINALIZACAO ASC NULLS LAST,
                     D.DATA_CRIACAO DESC`,
            parametros
        );

        // =====================================================
        // 7. CONSULTA DAS DEMANDAS PRÓXIMAS DO PRAZO
        // =====================================================

        const resultadoProximasPrazo = await conexao.execute(
            `${demandasVisiveis}
            SELECT
                D.ID_DEMANDA,
                D.TITULO,
                D.STATUS,
                D.PRIORIDADE,
                NVL(U.NOME, 'Não atribuído') AS RESPONSAVEL,
                TO_CHAR(D.PRAZO_FINALIZACAO, 'DD/MM/YYYY') AS PRAZO,
                TRUNC(D.PRAZO_FINALIZACAO) - TRUNC(SYSDATE) AS DIAS_RESTANTES
            FROM DEMANDAS_VISIVEIS D
            LEFT JOIN USUARIOS U ON D.ID_RESPONSAVEL = U.ID_USUARIO
            WHERE D.STATUS IN ('Aberta', 'Em andamento', 'Em revisao')
              AND D.PRAZO_FINALIZACAO >= TRUNC(SYSDATE)
              AND D.PRAZO_FINALIZACAO < TRUNC(SYSDATE) + 8
            ORDER BY D.PRAZO_FINALIZACAO ASC,
                     D.ID_DEMANDA ASC`,
            parametros
        );

        // =====================================================
        // 8. CONSULTA DAS DEMANDAS MAIS RECENTES
        // =====================================================

        const resultadoRecentes = await conexao.execute(
            `${demandasVisiveis}
            SELECT
                D.ID_DEMANDA,
                D.TITULO,
                D.STATUS,
                D.PRIORIDADE,
                NVL(U.NOME, 'Não atribuído') AS RESPONSAVEL
            FROM DEMANDAS_VISIVEIS D
            LEFT JOIN USUARIOS U ON D.ID_RESPONSAVEL = U.ID_USUARIO
            ORDER BY D.DATA_CRIACAO DESC, D.ID_DEMANDA DESC
            FETCH FIRST 5 ROWS ONLY`,
            parametros
        );

        // =====================================================
        // 9. RETORNO DOS DADOS PARA O FRONTEND
        // =====================================================

        res.status(200).json({
            periodo: periodo,
            indicadores: {
                total: Number(indicadores.TOTAL || 0),
                abertas: Number(indicadores.ABERTAS || 0),
                desenvolvimento: Number(indicadores.DESENVOLVIMENTO || 0),
                analise: Number(indicadores.ANALISE || 0),
                concluidas: Number(indicadores.CONCLUIDAS || 0),
                canceladas: Number(indicadores.CANCELADAS || 0),
                aderencia: aderencia,
                ativas: Number(indicadores.ATIVAS || 0),
                criticasAbertas: Number(indicadores.CRITICAS_ABERTAS || 0),
                proximasPrazo: Number(indicadores.PROXIMAS_PRAZO || 0)
            },
            fluxo: resultadoFluxo.rows,
            distribuicao: resultadoDistribuicao.rows,
            prioridades: resultadoPrioridades.rows,
            tipos: resultadoTipos.rows,
            criticas: resultadoCriticas.rows,
            proximasPrazo: resultadoProximasPrazo.rows,
            recentes: resultadoRecentes.rows
        });
    } catch (erro) {
        console.error("Erro ao consultar o Dashboard:", erro);
        res.status(500).json({ erro: "Não foi possível carregar os indicadores do Dashboard." });
    } finally {
        if (conexao) {
            await conexao.close();
        }
    }
});

// Impede métodos diferentes de GET na rota do Dashboard.
rotasDashboard.all("/", (req: Request, res: Response) => {
    res.set("Allow", "GET, HEAD");
    res.status(405).json({
        erro: "Método não permitido. Utilize GET /dashboard."
    });
});

export default rotasDashboard;