import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { json, erro, lerJson } from "../../backend/http.js";
import { onRequestGet } from "../../functions/api/health.js";

describe("backend/http.js", () => {
  it("json() responde com status e corpo", async () => {
    const res = json(201, { ok: true });
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { ok: true });
  });

  it("erro() só inclui `campos` quando há campos", async () => {
    assert.deepEqual(await erro(400, "X", "msg").json(), { erro: { codigo: "X", mensagem: "msg" } });
    assert.deepEqual(await erro(422, "V", "inválido", ["cpf"]).json(), {
      erro: { codigo: "V", mensagem: "inválido", campos: ["cpf"] },
    });
  });

  it("lerJson() devolve null para corpo inválido", async () => {
    assert.equal(await lerJson(new Request("http://x", { method: "POST", body: "{quebrado" })), null);
    assert.deepEqual(await lerJson(new Request("http://x", { method: "POST", body: '{"a":1}' })), { a: 1 });
  });
});

describe("GET /api/health", () => {
  it("responde ok", async () => {
    const res = onRequestGet();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok", servico: "sesspsoft-api" });
  });
});
