import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clienteAdmin, clienteDoUsuario, clientePublico } from "../../backend/db/supabase.js";

const ENV = {
  SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste",
};

describe("backend/db/supabase.js", () => {
  it("cria os clientes quando as variáveis existem", () => {
    assert.equal(typeof clientePublico(ENV).from, "function");
    assert.equal(typeof clienteDoUsuario(ENV, "jwt").from, "function");
    assert.equal(typeof clienteAdmin({ ...ENV, SUPABASE_SECRET_KEY: "sb_secret_teste" }).from, "function");
  });

  it("explica qual variável falta, em vez de falhar com erro genérico", () => {
    assert.throws(() => clientePublico({}), /SUPABASE_URL não configurada/);
    assert.throws(() => clienteAdmin(ENV), /SUPABASE_SECRET_KEY não configurada/);
  });
});
