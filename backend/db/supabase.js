// Chaves:
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY  -> .dev.vars 
//   SUPABASE_SECRET_KEY                     -> $env:SUPABASE_SECRET_KEY no terminal


import { createClient } from '@supabase/supabase-js';


const OPCOES_SERVIDOR = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

function exigir(env, nome) {
  const valor = env?.[nome];
  if (!valor) {
    throw new Error(
      `Variável ${nome} não configurada. Veja docs/setup.md (seção "Configurar as chaves").`
    );
  }
  return valor;
}

export function clientePublico(env) {
  return createClient(exigir(env, 'SUPABASE_URL'), exigir(env, 'SUPABASE_PUBLISHABLE_KEY'), OPCOES_SERVIDOR);
}


export function clienteDoUsuario(env, accessToken) {
  return createClient(exigir(env, 'SUPABASE_URL'), exigir(env, 'SUPABASE_PUBLISHABLE_KEY'), {
    ...OPCOES_SERVIDOR,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}


export function clienteAdmin(env) {
  return createClient(exigir(env, 'SUPABASE_URL'), exigir(env, 'SUPABASE_SECRET_KEY'), OPCOES_SERVIDOR);
}
