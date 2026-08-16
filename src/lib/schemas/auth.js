import { z } from "zod";

import { authConfig } from "@/config/auth";

const PASSWORD_MIN_LENGTH = 8;

// Fábrica em vez de constantes exportadas: as mensagens de erro são texto
// visível ao usuário, então precisam do tradutor do locale ativo — que só
// existe em tempo de render (`useTranslations`), não em tempo de import.
//
// A regra em si continua num lugar só, compartilhada por login e signup, para
// a checagem do cliente não divergir do que a API valida no servidor.
export function createAuthSchemas(t) {
  // Trim/lowercase antes de validar, não depois: `z.email()` sozinho rejeita
  // um " user@example.com " colado como malformado, então o formulário
  // barraria o envio sem nunca chegar à normalização da API
  // (src/lib/email.js). O pipe também entrega ao `onSubmit` o endereço já
  // canônico.
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email(t("auth.validation.email")));

  const password = z
    .string()
    .min(
      PASSWORD_MIN_LENGTH,
      t("auth.validation.passwordMin", { min: PASSWORD_MIN_LENGTH })
    );

  // Trim only, sem `.min` extra além do "obrigatório" — não há regra de
  // formato para nome de pessoa (tamanho, caracteres) que não vire falso
  // positivo para algum nome real.
  const name = z.string().trim().min(1, t("auth.validation.required"));

  // Formato do código vem do config, junto de quem o gera
  // (`src/pages/api/auth/otp/request.js`).
  const code = z
    .string()
    .regex(
      new RegExp(`^\\d{${authConfig.otpLength}}$`),
      t("auth.validation.otpLength", { length: authConfig.otpLength })
    );

  return {
    // Expostos além dos objetos montados abaixo — `createAdminSchemas`
    // (src/lib/schemas/admin.js) reusa estas mesmas regras em vez de
    // duplicar o trim/lowercase/pipe.
    email,
    name,
    loginPassword: z.object({ email, password }),
    otpRequest: z.object({ email }),
    otpVerify: z.object({ email, code }),
    signup: z.object({ name, email, password }),
    // Tela de configurações: só o nome, sem senha — trocar senha e excluir
    // conta já têm seus próprios formulários, cada um com sua prova
    // (senha atual) quando precisa.
    profileUpdate: z.object({ name }),
    // Só o email: a tela de "esqueci minha senha" pede o endereço, e a nova
    // senha é escolhida depois, já com o token do link em mãos.
    passwordForgot: z.object({ email }),
    passwordReset: z.object({ password }),
    // A senha atual não passa pela regra de tamanho mínimo: ela já existe, e
    // uma conta criada antes da regra atual seria barrada de trocar justamente
    // a senha fraca que a regra quer eliminar. Quem julga é o servidor.
    passwordChange: z.object({
      currentPassword: z.string().min(1, t("auth.validation.required")),
      password,
    }),
    accountDelete: z.object({
      currentPassword: z.string().min(1, t("auth.validation.required")),
    }),
  };
}
