/*
    Script que criptografa as senhas antigas gravadas em texto no banco

    Autor: Pedro Tafner
*/

/*
    Como usar (dentro de Codigo/backend):
        npm run hash-senhas

    O script procura na tabela USUARIOS as senhas que ainda não são hash do bcrypt
    (por exemplo, as que vieram de uma versão antiga do dados.sql) e troca cada uma
    pelo hash dela. Pode ser executado mais de uma vez: senhas que já são hash são ignoradas.
*/

import { initPool, getConn, closePool } from "../db";
import { gerarHash, ehHash } from "../senhas";

async function criptografarSenhas() {
    await initPool();
    const conexao = await getConn();

    try {
        const resultado = await conexao.execute<{ id: number; email: string; senha: string }>(
            `SELECT ID_USUARIO AS "id", EMAIL AS "email", SENHA AS "senha" FROM USUARIOS`
        );

        // Fica só com as senhas que ainda estão em texto
        const pendentes = (resultado.rows || []).filter((usuario) => !ehHash(usuario.senha));

        for (const usuario of pendentes) {
            await conexao.execute(
                "UPDATE USUARIOS SET SENHA = :hash WHERE ID_USUARIO = :id",
                { hash: await gerarHash(usuario.senha), id: usuario.id }
            );
            console.log(`Senha criptografada: ${usuario.email}`);
        }

        // Grava tudo de uma vez (se algo falhar no meio, nada é alterado)
        await conexao.commit();
        console.log(pendentes.length === 0
            ? "Todas as senhas já estavam criptografadas."
            : `${pendentes.length} senha(s) criptografada(s).`);
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally {
        await conexao.close();
        await closePool();
    }
}

criptografarSenhas().catch((erro) => {
    console.error("Falha ao criptografar as senhas:", erro instanceof Error ? erro.message : erro);
    process.exit(1);
});
