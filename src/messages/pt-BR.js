// Catálogo de mensagens do locale padrão. Todo texto visível ao usuário mora
// aqui — nada de literal em componente ou rota (ver ROADMAP.md, "Identidade
// do produto centralizada + i18n").
//
// Para adicionar um idioma: copie este arquivo para `src/messages/<locale>.js`,
// traduza os valores (as chaves e os `{placeholders}` continuam iguais) e
// registre o locale em `src/lib/i18n.js` e no `i18n` do `next.config.mjs`.
//
// Nome do produto e afins não entram aqui: são identidade, não idioma —
// ficam em `src/config/site.js`.
const ptBR = {
  common: {
    name: "Nome",
    email: "Email",
    emailPlaceholder: "voce@empresa.com",
    password: "Senha",
    toggleTheme: "Alternar tema",
    close: "Fechar",
    // Texto só de leitor de tela, dentro dos componentes do shadcn — vem em
    // inglês do gerador e é sobrescrito localmente (ver ROADMAP.md).
    sidebar: {
      toggle: "Alternar sidebar",
      title: "Sidebar",
      description: "Exibe a navegação lateral em telas pequenas.",
    },
  },

  nav: {
    groupLabel: "Menu",
    expandSidebar: "Expandir sidebar",
    dashboard: "Dashboard",
    billing: "Billing",
    settings: "Configurações",
    comingSoon: "{title} (em breve)",
    account: {
      menuLabel: "Menu da conta",
      logout: "Sair da conta",
    },
  },

  dashboard: {
    title: "Dashboard",
    empty: "Adicione uma funcionalidade aqui",
  },

  admin: {
    title: "Painel administrativo",
    backToApp: "Voltar ao produto",
    nav: {
      dashboard: "Painel",
      users: "Usuários",
      plans: "Planos",
    },
    stats: {
      // "Ativo" é confirmado e não desativado — o mesmo critério do badge
      // e das ações da listagem de usuários.
      total: "Total de usuários",
      active: "Usuários ativos",
      inactive: "Usuários inativos",
    },
    users: {
      title: "Usuários",
      searchPlaceholder: "Buscar por email...",
      empty: "Nenhum usuário encontrado.",
      columns: {
        name: "Nome",
        email: "Email",
        status: "Status",
        plan: "Plano atual",
        renewsAt: "Renovação",
        confirmedAt: "Email confirmado em",
        lastLoginAt: "Último acesso",
        createdAt: "Criado em",
        actions: "Ações",
      },
      statusActive: "Ativo",
      statusInactive: "Inativo",
      notConfirmed: "Pendente",
      neverLoggedIn: "Nunca",
      // Sem organização: só a conta de admin de plataforma criada por
      // `npm run db:seed` cai aqui (ver ROADMAP.md "Fase 5.5 — Billing").
      noPlan: "—",
      // Plano sem ciclo de cobrança (grátis) ou assinatura ainda não
      // sincronizada — mesmo símbolo de "sem organização", motivo diferente.
      noRenewal: "—",
      actionsMenu: "Ações do usuário",
      resend: "Reenviar Reset de senha",
      resendSuccess: "Enviado.",
      resendFailed: "Não foi possível reenviar.",
      disable: "Desativar",
      disableFailed: "Não foi possível desativar.",
      enable: "Ativar",
      enableFailed: "Não foi possível ativar.",
      pagination: {
        previous: "Anterior",
        next: "Próxima",
        pageInfo: "Página {page} de {totalPages}",
      },
      create: {
        trigger: "Novo usuário",
        title: "Novo usuário",
        description:
          "Cria a conta e envia um link para a pessoa definir a senha.",
        submit: "Criar",
        submitting: "Criando...",
        success: "Conta criada — o link de acesso foi enviado.",
        duplicate: "Já existe uma conta com esse email.",
        failed: "Não foi possível criar a conta.",
      },
    },
    plans: {
      title: "Planos",
      empty: "Nenhum plano cadastrado.",
      free: "Grátis",
      statusActive: "Ativo",
      statusInactive: "Inativo",
      defaultBadge: "Padrão",
      actionsMenu: "Ações do plano",
      editTrigger: "Editar",
      activate: "Ativar",
      deactivate: "Desativar",
      makeDefault: "Tornar padrão",
      intervalLabel: {
        month: "Mensal",
        year: "Anual",
      },
      columns: {
        name: "Nome",
        price: "Preço",
        interval: "Intervalo",
        trial: "Trial (dias)",
        status: "Status",
        default: "Padrão",
        actions: "Ações",
      },
      validation: {
        key: "Use apenas letras minúsculas, números, hífen e underscore",
        priceCents: "O preço não pode ser negativo",
        intervalRequired: "Planos pagos precisam de um intervalo de cobrança",
      },
      fields: {
        key: "Chave",
        description: "Descrição",
        priceCents: "Preço (centavos)",
        currency: "Moeda",
        interval: "Intervalo",
        intervalNone: "Sem cobrança recorrente",
        intervalMonth: "Mensal",
        intervalYear: "Anual",
        trialDays: "Dias de teste grátis",
        features: "Features liberadas",
        featuresHint:
          "Uma por linha, no formato ação:recurso (ex.: read:example).",
        limits: "Limites",
        limitsHint:
          "Um por linha, no formato chave=valor (ex.: exampleItems=3). Omita a chave para deixar ilimitado.",
        active: "Ativo",
        isDefault: "Plano padrão",
      },
      create: {
        trigger: "Novo plano",
        title: "Novo plano",
        description: "Cria o plano e, se for pago, sincroniza com o Stripe.",
        submit: "Criar",
        submitting: "Criando...",
        duplicate: "Já existe um plano com essa chave.",
        failed: "Não foi possível criar o plano.",
      },
      edit: {
        title: "Editar plano",
        description:
          "Alterar o preço cria um novo preço no Stripe — quem já assina continua no anterior.",
        submit: "Salvar",
        submitting: "Salvando...",
        duplicate: "Já existe um plano com essa chave.",
        failed: "Não foi possível salvar o plano.",
      },
    },
  },

  organizations: {
    // Nome da organização criada junto com a conta, no signup. `{name}` é a
    // parte do email antes do @ — o usuário renomeia depois.
    defaultName: "Organização de {name}",
  },

  billing: {
    title: "Billing",
    // Sessão válida, mas sem organização ativa — hoje só acontece com a
    // conta de admin de plataforma criada por `npm run db:seed`, que não
    // passa pelo signup (ver src/pages/billing.js).
    noOrganization: "Esta conta não tem uma organização ativa.",
    checkoutBanner: {
      success: "Assinatura confirmada!",
      cancel: "Checkout cancelado — nenhuma cobrança foi feita.",
    },
    currentPlan: {
      title: "Plano atual",
      description: "O plano e o status da assinatura da sua organização.",
      priceLabel: "{price} por {interval}",
      intervalMonth: "mês",
      intervalYear: "ano",
      statusFree: "Gratuito",
      statusTrialing: "Período de teste",
      statusActive: "Ativa",
      statusPastDue: "Pagamento pendente",
      statusCanceled: "Cancelada",
      statusIncomplete: "Incompleta",
      statusUnpaid: "Não paga",
      pastDueWarning:
        "O último pagamento falhou — atualize sua forma de pagamento para não perder o acesso.",
      trialEndsAt: "Período de teste termina em {date}.",
      currentPeriodEnd: "Renova em {date}.",
    },
    changePlan: {
      title: "Trocar de plano",
      description:
        "Assine um plano pago ou troque para outro a qualquer momento.",
      currentBadge: "Atual",
      free: "Grátis",
      submitting: "Redirecionando...",
      switchPlan: "Assinar",
      failed: "Não foi possível iniciar o checkout.",
    },
    managePortal: {
      title: "Gerenciar cobrança",
      description: "Forma de pagamento, faturas e cancelamento da assinatura.",
      button: "Gerenciar cobrança",
      submitting: "Redirecionando...",
      noBillingAccountYet: "Disponível depois da primeira assinatura paga.",
      failed: "Não foi possível abrir o portal de cobrança.",
    },
  },

  auth: {
    validation: {
      email: "Email inválido",
      passwordMin: "A senha precisa ter pelo menos {min} caracteres",
      otpLength: "O código tem {length} dígitos",
      required: "Campo obrigatório",
    },

    login: {
      title: "Entrar",
      description: "Escolha como você quer entrar na sua conta.",
      tabPassword: "Senha",
      tabCode: "Código",
      submit: "Entrar",
      submitting: "Entrando...",
      unconfirmed:
        "Confirme seu email antes de entrar — verifique sua caixa de entrada.",
      disabled: "Sua conta foi desativada. Entre em contato com o suporte.",
      invalidCredentials: "Email ou senha inválidos.",
      forgotPassword: "Esqueci minha senha",
      // Só aparece depois do 403 de conta não confirmada — é a saída do beco
      // sem saída (ROADMAP.md, Fase 4.5), oferecida no momento em que a
      // pessoa esbarra nele, não como link permanente na tela de login.
      resendConfirmation: "Reenviar email de confirmação",
      resendingConfirmation: "Enviando...",
      // Condicional pelo mesmo motivo do "esqueci minha senha": a API responde
      // 200 para qualquer endereço, e a tela não pode afirmar mais que isso.
      confirmationResent:
        "Se a conta existir e ainda não estiver confirmada, enviamos um novo link para {email}.",
      footerQuestion: "Não tem uma conta?",
      footerAction: "Cadastre-se",
      otp: {
        send: "Enviar código",
        sending: "Enviando...",
        // `{email}` recebe um nó React aqui (ver `t.rich`) — mantenha o
        // placeholder no meio da frase ao traduzir.
        sentTo:
          "Se {email} estiver cadastrado, enviamos um código de {length} dígitos por email.",
        codeLabel: "Código",
        verify: "Verificar",
        verifying: "Verificando...",
        useAnotherEmail: "Usar outro email",
        // Cobre também o código queimado por tentativas erradas demais: a API
        // responde 401 nos três casos de propósito (ver otp/verify.js), então
        // a frase precisa apontar a saída sem afirmar qual deles ocorreu.
        invalidCode: "Código inválido ou expirado. Peça um novo código.",
      },
    },

    signup: {
      title: "Criar conta",
      description: "Preencha os dados abaixo para começar.",
      submit: "Criar conta",
      submitting: "Criando conta...",
      emailTaken: "Esse email já está cadastrado.",
      failed: "Não foi possível criar sua conta.",
      footerQuestion: "Já tem uma conta?",
      footerAction: "Entrar",
      sent: {
        title: "Confirme seu email",
        body: "Enviamos um link de confirmação para {email}. Clique nele para ativar sua conta e entrar.",
      },
    },

    forgotPassword: {
      title: "Esqueci minha senha",
      description: "Enviaremos um link para você criar uma nova senha.",
      submit: "Enviar link",
      submitting: "Enviando...",
      backToLogin: "Voltar para o login",
      sent: {
        title: "Verifique seu email",
        // `{email}` recebe um nó React aqui (ver `useRichTranslations`). A
        // condicional ("se estiver cadastrado") é proposital: a API responde
        // igual para email conhecido e desconhecido, e a tela não pode
        // afirmar mais do que a resposta diz.
        body: "Se {email} estiver cadastrado, enviamos um link para redefinir sua senha. O link expira em {minutes} minutos.",
      },
    },

    resetPassword: {
      title: "Nova senha",
      description: "Escolha a senha que você vai usar para entrar.",
      newPassword: "Nova senha",
      submit: "Redefinir senha",
      submitting: "Redefinindo...",
      success:
        "Senha redefinida! Por segurança, as sessões abertas na sua conta foram encerradas.",
      successAction: "Ir para o login",
      invalid: "Link inválido ou já utilizado.",
      expired: "Este link expirou.",
      failed: "Não foi possível redefinir sua senha.",
      errorAction: "Pedir um novo link",
    },

    settings: {
      title: "Configurações da conta",
      profile: {
        title: "Perfil",
        description: "Como seu nome aparece para o restante da equipe.",
        submit: "Salvar",
        submitting: "Salvando...",
        success: "Nome atualizado.",
        failed: "Não foi possível atualizar seu nome.",
      },
      password: {
        title: "Senha",
        description:
          "Trocar a senha encerra as sessões abertas nos outros dispositivos.",
        currentPassword: "Senha atual",
        newPassword: "Nova senha",
        submit: "Trocar senha",
        submitting: "Trocando...",
        success: "Senha atualizada.",
        wrongPassword: "Senha atual incorreta.",
        failed: "Não foi possível trocar sua senha.",
      },
      sessions: {
        title: "Sessões",
        description:
          "Encerra o acesso em todos os outros dispositivos. Você continua conectado aqui.",
        submit: "Encerrar outras sessões",
        submitting: "Encerrando...",
        success: "As outras sessões foram encerradas.",
        failed: "Não foi possível encerrar as sessões.",
      },
      danger: {
        title: "Excluir conta",
        description:
          "Apaga sua conta e os dados ligados a ela. A ação não pode ser desfeita — confirme com sua senha.",
        submit: "Excluir minha conta",
        submitting: "Excluindo...",
        wrongPassword: "Senha incorreta.",
        // `{organizations}` recebe os nomes separados por vírgula. É o 409 do
        // DELETE /api/auth/me: a conta é a única owner de uma organização em
        // que ainda há gente dentro.
        blocked:
          "Você é a única pessoa responsável por {organizations}. Remova os outros membros ou passe a posse antes de excluir sua conta.",
        failed: "Não foi possível excluir sua conta.",
      },
    },

    confirm: {
      title: "Confirmação de conta",
      loading: "Confirmando sua conta...",
      success: "Conta confirmada! Você já pode entrar.",
      successAction: "Ir para o login",
      error: "Link de confirmação inválido ou expirado.",
      errorAction: "Voltar para o login",
    },

    accountSetup: {
      title: "Defina sua senha",
      description: "Escolha a senha que você vai usar para entrar.",
      newPassword: "Nova senha",
      submit: "Definir senha",
      submitting: "Salvando...",
      success: "Senha definida! Você já pode entrar.",
      successAction: "Ir para o login",
      invalid: "Link inválido ou já utilizado.",
      expired: "Este link expirou.",
      failed: "Não foi possível definir sua senha.",
      // Sem "pedir um novo link" de autoatendimento — quem convidou é quem
      // reenvia (ver /admin/usuários), então o caminho aqui é suporte.
      contactSupport: "Fale com {supportEmail} para receber um novo link.",
    },
  },

  // Copy resolvida no servidor, no envio (`src/pages/api/auth/*`). Os prazos
  // citados vêm de `src/config/auth.js` — não escreva o número no texto.
  emails: {
    confirmAccount: {
      subject: "Confirme sua conta",
      body: "Confirme sua conta acessando o link abaixo:\n\n{url}\n\nEste link expira em {hours} horas.",
    },
    resetPassword: {
      subject: "Redefinição de senha",
      body: "Recebemos um pedido para redefinir sua senha. Escolha uma nova acessando o link abaixo:\n\n{url}\n\nEste link expira em {minutes} minutos e encerra as sessões abertas na sua conta.\n\nSe não foi você, ignore este email — sua senha continua a mesma.",
    },
    otpLogin: {
      subject: "Seu código de acesso",
      body: "Seu código de acesso é: {code}\n\nO código expira em {minutes} minutos.",
    },
    organizationInvite: {
      subject: "Convite para {organization}",
      body: "Você foi convidado para participar de {organization}.\n\nAceite o convite acessando o link abaixo:\n\n{url}\n\nSe você ainda não tem conta, crie uma com este mesmo email antes de aceitar.\n\nEste convite expira em {hours} horas.",
    },
    accountSetup: {
      subject: "Sua conta foi criada",
      body: "Uma conta foi criada para você. Defina sua senha para começar a usar:\n\n{url}\n\nEste link expira em {hours} horas.",
    },
  },

  errors: {
    backHome: "Voltar para o início",
    notFound: {
      title: "Página não encontrada",
      description: "O endereço que você acessou não existe ou foi movido.",
    },
    serverError: {
      title: "Algo deu errado",
      description:
        "Ocorreu um erro inesperado no servidor. Tente novamente em instantes.",
    },
  },
};

export default ptBR;
