/*
    JS da tela de Dashboard

    Autor: Sophia Dalla Bernardina Lopes

    Arquivo responsável pela integração da tela de Dashboard com a API e pela atualização da tela com os dados
*/


const btn7Dias = document.querySelector("#btn7Dias");
const btn30Dias = document.querySelector("#btn30Dias");
const btn90Dias = document.querySelector("#btn90Dias");

const periodoDashboard = document.querySelector("#periodoDashboard");
const valorTotal = document.querySelector("#valorTotal");
const valorAbertas = document.querySelector("#valorAbertas");
const valorDesenvolvimento = document.querySelector("#valorDesenvolvimento");
const valorAnalise = document.querySelector("#valorAnalise");
const valorConcluidas = document.querySelector("#valorConcluidas");
const valorCanceladas = document.querySelector("#valorCanceladas");
const valorAderencia = document.querySelector("#valorAderencia");
const valorCriticas = document.querySelector("#valorCriticas");
const valorProximasPrazo = document.querySelector("#valorProximasPrazo");

const descricaoAderencia = document.querySelector("#descricaoAderencia");
const descricaoDistribuicao = document.querySelector("#descricaoDistribuicao");

const areaFluxo = document.querySelector("#graficoFluxo");
const areaDistribuicao = document.querySelector("#graficoDistribuicao");
const areaPrioridades = document.querySelector("#graficoPrioridades");
const areaTipos = document.querySelector("#graficoTipos");

const tabelaRecentes = document.querySelector("#tabelaRecentes");
const tabelaCriticas = document.querySelector("#tabelaCriticas");
const tabelaProximasPrazo = document.querySelector("#tabelaProximasPrazo");

const mensagemErro = document.querySelector("#mensagemErro");
const conteudoDashboard = document.querySelector("#conteudoDashboard");

const API_URL = "http://localhost:3000/dashboard";
let periodoSelecionado = 30;

// Recupera os dados do usuário que realizou o login.
const usuarioLogado = JSON.parse(localStorage.getItem("usuario") || "null");

// Exibe as mensagens de erro retornadas pela API.
function exibirErro(mensagem) {
    mensagemErro.textContent = mensagem;
    mensagemErro.style.display = "block";
}


function limparErro() {
    mensagemErro.textContent = "";
    mensagemErro.style.display = "none";
}

// Recupera os dados do usuário que realizou o login.
function obterUsuarioLogado() {
    try {
        return JSON.parse(localStorage.getItem("usuarioLogado") || "null");
    } catch (erro) {
        return null;
    }
}


// Impede o acesso ao Dashboard quando o usuário não está autenticado.
function acessoNaoAutorizado() {
    conteudoDashboard.style.display = "none";

    // Remove os dados de autenticação armazenados no navegador.
    localStorage.removeItem("usuarioLogado");
    localStorage.removeItem("token");

    alert("Você não está logado. Realize o login para acessar o Dashboard.");

    window.location.replace("login.html");
}

// Atualiza os cards de indicadores gerais do Dashboard.
function atualizarIndicadores(dados) {
    periodoDashboard.innerText = `${dados.indicadores.ativas} demandas ativas · Aderência dos últimos ${dados.periodo} dias`;

    valorTotal.innerText = dados.indicadores.total;
    valorAbertas.innerText = dados.indicadores.abertas;
    valorDesenvolvimento.innerText = dados.indicadores.desenvolvimento;
    valorAnalise.innerText = dados.indicadores.analise;
    valorConcluidas.innerText = dados.indicadores.concluidas;
    valorCanceladas.innerText = dados.indicadores.canceladas;
    valorAderencia.innerText = `${dados.indicadores.aderencia}%`;
    valorCriticas.innerText = dados.indicadores.criticasAbertas;
    valorProximasPrazo.innerText = dados.indicadores.proximasPrazo;

    descricaoAderencia.innerText = `concluídas no prazo nos últimos ${dados.periodo} dias`;
    descricaoDistribuicao.innerText = `${dados.indicadores.total} demandas cadastradas`;
}


// Atualiza o gráfico de fluxo das últimas 8 semanas.
function atualizarFluxo(fluxo) {
    areaFluxo.replaceChildren();

    const maiorValor = Math.max(1, ...fluxo.map(item =>
        Math.max(Number(item.ABERTAS), Number(item.CONCLUIDAS))
    ));

    fluxo.forEach(item => {
        const semana = document.createElement("div");
        semana.className = "barra-semana";

        const titulo = document.createElement("strong");
        titulo.textContent = item.SEMANA;

        const abertas = document.createElement("div");
        abertas.className = "barra abertas";
        abertas.style.width = `${(Number(item.ABERTAS) / maiorValor) * 100}%`;
        abertas.textContent = item.ABERTAS;

        const concluidas = document.createElement("div");
        concluidas.className = "barra concluidas";
        concluidas.style.width = `${(Number(item.CONCLUIDAS) / maiorValor) * 100}%`;
        concluidas.textContent = item.CONCLUIDAS;

        semana.append(titulo, abertas, concluidas);
        areaFluxo.appendChild(semana);
    });
}


// Monta os gráficos de distribuição utilizando o mesmo padrão visual.
// A função é reaproveitada nos gráficos de status, prioridade e tipo.
function montarDistribuicao(area, distribuicao, campo, cores, nomes) {
    area.replaceChildren();

    const total = distribuicao.reduce((soma, item) =>
        soma + Number(item.TOTAL), 0
    );

    // Exibe todas as classificações, mesmo quando não possuem demandas.
    Object.keys(nomes).forEach(chave => {
        const item = distribuicao.find(registro => registro[campo] === chave);
        const valor = Number(item?.TOTAL || 0);

        const linha = document.createElement("div");
        linha.className = "distribuicao-item";

        const titulo = document.createElement("span");
        titulo.textContent = nomes[chave];

        const quantidade = document.createElement("strong");
        quantidade.textContent = valor;

        const barraFundo = document.createElement("div");
        barraFundo.className = "barra-fundo";

        const barra = document.createElement("div");
        barra.className = "barra-status";

        barra.style.width = `${total > 0 ? (valor / total) * 100 : 0}%`;
        barra.style.backgroundColor = cores[chave] || "#64748b";

        barraFundo.appendChild(barra);

        linha.append(titulo, quantidade, barraFundo);
        area.appendChild(linha);
    });
}


// Atualiza a distribuição das demandas por status.
function atualizarDistribuicao(distribuicao) {
    const cores = {
        "Aberta": "#64748b",
        "Em andamento": "#3b82f6",
        "Em revisao": "#f59e0b",
        "Concluida": "#10b981",
        "Cancelada": "#ef4444"
    };

    const nomes = {
        "Aberta": "Aberta",
        "Em andamento": "Em andamento",
        "Em revisao": "Em revisão",
        "Concluida": "Concluída",
        "Cancelada": "Cancelada"
    };

    montarDistribuicao(areaDistribuicao, distribuicao, "STATUS", cores, nomes);
}


// Atualiza a distribuição das demandas por prioridade.
function atualizarPrioridades(prioridades) {
    const cores = {
        "Critica": "#dc2626",
        "Alta": "#f97316",
        "Media": "#eab308",
        "Baixa": "#10b981"
    };

    const nomes = {
        "Critica": "Crítica",
        "Alta": "Alta",
        "Media": "Média",
        "Baixa": "Baixa"
    };

    montarDistribuicao(areaPrioridades, prioridades, "PRIORIDADE", cores, nomes);
}


// Atualiza a distribuição das demandas por tipo.
function atualizarTipos(tipos) {
    const cores = {
        "Tarefa": "#3C6F9B",
        "Defeito": "#3C6F9B",
        "Melhoria": "#3C6F9B",
        "Documentacao": "#3C6F9B"
    };

    const nomes = {
        "Tarefa": "Tarefa",
        "Defeito": "Defeito",
        "Melhoria": "Melhoria",
        "Documentacao": "Documentação"
    };

    montarDistribuicao(areaTipos, tipos, "TIPO", cores, nomes);
}


// Formata os textos retornados pelo banco de dados.
function formatarTexto(valor) {
    const nomes = {
        "Critica": "Crítica",
        "Media": "Média",
        "Em revisao": "Em revisão",
        "Concluida": "Concluída",
        "Documentacao": "Documentação"
    };

    return nomes[valor] || valor;
}


// Monta as tabelas do Dashboard utilizando os registros retornados pela API.
function montarTabela(tabela, demandas, quantidadeColunas, mensagem, obterDados) {
    tabela.replaceChildren();

    if (demandas.length === 0) {
        const linha = document.createElement("tr");
        const coluna = document.createElement("td");

        coluna.colSpan = quantidadeColunas;
        coluna.textContent = mensagem;

        linha.appendChild(coluna);
        tabela.appendChild(linha);

        return;
    }

    demandas.forEach(demanda => {
        const linha = document.createElement("tr");
        const dados = obterDados(demanda);

        dados.forEach(valor => {
            const coluna = document.createElement("td");
            coluna.textContent = valor ?? "-";
            linha.appendChild(coluna);
        });

        tabela.appendChild(linha);
    });
}


// Atualiza a tabela das demandas mais recentes.
function atualizarRecentes(recentes) {
    montarTabela(
        tabelaRecentes,
        recentes,
        5,
        "Nenhuma demanda encontrada.",
        demanda => [
            `#${String(demanda.ID_DEMANDA).padStart(2, "0")}`,
            demanda.TITULO,
            demanda.RESPONSAVEL,
            formatarTexto(demanda.STATUS),
            formatarTexto(demanda.PRIORIDADE)
        ]
    );
}


// Atualiza a tabela das demandas críticas em aberto.
function atualizarCriticas(criticas) {
    montarTabela(
        tabelaCriticas,
        criticas,
        5,
        "Nenhuma demanda crítica em aberto.",
        demanda => [
            `#${String(demanda.ID_DEMANDA).padStart(2, "0")}`,
            demanda.TITULO,
            demanda.RESPONSAVEL,
            formatarTexto(demanda.STATUS),
            demanda.PRAZO
        ]
    );
}


// Atualiza a tabela das demandas próximas do prazo de finalização.
function atualizarProximasPrazo(proximasPrazo) {
    montarTabela(
        tabelaProximasPrazo,
        proximasPrazo,
        6,
        "Nenhuma demanda próxima do prazo de finalização.",
        demanda => [
            `#${String(demanda.ID_DEMANDA).padStart(2, "0")}`,
            demanda.TITULO,
            demanda.RESPONSAVEL,
            formatarTexto(demanda.PRIORIDADE),
            demanda.PRAZO,
            demanda.DIAS_RESTANTES === 0 ? "Hoje" : demanda.DIAS_RESTANTES === 1 ? "1 dia" : `${demanda.DIAS_RESTANTES} dias`
        ]
    );
}


// Busca os dados da API.
// Busca os dados da API.
async function carregarDashboard(periodo = 30) {
    limparErro();
    periodoSelecionado = periodo;
    const usuarioLogado = obterUsuarioLogado();

    //Validar se o usuário está logado
    if (!usuarioLogado || !Number.isInteger(Number(usuarioLogado.id)) || Number(usuarioLogado.id) <= 0) {
        acessoNaoAutorizado();
        return;
    }

    try {
        // Realiza a requisição enviando o período e o id do usuário logado.
        const resposta = await fetch(`${API_URL}?periodo=${periodo}&idUsuario=${usuarioLogado.id}`);

        // Verifica se o usuário informado é válido.
        if (resposta.status === 401 || resposta.status === 404) {
            acessoNaoAutorizado();
            return;
        }

        const dados = await resposta.json();
        if (!resposta.ok) {
            throw new Error(dados.erro || "Erro ao carregar o Dashboard.");
        }

        // Ignora respostas de períodos que não estão mais selecionados.
        if (periodo !== periodoSelecionado) {
            return;
        }

        // Atualiza todos os elementos da tela.
        atualizarIndicadores(dados);
        atualizarFluxo(dados.fluxo);
        atualizarDistribuicao(dados.distribuicao);
        atualizarPrioridades(dados.prioridades);
        atualizarTipos(dados.tipos);
        atualizarRecentes(dados.recentes);
        atualizarCriticas(dados.criticas);
        atualizarProximasPrazo(dados.proximasPrazo);

        // Exibe o Dashboard após validar o usuário.
        conteudoDashboard.style.display = "";
    } catch (erro) {
        if (periodo !== periodoSelecionado) {
            return;
        }

        console.error("Erro no Dashboard:", erro);
        const mensagem = erro.message === "Failed to fetch" ? "Não foi possível conectar à API. Verifique se o servidor está ativo." : erro.message;

        if (conteudoDashboard.style.display === "none") {
            alert(mensagem);
        } else {
            exibirErro(mensagem);
        }
    }
}

function limparSelecao() {
    btn7Dias.classList.remove("selected");
    btn30Dias.classList.remove("selected");
    btn90Dias.classList.remove("selected");
}


// Carrega os dados ao selecionar 7 dias.
btn7Dias.addEventListener("click", function () {
    limparSelecao();
    btn7Dias.classList.add("selected");
    carregarDashboard(7);
});


// Carrega os dados ao selecionar 30 dias.
btn30Dias.addEventListener("click", function () {
    limparSelecao();
    btn30Dias.classList.add("selected");
    carregarDashboard(30);
});


// Carrega os dados ao selecionar 90 dias.
btn90Dias.addEventListener("click", function () {
    limparSelecao();
    btn90Dias.classList.add("selected");
    carregarDashboard(90);
});


// Carregamento inicial do Dashboard.
carregarDashboard(periodoSelecionado);