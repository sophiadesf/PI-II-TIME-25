/*
    JS da tela de Detalhes da Demanda

    Autor: Arthur Cavallaro Paioli
*/

/*
    As informações são consultadas e salvas no banco pela API.
    A API identifica o usuário pelo cookie de sessão; o autor de comentários e alterações
    nunca é enviado pelo frontend. Aqui só se mostra o que o perfil pode fazer; quem garante
    as regras é a API.
*/
const API_URL = "http://localhost:3000";
const parametros = new URLSearchParams(window.location.search);
const idDemanda = parametros.get("id");

const caixaStatus = document.getElementById("alterar_status");
const caixaComentario = document.getElementById("caixaComentario");
const fundo = document.getElementById("fundoCinza");
const botaoStatus = document.getElementById("botao-sec");
const botaoEditar = document.getElementById("botao-pri");
let emModoEdicao = false;
let demandaAtual = null;

// Mesmas regras do ciclo de vida da API (Documento de Visão, itens 2.1 e 2.2.4).
const TRANSICOES = {
    "Aberta": ["Em andamento", "Cancelada"],
    "Em andamento": ["Em revisao", "Cancelada"],
    "Em revisao": ["Em andamento", "Concluida", "Cancelada"]
};
const TRANSICOES_MEMBRO = {
    "Aberta": ["Em andamento"],
    "Em andamento": ["Em revisao"]
};
const ROTULOS_STATUS = {
    "Aberta": "Aberta",
    "Em andamento": "Em andamento",
    "Em revisao": "Em revisão",
    "Concluida": "Concluída",
    "Cancelada": "Cancelada"
};
const TIPOS = [
    ["Tarefa", "Tarefa"],
    ["Defeito", "Defeito"],
    ["Melhoria", "Melhoria"],
    ["Documentacao", "Documentação"]
];
const PRIORIDADES = [
    ["Critica", "Crítica"],
    ["Alta", "Alta"],
    ["Media", "Média"],
    ["Baixa", "Baixa"]
];

// Todas as chamadas levam o cookie de sessão, exigido pela API.
function chamarApi(caminho, opcoes = {}) {
    const cabecalhos = opcoes.body !== undefined ? { "Content-Type": "application/json" } : {};
    return fetch(`${API_URL}${caminho}`, {
        ...opcoes,
        credentials: "include",
        cache: "no-store",
        headers: { ...cabecalhos, ...(opcoes.headers || {}) }
    });
}

function usuarioLogado() {
    try {
        return JSON.parse(localStorage.getItem("usuarioLogado") || "null");
    } catch {
        return null;
    }
}

function idUsuarioLogado() {
    const usuario = usuarioLogado();
    return usuario ? Number(usuario.id || usuario.ID_USUARIO || usuario.idUsuario) : 0;
}

function perfilLogado() {
    const usuario = usuarioLogado();
    return usuario ? usuario.perfil : "";
}

function podeEditar() {
    return ["Administrador", "Lider de Projeto"].includes(perfilLogado());
}

function ehMembro() {
    return perfilLogado() === "Membro da Equipe";
}

function abrir() {
    caixaStatus.style.display = "block";
    fundo.style.display = "block";
}

function fechar() {
    caixaStatus.style.display = "none";
    caixaComentario.style.display = "none";
    fundo.style.display = "none";
}

function abrirComentario() {
    document.getElementById("textoComentario").value = "";
    caixaComentario.style.display = "block";
    fundo.style.display = "block";
    document.getElementById("textoComentario").focus();
}

// Formata as datas da API para o padrão brasileiro.
// Datas sem hora ("AAAA-MM-DD", como o prazo) são montadas pelas partes: new Date("2026-10-20")
// seria lida como meia-noite UTC e apareceria como 19/10 no horário de Brasília.
function formatarData(data, comHora = false) {
    if (!data) return "-";
    const somenteData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(data));
    if (somenteData) return `${somenteData[3]}/${somenteData[2]}/${somenteData[1]}`;
    const dataObj = new Date(data);
    if (isNaN(dataObj.getTime())) return String(data);
    return comHora ? dataObj.toLocaleString("pt-BR") : dataObj.toLocaleDateString("pt-BR");
}

function mostrarValor(id, valor, padrao = "-") {
    document.getElementById(id).textContent = valor === null || valor === undefined || valor === "" ? padrao : valor;
}

function traduzirStatus(status) {
    return ROTULOS_STATUS[status] || status || "-";
}

function traduzirCampo(campo, valor) {
    if (campo === "Status") return traduzirStatus(valor);
    if (campo === "Prioridade") {
        return ({ "Critica": "Crítica", "Media": "Média" })[valor] || valor;
    }
    if (campo === "Tipo" && valor === "Documentacao") return "Documentação";
    return valor || "Não definido";
}

// Mostra só os botões e as opções de status que o perfil pode usar na demanda atual.
function atualizarPermissoes() {
    const status = demandaAtual.status;
    const encerrada = ["Concluida", "Cancelada"].includes(status);
    const responsavelLogado = Number(demandaAtual.idResponsavel) === idUsuarioLogado();

    const podeMudarStatus = !encerrada && (podeEditar() || (ehMembro() && responsavelLogado));
    botaoStatus.style.display = podeMudarStatus ? "" : "none";
    botaoEditar.style.display = !encerrada && podeEditar() ? "" : "none";

    const tabela = ehMembro() ? TRANSICOES_MEMBRO : TRANSICOES;
    const seletor = document.getElementById("novo_status");
    seletor.innerHTML = "";
    [status, ...(tabela[status] || [])].forEach((valor) => {
        const opcao = document.createElement("option");
        opcao.value = valor;
        opcao.textContent = ROTULOS_STATUS[valor];
        seletor.appendChild(opcao);
    });
    seletor.value = status;
}

async function carregarDemanda() {
    if (!idDemanda || !/^\d+$/.test(idDemanda)) {
        alert("ID da demanda inválido.");
        window.location.href = "listademandas.html";
        return;
    }

    try {
        const resposta = await chamarApi(`/demandas/${idDemanda}`);
        const dados = await resposta.json();
        if (!resposta.ok) throw new Error(dados.erro || dados.error || "Demanda não encontrada.");
        demandaAtual = dados;

        mostrarValor("textoTitulo", dados.titulo);
        mostrarValor("textoDescricao", dados.descricao);
        mostrarValor("textoTipo", dados.tipo === "Documentacao" ? "Documentação" : dados.tipo);
        mostrarValor("textoProjeto", dados.projeto);
        mostrarValor("textoResponsavel", dados.responsavel, "Não definido");
        mostrarValor("textoSolicitante", dados.solicitante);
        mostrarValor("textoPrazo", formatarData(dados.prazo));
        mostrarValor("textoDataCriacao", formatarData(dados.dataCriacao));
        mostrarValor("textoDataAtualizacao", formatarData(dados.dataAtualizacao, true));
        mostrarValor("status", traduzirStatus(dados.status));

        const prioridade = document.getElementById("textoPrioridade");
        prioridade.textContent = traduzirCampo("Prioridade", dados.prioridade);
        prioridade.className = "tag-prioridade";
        if (["alta", "crítica", "critica"].includes(prioridade.textContent.toLowerCase())) {
            prioridade.classList.add("high");
        }

        atualizarPermissoes();
    } catch (erro) {
        console.error(erro);
        alert(erro.message || "Não foi possível carregar a demanda.");
    }
}

async function carregarHistorico() {
    const timeline = document.getElementById("historicoTimeline");
    timeline.innerHTML = '<p class="mensagem-comentarios">Carregando histórico...</p>';
    try {
        const resposta = await chamarApi(`/demandas/${idDemanda}/historico`);
        const dados = await resposta.json();
        if (!resposta.ok) throw new Error(dados.erro || "Não foi possível carregar o histórico.");

        timeline.innerHTML = "";
        if (!Array.isArray(dados) || dados.length === 0) {
            timeline.innerHTML = '<p class="mensagem-comentarios">Nenhuma alteração registrada.</p>';
            return;
        }

        dados.forEach((registro) => {
            const item = document.createElement("div");
            item.className = "historico-item";
            const data = document.createElement("span");
            data.className = "historico-data";
            data.textContent = formatarData(registro.dataHora, true);
            const descricao = document.createElement("p");
            descricao.textContent = `${registro.nomeUsuario || "Usuário"} alterou ${registro.campo} de "${traduzirCampo(registro.campo, registro.valorAnterior)}" para "${traduzirCampo(registro.campo, registro.valorNovo)}".`;
            item.append(data, descricao);
            timeline.appendChild(item);
        });
    } catch (erro) {
        console.error(erro);
        timeline.innerHTML = '<p class="mensagem-comentarios">Não foi possível carregar o histórico.</p>';
    }
}

async function carregarComentarios() {
    const lista = document.getElementById("listaComentarios");
    lista.innerHTML = '<p class="mensagem-comentarios">Carregando comentários...</p>';
    try {
        const resposta = await chamarApi(`/demandas/${idDemanda}/comentarios`);
        const dados = await resposta.json();
        if (!resposta.ok) throw new Error(dados.erro || "Não foi possível carregar os comentários.");

        lista.innerHTML = "";
        if (!Array.isArray(dados) || dados.length === 0) {
            lista.innerHTML = '<p class="mensagem-comentarios">Ainda não há comentários nesta demanda.</p>';
            return;
        }

        dados.forEach((comentario) => {
            const item = document.createElement("div");
            item.className = "comentario-item";
            const cabecalho = document.createElement("div");
            cabecalho.className = "comentario-cabecalho";
            const autor = document.createElement("span");
            autor.className = "comentario-autor";
            autor.textContent = comentario.nomeUsuario || "Usuário";
            const data = document.createElement("span");
            data.className = "comentario-data";
            data.textContent = formatarData(comentario.dataHora, true);
            const texto = document.createElement("p");
            texto.className = "comentario-texto";
            texto.textContent = comentario.texto;
            cabecalho.append(autor, data);
            item.append(cabecalho, texto);
            lista.appendChild(item);
        });
    } catch (erro) {
        console.error(erro);
        lista.innerHTML = '<p class="mensagem-comentarios">Não foi possível carregar os comentários.</p>';
    }
}

async function publicarComentario() {
    const campo = document.getElementById("textoComentario");
    const botao = document.getElementById("publicarComentario");
    const texto = campo.value.trim();

    if (!texto) return alert("Digite um comentário antes de publicar.");

    botao.disabled = true;
    botao.textContent = "Publicando...";
    try {
        const resposta = await chamarApi(`/demandas/${idDemanda}/comentarios`, {
            method: "POST",
            body: JSON.stringify({ texto })
        });
        const resultado = await resposta.json();
        if (!resposta.ok) throw new Error(resultado.erro || "Não foi possível publicar o comentário.");
        fechar();
        await carregarComentarios();
    } catch (erro) {
        alert(erro.message || "Erro ao publicar comentário.");
    } finally {
        botao.disabled = false;
        botao.textContent = "Publicar comentário";
    }
}

async function salvarStatus() {
    const botao = document.getElementById("confirmar");
    const novoStatus = document.getElementById("novo_status").value;
    if (demandaAtual.status === novoStatus) {
        alert("Escolha um status diferente do atual.");
        fechar();
        return;
    }
    if (!confirm("Tem certeza que deseja alterar o status?")) return fechar();

    botao.disabled = true;
    try {
        const resposta = await chamarApi(`/demandas/${idDemanda}`, {
            method: "PUT",
            body: JSON.stringify({ status: novoStatus })
        });
        const resultado = await resposta.json();
        if (!resposta.ok) throw new Error(resultado.erro || "Não foi possível alterar o status.");
        fechar();
        await Promise.all([carregarDemanda(), carregarHistorico()]);
    } catch (erro) {
        alert(erro.message);
    } finally {
        botao.disabled = false;
    }
}

// Cria um elemento de seleção com as opções informadas
function criarSelect(id, opcoes, valorAtual) {
    const select = document.createElement("select");
    select.id = id;
    select.className = "form-select form-select-sm";
    opcoes.forEach(([valor, rotulo]) => {
        const opcao = document.createElement("option");
        opcao.value = valor;
        opcao.textContent = rotulo;
        select.appendChild(opcao);
    });
    select.value = valorAtual;
    return select;
}

// Coloca um elemento no lugar do valor exibido, sem montar HTML a partir de texto digitado
function colocarNoCampo(idCampo, elemento) {
    const alvo = document.getElementById(idCampo);
    alvo.innerHTML = "";
    alvo.appendChild(elemento);
    return elemento;
}

async function carregarProjetosNoFormulario(select) {
    // A API devolve os projetos do usuário da sessão (o Administrador recebe todos)
    const resposta = await chamarApi("/projetos");
    const projetos = await resposta.json();
    if (!resposta.ok) throw new Error(projetos.erro || "Não foi possível carregar os projetos.");
    select.innerHTML = "";
    projetos.forEach((projeto) => {
        const opcao = document.createElement("option");
        opcao.value = projeto.id;
        opcao.textContent = projeto.nome;
        select.appendChild(opcao);
    });
}

async function carregarResponsaveisNoFormulario(select, idProjeto, idAtual) {
    select.innerHTML = "";
    const semResponsavel = document.createElement("option");
    semResponsavel.value = "";
    semResponsavel.textContent = "Sem responsável";
    select.appendChild(semResponsavel);
    if (!idProjeto) return;

    const resposta = await chamarApi(`/projetos/${idProjeto}/usuarios`);
    const usuarios = await resposta.json();
    if (!resposta.ok) throw new Error(usuarios.erro || "Não foi possível carregar os responsáveis.");
    usuarios.forEach((usuario) => {
        const opcao = document.createElement("option");
        opcao.value = usuario.id;
        opcao.textContent = usuario.nome;
        select.appendChild(opcao);
    });
    select.value = idAtual ? String(idAtual) : "";
}

async function ativarEdicao() {
    if (!emModoEdicao) {
        if (!demandaAtual) return;

        const titulo = document.createElement("input");
        titulo.type = "text";
        titulo.id = "inputTitulo";
        titulo.className = "form-control form-control-sm";
        titulo.value = demandaAtual.titulo || "";
        colocarNoCampo("textoTitulo", titulo);

        const descricao = document.createElement("textarea");
        descricao.id = "inputDescricao";
        descricao.className = "form-control form-control-sm";
        descricao.rows = 3;
        descricao.value = demandaAtual.descricao || "";
        colocarNoCampo("textoDescricao", descricao);

        colocarNoCampo("textoTipo", criarSelect("inputTipo", TIPOS, demandaAtual.tipo));
        colocarNoCampo("textoPrioridade", criarSelect("inputPrioridade", PRIORIDADES, demandaAtual.prioridade));

        const selectProjeto = colocarNoCampo("textoProjeto", document.createElement("select"));
        selectProjeto.id = "inputProjeto";
        selectProjeto.className = "form-select form-select-sm";
        const selectResponsavel = colocarNoCampo("textoResponsavel", document.createElement("select"));
        selectResponsavel.id = "inputResponsavel";
        selectResponsavel.className = "form-select form-select-sm";

        const prazo = document.createElement("input");
        prazo.type = "date";
        prazo.id = "inputPrazo";
        prazo.className = "form-control form-control-sm";
        prazo.value = demandaAtual.prazo ? String(demandaAtual.prazo).slice(0, 10) : "";
        colocarNoCampo("textoPrazo", prazo);

        try {
            await carregarProjetosNoFormulario(selectProjeto);
            selectProjeto.value = String(demandaAtual.idProjeto);
            await carregarResponsaveisNoFormulario(selectResponsavel, selectProjeto.value, demandaAtual.idResponsavel);
        } catch (erro) {
            alert(erro.message);
        }
        selectProjeto.addEventListener("change", () => {
            carregarResponsaveisNoFormulario(selectResponsavel, selectProjeto.value, "").catch((erro) => alert(erro.message));
        });

        botaoEditar.textContent = "Salvar Alterações";
        emModoEdicao = true;
        return;
    }

    const titulo = document.getElementById("inputTitulo").value.trim();
    if (!titulo) return alert("O título não pode ficar vazio.");

    const responsavel = document.getElementById("inputResponsavel").value;
    const dados = {
        titulo,
        descricao: document.getElementById("inputDescricao").value.trim(),
        tipo: document.getElementById("inputTipo").value,
        prioridade: document.getElementById("inputPrioridade").value,
        idProjeto: Number(document.getElementById("inputProjeto").value),
        idResponsavel: responsavel === "" ? null : Number(responsavel),
        prazo: document.getElementById("inputPrazo").value || null
    };

    botaoEditar.disabled = true;
    try {
        const resposta = await chamarApi(`/demandas/${idDemanda}`, {
            method: "PUT",
            body: JSON.stringify(dados)
        });
        const resultado = await resposta.json();
        if (!resposta.ok) throw new Error(resultado.erro || "Não foi possível salvar as alterações.");
        emModoEdicao = false;
        botaoEditar.textContent = "Editar demanda";
        await Promise.all([carregarDemanda(), carregarHistorico()]);
    } catch (erro) {
        alert(erro.message);
    } finally {
        botaoEditar.disabled = false;
    }
}

document.getElementById("botaoAdicionarComentario").addEventListener("click", abrirComentario);
document.getElementById("cancelarComentario").addEventListener("click", fechar);
document.getElementById("publicarComentario").addEventListener("click", publicarComentario);
fundo.addEventListener("click", fechar);

if (idDemanda) {
    carregarDemanda();
    carregarComentarios();
    carregarHistorico();
}
