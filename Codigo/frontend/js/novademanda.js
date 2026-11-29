/**
 * Js do formulário de Cadastro de Demandas
 * (validação dos campos e envio da demanda para a API, que grava no banco de dados)
 *
 * Autor: Pedro Tafner
 *
 * Quem está logado é descoberto pela sessão no servidor (verificarAutenticacao, do layout.js),
 * não pelo localStorage. A API confere login e perfil de novo em cada requisição;
 * as verificações daqui servem só para mostrar a tela certa ao usuário.
 */

// Endereço da API (servidor Node.js)
const API_URL = "http://localhost:3000";

// Perfis que podem cadastrar demandas (Documento de Visão, item 2.1)
// Os valores vêm do banco SEM acento ("Lider de Projeto")
const PERFIS_QUE_CADASTRAM = ["Administrador", "Lider de Projeto"];

// Tamanho máximo dos textos (o mesmo limite das colunas da tabela DEMANDAS)
const TAMANHO_MAXIMO_TITULO = 150;
const TAMANHO_MAXIMO_DESCRICAO = 2000;

const formulario = document.querySelector("#formDemanda");
const botaoCadastrar = formulario.querySelector('button[type="submit"]');
const avisoPermissao = document.querySelector("#avisoPermissao");

const campoTitulo = document.querySelector("#titulo");
const campoDescricao = document.querySelector("#descricao");
const campoTipo = document.querySelector("#tipo");
const campoPrioridade = document.querySelector("#prioridade");
const campoProjeto = document.querySelector("#projeto");
const campoResponsavel = document.querySelector("#responsavel");
const campoPrazo = document.querySelector("#prazo");

const painelResultado = document.querySelector("#painelResultado");
const mensagemResultado = document.querySelector("#mensagemResultado");

// Liga o nome do campo usado pela API ao campo e à mensagem de erro da tela.
// Assim o erro devolvido pela API ({ campo: "prazo", ... }) marca o campo certo.
const campos = {
    titulo:      { campo: campoTitulo,      erro: document.querySelector("#erroTitulo") },
    descricao:   { campo: campoDescricao,   erro: document.querySelector("#erroDescricao") },
    tipo:        { campo: campoTipo,        erro: document.querySelector("#erroTipo") },
    prioridade:  { campo: campoPrioridade,  erro: document.querySelector("#erroPrioridade") },
    projeto:     { campo: campoProjeto,     erro: document.querySelector("#erroProjeto") },
    responsavel: { campo: campoResponsavel, erro: document.querySelector("#erroResponsavel") },
    prazo:       { campo: campoPrazo,       erro: document.querySelector("#erroPrazo") }
};

// Marca o campo em vermelho e escreve a mensagem embaixo dele
function mostrarErro(nomeCampo, mensagem) {
    const item = campos[nomeCampo];

    if (!item) {
        return;
    }

    item.campo.classList.add("is-invalid");
    item.erro.innerText = mensagem;
}

function limparErros() {
    Object.values(campos).forEach(function (item) {
        item.campo.classList.remove("is-invalid");
        item.erro.innerText = "";
    });

    painelResultado.classList.add("d-none");
}

// Mostra a mensagem de sucesso (verde) ou de erro (vermelha) embaixo do formulário
// "mensagens" pode ser um texto ou uma lista de textos
function mostrarResultado(sucesso, mensagens) {
    mensagemResultado.className = sucesso ? "alert alert-success" : "alert alert-danger";
    mensagemResultado.innerHTML = "";

    if (Array.isArray(mensagens)) {
        const lista = document.createElement("ul");
        lista.classList.add("mb-0");

        mensagens.forEach(function (mensagem) {
            const item = document.createElement("li");
            item.textContent = mensagem;
            lista.appendChild(item);
        });

        mensagemResultado.appendChild(lista);
    } else {
        mensagemResultado.textContent = mensagens;
    }

    painelResultado.classList.remove("d-none");
}

// Mostra a mensagem de sucesso com um link para abrir a demanda que acabou de ser criada
function mostrarSucesso(demanda) {
    mostrarResultado(true, `Demanda nº ${demanda.id} cadastrada com sucesso no projeto ${demanda.nomeProjeto}! `);

    const link = document.createElement("a");
    link.href = `detalhesdemanda.html?id=${encodeURIComponent(demanda.id)}`;
    link.className = "alert-link";
    link.textContent = "Ver detalhes da demanda";
    mensagemResultado.appendChild(link);
}

// Esconde o formulário e explica por que o usuário não pode cadastrar
function bloquearFormulario(mensagem) {
    formulario.classList.add("d-none");
    avisoPermissao.textContent = mensagem;
    avisoPermissao.classList.remove("d-none");
}

// Coloca as opções em um select (lista de { id, nome })
function preencherSelect(select, opcoes, textoPrimeiraOpcao) {
    select.innerHTML = "";

    const primeiraOpcao = document.createElement("option");
    primeiraOpcao.value = "";
    primeiraOpcao.textContent = textoPrimeiraOpcao;
    select.appendChild(primeiraOpcao);

    opcoes.forEach(function (opcao) {
        const elemento = document.createElement("option");
        elemento.value = opcao.id;
        elemento.textContent = opcao.nome;
        select.appendChild(elemento);
    });
}

// Faz a requisição para a API sempre levando o cookie da sessão (exigido pelas rotas)
function chamarApi(caminho, opcoes = {}) {
    return fetch(`${API_URL}${caminho}`, { ...opcoes, credentials: "include", cache: "no-store" });
}

// Lê a resposta da API como JSON (se a resposta não for JSON, devolve um objeto vazio)
async function lerJson(resposta) {
    try {
        return await resposta.json();
    } catch (erro) {
        return {};
    }
}

// Pega a mensagem de erro da resposta. A API usa "erro"; o login (autenticacao.ts) usa "error".
function mensagemDaApi(dados, alternativa) {
    return dados.erro || dados.error || alternativa;
}

// Se a sessão expirou (401), limpa os dados locais e volta para o login
function tratarSessaoExpirada(resposta) {
    if (resposta.status !== 401) {
        return false;
    }

    localStorage.removeItem("usuarioLogado");
    localStorage.removeItem("token");
    window.location.replace("login.html");
    return true;
}

// Data de hoje no mesmo formato do campo de data (AAAA-MM-DD), para poder comparar
function dataDeHoje() {
    const hoje = new Date();
    const mes = String(hoje.getMonth() + 1).padStart(2, "0");
    const dia = String(hoje.getDate()).padStart(2, "0");

    return `${hoje.getFullYear()}-${mes}-${dia}`;
}

// Busca no banco (GET /projetos) os projetos em que o usuário logado pode cadastrar demandas
// (a API usa a sessão: o Administrador vê todos; o Líder só os projetos dele)
async function carregarProjetos() {
    try {
        const resposta = await chamarApi("/projetos");

        if (tratarSessaoExpirada(resposta)) {
            return;
        }

        const projetos = await lerJson(resposta);

        if (!resposta.ok) {
            preencherSelect(campoProjeto, [], "Erro ao carregar");
            mostrarResultado(false, mensagemDaApi(projetos, `Não foi possível carregar os projetos (erro ${resposta.status}).`));
            return;
        }

        if (projetos.length === 0) {
            preencherSelect(campoProjeto, [], "Nenhum projeto disponível");
            bloquearFormulario("Você não está vinculado a nenhum projeto, então não é possível cadastrar demandas.");
            return;
        }

        preencherSelect(campoProjeto, projetos, "Selecione...");
    } catch (erro) {
        preencherSelect(campoProjeto, [], "Erro ao carregar");
        mostrarResultado(false, "Não foi possível carregar os projetos. Verifique se o servidor está ligado (npm start).");
    }
}

// Busca os membros do projeto escolhido (GET /projetos/:id/usuarios) e coloca no select de responsável
async function carregarResponsaveis(idProjeto) {
    if (idProjeto === "") {
        preencherSelect(campoResponsavel, [], "Escolha o projeto primeiro");
        return;
    }

    preencherSelect(campoResponsavel, [], "Carregando...");

    try {
        const resposta = await chamarApi(`/projetos/${encodeURIComponent(idProjeto)}/usuarios`);

        if (tratarSessaoExpirada(resposta)) {
            return;
        }

        const usuarios = await lerJson(resposta);

        if (!resposta.ok) {
            throw new Error(mensagemDaApi(usuarios, "Erro ao carregar"));
        }

        // Se o usuário trocou de projeto enquanto esta resposta chegava, ignora a resposta antiga
        if (campoProjeto.value !== idProjeto) {
            return;
        }

        preencherSelect(campoResponsavel, usuarios, "Sem responsável por enquanto");
    } catch (erro) {
        preencherSelect(campoResponsavel, [], "Erro ao carregar");
    }
}

// Mostra os erros de validação devolvidos pela API (status 400): cada erro tem { campo, mensagem }
function mostrarErrosDaApi(erros) {
    erros.forEach(function (erro) {
        mostrarErro(erro.campo, erro.mensagem);
    });

    mostrarResultado(false, erros.map(function (erro) {
        return erro.mensagem;
    }));
}

// Confere os campos antes de enviar (a API confere tudo de novo)
// Devolve true se estiver tudo certo
function validarFormulario(dados) {
    let formValido = true;

    //Validar Título
    if (dados.titulo === "") {
        mostrarErro("titulo", "Escreva o título da demanda.");
        formValido = false;
    } else if (dados.titulo.length > TAMANHO_MAXIMO_TITULO) {
        mostrarErro("titulo", `O título pode ter no máximo ${TAMANHO_MAXIMO_TITULO} caracteres.`);
        formValido = false;
    }

    //Validar Descrição
    if (dados.descricao === "") {
        mostrarErro("descricao", "Escreva a descrição da demanda.");
        formValido = false;
    } else if (dados.descricao.length > TAMANHO_MAXIMO_DESCRICAO) {
        mostrarErro("descricao", `A descrição pode ter no máximo ${TAMANHO_MAXIMO_DESCRICAO} caracteres.`);
        formValido = false;
    }

    //Validar Tipo
    if (dados.tipo === "") {
        mostrarErro("tipo", "Escolha o tipo da demanda.");
        formValido = false;
    }

    //Validar Prioridade
    if (dados.prioridade === "") {
        mostrarErro("prioridade", "Escolha a prioridade da demanda.");
        formValido = false;
    }

    //Validar Projeto
    if (dados.projeto === "") {
        mostrarErro("projeto", "Escolha o projeto ao qual se refere essa demanda.");
        formValido = false;
    }

    //Validar Prazo de Finalização (opcional: pode ser definido agora ou depois, item 2.2.5)
    // O campo de data fica vazio se o texto digitado não for uma data completa
    if (dados.prazo === "" && campoPrazo.validity.badInput) {
        mostrarErro("prazo", "Data incompleta. Preencha o dia, o mês e o ano ou deixe o prazo em branco.");
        formValido = false;
    } else if (dados.prazo !== "" && dados.prazo < dataDeHoje()) {
        mostrarErro("prazo", "Escolha um prazo a partir de hoje.");
        formValido = false;
    }
    // Obs: se a data é feriado nacional quem verifica é a API (consultando a BrasilAPI)

    return formValido;
}

// Envia a demanda para a API (POST /demandas), que grava no banco de dados
async function enviarDemanda(event) {
    event.preventDefault();
    limparErros();

    const dados = {
        titulo: campoTitulo.value.trim(),
        descricao: campoDescricao.value.trim(),
        tipo: campoTipo.value,
        prioridade: campoPrioridade.value,
        projeto: campoProjeto.value,
        responsavel: campoResponsavel.value,
        prazo: campoPrazo.value
    };

    if (!validarFormulario(dados)) {
        return;
    }

    // O solicitante não vai no corpo: a API usa o usuário da sessão.
    // O status "Aberta" e as datas também são definidos pelo servidor.
    const novaDemanda = {
        titulo: dados.titulo,
        descricao: dados.descricao,
        tipo: dados.tipo,
        prioridade: dados.prioridade,
        idProjeto: Number(dados.projeto),
        idResponsavel: dados.responsavel === "" ? null : Number(dados.responsavel),
        prazo: dados.prazo === "" ? null : dados.prazo
    };

    // Desativa o botão enquanto envia, para não cadastrar a mesma demanda duas vezes
    botaoCadastrar.disabled = true;
    botaoCadastrar.textContent = "Cadastrando...";

    try {
        const resposta = await chamarApi("/demandas", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(novaDemanda)
        });

        if (tratarSessaoExpirada(resposta)) {
            return;
        }

        const resultado = await lerJson(resposta);

        if (resposta.status === 201) {
            mostrarSucesso(resultado);
            formulario.reset();
            preencherSelect(campoResponsavel, [], "Escolha o projeto primeiro");
        } else if (Array.isArray(resultado.erros)) {
            // 400: a API devolve a lista de erros de validação
            mostrarErrosDaApi(resultado.erros);
        } else {
            // 403, 500, 503...: a API devolve uma mensagem de erro
            mostrarResultado(false, mensagemDaApi(resultado, `Não foi possível cadastrar a demanda (erro ${resposta.status}).`));
        }
    } catch (erro) {
        mostrarResultado(false, "Não foi possível conectar à API. Verifique se o servidor está ligado (npm start).");
    } finally {
        botaoCadastrar.disabled = false;
        botaoCadastrar.textContent = "Cadastrar Demanda";
    }
}

// ---------- Ao abrir a página ----------
// Esconde o formulário até a sessão ser confirmada, para um Membro não ver o formulário piscando
async function iniciarPagina() {
    formulario.classList.add("d-none");

    // verificarAutenticacao vem do layout.js: consulta GET /sessao e,
    // se não houver login, já redireciona para a tela de login
    const usuarioLogado = await verificarAutenticacao();

    if (!usuarioLogado) {
        return;
    }

    if (!PERFIS_QUE_CADASTRAM.includes(usuarioLogado.perfil)) {
        bloquearFormulario("Seu perfil (Membro da Equipe) não tem permissão para cadastrar demandas. Apenas Administradores e Líderes de Projeto podem cadastrar.");
        return;
    }

    formulario.classList.remove("d-none");

    // Não deixa escolher no calendário uma data que já passou
    campoPrazo.min = dataDeHoje();

    // Quando trocar o projeto, atualiza a lista de responsáveis
    campoProjeto.addEventListener("change", function () {
        carregarResponsaveis(campoProjeto.value);
    });

    formulario.addEventListener("submit", enviarDemanda);

    await carregarProjetos();
}

iniciarPagina();
