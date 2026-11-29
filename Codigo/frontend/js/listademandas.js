/*
    JS da tela de Listagem de Demandas (busca e filtros)

    Autor: João Felipe Bodo Pinheiro
*/

// Obtém o campo de pesquisa e os checkboxes de status, prioridade e tipo do HTML.
const campoPesquisa = document.querySelector("#pesquisa");
const checkboxAberto = document.querySelector("#fs-aberta");
const checkboxAndamento = document.querySelector("#fs-andamento");
const checkboxRevisao = document.querySelector("#fs-revisao");
const checkboxConcluida = document.querySelector("#fs-concluida");
const checkboxCancelada = document.querySelector("#fs-cancelada");
const checkboxCritica = document.querySelector("#fp-critica");
const checkboxAlta = document.querySelector("#fp-alta");
const checkboxMedia = document.querySelector("#fp-media");
const checkboxBaixa = document.querySelector("#fp-baixa");
const checkboxTarefa = document.querySelector("#ft-tarefa");
const checkboxDefeito = document.querySelector("#ft-defeito");
const checkboxMelhoria = document.querySelector("#ft-melhoria");
const checkboxDocumentacao = document.querySelector("#ft-documentacao");

// Obtém os elementos que exibem mensagens de validação.
const erroPesquisa = document.querySelector("#erroPesquisa");
const erroFiltro = document.querySelector("#erroFiltro");

const btnFiltro = document.querySelector("#btn-filtro");
const formFiltros = document.querySelector("#form-filtros-ld");
const selectOrdenar = document.querySelector("#ordenar-ld");
let filtrosAplicados = "";
let ultimaConsulta = 0;

// Agrupa os campos e mensagens para facilitar a limpeza dos erros.
const camposComErro = [
    campoPesquisa,
    btnFiltro
];

const mensagemErro = [
    erroPesquisa,
    erroFiltro
];

// Aplica a classe de erro do Bootstrap e exibe a mensagem correspondente.
function mostrarErro(campo, elementoErro, mensagem) {
    campo.classList.add("is-invalid");
    elementoErro.innerText = mensagem;
}

// Remove as marcações e mensagens da consulta anterior.
function limparErros() {
    camposComErro.forEach(function (campo) {
        campo.classList.remove("is-invalid");
    });

    mensagemErro.forEach(function (elementoErro) {
        elementoErro.innerText = "";
    });
}

// Intercepta o clique em Aplicar filtros para consultar a API sem recarregar a página.
formFiltros.addEventListener('submit', function(event) {
    event.preventDefault();

    limparErros();
    
    let validacao = true;

    // Remove espaços nas extremidades do texto pesquisado.
    const pesquisa = campoPesquisa.value.trim();

    // Lê o estado de cada checkbox antes de montar a consulta.
    const aberto = checkboxAberto.checked;
    const andamento = checkboxAndamento.checked;
    const revisao = checkboxRevisao.checked;
    const concluida = checkboxConcluida.checked;
    const cancelada = checkboxCancelada.checked;
    const critica = checkboxCritica.checked;
    const alta = checkboxAlta.checked;
    const media = checkboxMedia.checked;
    const baixa = checkboxBaixa.checked;
    const tarefa = checkboxTarefa.checked;
    const defeito = checkboxDefeito.checked;
    const melhoria = checkboxMelhoria.checked;
    const documentacao = checkboxDocumentacao.checked;

    // Se a pesquisa for preenchida, exige pelo menos três caracteres.
    if (pesquisa.length > 0 && pesquisa.length < 3) {
        validacao = false;
        mostrarErro(campoPesquisa, erroPesquisa, "A pesquisa deve ter no mínimo 3 caracteres.");
    }

    if (validacao) {
        // Mapeia os arrays booleanos para as strings que o banco/backend esperam
        const statusSelecionados = [];
        if (aberto) statusSelecionados.push('Aberta');
        if (andamento) statusSelecionados.push('Em andamento');
        if (revisao) statusSelecionados.push('Em revisão');
        if (concluida) statusSelecionados.push('Concluída');
        if (cancelada) statusSelecionados.push('Cancelada');

        const prioridadeSelecionadas = [];
        if (critica) prioridadeSelecionadas.push('Crítica');
        if (alta) prioridadeSelecionadas.push('Alta');
        if (media) prioridadeSelecionadas.push('Média');
        if (baixa) prioridadeSelecionadas.push('Baixa');

        const tiposSelecionados = [];
        if (tarefa) tiposSelecionados.push('Tarefa');
        if (defeito) tiposSelecionados.push('Defeito');
        if (melhoria) tiposSelecionados.push('Melhoria');
        if (documentacao) tiposSelecionados.push('Documentação');

        // Monta a query string apenas com os critérios informados, permitindo zero, um ou vários filtros.
        const params = new URLSearchParams();
        if (pesquisa) params.append('busca', pesquisa);
        if (statusSelecionados.length > 0) params.append('status', statusSelecionados.join(','));
        if (prioridadeSelecionadas.length > 0) params.append('prioridade', prioridadeSelecionadas.join(','));
        if (tiposSelecionados.length > 0) params.append('tipo', tiposSelecionados.join(','));

        // Solicita novamente a lista com os filtros aplicados.
        filtrosAplicados = params.toString();
        carregarDemandas(filtrosAplicados);
    }
}); 

// A troca da ordenação mantém os filtros efetivamente aplicados na última consulta.
selectOrdenar.addEventListener('change', function() {
    limparErros();
    carregarDemandas(filtrosAplicados);
});

// Busca os dados no backend
async function carregarDemandas(queryString = "") {
    const consulta = ++ultimaConsulta;
    try {
        // Define o endereço da API local e acrescenta os parâmetros de pesquisa, quando existirem.
        const urlBase = 'http://localhost:3000/demandas'; 
        const params = new URLSearchParams(queryString);
        params.set('ordenar', selectOrdenar.value || 'titulo');
        const urlFinal = `${urlBase}?${params.toString()}`;

        // Envia o cookie da sessão para que o backend identifique o usuário e aplique as permissões.
        const response = await fetch(urlFinal, { credentials: 'include' });
        if (consulta !== ultimaConsulta) return;
        // Se a sessão não estiver válida, limpa a identificação local e retorna à tela de login.
        if (response.status === 401) {
            renderizarCards([]);
            localStorage.removeItem('usuarioLogado');
            localStorage.removeItem('token');
            window.location.replace('login.html');
            return;
        }
        // Se o acesso for negado, limpa os resultados e informa a falta de permissão.
        if (response.status === 403) {
            renderizarCards([]);
            mostrarErro(btnFiltro, erroFiltro, 'Seu perfil não tem permissão para consultar demandas.');
            return;
        }
        
        // Trata respostas HTTP malsucedidas antes de renderizar os dados.
        if (!response.ok) {
            const errorData = await response.json();
            if (consulta !== ultimaConsulta) return;
            renderizarCards([]);
            atualizarContagem(null);
            document.querySelector('.cabecalho-ld p').textContent = 'Não foi possível carregar as demandas.';
            document.querySelector('.listagem').innerHTML = '';
            mostrarErro(btnFiltro, erroFiltro, errorData.error || errorData.erro || 'Erro ao carregar demandas.');
            return;
        }

        // Converte o JSON retornado pela API em dados para a renderização dos cards.
        const demandas = await response.json();
        if (consulta !== ultimaConsulta) return;
        if (!Array.isArray(demandas)) throw new Error("Resposta inválida da API");
        renderizarCards(demandas);

    // Exibe uma mensagem de falha e invalida os contadores quando a consulta não pode ser concluída.
    } catch (error) {
        if (consulta !== ultimaConsulta) return;
        console.error("Falha na requisição:", error);
        
        mostrarErro(btnFiltro, erroFiltro, "Falha de conexão com o servidor.");

        const containerLista = document.querySelector('.listagem');
        const textoContador = document.querySelector('.cabecalho-ld p'); 

        if (textoContador) textoContador.textContent = "Erro de conexão.";
        atualizarContagem(null);

        if (containerLista) {
            containerLista.innerHTML = `
                <div style="flex: 1 1 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding-top: 15vh; text-align: center; width: 100%;">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="60" height="60" fill="#dc3545" style="margin-bottom: 15px;">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                    </svg>
                    <h4 style="color: #dc3545; font-weight: 600; margin-bottom: 10px;">Servidor Indisponível</h4>
                    <p style="color: #666; font-size: 1.1rem; max-width: 400px; margin: 0 auto;">
                        Não foi possível estabelecer ligação com a base de dados. Verifique se o servidor backend está ligado e tente novamente.
                    </p>
                </div>
            `;
        }
    }
}

// Conta os status das demandas atualmente listadas.
function atualizarContagem(demandas) {
    // Inicializa os cinco contadores e normaliza os status para ignorar acentos e caixa.
    const contagem = { aberta: 0, 'em andamento': 0, 'em revisao': 0,
        concluida: 0, cancelada: 0 };
    if (demandas) {
        demandas.forEach(demanda => {
            let status = String(demanda.STATUS ?? demanda.status ?? '').trim().toLowerCase();
            if (status === 'em revisão') status = 'em revisao';
            if (status === 'concluída') status = 'concluida';
            if (['aberta', 'em andamento', 'em revisao', 'concluida', 'cancelada'].includes(status)) {
                contagem[status]++;
            }
        });
    }
    // Atualiza os elementos identificados pelo atributo data-status-ld; usa um traço em caso de erro.
    document.querySelectorAll('[data-status-ld]').forEach(elemento => {
        elemento.textContent = demandas ? contagem[elemento.dataset.statusLd] : '—';
    });
}

// Mantém textos cadastrados como texto, sem alterar a estrutura dos cards.
function textoCard(valor, alternativa = 'Não definido') {
    // Converte o conteúdo em texto antes de inserir no HTML, evitando interpretar valores cadastrados como marcação.
    const div = document.createElement('div');
    div.textContent = valor ?? alternativa;
    return div.innerHTML;
}

// Traduz os valores sem acentos armazenados no banco para a apresentação.
function nomeExibicao(valor) {
    const nomes = { 'Critica': 'Crítica', 'Media': 'Média', 'Em revisao': 'Em revisão',
        'Concluida': 'Concluída', 'Documentacao': 'Documentação' };
    return nomes[valor] || valor;
}

// A API retorna datas no padrão ISO, evitando diferenças de fuso horário.
function formatarData(valor) {
    if (!valor) return 'Não definido';
    const partes = String(valor).substring(0, 10).split('-');
    return partes.length === 3 ? partes[2] + '/' + partes[1] + '/' + partes[0] : valor;
}

// Injeta o HTML na tela
function renderizarCards(demandas) {

    const containerLista = document.querySelector('.listagem');
    const textoContador = document.querySelector('.cabecalho-ld p'); 

    if (!containerLista) return;

    // Limpa os resultados anteriores para não duplicar cards e recalcula os indicadores.
    containerLista.innerHTML = '';
    atualizarContagem(demandas);

    if (textoContador) {
        const plural = demandas.length === 1 ? 'demanda encontrada' : 'demandas encontradas';
        textoContador.textContent = `${demandas.length} ${plural}.`;
    }

    // Exibe um estado vazio quando a consulta não retorna demandas.
    if (demandas.length === 0) {
        containerLista.innerHTML = `
            <div style="flex: 1 1 100%; display: flex; justify-content: center; padding-top: 15vh; width: 100%;">
                <p style="color: #666; font-size: 1.2rem; font-weight: 500;">Nenhuma demanda encontrada com estes filtros.</p>
            </div>
        `;
        return;
    }

    // Cria um card por demanda, aceitando os nomes de propriedades retornados em maiúsculas ou minúsculas.
    demandas.forEach(demanda => {
        const cardHTML = `
            <div class="card-ld shadow">
                <div>
                    <h3>${textoCard(demanda.TITULO ?? demanda.titulo)}</h3>
                    <p>${textoCard(demanda.DESCRICAO ?? demanda.descricao, "")}</p>
                    <ul>
                        <li><strong>Projeto:</strong> ${textoCard(demanda.PROJETO ?? demanda.projeto)}</li>
                        <li><strong>Tipo:</strong> ${textoCard(nomeExibicao(demanda.TIPO ?? demanda.tipo))}</li>
                        <li><strong>Prioridade:</strong> ${textoCard(nomeExibicao(demanda.PRIORIDADE ?? demanda.prioridade))}</li>
                        <li><strong>Responsável:</strong> ${textoCard(demanda.RESPONSAVEL ?? demanda.responsavel)}</li>
                        <li><strong>Status:</strong> ${textoCard(nomeExibicao(demanda.STATUS ?? demanda.status))}</li>
                        <li><strong>Criação:</strong> ${textoCard(formatarData(demanda.DATACRIACAO ?? demanda.dataCriacao))}</li>
                        <li><strong>Prazo:</strong> ${textoCard(formatarData(demanda.PRAZO ?? demanda.prazo))}</li>
                    </ul>
                </div>
                <!-- O href manda o ID na URL para a próxima tela abrir os detalhes certos -->
                <a href="detalhesdemanda.html?id=${encodeURIComponent(demanda.ID ?? demanda.id)}" class="detalhes-ld">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" width="16" height="16" fill="currentColor">
                        <path d="M310.6 233.4c12.5 12.5 12.5 32.8 0 45.3l-192 192c-12.5 12.5-32.8 12.5-45.3 0s-12.5-32.8 0-45.3L242.7 256 73.4 86.6c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0l192 192z"/>
                    </svg>
                </a>
            </div>
        `;
                // Acrescenta o card à grade mantendo a estrutura visual definida no CSS.
                const elemento = document.createElement('div');
        elemento.innerHTML = cardHTML;
        containerLista.appendChild(elemento.firstElementChild);
    });
}

// Carrega a listagem inicial assim que o HTML estiver disponível.
document.addEventListener('DOMContentLoaded', () => {
    if (typeof redirecionandoEndereco !== 'undefined' && redirecionandoEndereco) return;
    carregarDemandas(); 
});