/*
    Rotas de cadastro de demandas

    Autor: Pedro Tafner
*/

/*
    Regras do Documento de Visão aplicadas aqui:
    - item 2.1: só Administrador e Líder de Projeto criam demandas, e o Líder
      só nos projetos aos quais está vinculado;
    - item 2.2.3: toda demanda nasce com o status "Aberta";
    - item 2.2.5: responsável e prazo são opcionais, as datas são do servidor
      e o prazo não pode cair em feriado nacional (API externa).

    O solicitante é sempre o usuário da sessão (cookie de login). A rota ignora
    qualquer id de usuário enviado no corpo, para ninguém cadastrar em nome de outro.
*/

import { Router, Request, Response } from "express";
import oracledb from "oracledb";
import { getConn } from "../db";
import { exigirLogin, UsuarioSessao } from "../autenticacao";
import { buscarFeriado, ErroApiFeriados } from "../feriados";

const rotasDemandas = Router();

// Perfis gravados no banco (SEM acento, por causa da regra CHECK da tabela USUARIOS)
const PERFIL_ADMINISTRADOR = "Administrador";
const PERFIL_LIDER = "Lider de Projeto";
const PERFIS_QUE_CADASTRAM = [PERFIL_ADMINISTRADOR, PERFIL_LIDER];

// Valores aceitos pelo banco (SEM acento, por causa das regras CHECK da tabela DEMANDAS)
const tiposValidos = ["Tarefa", "Defeito", "Melhoria", "Documentacao"];
const prioridadesValidas = ["Critica", "Alta", "Media", "Baixa"];

// Tamanho máximo dos textos (o mesmo das colunas da tabela DEMANDAS)
const TAMANHO_MAXIMO_TITULO = 150;
const TAMANHO_MAXIMO_DESCRICAO = 2000;

// Erro de validação ligado a um campo do formulário.
// O frontend usa o "campo" para marcar em vermelho o campo certo.
interface ErroCampo {
    campo: string;
    mensagem: string;
}

// Tira os acentos de um texto ("Crítica" vira "Critica")
// Assim a API aceita o valor com ou sem acento, mas grava sempre do jeito que o banco aceita
function tirarAcentos(texto: string): string {
    return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Verifica se o texto foi enviado e não está vazio
function textoPreenchido(texto: any): boolean {
    return typeof texto === "string" && texto.trim() !== "";
}

// Verifica se o valor foi enviado (não é undefined, null nem texto vazio)
function foiInformado(valor: any): boolean {
    return valor !== undefined && valor !== null && valor !== "";
}

// Converte um id recebido (número ou texto com número) para número inteiro
// Devolve null se não for um id válido (ex: "abc", true, 1.5, -2)
function converterId(valor: any): number | null {
    if (typeof valor !== "number" && typeof valor !== "string") {
        return null;
    }

    const numero = Number(valor);

    if (!Number.isInteger(numero) || numero <= 0) {
        return null;
    }

    return numero;
}

// Verifica se o prazo está no formato AAAA-MM-DD e se é uma data que existe
function prazoValido(prazo: any): boolean {
    if (typeof prazo !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) {
        return false;
    }

    const [ano, mes, dia] = prazo.split("-").map(Number);

    // Se a data não existir (ex: 31/02), o JavaScript passa para o mês seguinte
    const data = new Date(ano, mes - 1, dia);

    return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
}

// Devolve a data de hoje no formato AAAA-MM-DD (o mesmo do prazo, para poder comparar os textos)
function dataDeHoje(): string {
    const hoje = new Date();
    const mes = String(hoje.getMonth() + 1).padStart(2, "0");
    const dia = String(hoje.getDate()).padStart(2, "0");

    return `${hoje.getFullYear()}-${mes}-${dia}`;
}

// POST /demandas - cadastra uma nova demanda no banco de dados
// exigirLogin confere a sessão no banco e coloca o usuário em res.locals.usuario
rotasDemandas.post("/", exigirLogin, async (req: Request, res: Response) => {
    const usuario: UsuarioSessao = res.locals.usuario;

    // Membro da Equipe não cadastra demandas (item 2.1.3).
    // Essa verificação vem antes das outras para não revelar nada a quem não pode cadastrar.
    if (!PERFIS_QUE_CADASTRAM.includes(usuario.perfil)) {
        res.status(403).json({ erro: "Seu perfil não tem permissão para cadastrar demandas. Apenas Administradores e Líderes de Projeto podem cadastrar." });
        return;
    }

    // Se a requisição vier sem corpo, usa um objeto vazio para não dar erro
    const corpo = req.body || {};

    const titulo = corpo.titulo;
    const descricao = corpo.descricao;
    const tipo = corpo.tipo;
    const prioridade = corpo.prioridade;
    const prazo = corpo.prazo;

    const idProjeto = converterId(corpo.idProjeto);
    const idResponsavel = converterId(corpo.idResponsavel);

    const erros: ErroCampo[] = [];

    // ---------- 1ª parte: validações que não precisam do banco ----------

    //Validar Título
    if (!textoPreenchido(titulo)) {
        erros.push({ campo: "titulo", mensagem: "Escreva o título da demanda." });
    } else if (titulo.trim().length > TAMANHO_MAXIMO_TITULO) {
        erros.push({ campo: "titulo", mensagem: `O título pode ter no máximo ${TAMANHO_MAXIMO_TITULO} caracteres.` });
    }

    //Validar Descrição
    if (!textoPreenchido(descricao)) {
        erros.push({ campo: "descricao", mensagem: "Escreva a descrição da demanda." });
    } else if (descricao.trim().length > TAMANHO_MAXIMO_DESCRICAO) {
        erros.push({ campo: "descricao", mensagem: `A descrição pode ter no máximo ${TAMANHO_MAXIMO_DESCRICAO} caracteres.` });
    }

    //Validar Tipo
    let tipoFinal = "";

    if (!textoPreenchido(tipo)) {
        erros.push({ campo: "tipo", mensagem: "Escolha o tipo da demanda." });
    } else if (!tiposValidos.includes(tirarAcentos(tipo))) {
        erros.push({ campo: "tipo", mensagem: "Tipo inválido. Use: Tarefa, Defeito, Melhoria ou Documentação." });
    } else {
        tipoFinal = tirarAcentos(tipo);
    }

    //Validar Prioridade
    let prioridadeFinal = "";

    if (!textoPreenchido(prioridade)) {
        erros.push({ campo: "prioridade", mensagem: "Escolha a prioridade da demanda." });
    } else if (!prioridadesValidas.includes(tirarAcentos(prioridade))) {
        erros.push({ campo: "prioridade", mensagem: "Prioridade inválida. Use: Crítica, Alta, Média ou Baixa." });
    } else {
        prioridadeFinal = tirarAcentos(prioridade);
    }

    //Validar Projeto (obrigatório, item 2.2)
    if (!foiInformado(corpo.idProjeto)) {
        erros.push({ campo: "projeto", mensagem: "Escolha o projeto ao qual se refere essa demanda." });
    } else if (idProjeto === null) {
        erros.push({ campo: "projeto", mensagem: "O projeto deve ser informado pelo seu número (id)." });
    }

    //Validar Responsável (pode ficar em branco)
    if (foiInformado(corpo.idResponsavel) && idResponsavel === null) {
        erros.push({ campo: "responsavel", mensagem: "O responsável deve ser informado pelo seu número (id)." });
    }

    //Validar Prazo de Finalização (pode ficar em branco)
    let prazoFinal: string | null = null;

    if (foiInformado(prazo)) {
        if (!prazoValido(prazo)) {
            erros.push({ campo: "prazo", mensagem: "Prazo inválido. Use o formato AAAA-MM-DD com uma data que exista." });
        } else if (prazo < dataDeHoje()) {
            erros.push({ campo: "prazo", mensagem: "O prazo de finalização não pode ser uma data que já passou." });
        } else {
            prazoFinal = prazo;
        }
    }

    // Se tiver algum erro, devolve todos de uma vez com status 400
    if (erros.length > 0) {
        res.status(400).json({ erros: erros });
        return;
    }

    //Validar se o prazo cai em feriado nacional (consulta a API externa BrasilAPI)
    if (prazoFinal !== null) {
        try {
            const feriado = await buscarFeriado(prazoFinal);

            if (feriado !== null) {
                res.status(400).json({
                    erros: [{ campo: "prazo", mensagem: `O prazo de finalização não pode ser em um feriado nacional (${feriado}). Escolha outra data.` }]
                });
                return;
            }
        } catch (erro) {
            // Se a API externa estiver fora do ar, não deixa gravar um prazo sem verificar
            if (erro instanceof ErroApiFeriados) {
                console.error("Erro ao consultar feriados:", erro.message);
                res.status(503).json({
                    erro: "Não foi possível verificar se o prazo é feriado nacional agora. Tente novamente em instantes ou cadastre sem prazo."
                });
                return;
            }

            throw erro;
        }
    }

    // ---------- 2ª parte: validações e cadastro no banco ----------
    let conexao;

    try {
        // Pega uma conexão emprestada do pool
        conexao = await getConn();

        //Validar se o projeto existe e está ativo
        const projeto = await conexao.execute(
            `SELECT ID_PROJETO FROM PROJETOS WHERE ID_PROJETO = :id AND ATIVO = 'S'`,
            { id: idProjeto }
        );

        if (!projeto.rows || projeto.rows.length === 0) {
            res.status(400).json({ erros: [{ campo: "projeto", mensagem: "O projeto informado não existe." }] });
            return;
        }

        // O Líder de Projeto só pode cadastrar demandas nos projetos aos quais está vinculado
        if (usuario.perfil === PERFIL_LIDER) {
            const vinculado = await conexao.execute(
                `SELECT ID_USUARIO FROM PROJETO_USUARIO WHERE ID_PROJETO = :idProjeto AND ID_USUARIO = :idUsuario`,
                { idProjeto: idProjeto, idUsuario: usuario.id }
            );

            if (!vinculado.rows || vinculado.rows.length === 0) {
                res.status(403).json({ erro: "Você só pode cadastrar demandas nos projetos aos quais está vinculado." });
                return;
            }
        }

        //Validar se o responsável existe, está ativo e participa do projeto (uma consulta só)
        if (idResponsavel !== null) {
            const participa = await conexao.execute(
                `SELECT U.ID_USUARIO
                   FROM USUARIOS U
                   JOIN PROJETO_USUARIO PU ON PU.ID_USUARIO = U.ID_USUARIO
                  WHERE U.ID_USUARIO = :idUsuario
                    AND U.ATIVO = 'S'
                    AND PU.ID_PROJETO = :idProjeto`,
                { idProjeto: idProjeto, idUsuario: idResponsavel }
            );

            if (!participa.rows || participa.rows.length === 0) {
                res.status(400).json({ erros: [{ campo: "responsavel", mensagem: "O responsável informado não existe ou não participa desse projeto." }] });
                return;
            }
        }

        // Status e datas são sempre definidos pelo servidor, mesmo que a requisição envie
        // outros valores. SYSDATE usa o relógio do banco, o mesmo usado pelo dashboard.
        // O ID não é informado: o banco gera sozinho e devolve no "RETURNING ... INTO :idNovo"
        const cadastro = await conexao.execute(
            `INSERT INTO DEMANDAS (TITULO, DESCRICAO, TIPO, PRIORIDADE, STATUS, ID_PROJETO, ID_SOLICITANTE,
                                   ID_RESPONSAVEL, PRAZO_FINALIZACAO, DATA_CRIACAO, DATA_ATUALIZACAO)
             VALUES (:titulo, :descricao, :tipo, :prioridade, 'Aberta', :idProjeto, :idSolicitante,
                     :idResponsavel, TO_DATE(:prazo, 'YYYY-MM-DD'), SYSDATE, SYSDATE)
             RETURNING ID_DEMANDA INTO :idNovo`,
            {
                titulo: titulo.trim(),
                descricao: descricao.trim(),
                tipo: tipoFinal,
                prioridade: prioridadeFinal,
                idProjeto: idProjeto,
                idSolicitante: usuario.id,
                idResponsavel: idResponsavel,
                prazo: prazoFinal,
                idNovo: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            },
            { autoCommit: true } // Salva de vez no banco (COMMIT)
        );

        const saida = cadastro.outBinds as { idNovo: number[] };
        const idNovaDemanda = saida.idNovo[0];

        // Busca a demanda que acabou de ser criada, já com os nomes do projeto e dos usuários
        const novaDemanda = await conexao.execute(
            `SELECT D.ID_DEMANDA AS "id", D.TITULO AS "titulo", D.DESCRICAO AS "descricao",
                    D.TIPO AS "tipo", D.PRIORIDADE AS "prioridade", D.STATUS AS "status",
                    D.ID_PROJETO AS "idProjeto", P.NOME AS "nomeProjeto",
                    D.ID_SOLICITANTE AS "idSolicitante", S.NOME AS "nomeSolicitante",
                    D.ID_RESPONSAVEL AS "idResponsavel", R.NOME AS "nomeResponsavel",
                    TO_CHAR(D.PRAZO_FINALIZACAO, 'YYYY-MM-DD') AS "prazo",
                    TO_CHAR(D.DATA_CRIACAO, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataCriacao",
                    TO_CHAR(D.DATA_ATUALIZACAO, 'YYYY-MM-DD"T"HH24:MI:SS') AS "dataAtualizacao"
               FROM DEMANDAS D
               JOIN PROJETOS P ON P.ID_PROJETO = D.ID_PROJETO
               JOIN USUARIOS S ON S.ID_USUARIO = D.ID_SOLICITANTE
               LEFT JOIN USUARIOS R ON R.ID_USUARIO = D.ID_RESPONSAVEL
              WHERE D.ID_DEMANDA = :id`,
            { id: idNovaDemanda }
        );

        res.status(201).json(novaDemanda.rows && novaDemanda.rows.length > 0 ? novaDemanda.rows[0] : { id: idNovaDemanda });
    } catch (erro) {
        console.error("Erro ao cadastrar demanda:", erro);
        res.status(500).json({ erro: "Erro ao cadastrar a demanda no banco de dados." });
    } finally {
        // Devolve a conexão para o pool (mesmo se der erro)
        if (conexao) {
            await conexao.close();
        }
    }
});

export default rotasDemandas;
