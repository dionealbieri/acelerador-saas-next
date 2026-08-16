import { z } from "zod";

import { createAuthSchemas } from "@/lib/schemas/auth";

// Fábrica pelo mesmo motivo de `createAuthSchemas`: as mensagens de erro
// dependem do tradutor do locale ativo.
export function createAdminSchemas(t) {
  const { email, name } = createAuthSchemas(t);

  return {
    createUser: z.object({ name, email }),
  };
}
