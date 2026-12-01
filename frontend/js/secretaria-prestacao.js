/* ==========================================================================
   Auxílio Atleta — prestações de contas na área da Secretaria (S10-S14).
   Usa os auxiliares do js/secretaria.js (window.Secretaria) e registra as
   telas lá. A nota é aprovada ou recusada na própria S11; S12 pede a
   correção, S13 conclui (encerra ou abre a devolução), S14 confirma a devolução.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api, S = window.Secretaria;
  if (!App || !Api || !S) return;
  var $ = App.$, $$ = App.$$, el = S.el, ico = S.ico, moeda = S.moeda, dataBR = S.dataBR;

  var atual = null;

  /* ------------------------------------------------------------- S10 */
  function lista() {
    var tbody = $('#S10 tbody[data-prestacoes]');
    Api.pedir('GET', '/api/secretaria/prestacoes').then(function (itens) {
      tbody.innerHTML = '';
      if (!itens.length) { var tr0 = el('tr'), td0 = el('td', 't-corpo c-texto-2', 'Nenhuma prestação em curso.'); td0.colSpan = 7; tr0.appendChild(td0); tbody.appendChild(tr0); return; }
      itens.forEach(function (p) {
        var c = p.competicao || {}, tr = el('tr');
        var cel = function (rotulo) { var td = el('td'); td.dataset.col = rotulo; tr.appendChild(td); return td; };
        var t1 = cel('Atleta'); t1.appendChild(el('p', 't-forte', p.pessoa.nome)); t1.appendChild(el('p', 't-apoio c-texto-2', S.numero(p)));
        var t2 = cel('Competição'); t2.appendChild(el('p', 't-corpo', c.nome_evento || '-')); t2.appendChild(el('p', 't-apoio c-texto-2', 'Término ' + dataBR(c.data_termino)));
        var t3 = cel('Prazo'); t3.appendChild(el('p', p.prazo_vencido ? 't-forte c-erro' : 't-corpo', dataBR(p.prazo) || '-'));
        if (p.prazo_vencido) t3.appendChild(el('p', 't-apoio c-erro', 'Prazo vencido'));
        else if (p.entregue_em) t3.appendChild(el('p', 't-apoio c-texto-2', 'Entregue ' + dataBR(p.entregue_em)));
        var t4 = cel('Status'); t4.appendChild(S.pill(p.situacao));
        cel('Concedido').appendChild(el('p', 't-corpo', moeda(p.valor_concedido)));
        cel('Aprovado').appendChild(el('p', 't-corpo', p.situacao === 'Verba liberada' ? '-' : moeda(p.total_aprovado)));
        var t7 = cel('Ação'), a = el('a', 'link', p.situacao === 'Devolução' ? 'Ver devolução' : 'Analisar');
        a.href = p.situacao === 'Devolução' ? '#S14' : '#S11'; a.dataset.abrirPrestacao = p.id; t7.appendChild(a);
        tbody.appendChild(tr);
      });
    }, S.falhou);
  }

  /* ------------------------------------------------------------- S11 */
  function cartao(titulo) { var s = el('section', 'card v g-12'); s.appendChild(el('h2', 't-m', titulo)); return s; }
  function topo(p, sufixo) {
    var c = p.competicao || {}, h = el('div', 'h g-16 ai-c n-titulo'), v = el('div', 'v g-8 grow'), l = el('div', 'h g-12 ai-c wrap');
    l.appendChild(el('h1', 't-g', (p.pessoa.nome || 'Atleta') + ' · ' + sufixo)); l.appendChild(S.pill(p.situacao)); v.appendChild(l);
    v.appendChild(el('p', 't-corpo c-texto-2', [c.nome_evento, S.numero(p), p.entregue_em ? 'entregue em ' + dataBR(p.entregue_em) : null, p.prazo ? 'prazo ' + dataBR(p.prazo) : null].filter(Boolean).join(' · ')));
    h.appendChild(v); return h;
  }

  function notaLinha(n, analisando) {
    var d = el('div', 'v g-8 p-16 r-12 ' + (n.situacao === 'Reprovado' ? 'bg-alerta-suave' : 'bg-superficie bd-borda'));
    var h = el('div', 'h g-12 ai-c wrap'), t = el('div', 'v g-2 grow');
    t.appendChild(el('p', 't-forte', n.tipo + ' · ' + moeda(n.valor) + ' · ' + dataBR(n.data)));
    t.appendChild(el('p', 't-apoio c-texto-2', ['em nome de: ' + (n.em_nome_de || '-'), n.cnpj ? 'CNPJ ' + n.cnpj : 'sem CNPJ', n.descricao].filter(Boolean).join(' · ')));
    if (n.em_nome_de && n.em_nome_de !== 'Prefeitura') t.appendChild(el('p', 't-apoio c-alerta', 'Nota fora do CNPJ da Prefeitura: analise caso a caso.'));
    h.appendChild(t);
    var cls = n.situacao === 'Pendente' ? 'st-em-analise' : n.situacao === 'Aprovado' ? 'st-deferido' : 'st-indeferido';
    h.appendChild(el('span', 'status ' + cls, n.situacao === 'Pendente' ? 'A analisar' : n.situacao === 'Aprovado' ? 'Aprovada' : 'Recusada'));
    if (n.documento) { var v = el('button', 'link', 'Ver'); v.type = 'button'; v.dataset.verDoc = n.documento; h.appendChild(v); }
    d.appendChild(h);
    if (n.motivo_recusa) d.appendChild(el('p', 't-apoio c-alerta', 'Motivo: ' + n.motivo_recusa));
    if (analisando) {
      var a = el('div', 'h g-8 ai-c wrap');
      var motivo = el('input'); motivo.type = 'text'; motivo.maxLength = 1000; motivo.placeholder = 'Motivo, se recusar'; motivo.className = 'grow'; motivo.setAttribute('aria-label', 'Motivo da recusa'); motivo.value = n.motivo_recusa || '';
      var ok = el('button', 'btn btn-secundario', 'Aprovar'); ok.type = 'button'; ok.dataset.nota = n.id; ok.dataset.situacao = 'Aprovado';
      var nao = el('button', 'btn btn-secundario', 'Recusar'); nao.type = 'button'; nao.dataset.nota = n.id; nao.dataset.situacao = 'Reprovado';
      a.appendChild(motivo); a.appendChild(ok); a.appendChild(nao); d.appendChild(a);
    }
    return d;
  }

  function docs(titulo, lista, vazio) {
    var c = cartao(titulo);
    if (!lista.length) c.appendChild(el('p', 't-corpo c-alerta', vazio));
    lista.forEach(function (d, i) { c.appendChild(S.docLinha(titulo + (lista.length > 1 ? ' ' + (i + 1) : ''), d.id, 'Enviado em ' + dataBR(d.enviado_em))); });
    return c;
  }

  function analise() {
    var box = $('#S11 [data-prest-analise]'), id = S.idGuardado();
    if (!id) { App.go('S10'); return; }
    Api.pedir('GET', '/api/secretaria/prestacao?id=' + id).then(function (p) {
      atual = p;
      box.innerHTML = '';
      var h = topo(p, 'prestação de contas'), acoes = el('div', 'actions');
      var pdf = el('button', 'btn btn-secundario', 'Baixar PDF único'); pdf.type = 'button'; pdf.dataset.pdfPrestacao = ''; acoes.appendChild(pdf);
      if (p.situacao === 'Prestação em análise') {
        var b1 = el('button', 'btn btn-secundario', 'Pedir correção'); b1.type = 'button'; b1.dataset.dialog = 'S12'; acoes.appendChild(b1);
        var b2 = el('button', 'btn btn-primario', 'Concluir'); b2.type = 'button'; b2.dataset.dialog = 'S13'; acoes.appendChild(b2);
      }
      h.appendChild(acoes); box.appendChild(h);
      if (p.situacao !== 'Prestação em análise') {
        var al = el('div', 'alert alert-info'); al.setAttribute('role', 'note'); al.innerHTML = ico('i-info');
        al.appendChild(el('p', '', p.situacao === 'Verba liberada' ? 'O atleta ainda não enviou a prestação.' : p.situacao === 'Correção da prestação' ? 'Esperando o reenvio do atleta.' : 'Situação: ' + p.situacao + '.'));
        box.appendChild(al);
      }
      var cols = el('div', 'h g-24 n-colunas'), esq = el('div', 'v g-16 grow'), dir = el('div', 'v g-16');
      var notas = cartao('Notas fiscais');
      if (!p.notas.length) notas.appendChild(el('p', 't-corpo c-texto-2', 'Nenhuma nota.'));
      p.notas.forEach(function (n) { notas.appendChild(notaLinha(n, p.situacao === 'Prestação em análise')); });
      var dl = el('dl', 'summary');
      [['Concedido', moeda(p.valor_concedido)], ['Total das notas', moeda(p.total_gasto)], ['Aprovado', moeda(p.total_aprovado)], ['A devolver se concluir agora', moeda(Math.max(0, p.valor_concedido - p.total_aprovado))]]
        .forEach(function (x) { var d = el('div'); d.appendChild(el('dt', '', x[0])); d.appendChild(el('dd', '', x[1])); dl.appendChild(d); });
      notas.appendChild(dl);
      esq.appendChild(notas);
      var res = cartao('Resultado');
      res.appendChild(el('p', 't-corpo', 'Colocação: ' + (p.colocacao || '-')));
      res.appendChild(el('p', 't-corpo', 'Relatório: ' + (p.relatorio || '-')));
      esq.appendChild(res);
      if (p.pendencias.length) {
        var pen = cartao('Correções pedidas');
        p.pendencias.forEach(function (x) { pen.appendChild(el('p', 't-corpo', x.item + ': ' + x.comentario + ' · prazo ' + dataBR(x.prazo) + (x.resolvida_em ? ' · reenviado' : ' · aberta'))); });
        esq.appendChild(pen);
      }
      dir.appendChild(docs('Certificado', p.certificados, 'Nenhum certificado (obrigatório).'));
      dir.appendChild(docs('Print da divulgação', p.post, 'Sem o print (obrigatório).'));
      if (p.comprovante_deposito) dir.appendChild(docs('Comprovante do depósito', [p.comprovante_deposito], ''));
      var prev = el('section', 'card'); prev.dataset.previa = ''; prev.appendChild(el('h2', 't-m', 'Visualização'));
      prev.appendChild(el('p', 't-corpo c-texto-2', 'Clique em "Ver" num arquivo. Imagens aparecem aqui; PDFs abrem em outra aba.'));
      dir.appendChild(prev);
      cols.appendChild(esq); cols.appendChild(dir); box.appendChild(cols);
      prepararDialogos(p);
    }, function (erro) { box.innerHTML = ''; box.appendChild(el('p', 't-corpo c-alerta', erro.mensagem || 'Não foi possível abrir a prestação.')); });
  }

  // a prévia de imagem do secretaria.js procura #S04: aqui usamos a nossa
  document.addEventListener('click', function (e) {
    var v = e.target.closest('#S11 [data-ver-doc], #S14 [data-ver-doc]');
    if (!v) return;
    e.stopPropagation();
    Api.pedir('GET', '/api/documentos/arquivo?id=' + v.dataset.verDoc).then(function (d) {
      var prev = $('#' + v.closest('.screen').id + ' [data-previa]');
      if (d.tipo && d.tipo.indexOf('image/') === 0 && prev) {
        prev.innerHTML = ''; prev.appendChild(el('h2', 't-m', 'Visualização'));
        var img = el('img', 'doc-imagem'); img.src = d.arquivo; img.alt = 'Arquivo enviado'; prev.appendChild(img);
        return;
      }
      var bin = atob(d.arquivo.split(',')[1]), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([bytes], { type: d.tipo || 'application/pdf' }));
      if (!window.open(url, '_blank', 'noopener')) { var a = el('a'); a.href = url; a.download = 'arquivo.pdf'; document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }, S.falhou);
  }, true);

  document.addEventListener('click', function (e) {
    var b = e.target.closest('#S11 [data-nota]');
    if (b) {
      var motivo = $('input', b.parentNode).value.trim();
      S.enquanto(b, function () {
        return Api.pedir('POST', '/api/secretaria/prestacao/nota?nota=' + b.dataset.nota, { situacao: b.dataset.situacao, motivo: motivo }).then(analise);
      });
    }
    var abrir = e.target.closest('[data-abrir-prestacao]'); if (abrir) S.guardar(abrir.dataset.abrirPrestacao);
    var pdf = e.target.closest('[data-pdf-prestacao]');
    if (pdf && atual) S.enquanto(pdf, function () { return S.baixarPdf(atual.id); });
  });

  /* --------------------------------------------------------- S12, S13 */
  function prepararDialogos(p) {
    var s12 = $('#S12 [data-dlg-sub]'); if (s12) s12.textContent = p.pessoa.nome + ' · ' + ((p.competicao || {}).nome_evento || '');
    var itens = $('#S12 [data-prest-itens]'); itens.innerHTML = '';
    var recusadas = p.notas.filter(function (n) { return n.situacao === 'Reprovado'; });
    if (!recusadas.length) itens.appendChild(el('p', 't-apoio c-texto-2', 'Nenhuma nota recusada. Escreva abaixo o que o atleta precisa corrigir.'));
    recusadas.forEach(function (n) {
      var d = el('div', 'v g-4 p-16 bg-alerta-suave r-12'); d.dataset.itemCorrecao = (n.tipo + ' · ' + moeda(n.valor)).slice(0, 100); d.dataset.comentario = n.motivo_recusa || 'Nota recusada.';
      d.appendChild(el('p', 't-forte', d.dataset.itemCorrecao)); d.appendChild(el('p', 't-apoio', d.dataset.comentario)); itens.appendChild(d);
    });
    var dev = Math.max(0, Math.round((p.valor_concedido - p.total_aprovado) * 100) / 100);
    var set = function (k, v) { var x = $('#S13 [data-concluir-' + k + ']'); if (x) x.textContent = v; };
    set('atleta', p.pessoa.nome); set('competicao', (p.competicao || {}).nome_evento || '-');
    set('concedido', moeda(p.valor_concedido)); set('aprovado', moeda(p.total_aprovado)); set('devolver', moeda(dev));
    $('#S13 [data-concluir-texto]').textContent = dev > 0
      ? 'Há valor a devolver: o processo vai para Devolução, e o atleta envia o comprovante do pagamento.'
      : 'Sem valor a devolver: o processo é encerrado e vai para Encerrados.';
    var pend = p.notas.some(function (n) { return n.situacao === 'Pendente'; });
    var bt = $('#S13 [data-concluir-botao]'); if (bt) bt.textContent = pend ? 'Concluir (há notas a analisar)' : dev > 0 ? 'Abrir a devolução' : 'Encerrar processo';
  }

  S.antes.S12 = function (tela, href, botao) {
    if (!atual) return;
    var itens = $$('#S12 [data-item-correcao]').map(function (d) { return { item: d.dataset.itemCorrecao, comentario: d.dataset.comentario }; });
    var texto = document.getElementById('S12-f1').value.trim();
    if (texto) itens.push({ item: 'Prestação de contas', comentario: texto });
    if (!itens.length) { App.toast('Recuse uma nota ou escreva a orientação.'); return; }
    S.enquanto(botao, function () {
      return Api.pedir('POST', '/api/secretaria/prestacao/decisao?id=' + atual.id, { acao: 'corrigir', itens: itens }).then(function (r) {
        document.getElementById('S12').close(); document.getElementById('S12-f1').value = '';
        App.toast('Correção pedida. Prazo: ' + dataBR(r.prazo) + '.'); analise();
      });
    });
  };

  S.antes.S13 = function (tela, href, botao) {
    if (!atual) return;
    S.enquanto(botao, function () {
      return Api.pedir('POST', '/api/secretaria/prestacao/decisao?id=' + atual.id, { acao: 'concluir' }).then(function (r) {
        document.getElementById('S13').close();
        if (r.situacao === 'Devolução') { App.toast('Devolução de ' + moeda(r.devolucao_valor) + ' aberta.'); App.go('S14'); }
        else { App.toast('Processo encerrado.'); App.go('S15'); }
      });
    });
  };

  /* ------------------------------------------------------------- S14 */
  function devolucao() {
    var box = $('#S14 [data-devolucao]'), id = S.idGuardado();
    if (!id) { App.go('S10'); return; }
    Api.pedir('GET', '/api/secretaria/prestacao?id=' + id).then(function (p) {
      atual = p; box.innerHTML = '';
      var h = topo(p, 'devolução'), acoes = el('div', 'actions');
      var pdf = el('button', 'btn btn-secundario', 'Baixar PDF único'); pdf.type = 'button'; pdf.dataset.pdfPrestacao = ''; acoes.appendChild(pdf);
      if (p.situacao === 'Devolução') { var ok = el('button', 'btn btn-primario', 'Confirmar devolução e encerrar'); ok.type = 'button'; ok.dataset.confirmarDevolucao = ''; acoes.appendChild(ok); }
      h.appendChild(acoes); box.appendChild(h);
      var c = cartao('Valor a devolver'), dl = el('dl', 'summary');
      [['Concedido', moeda(p.valor_concedido)], ['Aprovado', moeda(p.total_aprovado)], ['A devolver', moeda(p.devolucao_valor)]]
        .forEach(function (x) { var d = el('div'); d.appendChild(el('dt', '', x[0])); d.appendChild(el('dd', '', x[1])); dl.appendChild(d); });
      c.appendChild(dl); box.appendChild(c);
      box.appendChild(docs('Comprovante da devolução', p.comprovante_devolucao ? [p.comprovante_devolucao] : [], 'O atleta ainda não enviou o comprovante.'));
      var prev = el('section', 'card'); prev.dataset.previa = ''; prev.appendChild(el('h2', 't-m', 'Visualização')); box.appendChild(prev);
    }, S.falhou);
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-confirmar-devolucao]');
    if (!b || !atual) return;
    if (!atual.comprovante_devolucao && !window.confirm('O atleta não enviou o comprovante. Confirmar mesmo assim?')) return;
    if (!window.confirm('Encerrar o processo? Os documentos do pedido serão apagados. Baixe o PDF único antes, se precisar.')) return;
    S.enquanto(b, function () {
      return Api.pedir('POST', '/api/secretaria/devolucao?id=' + atual.id).then(function () { App.toast('Devolução confirmada. Processo encerrado.'); App.go('S15'); });
    });
  });

  S.carregar.S10 = lista;
  S.carregar.S11 = analise;
  S.carregar.S14 = devolucao;
})();
