/*
    Autenticação e sessões do servidor (login obrigatório nas rotas)

    Autor: João Felipe Bodo Pinheiro
*/

import { Request, Response, NextFunction } from "express";
import { getConn } from "./db";

// Define o dado armazenado na sessão conforme o exemplo da Aula 11.
export interface UsuarioSessao {
    id: number;
    nome: string;
    email: string;
    perfil: string;
    ativo: string;
}

declare module "express-session" {
    interface SessionData {
        usuario?: UsuarioSessao;
    }
}

export const nomeCookie = "pi25.sid";
export const perfis = ["Administrador", "Lider de Projeto", "Membro da Equipe"];

// Regenera a sessão após autenticar e aguarda a gravação antes da resposta.
export function iniciarSessao(req: Request, usuario: UsuarioSessao): Promise<void> {
    return new Promise((resolve, reject) => {
        req.session.regenerate((erro) => {
            if (erro) { reject(erro); return; }
            req.session.usuario = usuario;
            req.session.save((erro) => {
                if (erro) reject(erro);
                else resolve();
            });
        });
    });
}

// Destrói a sessão no servidor e remove o cookie do navegador.
export function encerrarSessao(req: Request, res: Response): Promise<void> {
    return new Promise((resolve, reject) => {
        req.session.destroy((erro) => {
            if (erro) { reject(erro); return; }
            res.clearCookie(nomeCookie, { httpOnly: true, sameSite: "lax", path: "/", secure: false });
            resolve();
        });
    });
}

// O perfil vem da sessão validada pelo servidor, nunca do localStorage.
// Consulta novamente o usuário para respeitar mudanças de perfil ou desativação.
export async function exigirLogin(req: Request, res: Response, next: NextFunction) {
    res.set("Cache-Control", "no-store");
    const usuario = req.session.usuario;
    if (!usuario) {
        res.status(401).json({ error: "Faça login para continuar." });
        return;
    }
    let conn;
    try {
        conn = await getConn();
        const resultado = await conn.execute<UsuarioSessao>(
            `SELECT ID_USUARIO AS "id", NOME AS "nome", EMAIL AS "email",
                    PERFIL AS "perfil", ATIVO AS "ativo"
             FROM USUARIOS WHERE ID_USUARIO = :id AND ATIVO = 'S'`, { id: usuario.id });
        const atual = resultado.rows?.[0];
        if (!atual) {
            delete req.session.usuario;
            res.status(401).json({ error: "Sessão inválida." });
            return;
        }
        if (!perfis.includes(atual.perfil)) {
            res.status(403).json({ error: "Perfil sem permissão para consultar demandas." });
            return;
        }
        // Mantém o contrato usado pelas rotas existentes, inclusive as de detalhes.
        res.locals.usuario = atual;
    } catch (erro) {
        next(erro);
        return;
    } finally {
        if (conn) {
            try { await conn.close(); }
            catch (erro) { console.error("Erro ao fechar conexão:", erro); }
        }
    }
    next();
}
