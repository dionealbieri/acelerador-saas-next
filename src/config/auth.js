// Prazos e formato dos tokens de autenticação.
//
// Ficam aqui, e não soltos dentro das rotas, porque o mesmo valor aparece em
// dois lugares: no cálculo do `expiresAt` gravado no banco e no texto do
// email que informa o prazo ao usuário. Escritos à mão nos dois, divergem em
// silêncio — o email promete 24h enquanto o token morre em 1h.
//
// A unidade humana é a fonte da verdade (é ela que a copy cita); os valores
// em milissegundos são derivados dela.
export const authConfig = {
  confirmationTokenTtlHours: 24,
  otpTtlMinutes: 10,
  otpLength: 6,
  // Quantos palpites errados o código aceita antes de ser queimado. Seis
  // dígitos são 10^6 combinações — pouco para um endpoint aberto, então o
  // limite por token é o que torna o ataque caro sem depender de infra nova.
  // Ele não substitui o limite por IP (ver "Rate limiting" em
  // ENHANCEMENTS.md): impede adivinhar um código, não pedir códigos novos em
  // loop.
  otpMaxAttempts: 5,
  // Reset de senha: prazo curto de propósito. O link troca a senha e derruba
  // as sessões abertas, então vale mais que um de confirmação — quem perder o
  // prazo pede outro, que é justamente o fluxo que o link inaugura.
  passwordResetTokenTtlMinutes: 30,
  // Convite para organização: prazo mais longo que os outros porque quem
  // recebe pode precisar criar a conta antes de aceitar.
  inviteTokenTtlHours: 72,
  // Conta criada pelo admin (ROADMAP.md "Admin / backoffice de plataforma"):
  // mesmo prazo da confirmação de email, que este link substitui — consumir
  // ele é a prova de posse do endereço.
  accountSetupTokenTtlHours: 24,
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export const confirmationTokenTtlMs =
  authConfig.confirmationTokenTtlHours * HOUR_MS;

export const otpTtlMs = authConfig.otpTtlMinutes * MINUTE_MS;

export const passwordResetTokenTtlMs =
  authConfig.passwordResetTokenTtlMinutes * MINUTE_MS;

export const inviteTokenTtlMs = authConfig.inviteTokenTtlHours * HOUR_MS;

export const accountSetupTokenTtlMs =
  authConfig.accountSetupTokenTtlHours * HOUR_MS;
