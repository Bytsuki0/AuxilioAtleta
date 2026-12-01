/* ==========================================================================
   Auxílio Atleta — acompanhamento (C01, C11), detalhe do processo (C02, C03,
   C05, C12) e correção das pendências (C04), ligados a /api/solicitacoes.

   O processo aberto fica só na aba (sessionStorage, o id). As telas do
   detalhe são montadas com os componentes do protótipo (status, linha do
   tempo, cartões), com o texto vindo da API.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api;
  if (!App || !Api) return;
  var $ = App.$, $$ = App.$$;

  var ENCERRADOS = ['Encerrado', 'Indeferido'];
  var TELA_DA_SITUACAO = {
    'Rascunho': null, 'Em análise': 'C02', 'Pendências': 'C03', 'Deferido': 'C05', 'Verba liberada': 'C05',
    'Prestação em análise': 'C08', 'Correção da prestação': 'C09', 'Devolução': 'C10', 'Indeferido': 'C12', 'Encerrado': 'C12'
  };
  var ETAPAS = ['Pedido enviado', 'Análise da Secretaria', 'Deferimento e liberação da verba', 'Prestação de contas', 'Encerramento'];
  var ETAPA_DA_SITUACAO = {
    'Em análise': 1, 'Pendências': 1, 'Indeferido': 4, 'Deferido': 2, 'Verba liberada': 3,
    'Prestação em análise': 3, 'Correção da prestação': 3, 'Devolução': 3, 'Encerrado': 4
  };

  function falhou(erro) { App.toast(erro && erro.mensagem ? erro.mensagem : 'Algo deu errado. Tente de novo.'); }
  function dataBR(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function dataHora(v) {
    if (!v) return '';
    var d = new Date(v), z = function (n) { return ('0' + n).slice(-2); };
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  function numero(p) { return 'Nº ' + (p.enviado_em ? new Date(p.enviado_em).getFullYear() : new Date().getFullYear()) + '-' + ('000' + p.id).slice(-4); }
  function classe(situacao) {
    return 'status st-' + situacao.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-');
  }
  function el(tag, cls, texto) { var e = document.createElement(tag); if (cls) e.className = cls; if (texto !== undefined) e.textContent = texto; return e; }
  function moeda(v) { return v === null || v === undefined ? '-' : 'R$ ' + Number(v).toFixed(2).replace('.', ','); }

  var aberto = null;
  function guardar(id) { aberto = id; try { sessionStorage.setItem('auxilio:processo', String(id)); } catch (e) { /* ignora */ } }
  function idAberto() { if (aberto) return aberto; try { return Number(sessionStorage.getItem('auxilio:processo')) || null; } catch (e) { return null; } }

  /* ----------------------------------------------------------- listas */
  function listar(tipo) {
    var box = $('[data-processos="' + tipo + '"]'); if (!box) return;
    Api.pedir('GET', '/api/solicitacoes').then(function (lista) {
      var itens = lista.filter(function (p) {
        var fechado = ENCERRADOS.indexOf(p.situacao) > -1;
        return tipo === 'historico' ? fechado : !fechado;
      });
      box.innerHTML = '';
      if (!itens.length) {
        box.appendChild(el('p', 't-corpo c-texto-2', tipo === 'historico' ? 'Nenhum pedido encerrado ainda.' : 'Nenhum pedido em andamento.'));
        if (tipo === 'atuais') { var a = el('a', 'btn btn-primario', 'Pedir auxílio'); a.href = '#A01'; box.appendChild(a); }
        return;
      }
      itens.forEach(function (p) {
        var c = p.competicao || {};
        var link = el('a', 'h g-12 p-20 ai-c bg-superficie bd-borda r-16 clickable');
        link.href = '#';
        link.dataset.abrirProcesso = p.id;
        link.dataset.situacao = p.situacao;
        var col = el('div', 'v g-6 grow');
        col.appendChild(el('span', classe(p.situacao), p.situacao));
        col.appendChild(el('h3', 't-p', c.nome_evento || 'Pedido sem competição'));
        col.appendChild(el('p', 't-apoio c-texto-2', [numero(p), dataBR(c.data_inicio) + (c.data_termino && c.data_termino !== c.data_inicio ? ' a ' + dataBR(c.data_termino) : ''), c.cidade_uf].filter(Boolean).join(' · ')));
        if (p.situacao === 'Rascunho') col.appendChild(el('p', 't-forte c-primaria', 'Continuar preenchendo'));
        if (p.situacao === 'Pendências') col.appendChild(el('p', 't-forte c-alerta', 'Há correções para fazer'));
        link.appendChild(col);
        box.appendChild(link);
      });
    }, falhou);
  }

  /* ---------------------------------------------------------- detalhe */
  function timeline(p) {
    var ol = el('ol', 'timeline');
    var atual = ETAPA_DA_SITUACAO[p.situacao] || 0;
    var problema = p.situacao === 'Pendências' || p.situacao === 'Correção da prestação' || p.situacao === 'Indeferido' || p.situacao === 'Devolução';
    ETAPAS.forEach(function (nome, i) {
      var cls = i < atual ? 'tl-feito' : i === atual ? (problema ? 'tl-problema' : (p.situacao === 'Encerrado' ? 'tl-feito' : 'tl-atual')) : 'tl-futuro';
      var li = el('li', cls); if (i === atual) li.setAttribute('aria-current', 'step');
      li.appendChild(el('span', 'tl-mark', cls === 'tl-problema' ? '!' : ''));
      var txt = el('span', 'tl-text');
      txt.appendChild(el('span', 't-forte', i === atual && problema ? p.situacao : nome));
      var evento = (p.eventos || []).filter(function (e) {
        return (i === 0 && e.situacao === 'Em análise') || (i === atual && e.situacao === p.situacao);
      })[0];
      txt.appendChild(el('span', 't-apoio', evento ? dataHora(evento.quando) + (evento.origem === 'Sistema' ? ' · automático' : '') : (i < atual ? 'Concluído' : i === atual ? 'Em andamento' : '-')));
      li.appendChild(txt); ol.appendChild(li);
    });
    return ol;
  }

  function cartao(titulo, filhos) {
    var c = el('section', 'card'); c.appendChild(el('h2', 't-m', titulo));
    filhos.forEach(function (f) { if (f) c.appendChild(f); });
    return c;
  }
  function resumo(linhas) {
    var dl = el('dl', 'summary');
    linhas.forEach(function (l) { var d = el('div'); d.appendChild(el('dt', null, l[0])); d.appendChild(el('dd', null, l[1] || '-')); dl.appendChild(d); });
    return dl;
  }
  function alerta(tipo, titulo, texto) {
    var a = el('div', 'alert alert-' + tipo); a.setAttribute('role', 'note');
    var d = el('div'); if (titulo) d.appendChild(el('p', 'alert-title', titulo)); d.appendChild(el('p', null, texto)); a.appendChild(d);
    return a;
  }

  function detalhe(box, p) {
    var c = p.competicao || {};
    box.innerHTML = '';
    var cab = el('header', 'intro');
    cab.appendChild(el('h1', 't-g', c.nome_evento || 'Pedido'));
    cab.appendChild(el('span', classe(p.situacao), p.situacao));
    cab.appendChild(el('p', 't-corpo c-texto-2', [numero(p), dataBR(c.data_inicio) + (c.data_termino && c.data_termino !== c.data_inicio ? ' a ' + dataBR(c.data_termino) : ''), c.cidade_uf].filter(Boolean).join(' · ')));
    box.appendChild(cab);

    var abertas = (p.pendencias || []).filter(function (x) { return !x.resolvida_em; });
    if (p.situacao === 'Em análise') box.appendChild(alerta('info', null, 'A Secretaria está analisando o pedido. Você recebe um e-mail a cada mudança.'));
    if (p.situacao === 'Pendências') {
      box.appendChild(alerta('alerta', 'A Secretaria pediu ' + abertas.length + (abertas.length === 1 ? ' correção' : ' correções'),
        'Corrija só os itens abaixo e reenvie. Seu pedido não perde a posição na fila.'));
      var lista = abertas.map(function (x) {
        var item = el('div', 'h g-12 p-16 bg-alerta-suave r-12');
        var t = el('div', 'v g-2 grow');
        t.appendChild(el('p', 't-forte', x.item));
        t.appendChild(el('p', 't-corpo c-texto-2', x.comentario + (x.prazo ? ' · Prazo: ' + dataBR(x.prazo) : '')));
        item.appendChild(t); return item;
      });
      box.appendChild(cartao('O que corrigir', lista));
    }
    if (p.situacao === 'Indeferido' || (p.situacao === 'Encerrado' && p.motivo)) {
      box.appendChild(alerta('erro', p.motivo || 'Pedido indeferido', p.motivo_descricao || ''));
    }
    if (p.valor_auxilio !== null && p.valor_auxilio !== undefined) {
      box.appendChild(cartao('Auxílio', [resumo([['Valor concedido', moeda(p.valor_auxilio)], ['Depósito', p.liberado_em ? dataBR(p.liberado_em) : 'Aguardando a liberação']])]));
    }
    box.appendChild(cartao('Andamento', [timeline(p)]));

    var acoes = el('div', 'actions');
    if (p.situacao === 'Pendências') { var a = el('a', 'btn btn-primario', 'Corrigir agora'); a.href = '#C04'; acoes.appendChild(a); }
    if (p.situacao === 'Verba liberada') { var b = el('a', 'btn btn-primario', 'Prestar contas'); b.href = '#C06'; acoes.appendChild(b); }
    if (p.situacao === 'Correção da prestação') { var c9 = el('a', 'btn btn-primario', 'Corrigir a prestação'); c9.href = '#C09'; acoes.appendChild(c9); }
    if (p.situacao === 'Devolução') { var c10 = el('a', 'btn btn-primario', 'Ver a devolução'); c10.href = '#C10'; acoes.appendChild(c10); }
    if (p.situacao !== 'Rascunho') { var pdf = el('button', 'btn btn-secundario', 'Baixar PDF completo'); pdf.type = 'button'; pdf.dataset.baixarPdfPedido = p.id; acoes.appendChild(pdf); }
    var v = el('a', 'btn btn-secundario', 'Voltar'); v.href = '#'; v.setAttribute('data-back', ''); acoes.appendChild(v);
    box.appendChild(acoes);
  }

  function abrirDetalhe() {
    var tela = App.telaAtual(); var box = tela && $('[data-processo]', tela); if (!box) return;
    var id = idAberto(); if (!id) { App.go('C01'); return; }
    Api.pedir('GET', '/api/solicitacoes?id=' + id).then(function (p) { detalhe(box, p); }, falhou);
  }

  // o mesmo PDF único da Secretaria (Q45, Q57)
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-baixar-pdf-pedido]'); if (!b) return;
    b.classList.add('is-loading');
    Api.baixar('/api/solicitacoes/pdf?id=' + b.dataset.baixarPdfPedido).catch(falhou).then(function () { b.classList.remove('is-loading'); });
  });

  /* ---------------------------------------------------------- corrigir */
  // onde corrigir: a mesma tela do pedido, no assistente do atleta (A) ou do dependente (D)
  var ONDE = [
    ['Competição e despesas', 'A02', 'D03'], ['Entidade desportiva', 'A03', 'D04'], ['Currículo', 'A04', 'D05'],
    ['Documentos', 'A05', 'D06'], ['Dados bancários', 'A06', 'D07'], ['Formulários assinados', 'A07', 'D08']
  ];
  function corrigir(box, p) {
    box.innerHTML = '';
    var cab = el('header', 'intro');
    cab.appendChild(el('h1', 't-g', 'Corrigir pendências'));
    cab.appendChild(el('p', 't-corpo c-texto-2', numero(p) + ' · ' + ((p.competicao || {}).nome_evento || '')));
    box.appendChild(cab);
    var abertas = (p.pendencias || []).filter(function (x) { return !x.resolvida_em; });
    box.appendChild(cartao('O que a Secretaria pediu', abertas.map(function (x) {
      var d = el('div', 'v g-2 p-16 bg-alerta-suave r-12');
      d.appendChild(el('p', 't-forte', x.item));
      d.appendChild(el('p', 't-corpo c-texto-2', x.comentario + (x.prazo ? ' · Prazo: ' + dataBR(x.prazo) : '')));
      return d;
    })));
    var fluxo = p.eh_dependente ? 'd' : 'a';
    box.appendChild(cartao('Onde corrigir', ONDE.map(function (o) {
      var a = el('a', 'h g-12 p-16 ai-c bd-borda r-12 link', o[0]);
      a.href = '#' + (fluxo === 'd' ? o[2] : o[1]);
      a.dataset.corrigirEm = fluxo;
      return a;
    })));
    var acoes = el('div', 'actions');
    var b = el('button', 'btn btn-primario', 'Reenviar para a Secretaria'); b.type = 'button'; b.dataset.reenviar = p.id;
    acoes.appendChild(b); box.appendChild(acoes);
  }

  function abrirCorrecao() {
    var box = $('[data-corrigir]'); var id = idAberto(); if (!box) return;
    if (!id) { App.go('C01'); return; }
    Api.pedir('GET', '/api/solicitacoes?id=' + id).then(function (p) {
      // o assistente do pedido passa a editar este pedido (o rascunho em Pendências)
      var chave = 'auxilio:pedido:' + (p.eh_dependente ? 'd' : 'a') + ':' + p.pessoa;
      try { sessionStorage.setItem(chave, String(p.id)); } catch (e) { /* ignora */ }
      corrigir(box, p);
    }, falhou);
  }

  function reenviar(botao) {
    if (botao.getAttribute('aria-busy') === 'true') return;
    botao.setAttribute('aria-busy', 'true'); botao.classList.add('is-loading');
    var id = botao.dataset.reenviar;
    var mandar = function (confirmar) { return Api.pedir('POST', '/api/solicitacoes/corrigir?id=' + id, confirmar ? { confirmar_fora_da_janela: true } : {}); };
    mandar(false).then(null, function (erro) {
      if (erro.codigo === 'FORA_DA_JANELA' && window.confirm(erro.mensagem + '\n\nReenviar mesmo assim?')) return mandar(true);
      throw erro;
    }).then(function () {
      App.toast('Correções enviadas. O pedido voltou para a análise, na mesma posição da fila.');
      App.go('C02');
    }, function (erro) {
      if (erro.codigo === 'PEDIDO_INCOMPLETO') { App.toast('Ainda falta corrigir: ' + erro.campos.slice(0, 3).join(', ') + '.'); return; }
      if (erro.codigo !== 'FORA_DA_JANELA') falhou(erro);
    }).then(function () { botao.removeAttribute('aria-busy'); botao.classList.remove('is-loading'); });
  }

  /* ---------------------------------------------------------- eventos */
  document.addEventListener('click', function (e) {
    var abrir = e.target.closest('[data-abrir-processo]');
    if (abrir) {
      e.preventDefault();
      var situacao = abrir.dataset.situacao;
      if (situacao === 'Rascunho') { App.go('A01'); return; } // continua o pedido do ponto em que parou
      guardar(Number(abrir.dataset.abrirProcesso));
      App.go(TELA_DA_SITUACAO[situacao] || 'C02');
      return;
    }
    var onde = e.target.closest('[data-corrigir-em]');
    if (onde) App.liberarPassos(onde.dataset.corrigirEm);
    var r = e.target.closest('[data-reenviar]');
    if (r) reenviar(r);
  });

  function aoAbrir() {
    var tela = App.telaAtual();
    if (!tela || !App.usuario) return;
    if (tela.id === 'C01') listar('atuais');
    if (tela.id === 'C11') listar('historico');
    if (['C02', 'C03', 'C05', 'C12'].indexOf(tela.id) > -1) abrirDetalhe();
    if (tela.id === 'C04') abrirCorrecao();
  }
  window.addEventListener('hashchange', function () { setTimeout(aoAbrir, 0); });
  window.addEventListener('auxilio:sessao', aoAbrir);
})();
