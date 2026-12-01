import { diaEmBrasilia, prazoPrestacao, prazoVencido, valorDaDevolucao } from '../regras.js';
import DocumentoService from './documentoService.js';

/**
 * Job diário (D5, Q1): só as mudanças que dependem de prazo. Roda com a secret
 * key (service_role), então a linha do tempo grava "Sistema" (trigger
 * auxilio_registra_evento).
 *  1. Prestação não enviada no prazo (3 dias úteis do término) → Devolução integral.
 *  2. Correção da prestação não reenviada no prazo → Devolução do concedido - aprovados.
 *  3. Competição começou e o pedido está em Em análise ou Pendências → Encerrado,
 *     motivo "Competição realizada sem decisão" (Q27); os documentos do pedido saem.
 *  4. Prazo de correção (Pendências) vencido: não muda nada; a fila mostra a marca (Q28).
 * Devolve a lista do que mudou: [{ id, de, para }].
 */

const MOTIVO_SEM_DECISAO = 'Competição realizada sem decisão';
const DESCRICAO_SEM_DECISAO = 'A competição começou antes de o pedido ser decidido. O processo foi encerrado automaticamente.';

class PrazosService {
  static async rodar(db, agora = new Date()) {
    const hoje = diaEmBrasilia(agora);
    const { data: pedidos, error } = await db.from('auxilio').select('*')
      .in('status_auxilio', ['Verba liberada', 'Correção da prestação', 'Em análise', 'Pendências']);
    if (error) throw new Error(`buscar os pedidos: ${error.message}`);
    const feriados = ((await db.from('feriado').select('dia')).data ?? []).map((f) => f.dia);
    const mudou = [];

    for (const p of pedidos) {
      const comp = p.fk_competicao_id_competicao
        ? (await db.from('competicao').select('data, data_termino').eq('id_competicao', p.fk_competicao_id_competicao).maybeSingle()).data
        : null;

      if (p.status_auxilio === 'Verba liberada' && comp?.data_termino && prazoVencido(prazoPrestacao(comp.data_termino, feriados), agora)) {
        await this.mudar(db, p, { status_auxilio: 'Devolução', devolucao_valor: Number(p.valor_auxilio ?? 0) }, mudou);
        continue;
      }

      if (p.status_auxilio === 'Correção da prestação') {
        const { data: abertas } = await db.from('pendencia').select('prazo').eq('fk_auxilio_id_auxilio', p.id_auxilio).is('resolvida_em', null);
        const prazo = (abertas ?? []).map((x) => x.prazo).filter(Boolean).sort().pop();
        if (prazo && prazoVencido(prazo, agora)) {
          const { data: notas } = await db.from('comprovante').select('valor, status_comprovante').eq('fk_auxilio_id_auxilio', p.id_auxilio);
          const aprovados = (notas ?? []).filter((n) => n.status_comprovante === 'Aprovado').reduce((s, n) => s + Number(n.valor), 0);
          const devolucao = valorDaDevolucao(p.valor_auxilio, aprovados);
          if (devolucao > 0) await this.mudar(db, p, { status_auxilio: 'Devolução', devolucao_valor: devolucao }, mudou);
          else await this.encerrar(db, p, { devolucao_valor: 0 }, mudou);
        }
        continue;
      }

      // Em análise ou Pendências: a competição começou sem decisão (Q27)
      if (['Em análise', 'Pendências'].includes(p.status_auxilio) && comp?.data && comp.data <= hoje) {
        await this.encerrar(db, p, { motivo: MOTIVO_SEM_DECISAO, motivo_descricao: DESCRICAO_SEM_DECISAO }, mudou);
      }
    }
    return mudou;
  }

  static async mudar(db, p, campos, mudou) {
    const de = p.status_auxilio;
    const { error } = await db.from('auxilio').update(campos).eq('id_auxilio', p.id_auxilio).eq('status_auxilio', de);
    if (error) { console.error('[prazos] pedido', p.id_auxilio, error.message); return false; }
    mudou.push({ id: p.id_auxilio, de, para: campos.status_auxilio });
    return true;
  }

  static async encerrar(db, p, campos, mudou) {
    if (await this.mudar(db, p, { status_auxilio: 'Encerrado', ...campos }, mudou)) {
      const apagou = await DocumentoService.apagarDoPedido(db, p.id_auxilio);
      if (apagou) console.error('[prazos] encerrado sem apagar os documentos do pedido', p.id_auxilio);
    }
  }
}

export default PrazosService;
