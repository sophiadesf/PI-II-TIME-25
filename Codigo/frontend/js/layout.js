/*
    JS que carrega o menu e a barra superior em todas as telas

    Autor: Sophia Dalla Bernardina Lopes
*/

const titulos = {
    "login.html": "Login",
    "cadastro.html": "Cadastrar Usuário",
    "index.html": "Dashboard",
    "listademandas.html": "Lista de Demandas",
    "novademanda.html": "Nova Demanda",
    "detalhesdemanda.html": "Detalhes da Demanda"
};

// Nome do arquivo da página atual. Em http://localhost:3000/ (sem arquivo) é o Dashboard.
const pagina = window.location.pathname.split("/").pop() || "index.html";

// Telas que podem ser abertas sem login
const paginasPublicas = ["login.html"];

// Telas exclusivas do Administrador (a API também confere o perfil em cada requisição)
const paginasAdministrador = ["cadastro.html"];
let consultaSessao;

// O cookie SameSite=Lax exige o mesmo site no frontend e na API.
// O Live Server pode abrir 127.0.0.1 por padrão; normalize para localhost.
// Arquivos abertos diretamente (file://) precisam de um servidor HTTP.
function normalizarEndereco() {
    const url = new URL(window.location.href);
    if (url.protocol === "file:") {
        alert("Abra o sistema pelo servidor: http://localhost:3000");
        return true;
    }
    if (url.hostname === "127.0.0.1" || url.hostname === "[::1]") {
        url.hostname = "localhost";
        window.location.replace(url.href);
        return true;
    }
    return false;
}

const redirecionandoEndereco = normalizarEndereco();

// O servidor identifica a sessão pelo cookie HttpOnly (Aula 11).
// O localStorage continua disponível para as outras telas do projeto, mas não autoriza consultas.
function verificarAutenticacao() {
    if (redirecionandoEndereco) return Promise.resolve(null);
    if (!consultaSessao) {
        consultaSessao = (async function () {
            try {
                const resposta = await fetch("http://localhost:3000/sessao", {
                    credentials: "include",
                    cache: "no-store"
                });

                if (resposta.status === 401 || resposta.status === 403) {
                    localStorage.removeItem("usuarioLogado");
                    localStorage.removeItem("token");
                    if (!paginasPublicas.includes(pagina)) {
                        window.location.replace("login.html");
                    }
                    return null;
                }

                if (!resposta.ok) throw new Error("Falha ao consultar sessão");
                const dados = await resposta.json();
                const usuario = dados.usuario;
                localStorage.setItem("usuarioLogado", JSON.stringify(usuario));

                // Quem já está logado não precisa ver o login, e quem não é Administrador
                // não pode abrir as telas exclusivas dele
                if (paginasPublicas.includes(pagina) ||
                    (paginasAdministrador.includes(pagina) && usuario.perfil !== "Administrador")) {
                    window.location.replace("index.html");
                }
                return usuario;
            } catch (erro) {
                console.error("Erro ao consultar sessão:", erro);
                if (!paginasPublicas.includes(pagina)) {
                    const aviso = document.createElement("div");
                    aviso.className = "alert alert-danger m-3";
                    aviso.setAttribute("role", "alert");
                    aviso.textContent = "Não foi possível confirmar a sessão. Verifique a API em http://localhost:3000/status e recarregue a página.";
                    if (document.body) document.body.prepend(aviso);
                }
                return null;
            }
        })();
    }
    return consultaSessao;
}

function pegarIdUsuarioLogado() {
    try {
        const usuario = JSON.parse(localStorage.getItem("usuarioLogado") || "null");
        return usuario?.id || usuario?.ID || null;
    } catch (erro) {
        return null;
    }
}

function protegerPagina() {
    return verificarAutenticacao();
}

// O layout é carregado após o DOM, inclusive nas páginas que importam este script no head.
async function carregarLayout() {
    if (redirecionandoEndereco) return;
    const topbar = document.getElementById("topbar");
    const menu = document.getElementById("menu");
    const sessao = protegerPagina();

    if (topbar) {
        try {
            const resposta = await fetch("topbar.html");
            if (!resposta.ok) throw new Error("Falha ao carregar topbar");
            topbar.innerHTML = await resposta.text();
            document.getElementById("topbar-titulo").textContent = titulos[pagina] || "Sistema";

            const usuario = await sessao;
            const botaoLogin = document.getElementById("linkLogin");
            const botaoLogout = document.getElementById("btnLogout");
            const identificacao = document.getElementById("topbar-usuario");
            botaoLogin.style.display = usuario ? "none" : "inline-flex";
            botaoLogout.style.display = usuario ? "inline-flex" : "none";

            if (usuario) {
                // Formata os nomes dos perfis para exibição na Topbar.
                const perfis = {
                    "Administrador": "Administrador",
                    "Lider de Projeto": "Líder",
                    "Membro da Equipe": "Membro"
                };
                const perfil = perfis[usuario.perfil] || usuario.perfil;
                identificacao.textContent = `${usuario.nome} | ${perfil}`;
                identificacao.title = identificacao.textContent;
                identificacao.hidden = false;
            }
        } catch (erro) {
            console.error("Erro ao carregar topbar:", erro);
        }
    }

    if (menu) {
        try {
            const resposta = await fetch("menu.html");

            if (!resposta.ok) {
                throw new Error("Falha ao carregar menu");
            }

            menu.innerHTML = await resposta.text();

            // Aguarda a confirmação da sessão do usuário.
            const usuario = await sessao;

            // Perfis autorizados a cadastrar demandas.
            const perfisQueCadastram = [
                "Administrador",
                "Lider de Projeto"
            ];

            const botaoNovaDemanda = document.getElementById("btnNovaDemanda");

            // Exibe o botão apenas para os perfis autorizados.
            if (botaoNovaDemanda && usuario) {
                if (perfisQueCadastram.includes(usuario.perfil)) {
                    botaoNovaDemanda.classList.remove("d-none");
                }
            }

            // Exibe a opção de cadastrar usuários apenas para o Administrador.
            const linkCadastroUsuario = document.getElementById("linkCadastroUsuario");
            if (linkCadastroUsuario && usuario && usuario.perfil === "Administrador") {
                linkCadastroUsuario.classList.remove("d-none");
            }

            // Destaca a opção correspondente à página atual.
            menu.querySelectorAll(".menu-item").forEach(function (item) {
                if (item.getAttribute("href") === pagina) {
                    item.classList.add("active");
                }
            });

        } catch (erro) {
            console.error("Erro ao carregar menu:", erro);
        }
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", carregarLayout);
} else {
    carregarLayout();
}

// Função para realizar o logout
document.addEventListener("click", async function(event) {

    const botaoLogout = event.target.closest("#btnLogout");

    if (botaoLogout) {
        event.preventDefault();

        // Encerra a sessão no servidor antes de remover os dados locais.
        try {
            const resposta = await fetch("http://localhost:3000/logout", {
                method: "POST", credentials: "include"
            });
            if (!resposta.ok) throw new Error("Falha ao encerrar sessão");
        } catch (erro) {
            alert("Não foi possível encerrar a sessão no servidor. Tente novamente.");
            return;
        }

        // Remove os dados do usuário e o token
        localStorage.removeItem("usuarioLogado");
        localStorage.removeItem("token");

        // Redireciona para a tela de Login
        window.location.replace("login.html");
    }

});
