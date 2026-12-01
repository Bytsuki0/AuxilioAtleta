/**
 * Avisos por e-mail (Fase 10, Brevo). Só aviso e link: nada de dado pessoal
 * além do primeiro nome e da competição; o detalhe fica no portal.
 *
 * Segredos (nunca em arquivo): BREVO_API_KEY e AVISOS_REMETENTE (e-mail
 * verificado no Brevo). SITE_URL é o endereço do portal. Sem a chave, o aviso
 * só vai para o log e nada quebra: o pedido segue igual.
 *
 * Os e-mails do Auth (confirmação da conta e nova senha) saem do Supabase,
 * com o SMTP do Brevo configurado no painel dele.
 */

import { prazoPrestacao } from './regras.js';

const API = 'https://api.brevo.com/v3/smtp/email';

const primeiro = (nome) => String(nome ?? '').trim().split(/\s+/)[0] || 'atleta';
const dataBR = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d ?? '') ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const reais = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Texto de cada aviso pela situação nova do pedido. Devolve { assunto, linhas } ou null (sem aviso).
 * `p`: { nome, competicao, situacao, motivo, motivo_descricao, valor, prazo, devolucao }
 */
export function textoDoAviso(p) {
  const evento = p.competicao ? `"${p.competicao}"` : 'da sua competição';
  switch (p.situacao) {
    case 'Deferido':
      return { assunto: 'Seu pedido do Auxílio Atleta foi deferido', linhas: [
        `O pedido ${evento} foi deferido, no valor de ${reais(p.valor)}.`,
        'Assim que o depósito for feito, avisamos de novo.',
        'Depois da competição, você tem até 3 dias úteis do término para prestar contas no portal: notas fiscais (de preferência no CNPJ da Prefeitura), ao menos um certificado de participação ou premiação e o print da divulgação nas redes citando a Prefeitura e o programa. Guarde os originais.',
      ] };
    case 'Verba liberada':
      return { assunto: 'O Auxílio Atleta foi depositado', linhas: [
        `O valor do pedido ${evento} foi depositado em ${dataBR(p.liberado_em)}.`,
        `Lembre: a prestação de contas vai até ${dataBR(p.prazo)}, 23:59. Sem ela, o valor precisa ser devolvido.`,
      ] };
    case 'Pendências':
      return { assunto: 'Seu pedido do Auxílio Atleta tem correções', linhas: [
        `A Secretaria pediu correções no pedido ${evento}.`,
        p.prazo ? `Corrija no portal até ${dataBR(p.prazo)}. O pedido mantém a posição na fila.` : 'Corrija no portal. O pedido mantém a posição na fila.',
      ] };
    case 'Indeferido':
      return { assunto: 'Resultado do seu pedido do Auxílio Atleta', linhas: [
        `O pedido ${evento} foi indeferido.`,
        `Motivo: ${p.motivo}. ${p.motivo_descricao ?? ''}`.trim(),
      ] };
    case 'Correção da prestação':
      return { assunto: 'Sua prestação de contas tem correções', linhas: [
        `A Secretaria pediu correções na prestação de contas ${evento}.`,
        p.prazo ? `Reenvie no portal até ${dataBR(p.prazo)}, 23:59.` : 'Reenvie no portal.',
      ] };
    case 'Devolução':
      return { assunto: 'Devolução do Auxílio Atleta', linhas: [
        `A prestação de contas ${evento} terminou com ${reais(p.devolucao)} a devolver.`,
        'Veja no portal como pagar e envie o comprovante. Enquanto a devolução estiver pendente, um pedido novo seu fica bloqueado.',
      ] };
    case 'Encerrado':
      return p.motivo
        ? { assunto: 'Seu pedido do Auxílio Atleta foi encerrado', linhas: [`O pedido ${evento} foi encerrado.`, `Motivo: ${p.motivo}. ${p.motivo_descricao ?? ''}`.trim()] }
        : { assunto: 'Processo do Auxílio Atleta encerrado', linhas: [`O processo ${evento} foi encerrado. Obrigado por representar São Sebastião do Paraíso!`] };
    default:
      return null;
  }
}

/** Corpo do e-mail para o Brevo (texto e HTML simples). */
export function montarEmail({ para, nome, assunto, linhas, link }) {
  const ola = `Olá, ${primeiro(nome)}!`;
  const fim = 'Secretaria de Esporte e Lazer de São Sebastião do Paraíso';
  const texto = [ola, '', ...linhas, '', `Acesse: ${link}`, '', fim].join('\n');
  const html = `<p>${escapar(ola)}</p>${linhas.map((l) => `<p>${escapar(l)}</p>`).join('')}`
    + `<p><a href="${escapar(link)}">Abrir o Auxílio Atleta</a></p><p style="color:#555">${escapar(fim)}</p>`;
  return { to: [{ email: para }], subject: assunto, textContent: texto, htmlContent: html };
}

/** Envia pelo Brevo. Sem chave ou com erro, registra e segue (o aviso nunca bloqueia o processo). */
export async function enviarEmail(env, mensagem, fetchFn = fetch) {
  if (!env?.BREVO_API_KEY || !env?.AVISOS_REMETENTE) {
    console.log('[avisos] Brevo não configurado; aviso não enviado:', mensagem.subject);
    return false;
  }
  try {
    const r = await fetchFn(API, {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Auxílio Atleta', email: env.AVISOS_REMETENTE }, ...mensagem }),
    });
    if (!r.ok) console.error('[avisos] Brevo respondeu', r.status);
    return r.ok;
  } catch (e) {
    console.error('[avisos] falha ao enviar:', e?.message);
    return false;
  }
}

/**
 * Avisa quem fez o pedido sobre a situação atual dele (o responsável, se for de
 * dependente). `db` precisa ler o pedido e o e-mail da conta: o da Secretaria
 * (aal2) ou o do backend (secret key). Nunca lança.
 */
export async function avisarSituacao(env, db, idAuxilio, { origem = '', fetchFn = fetch } = {}) {
  try {
    const { data: a } = await db.from('auxilio').select('*').eq('id_auxilio', Number(idAuxilio)).maybeSingle();
    if (!a) return false;
    const [pessoa, comp, dep, pend] = await Promise.all([
      db.from('pessoa').select('nome').eq('id_pessoa', a.fk_pessoa_id_pessoa).maybeSingle(),
      a.fk_competicao_id_competicao ? db.from('competicao').select('nome_evento, data_termino').eq('id_competicao', a.fk_competicao_id_competicao).maybeSingle() : { data: null },
      db.from('dependente').select('fk_responsavel_id_usuario').eq('fk_pessoa_id_pessoa', a.fk_pessoa_id_pessoa).maybeSingle(),
      db.from('pendencia').select('prazo').eq('fk_auxilio_id_auxilio', a.id_auxilio).is('resolvida_em', null),
    ]);
    const conta = dep.data?.fk_responsavel_id_usuario ?? a.fk_pessoa_id_pessoa;
    const [usuario, titular] = await Promise.all([
      db.from('usuario').select('email').eq('id_usuario', conta).maybeSingle(),
      conta === a.fk_pessoa_id_pessoa ? pessoa : db.from('pessoa').select('nome').eq('id_pessoa', conta).maybeSingle(),
    ]);
    const email = usuario.data?.email;
    if (!email) return false;
    let prazo = (pend.data ?? []).map((x) => x.prazo).filter(Boolean).sort().pop() ?? null;
    if (a.status_auxilio === 'Verba liberada' && comp.data?.data_termino) {
      const feriados = await db.from('feriado').select('dia');
      prazo = prazoPrestacao(comp.data.data_termino, (feriados.data ?? []).map((f) => f.dia));
    }
    const aviso = textoDoAviso({
      nome: titular.data?.nome, competicao: comp.data?.nome_evento, situacao: a.status_auxilio, motivo: a.motivo,
      motivo_descricao: a.motivo_descricao, valor: a.valor_auxilio, prazo, liberado_em: a.liberado_em, devolucao: a.devolucao_valor,
    });
    if (!aviso) return false;
    const link = `${(env.SITE_URL || origem || '').replace(/\/$/, '')}/#C01`;
    return enviarEmail(env, montarEmail({ para: email, nome: titular.data?.nome, assunto: aviso.assunto, linhas: aviso.linhas, link }), fetchFn);
  } catch (e) {
    console.error('[avisos] montar o aviso:', e?.message);
    return false;
  }
}
