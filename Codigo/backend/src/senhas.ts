/*
    Criptografia das senhas dos usuários (hash com bcrypt)

    Autor: Pedro Tafner
*/

/*
    Funcionalidade extra (fora do escopo do Documento de Visão): as senhas nunca
    são gravadas em texto no banco. Antes de salvar, a senha passa pelo bcrypt
    (biblioteca bcryptjs), que gera um "hash": um texto embaralhado, de mão única,
    do qual não dá para voltar à senha original.

    Exemplo de hash gravado na coluna USUARIOS.SENHA:
        $2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy
         |  |  |____________________________________________________|
         |  |   salt (22 caracteres) + hash da senha (31 caracteres)
         |  custo (10 = 2^10 rodadas, deixa ataques de força bruta lentos)
         versão do algoritmo

    O "salt" é aleatório e fica dentro do próprio hash. Por isso, duas pessoas com a
    mesma senha têm hashes diferentes no banco, e o login usa bcrypt.compare()
    em vez de comparar textos.
*/

import bcrypt from "bcryptjs";

// Custo do bcrypt: quanto maior, mais lento (e mais seguro) é gerar e conferir o hash.
// 10 é o valor recomendado pela biblioteca para uso geral.
const CUSTO_HASH = 10;

// O bcrypt só considera os primeiros 72 bytes da senha; acima disso ele ignora o resto.
// Recusamos senhas maiores para que dois textos diferentes não virem a mesma senha.
export function senhaMuitoLonga(senha: string): boolean {
    return bcrypt.truncates(senha);
}

// Confere se o texto gravado no banco já é um hash do bcrypt (começa com $2a$, $2b$ ou $2y$)
export function ehHash(valorGravado: string): boolean {
    return /^\$2[aby]\$\d{2}\$.{53}$/.test(valorGravado);
}

// Gera o hash que será gravado no banco no lugar da senha
export async function gerarHash(senha: string): Promise<string> {
    return bcrypt.hash(senha, CUSTO_HASH);
}

// Confere a senha digitada no login com o hash guardado no banco
export async function conferirSenha(senhaDigitada: string, hashGravado: string): Promise<boolean> {
    return bcrypt.compare(senhaDigitada, hashGravado);
}
