
/*
    JS da tela de Login.

    Autor: Sophia de Souza Fabri
*/

document.addEventListener('DOMContentLoaded', () => {

    // ----------------------------------------------------
    // CONFIGURAÇÃO DA API
    // ----------------------------------------------------

    const API_URL = 'http://localhost:3000';

    if (typeof redirecionandoEndereco !== 'undefined' && redirecionandoEndereco) {
        return;
    }

    // ----------------------------------------------------
    // ELEMENTOS DA TELA
    // ----------------------------------------------------

    const formLogin = document.getElementById('formLogin');

    if (!formLogin) {
        return;
    }

    const emailInput = document.getElementById('email');
    const senhaInput = document.getElementById('senha');
    const botao = formLogin.querySelector('[type="submit"]');

    // ----------------------------------------------------
    // FUNÇÕES AUXILIARES
    // ----------------------------------------------------

    function mostrarErro(input, mensagem) {
        let erroDiv = input.nextElementSibling;

        if (!erroDiv || !erroDiv.classList.contains('erro-mensagem')) {
            erroDiv = document.createElement('div');
            erroDiv.className = 'erro-mensagem';
            erroDiv.style.color = '#dc3545';
            erroDiv.style.fontSize = '0.85em';
            erroDiv.style.marginTop = '4px';

            input.parentNode.insertBefore(erroDiv, input.nextSibling);
        }

        erroDiv.textContent = mensagem;
        input.style.borderColor = '#dc3545';
    }

    function limparErro(input) {
        const erroDiv = input.nextElementSibling;

        if (erroDiv && erroDiv.classList.contains('erro-mensagem')) {
            erroDiv.remove();
        }

        input.style.borderColor = '#ccc';
    }

    function eEmailValido(email) {
        const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(email);
    }

    function mostrarErroGeral(mensagem) {
        let elemento = document.getElementById('mensagemErroGeral');

        if (!elemento) {
            elemento = document.createElement('div');
            elemento.id = 'mensagemErroGeral';
            elemento.className = 'alert alert-danger mt-2';
            elemento.style.color = '#dc3545';
            elemento.style.fontSize = '0.9em';
            elemento.style.marginBottom = '10px';

            formLogin.prepend(elemento);
        }

        elemento.textContent = mensagem;
    }

    function limparMensagens() {
        const erro = document.getElementById('mensagemErroGeral');

        if (erro) {
            erro.remove();
        }
    }

    // ----------------------------------------------------
    // LOGIN - INTEGRAÇÃO COM A API
    // ----------------------------------------------------

    formLogin.addEventListener('submit', async (e) => {

        e.preventDefault();
        limparMensagens();

        let valido = true;

        // Validação do e-mail
        if (!emailInput.value.trim()) {
            mostrarErro(emailInput, 'O e-mail é obrigatório.');
            valido = false;
        } else if (!eEmailValido(emailInput.value.trim())) {
            mostrarErro(emailInput, 'Digite um e-mail válido.');
            valido = false;
        } else {
            limparErro(emailInput);
        }

        // Validação da senha
        if (!senhaInput.value) {
            mostrarErro(senhaInput, 'A senha é obrigatória.');
            valido = false;
        } else {
            limparErro(senhaInput);
        }

        if (!valido) {
            return;
        }

        try {

            // Desabilita o botão enquanto o login é realizado
            if (botao) {
                botao.disabled = true;
                botao.textContent = 'Entrando...';
            }

            // Verifica se já existe uma sessão ativa
            if (typeof verificarAutenticacao === 'function') {
                const usuarioLogado = await verificarAutenticacao();

                if (usuarioLogado) {
                    return;
                }
            }

            // Envia os dados para a API
            const resposta = await fetch(`${API_URL}/login`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    email: emailInput.value.trim(),
                    senha: senhaInput.value
                })
            });

            const resultado = await resposta.json();

            // Verifica se o login foi realizado
            if (!resposta.ok) {
                mostrarErroGeral(
                    resultado.mensagem ||
                    resultado.erro ||
                    resultado.error ||
                    `Falha na autenticação (${resposta.status}). Verifique seus dados.`
                );

                return;
            }

            // Confirma se a sessão foi criada corretamente
            const sessao = await fetch(`${API_URL}/sessao`, {
                credentials: 'include',
                cache: 'no-store'
            });

            const dadosSessao = await sessao.json();

            // Verifica se o servidor reconheceu a sessão
            if (!sessao.ok) {
                mostrarErroGeral(
                    dadosSessao.mensagem ||
                    dadosSessao.erro ||
                    dadosSessao.error ||
                    `Não foi possível confirmar a sessão (${sessao.status}).`
                );

                return;
            }

            // Obtém os dados do usuário autenticado
            const usuario = dadosSessao.usuario;

            if (!usuario || (!usuario.id && !usuario.ID)) {
                mostrarErroGeral(
                    'A API não retornou os dados esperados do usuário.'
                );

                return;
            }

            // Mantém os dados do usuário para compatibilidade com o layout
            localStorage.removeItem('token');
            localStorage.setItem('usuarioLogado', JSON.stringify(usuario));

            // Redireciona para o Dashboard
            window.location.href = 'index.html';

        } catch (erro) {

            console.error('Erro ao realizar login:', erro);

            mostrarErroGeral(
                'Não foi possível conectar ao servidor. Verifique se a API está em execução.'
            );

        } finally {

            // Restaura o botão
            if (botao) {
                botao.disabled = false;
                botao.textContent = 'Entrar na minha conta';
            }

        }

    });

});
