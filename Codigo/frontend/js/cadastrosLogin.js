/*
    JS das telas de Login e de Cadastro de Usuário

    Autor: Sophia de Souza Fabri
*/

/*
    - Login: envia e-mail e senha para a API (POST /login) e confirma a sessão (GET /sessao).
    - Cadastro de usuário: tela exclusiva do Administrador. Envia nome, e-mail, senha e perfil
      para a API (POST /usuarios). A senha viaja só até a API, que guarda no banco apenas o hash.
*/

document.addEventListener('DOMContentLoaded', () => {

    // ----------------------------------------------------
    // CONFIGURAÇÃO DA API
    // ----------------------------------------------------

    const API_URL = 'http://localhost:3000';

    // Se o layout.js estiver trocando o endereço (ex: 127.0.0.1 -> localhost), não faz nada
    if (typeof redirecionandoEndereco !== 'undefined' && redirecionandoEndereco) {
        return;
    }

    // ----------------------------------------------------
    // FUNÇÕES AUXILIARES DE VALIDAÇÃO
    // ----------------------------------------------------

    // Mostra a mensagem de erro logo abaixo do campo e pinta a borda de vermelho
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

    // Remove a mensagem de erro do campo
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

    // Pelo menos 8 caracteres, com maiúscula, minúscula, número e símbolo
    function eSenhaForte(senha) {
        const re = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
        return re.test(senha);
    }

    // ----------------------------------------------------
    // FUNÇÕES DE FEEDBACK DA API (ERRO E SUCESSO)
    // ----------------------------------------------------

    function mostrarErroGeral(formulario, mensagem) {
        let elemento = document.getElementById('mensagemErroGeral');

        if (!elemento) {
            elemento = document.createElement('div');
            elemento.id = 'mensagemErroGeral';
            elemento.className = 'alert alert-danger mt-2';
            elemento.style.fontSize = '0.9em';
            elemento.style.marginBottom = '10px';

            formulario.prepend(elemento);
        }

        elemento.textContent = mensagem;
    }

    function mostrarSucessoGeral(formulario, mensagem) {
        let elemento = document.getElementById('mensagemSucessoGeral');

        if (!elemento) {
            elemento = document.createElement('div');
            elemento.id = 'mensagemSucessoGeral';
            elemento.className = 'alert alert-success mt-2';
            elemento.style.fontSize = '0.9em';
            elemento.style.marginBottom = '10px';

            formulario.prepend(elemento);
        }

        elemento.textContent = mensagem;
    }

    function limparMensagens() {
        const erro = document.getElementById('mensagemErroGeral');
        if (erro) erro.remove();

        const sucesso = document.getElementById('mensagemSucessoGeral');
        if (sucesso) sucesso.remove();
    }

    // Lê a resposta como JSON; se não for JSON, devolve um objeto vazio
    async function lerJson(resposta) {
        try {
            return await resposta.json();
        } catch {
            return {};
        }
    }

    // ----------------------------------------------------
    // 1. TELA DE CADASTRO DE USUÁRIO (somente Administrador)
    // ----------------------------------------------------

    const formCadastro = document.getElementById('formCadastro');

    if (formCadastro) {

        formCadastro.addEventListener('submit', async (e) => {

            e.preventDefault();
            limparMensagens();

            let valido = true;

            const nomeInput = document.getElementById('nome');
            const emailInput = document.getElementById('email');
            const perfilInput = document.getElementById('perfil');
            const senhaInput = document.getElementById('senha');
            const confirmaSenhaInput = document.getElementById('confirmaSenha');
            const botao = formCadastro.querySelector('[type="submit"]');

            if (!nomeInput.value.trim()) {
                mostrarErro(nomeInput, 'O nome é obrigatório.');
                valido = false;
            } else if (nomeInput.value.trim().length < 3) {
                mostrarErro(nomeInput, 'O nome deve ter pelo menos 3 caracteres.');
                valido = false;
            } else {
                limparErro(nomeInput);
            }

            if (!emailInput.value.trim()) {
                mostrarErro(emailInput, 'O e-mail é obrigatório.');
                valido = false;
            } else if (!eEmailValido(emailInput.value.trim())) {
                mostrarErro(emailInput, 'Digite um e-mail válido.');
                valido = false;
            } else {
                limparErro(emailInput);
            }

            if (!perfilInput.value) {
                mostrarErro(perfilInput, 'Escolha o perfil do usuário.');
                valido = false;
            } else {
                limparErro(perfilInput);
            }

            if (!senhaInput.value) {
                mostrarErro(senhaInput, 'A senha é obrigatória.');
                valido = false;
            } else if (!eSenhaForte(senhaInput.value)) {
                mostrarErro(senhaInput, 'A senha deve ter pelo menos 8 caracteres, letras maiúsculas, minúsculas, números e símbolos.');
                valido = false;
            } else {
                limparErro(senhaInput);
            }

            if (!confirmaSenhaInput.value) {
                mostrarErro(confirmaSenhaInput, 'Confirme a senha.');
                valido = false;
            } else if (confirmaSenhaInput.value !== senhaInput.value) {
                mostrarErro(confirmaSenhaInput, 'As senhas não coincidem.');
                valido = false;
            } else {
                limparErro(confirmaSenhaInput);
            }

            if (!valido) return;

            try {
                if (botao) {
                    botao.disabled = true;
                    botao.textContent = 'Cadastrando...';
                }

                // credentials: 'include' envia o cookie da sessão (a API só aceita Administrador)
                const resposta = await fetch(`${API_URL}/usuarios`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        nome: nomeInput.value.trim(),
                        email: emailInput.value.trim(),
                        perfil: perfilInput.value,
                        senha: senhaInput.value
                    })
                });

                const resultado = await lerJson(resposta);

                if (!resposta.ok) {
                    mostrarErroGeral(
                        formCadastro,
                        resultado.mensagem || resultado.erro || resultado.error || `Erro no cadastro (${resposta.status}). Tente novamente.`
                    );
                    return;
                }

                mostrarSucessoGeral(formCadastro, resultado.mensagem || 'Usuário cadastrado com sucesso!');
                formCadastro.reset();

            } catch (erro) {
                console.error('Erro ao realizar cadastro:', erro);
                mostrarErroGeral(
                    formCadastro,
                    'Não foi possível conectar ao servidor. Verifique se a API está em execução.'
                );
            } finally {
                if (botao) {
                    botao.disabled = false;
                    botao.textContent = 'Cadastrar usuário';
                }
            }

        });
    }

    // ----------------------------------------------------
    // 2. TELA DE LOGIN - INTEGRAÇÃO COM A API
    // ----------------------------------------------------

    const formLogin = document.getElementById('formLogin');

    if (formLogin) {

        const emailInput = document.getElementById('email');
        const senhaInput = document.getElementById('senha');
        const botao = formLogin.querySelector('[type="submit"]');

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

                // Se já existe uma sessão ativa, o layout.js redireciona para o Dashboard
                if (typeof verificarAutenticacao === 'function' && await verificarAutenticacao()) {
                    return;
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

                const resultado = await lerJson(resposta);

                // Verifica se o login foi realizado
                if (!resposta.ok) {
                    mostrarErroGeral(
                        formLogin,
                        resultado.mensagem ||
                        resultado.erro ||
                        resultado.error ||
                        `Falha na autenticação (${resposta.status}). Verifique seus dados.`
                    );
                    return;
                }

                // Confirma se a sessão foi criada corretamente (o cookie chegou ao navegador)
                const sessao = await fetch(`${API_URL}/sessao`, {
                    credentials: 'include',
                    cache: 'no-store'
                });

                const dadosSessao = await lerJson(sessao);

                if (!sessao.ok) {
                    mostrarErroGeral(
                        formLogin,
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
                    mostrarErroGeral(formLogin, 'A API não retornou os dados esperados do usuário.');
                    return;
                }

                // Mantém os dados do usuário para as telas mostrarem o que o perfil pode fazer
                // (quem garante as permissões é sempre a API, pela sessão)
                localStorage.removeItem('token');
                localStorage.setItem('usuarioLogado', JSON.stringify(usuario));

                // Redireciona para o Dashboard
                window.location.href = 'index.html';

            } catch (erro) {

                console.error('Erro ao realizar login:', erro);
                mostrarErroGeral(formLogin, 'Não foi possível conectar ao servidor. Verifique se a API está em execução.');

            } finally {

                // Restaura o botão
                if (botao) {
                    botao.disabled = false;
                    botao.textContent = 'Entrar na minha conta';
                }

            }

        });
    }

});
