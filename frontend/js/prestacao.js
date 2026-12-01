/* ==========================================================================
   Auxílio Atleta — prestação de contas do atleta (C06-C10), ligada a
   /api/prestacao. O processo aberto é o do acompanhamento (processos.js,
   sessionStorage "auxilio:processo").

   C06 e C09: notas, certificados, print da divulgação e resultado; enviar.
   C07: uma nota por vez. C08: em análise. C10: devolução e o comprovante.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api, Conta = window.Conta;
  if (!App || !Api || !Conta) return;
  var $ = App.$, $$ = App.$$;

  var atual = null;        // prestação carregada
  var notaArquivo = null;  // arquivo da nota na C07, enviado junto com os dados
  var voltar = 'C06';      // de onde a C07 foi aberta
  var TELAS = ['C06', 'C08', 'C09', 'C10'];

  function el(tag, cls, texto) { var e = document.createElement(tag); if (cls) e.className = cls; if (texto !== undefined && texto !== null) e.textContent = texto; return e; }
  function ico(nome) { return '<svg class="ic" aria-hidden="true"><use href="#' + nome + '"/></svg>'; }
  function falhou(erro) { App.toast(erro && erro.mensagem ? erro.mensagem : 'Algo deu errado. Tente de novo.'); }
  function dataBR(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function dataISO(v) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((v || '').trim()); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  function moeda(v) { return v === null || v === undefined ? '-' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function numero(p) { return 'Nº ' + (p.enviado_em ? new Date(p.enviado_em).getFullYear() : new Date().getFullYear()) + '-' + ('000' + p.id).slice(-4); }
  function classe(s) { return 'status st-' + s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-'); }
  function idAberto() { try { return Number(sessionStorage.getItem('auxilio:processo')) || null; } catch (e) { return null; } }
  function lerArquivo(file) {
    return new Promise(function (ok, falhar) {
      var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { falhar({ mensagem: 'Não foi possível ler o arquivo.' }); }; r.readAsDataURL(file);
    });
  }

  var ocupado = false;
  function enquanto(botao, tarefa) {
    if (ocupado) return;
    ocupado = true;
    if (botao) { botao.classList.add('is-loading'); botao.setAttribute('aria-busy', 'true'); }
    Promise.resolve().then(tarefa).catch(falhou).then(function () {
      ocupado = false;
      if (botao) { botao.classList.remove('is-loading'); botao.removeAttribute('aria-busy'); }
    });
  }

  /* ---------------------------------------------------------- pedaços */
  function alerta(cls, titulo, texto) {
    var a = el('div', 'alert ' + cls); a.setAttribute('role', 'note'); a.innerHTML = ico(cls === 'alert-info' ? 'i-info' : 'i-alerta');
    var d = el('div'); if (titulo) d.appendChild(el('p', 'alert-title', titulo)); if (texto) d.appendChild(el('p', '', texto));
    a.appendChild(d); return a;
  }
  function cartao(titulo) { var s = el('section', 'card v g-12'); s.appendChild(el('h2', 't-m', titulo)); return s; }
  function ver(id) { var b = el('button', 'link', 'Ver'); b.type = 'button'; b.dataset.verDocumento = id; return b; }

  var ROTULO = { Pendente: ['Enviada', 'bg-primaria-suave', 'c-primaria'], Aprovado: ['Aprovada', 'bg-sucesso-suave', 'c-sucesso'], Reprovado: ['Recusada', 'bg-alerta-suave', 'c-alerta'] };
  function linhaNota(n, editavel) {
    var d = el('div', 'h g-12 py-14 px-16 ai-c bg-superficie bd-borda r-12 wrap');
    var t = el('div', 'v g-2 grow');
    t.appendChild(el('p', 't-forte', n.tipo + ' · ' + moeda(n.valor)));
    t.appendChild(el('p', 't-apoio c-texto-2', [dataBR(n.data), 'em nome de: ' + (n.em_nome_de || '-'), n.descricao].filter(Boolean).join(' · ')));
    if (n.motivo_recusa) t.appendChild(el('p', 't-apoio c-alerta', 'Motivo da recusa: ' + n.motivo_recusa));
    d.appendChild(t);
    var r = ROTULO[n.situacao] || ROTULO.Pendente, pill = el('span', 'pill ' + r[1]); pill.appendChild(el('span', 't-etiqueta ' + r[2], r[0])); d.appendChild(pill);
    if (n.documento) d.appendChild(ver(n.documento));
    if (editavel && n.situacao === 'Pendente') { var x = el('button', 'link-btn', 'Remover'); x.type = 'button'; x.dataset.removerNota = n.id; d.appendChild(x); }
    return d;
  }
  function caixaUpload(tipo, rotulo, ajuda) {
    var id = 'up-' + tipo.replace(/\W/g, '') + '-' + Math.random().toString(36).slice(2, 7);
    var box = el('div', 'upload'); box.dataset.state = 'vazio'; box.dataset.documento = 'prestacao:' + tipo;
    box.innerHTML = '<p class="upload-label" id="' + id + '-l"></p>' +
      '<input type="file" id="' + id + '" class="sr-only" accept=".pdf,.jpg,.jpeg,.png" aria-labelledby="' + id + '-l">' +
      '<label for="' + id + '" class="upload-drop"><span class="upload-ico">' + ico('i-upload') + '</span><span class="upload-cta">Selecionar arquivo</span><span class="t-apoio">PDF, JPG ou PNG · até 10 MB</span></label>' +
      '<div class="upload-done" hidden><span class="upload-ok">' + ico('i-check') + '</span><span class="upload-info"><span class="upload-name"></span><span class="t-apoio c-sucesso">Enviado</span></span><label for="' + id + '" class="link-btn">Enviar outro</label></div>';
    $('.upload-label', box).textContent = rotulo;
    if (ajuda) box.appendChild(el('p', 'help', ajuda));
    return box;
  }
  function listaDocs(docs, nome, editavel) {
    var v = el('div', 'v g-8');
    docs.forEach(function (d, i) {
      var h = el('div', 'h g-12 ai-c'); h.innerHTML = ico('i-arquivo');
      h.appendChild(el('p', 't-corpo grow', nome + (docs.length > 1 ? ' ' + (i + 1) : '') + ' · enviado em ' + dataBR(d.enviado_em)));
      h.appendChild(ver(d.id));
      if (editavel) { var x = el('button', 'link-btn', 'Remover'); x.type = 'button'; x.dataset.removerDoc = d.id; h.appendChild(x); }
      v.appendChild(h);
    });
    return v;
  }
  function cabecalho(p) {
    var h = el('header', 'intro'), c = p.competicao || {};
    h.appendChild(el('h1', 't-g', c.nome_evento || 'Prestação de contas'));
    h.appendChild(el('span', classe(p.situacao), p.situacao));
    h.appendChild(el('p', 't-corpo c-texto-2', [numero(p), dataBR(c.data_inicio) + (c.data_termino && c.data_termino !== c.data_inicio ? ' a ' + dataBR(c.data_termino) : ''), c.cidade_uf].filter(Boolean).join(' · ')));
    return h;
  }
  function resumo(p) {
    var dl = el('dl', 'summary');
    [['Valor concedido', moeda(p.valor_concedido)], ['Total das notas', moeda(p.total_gasto)]].concat(
      p.total_aprovado ? [['Aprovado pela Secretaria', moeda(p.total_aprovado)]] : []
    ).forEach(function (x) { var d = el('div'); d.appendChild(el('dt', '', x[0])); d.appendChild(el('dd', '', x[1])); dl.appendChild(d); });
    return dl;
  }

  /* ---------------------------------------------------------- telas */
  function montar(sid, p) {
    var box = $('#' + sid + ' [data-prestacao]'); if (!box) return;
    box.innerHTML = '';
    box.appendChild(cabecalho(p));
    var editavel = p.situacao === 'Verba liberada' || p.situacao === 'Correção da prestação';

    if (sid === 'C06' || sid === 'C09') {
      if (p.prazo_vencido) box.appendChild(alerta('alert-erro', 'O prazo terminou em ' + dataBR(p.prazo), 'A Secretaria vai calcular o valor a devolver.'));
      else if (p.prazo) box.appendChild(alerta('alert-alerta', (sid === 'C09' ? 'Reenvie até ' : 'Prazo: até ') + dataBR(p.prazo) + ', 23:59', 'São 3 dias úteis depois do término da competição. Sem a prestação, o valor recebido precisa ser devolvido.'));
      var abertas = p.pendencias.filter(function (x) { return !x.resolvida_em; });
      if (abertas.length) {
        var a = alerta('alert-alerta', 'Correções pedidas pela Secretaria', null), lista = el('ul', 'v g-4');
        abertas.forEach(function (x) { lista.appendChild(el('li', '', x.item + ': ' + x.comentario)); });
        $('div', a).appendChild(lista); box.appendChild(a);
      }
      var notas = cartao('Notas fiscais');
      notas.appendChild(el('p', 't-apoio c-texto-2', 'A regra pede a nota no CNPJ da Prefeitura. Guarde os originais: a Secretaria pode pedir.'));
      if (!p.notas.length) notas.appendChild(el('p', 't-corpo c-texto-2', 'Nenhuma nota ainda.'));
      p.notas.forEach(function (n) { notas.appendChild(linhaNota(n, editavel)); });
      if (editavel) { var add = el('a', 'btn btn-secundario self-start', 'Adicionar nota'); add.href = '#C07'; add.dataset.novaNota = sid; notas.appendChild(add); }
      notas.appendChild(resumo(p));
      box.appendChild(notas);

      var cert = cartao('Certificados de participação ou premiação');
      cert.appendChild(el('p', 't-apoio c-texto-2', 'Ao menos um é obrigatório.'));
      cert.appendChild(listaDocs(p.certificados, 'Certificado', editavel));
      if (editavel) cert.appendChild(caixaUpload('certificado', 'Enviar certificado', 'Pode enviar mais de um.'));
      box.appendChild(cert);

      var post = cartao('Divulgação nas redes');
      post.appendChild(el('p', 't-apoio c-texto-2', 'Print da publicação citando a Prefeitura de São Sebastião do Paraíso e o programa Auxílio Atleta (Anexo IV).'));
      post.appendChild(listaDocs(p.post, 'Print', editavel));
      if (editavel) post.appendChild(caixaUpload('post-redes', 'Enviar print', null));
      box.appendChild(post);

      var res = cartao('Resultado da competição');
      res.appendChild(el('p', 't-apoio c-texto-2', 'Opcional.'));
      var f1 = el('div', 'field'), l1 = el('label', '', 'Colocação'); l1.htmlFor = sid + '-col';
      var i1 = el('input'); i1.id = sid + '-col'; i1.type = 'text'; i1.maxLength = 100; i1.value = p.colocacao || ''; i1.placeholder = 'Ex.: 3º lugar · salto em distância'; i1.disabled = !editavel; i1.dataset.prestacaoCampo = '';
      f1.appendChild(l1); f1.appendChild(i1); res.appendChild(f1);
      var f2 = el('div', 'field'), l2 = el('label', '', 'Relatório'); l2.htmlFor = sid + '-rel';
      var i2 = el('textarea'); i2.id = sid + '-rel'; i2.rows = 4; i2.maxLength = 4000; i2.value = p.relatorio || ''; i2.disabled = !editavel; i2.dataset.prestacaoCampo = '';
      f2.appendChild(l2); f2.appendChild(i2); res.appendChild(f2);
      box.appendChild(res);
    }

    if (sid === 'C08') {
      box.appendChild(alerta('alert-info', null, 'A Secretaria está conferindo as notas. Você recebe um aviso quando ela concluir.'));
      var c8 = cartao('Notas enviadas');
      p.notas.forEach(function (n) { c8.appendChild(linhaNota(n, false)); });
      c8.appendChild(resumo(p));
      box.appendChild(c8);
    }

    if (sid === 'C10') {
      var c10 = cartao('Valor a devolver');
      var dl = el('dl', 'summary');
      [['Valor concedido', moeda(p.valor_concedido)], ['Notas aprovadas', '- ' + moeda(p.total_aprovado)]].forEach(function (x) { var d = el('div'); d.appendChild(el('dt', '', x[0])); d.appendChild(el('dd', '', x[1])); dl.appendChild(d); });
      c10.appendChild(dl); c10.appendChild(el('hr', 'divider'));
      c10.appendChild(el('p', 't-numero c-erro', moeda(p.devolucao_valor)));
      c10.appendChild(el('p', 't-corpo c-texto-2', 'Faça o pagamento como a Secretaria orientar e envie o comprovante aqui. Enquanto a devolução estiver pendente, um pedido novo deste atleta fica bloqueado.'));
      box.appendChild(c10);
      var comp = cartao('Comprovante da devolução');
      if (p.comprovante_devolucao) comp.appendChild(listaDocs([p.comprovante_devolucao], 'Comprovante', false));
      if (p.devolucao_confirmada_em) comp.appendChild(el('p', 't-corpo c-sucesso', 'A Secretaria confirmou a devolução.'));
      else comp.appendChild(caixaUpload('comprovante-devolucao', p.comprovante_devolucao ? 'Trocar o comprovante' : 'Enviar comprovante', null));
      box.appendChild(comp);
    }
  }

  function carregar(sid) {
    var id = idAberto(), box = $('#' + sid + ' [data-prestacao]');
    if (!box) return;
    if (!id) { App.go('C01'); return; }
    Api.pedir('GET', '/api/prestacao?id=' + id).then(function (p) { atual = p; montar(sid, p); }, function (erro) {
      box.innerHTML = ''; box.appendChild(el('p', 't-corpo c-alerta', erro.mensagem || 'Não foi possível abrir a prestação.'));
    });
  }

  function telaAtual() { var t = App.telaAtual(); return t && t.id; }
  function aoMostrar() { var sid = telaAtual(); if (TELAS.indexOf(sid) > -1) carregar(sid); }
  window.addEventListener('hashchange', function () { setTimeout(aoMostrar, 0); });
  window.addEventListener('auxilio:sessao', aoMostrar);

  /* ------------------------------------------------- arquivos (main.js) */
  var anterior = Conta.enviarArquivo;
  Conta.enviarArquivo = function (caixa, file) {
    var tipo = caixa.dataset.documento || '';
    if (tipo.indexOf('prestacao:') !== 0) return anterior && anterior(caixa, file);
    if (tipo === 'prestacao:nota') { notaArquivo = file; App.setUpload(caixa, file.name); return; }
    if (!atual) { App.toast('Aguarde a prestação carregar.'); return; }
    caixa.classList.add('is-loading');
    lerArquivo(file).then(function (b) {
      return Api.pedir('POST', '/api/documentos', { categoria: tipo.slice(10), auxilio: atual.id, pessoa: atual.pessoa_do_pedido, arquivo: b });
    }).then(function () { App.toast('Arquivo enviado.'); aoMostrar(); }, function (erro) { App.setUpload(caixa, ''); falhou(erro); })
      .then(function () { caixa.classList.remove('is-loading'); });
  };

  document.addEventListener('click', function (e) {
    var nova = e.target.closest('[data-nova-nota]'); if (nova) voltar = nova.dataset.novaNota;
    var rn = e.target.closest('[data-remover-nota]');
    if (rn) {
      if (!window.confirm('Remover esta nota?')) return;
      enquanto(rn, function () { return Api.pedir('DELETE', '/api/prestacao/notas?nota=' + rn.dataset.removerNota).then(function () { App.toast('Nota removida.'); aoMostrar(); }); });
    }
    var rd = e.target.closest('[data-remover-doc]');
    if (rd) {
      if (!window.confirm('Remover este arquivo?')) return;
      enquanto(rd, function () { return Api.pedir('DELETE', '/api/documentos?id=' + rd.dataset.removerDoc).then(function () { App.toast('Arquivo removido.'); aoMostrar(); }); });
    }
  });

  // colocação e relatório: salvam ao sair do campo
  function salvarCampos(sid) {
    if (!atual) return Promise.resolve();
    var col = document.getElementById(sid + '-col'), rel = document.getElementById(sid + '-rel');
    if (!col || col.disabled) return Promise.resolve();
    return Api.pedir('PUT', '/api/prestacao?id=' + atual.id, { colocacao: col.value.trim(), relatorio: rel.value.trim() });
  }
  document.addEventListener('change', function (e) {
    if (e.target.hasAttribute && e.target.hasAttribute('data-prestacao-campo')) salvarCampos(telaAtual()).catch(falhou);
  });

  /* ------------------------------------------- botões principais (main.js) */
  function enviar(sid, botao) {
    if (!atual) return;
    enquanto(botao, function () {
      return salvarCampos(sid).then(function () { return Api.pedir('POST', '/api/prestacao/enviar?id=' + atual.id); }).then(function () {
        App.toast('Prestação enviada. A Secretaria vai conferir.');
        App.go('C08');
      }, function (erro) {
        if (erro.codigo === 'PRESTACAO_INCOMPLETA') App.toast('Envie ao menos uma nota, um certificado e o print da divulgação.');
        else falhou(erro);
      });
    });
  }
  Conta.antes.C06 = function (tela, href, botao) { enviar('C06', botao); };
  Conta.antes.C09 = function (tela, href, botao) { enviar('C09', botao); };
  Conta.antes.C08 = function () { App.go('C01'); };
  Conta.antes.C10 = function () {
    if (atual && !atual.comprovante_devolucao) { App.toast('Envie o comprovante do pagamento.'); return; }
    App.toast('Comprovante enviado. A Secretaria vai confirmar a devolução.');
    App.go('C01');
  };

  Conta.antes.C07 = function (tela, href, botao) {
    if (!atual) { App.toast('Abra a prestação de novo.'); App.go('C01'); return; }
    if (!notaArquivo) { App.toast('Envie a foto ou o PDF da nota.'); return; }
    var v = function (id) { return (document.getElementById(id).value || '').trim(); };
    var valor = Number(v('C07-f2').replace(/[^\d,]/g, '').replace(',', '.'));
    var cnpj = v('C07-f4').replace(/\D/g, '');
    var corpo = { tipo: v('C07-f1'), em_nome_de: v('C07-f7'), valor: valor, data: dataISO(v('C07-f3')) };
    if (cnpj) corpo.cnpj = cnpj;
    if (v('C07-f5')) corpo.descricao = v('C07-f5');
    enquanto(botao, function () {
      return lerArquivo(notaArquivo).then(function (b) { corpo.arquivo = b; return Api.pedir('POST', '/api/prestacao/notas?id=' + atual.id, corpo); }).then(function (r) {
        ['C07-f1', 'C07-f7', 'C07-f2', 'C07-f3', 'C07-f4', 'C07-f5'].forEach(function (id) { var x = document.getElementById(id); if (x) x.value = ''; });
        notaArquivo = null;
        var caixa = $('#C07 .upload'); if (caixa) App.setUpload(caixa, '');
        App.toast(r && r.aviso ? r.aviso : 'Nota salva.');
        App.go(voltar);
      }, function (erro) {
        Api.mostrarErros(erro, { tipo: 'C07-f1', em_nome_de: 'C07-f7', valor: 'C07-f2', data: 'C07-f3', cnpj: 'C07-f4', descricao: 'C07-f5' },
          { descricao: 'Descreva a despesa (obrigatório para "Outra").', cnpj: 'CNPJ inválido.', valor: 'Informe o valor.' });
      });
    });
  };
})();
