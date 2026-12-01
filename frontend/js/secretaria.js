/* ==========================================================================
   Auxílio Atleta — área da Secretaria (secretaria.html) ligada à API.

   Sessão com verificação em duas etapas (S01), painel (S02), fila (S03),
   análise (S04) com os diálogos de decisão (S06-S09), encerrados (S15) e
   configurações do programa (S16). O main.js chama Conta.antes[idDaTela]
   quando o botão principal passa no validate().
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api;
  if (!App || !Api) return;
  var $ = App.$, $$ = App.$$;

  // 'conferindo' até /api/secretaria/sessao responder; depois 'logado', 'mfa', 'deslogado' ou 'sem-conexao'
  var estado = 'conferindo';
  var fator = null;      // fator TOTP em cadastro (primeiro acesso)
  var atual = null;      // pedido aberto na S04 (ou o escolhido para liberar)
  var fila = [];         // última fila carregada (S03)
  var encerrados = [];   // última lista da S15
  var CHAVE = 'sec:pedido';

  /* ------------------------------------------------------------ auxiliares */
  function el(tag, cls, texto) { var e = document.createElement(tag); if (cls) e.className = cls; if (texto !== undefined && texto !== null) e.textContent = texto; return e; }
  function ico(nome) { return '<svg class="ic" aria-hidden="true"><use href="#' + nome + '"/></svg>'; }
  function falhou(erro) { App.toast(erro && erro.mensagem ? erro.mensagem : 'Algo deu errado. Tente de novo.'); }
  function dataBR(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function dataISO(v) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((v || '').trim()); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  function z(n) { return ('0' + n).slice(-2); }
  function dataHora(v) { if (!v) return ''; var d = new Date(v); return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function diaHora(v) { if (!v) return ''; var d = new Date(v); return z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' · ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function moeda(v) { return v === null || v === undefined ? '-' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function numero(p) { return 'Nº ' + (p.enviado_em ? new Date(p.enviado_em).getFullYear() : new Date().getFullYear()) + '-' + ('000' + p.id).slice(-4); }
  function slug(t) { return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-'); }
  function pill(situacao) { return el('span', 'status st-' + slug(situacao), situacao); }
  function etiqueta(texto, cor) { var p = el('span', 'pill ' + (cor || 'bg-primaria-suave')); p.appendChild(el('span', 't-etiqueta ' + (cor === 'bg-alerta-suave' ? 'c-alerta' : 'c-primaria'), texto)); return p; }
  function cpf(v) { return v && v.length === 11 ? v.slice(0, 3) + '.' + v.slice(3, 6) + '.' + v.slice(6, 9) + '-' + v.slice(9) : (v || '-'); }
  function iniciais(nome) { return (nome || '?').split(/\s+/).filter(Boolean).map(function (x) { return x[0]; }).slice(0, 2).join('').toUpperCase(); }
  function normal(t) { return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function sn(v) { return v === true ? 'Sim' : v === false ? 'Não' : '-'; }
  function idade(nasc, dia) {
    if (!nasc) return null;
    var n = nasc.split('-').map(Number), d = (dia || new Date().toISOString().slice(0, 10)).split('-').map(Number);
    return d[0] - n[0] - (d[1] < n[1] || (d[1] === n[1] && d[2] < n[2]) ? 1 : 0);
  }

  // um pedido por vez: o botão fica "carregando" e ignora cliques repetidos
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

  function guardar(id) { try { sessionStorage.setItem(CHAVE, String(id)); } catch (e) { /* ignora */ } }
  function idGuardado() { try { return Number(sessionStorage.getItem(CHAVE)) || null; } catch (e) { return null; } }

  /* ----------------------------------------------------- sessão e login (S01) */
  var cardLogin = $('[data-login]'), cardMfa = $('[data-mfa]');

  function mostrarLogin() { if (cardLogin) cardLogin.hidden = false; if (cardMfa) cardMfa.hidden = true; }

  function mostrarMfa(passo) {
    if (!cardLogin || !cardMfa) return;
    cardLogin.hidden = true; cardMfa.hidden = false;
    var qr = $('[data-mfa-qr]', cardMfa), texto = $('[data-mfa-texto]', cardMfa);
    var codigo = document.getElementById('S01-f5'); if (codigo) codigo.value = '';
    if (passo === 'cadastrar') {
      texto.textContent = 'Para proteger os dados dos atletas, a área da Secretaria pede um código do celular além da senha.';
      Api.pedir('POST', '/api/secretaria/mfa/cadastrar').then(function (r) {
        fator = r.fator;
        $('[data-mfa-img]', qr).src = r.qr_code;
        $('[data-mfa-segredo]', qr).textContent = r.segredo || '';
        qr.hidden = false;
      }, function (erro) {
        if (erro.codigo === 'MFA_JA_CADASTRADO') { mostrarMfa('verificar'); return; }
        falhou(erro);
      });
    } else {
      fator = null;
      qr.hidden = true;
      texto.textContent = 'Digite o código de 6 números do aplicativo autenticador.';
    }
    setTimeout(function () { if (codigo) codigo.focus(); }, 120);
  }

  // depois do login (ou ao abrir a página): em que passo a Secretaria está
  function conferir() {
    return Api.pedir('GET', '/api/secretaria/sessao').then(function (s) {
      if (s.mfa === 'ok') { estado = 'logado'; App.usuario = { id: s.id, email: s.email, nome: null }; return 'ok'; }
      estado = 'mfa';
      mostrarMfa(s.mfa);
      return s.mfa;
    }, function (erro) {
      App.usuario = null;
      if (erro.status === 403) {
        // conta de atleta não entra aqui
        estado = 'deslogado';
        App.toast('Esta conta não é da Secretaria. Use o portal do atleta.');
        return Api.pedir('POST', '/api/auth/logout').catch(function () {}).then(function () { return 'fora'; });
      }
      estado = erro.status === 401 ? 'deslogado' : 'sem-conexao';
      return 'fora';
    });
  }

  function sair() {
    Api.pedir('POST', '/api/auth/logout').catch(function () {}).then(function () {
      estado = 'deslogado'; App.usuario = null; atual = null;
      try { sessionStorage.removeItem(CHAVE); } catch (e) { /* ignora */ }
      mostrarLogin();
      App.go('S01');
    });
  }

  var antes = {};

  antes.S01 = function (tela, href, botao) {
    var email = (document.getElementById('S01-f3').value || '').trim().toLowerCase();
    var senha = document.getElementById('S01-f4').value;
    enquanto(botao, function () {
      return Api.pedirProtegido('/api/auth/login', { email: email, senha: senha }).then(function () {
        document.getElementById('S01-f4').value = '';
        return conferir().then(function (passo) { if (passo === 'ok') App.go('S02'); });
      }, function (erro) {
        if (erro.codigo === 'CREDENCIAIS_INVALIDAS') { App.toast('E-mail ou senha incorretos.'); return; }
        falhou(erro);
      });
    });
  };

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-mfa-confirmar]');
    if (b) {
      var codigo = (document.getElementById('S01-f5').value || '').replace(/\D/g, '');
      if (codigo.length !== 6) { App.toast('Digite os 6 números do aplicativo.'); return; }
      enquanto(b, function () {
        return Api.pedir('POST', '/api/secretaria/mfa/verificar', fator ? { codigo: codigo, fator: fator } : { codigo: codigo }).then(function () {
          return conferir().then(function (passo) { if (passo === 'ok') { App.toast('Verificação concluída.'); App.go('S02'); } });
        }, falhou);
      });
      return;
    }
    if (e.target.closest('[data-mfa-sair]') || e.target.closest('.side-out')) { e.preventDefault(); e.stopPropagation(); sair(); }
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'S01-f5') { e.preventDefault(); $('[data-mfa-confirmar]').click(); }
  });

  /* ------------------------------------------------------------ painel (S02) */
  function kpi(cls, icone, titulo, numeroTxt, legenda, medidor) {
    var a = el('article', 'rel-kpi ' + cls);
    var t = el('p', 'rel-kpi-tit'); t.innerHTML = ico(icone); t.appendChild(document.createTextNode(titulo)); a.appendChild(t);
    a.appendChild(el('p', 'rel-kpi-num', numeroTxt));
    if (medidor !== undefined) {
      var m = el('div', 'meter'); m.setAttribute('role', 'meter'); m.setAttribute('aria-valuemin', '0'); m.setAttribute('aria-valuemax', '100');
      m.setAttribute('aria-valuenow', String(medidor)); m.setAttribute('aria-label', medidor + '% do teto');
      var barra = el('span'); barra.style.width = Math.min(100, medidor) + '%'; m.appendChild(barra); a.appendChild(m);
    }
    a.appendChild(el('p', 'rel-kpi-leg', legenda));
    return a;
  }

  function linhaRel(p, prestacao) {
    var tr = el('tr');
    var c = p.competicao || {};
    tr.dataset.data = c.data_inicio || '';
    tr.dataset.situacao = p.situacao;
    var td1 = el('td'), at = el('div', 'rel-atleta'), ini = el('span', 'rel-ini', iniciais(p.pessoa.nome)); ini.setAttribute('aria-hidden', 'true');
    var col = el('div'); col.appendChild(el('p', 'rel-nome', p.pessoa.nome));
    col.appendChild(el('p', 'rel-sub', p.responsavel ? 'Dependente · resp. ' + p.responsavel.nome : 'Próprio'));
    col.appendChild(el('p', 'rel-sub', numero(p) + (p.ordem ? ' · Ordem #' + p.ordem : '')));
    at.appendChild(ini); at.appendChild(col); td1.appendChild(at); tr.appendChild(td1);
    var td2 = el('td');
    if (prestacao) {
      td2.appendChild(el('p', 'rel-forte', c.nome_evento || '-'));
      td2.appendChild(el('p', 'rel-sub', 'Fim da competição em ' + dataBR(c.data_termino)));
      tr.appendChild(td2);
      var td3 = el('td'); td3.appendChild(el('p', 'rel-forte', dataBR(p.prazo_prestacao)));
      var lbl = el('p', 'rel-prazo'); td3.appendChild(lbl); tr.appendChild(td3);
      if (p.prazo_prestacao) {
        var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        var d = p.prazo_prestacao.split('-'), dias = Math.round((new Date(+d[0], +d[1] - 1, +d[2]) - hoje) / 86400000);
        if (dias < 0) { lbl.textContent = 'Prazo vencido há ' + (-dias) + (dias === -1 ? ' dia' : ' dias'); lbl.classList.add('is-vencido'); tr.classList.add('is-atencao'); }
        else if (dias === 0) { lbl.textContent = 'Vence hoje'; lbl.classList.add('is-vencido'); tr.classList.add('is-atencao'); }
        else if (dias <= 5) { lbl.textContent = 'Vence em ' + dias + (dias === 1 ? ' dia' : ' dias'); lbl.classList.add('is-proximo'); tr.classList.add('is-proximo'); }
        else lbl.textContent = 'Faltam ' + dias + ' dias';
      }
    } else {
      td2.appendChild(el('p', 'rel-forte', dataBR(c.data_inicio)));
      td2.appendChild(el('p', 'rel-sub', 'Data da competição'));
      var ul = el('ul', 'rel-lista'); ul.appendChild(el('li', '', 'Modalidade: ' + (c.modalidade || '-'))); ul.appendChild(el('li', '', 'Entrada: ' + diaHora(p.enviado_em)));
      td2.appendChild(ul); tr.appendChild(td2);
    }
    var td4 = el('td'); td4.appendChild(pill(p.situacao));
    var sinais = el('div', 'rel-sinais');
    if (p.marcas.fora_da_janela) sinais.appendChild(el('span', 'rel-sinal', 'Fora da janela'));
    if (p.marcas.prazo_vencido) sinais.appendChild(el('span', 'rel-sinal', 'Prazo de correção vencido'));
    if (p.marcas.empate) sinais.appendChild(el('span', 'rel-sinal', 'Empate do dia'));
    if (p.marcas.nunca_recebeu) sinais.appendChild(el('span', 'rel-sinal', 'Nunca recebeu'));
    if (sinais.children.length) td4.appendChild(sinais);
    if (prestacao) { var li = el('ul', 'rel-lista'); li.appendChild(el('li', '', 'Concedido: ' + moeda(p.valor_auxilio))); td4.appendChild(li); }
    if (['Pendências', 'Correção da prestação', 'Devolução'].indexOf(p.situacao) > -1) tr.classList.add('is-atencao');
    tr.appendChild(td4);
    var td5 = el('td', 'rel-acao'), a = el('a', 'link', prestacao ? 'Ver prestação ' : 'Analisar ');
    a.href = prestacao ? '#S10' : '#S04'; if (!prestacao) a.dataset.abrir = p.id;
    a.insertAdjacentHTML('beforeend', ico('i-chev-r'));
    td5.appendChild(a); tr.appendChild(td5);
    return tr;
  }

  function preencherTabela(tbody, linhas) {
    var vazio = $('.rel-vazio', tbody);
    $$('tr:not(.rel-vazio)', tbody).forEach(function (tr) { tr.remove(); });
    linhas.forEach(function (tr) { tbody.insertBefore(tr, vazio); });
    if (vazio) vazio.hidden = linhas.length > 0;
  }

  function painel() {
    var tela = document.getElementById('S02');
    Api.pedir('GET', '/api/secretaria/painel').then(function (p) {
      var v = p.verba;
      $('[data-painel-ano]', tela).textContent = 'Ano ' + p.ano + ' · o pedido consome a verba do ano em que foi deferido';
      var kpis = $('[data-painel-kpis]', tela); kpis.innerHTML = '';
      var aviso = $('[data-painel-aviso]', tela); if (aviso) aviso.remove();
      var avisos = [];
      if (!v.cadastrada) avisos.push(['alert-alerta', 'Verba de ' + p.ano + ' não cadastrada', 'Cadastre a verba do ano em Configurações para poder deferir.']);
      else if (p.saldo_zerado) avisos.push(['alert-alerta', 'Saldo do ano chegou a zero', 'Sem verba, os pedidos são indeferidos com o motivo "Sem verba no ciclo". Se quiser, feche as solicitações em Configurações.']);
      if (p.configuracao.solicitacoes_fechadas) avisos.push(['alert-info', 'Solicitações fechadas', 'Mensagem para os atletas: ' + (p.configuracao.mensagem_fechado || p.configuracao.mensagem_padrao)]);
      if (avisos.length) {
        var box = el('div', 'v g-8'); box.dataset.painelAviso = '';
        avisos.forEach(function (a) {
          var al = el('div', 'alert ' + a[0]); al.setAttribute('role', 'note'); al.innerHTML = ico(a[0] === 'alert-info' ? 'i-info' : 'i-alerta');
          var d = el('div'); d.appendChild(el('p', 'alert-title', a[1])); d.appendChild(el('p', '', a[2]));
          var link = el('a', 'link', 'Abrir configurações'); link.href = '#S16'; d.appendChild(link);
          al.appendChild(d); box.appendChild(al);
        });
        kpis.parentNode.insertBefore(box, kpis);
      }
      var pct = v.teto > 0 ? Math.round((v.concedido - v.devolvido) / v.teto * 100) : 0;
      kpis.appendChild(kpi('rel-kpi-escuro', 'i-dinheiro', 'Teto do ano (1% da verba da Secretaria)', v.cadastrada ? moeda(v.teto) : 'Não cadastrada', v.cadastrada ? 'Verba da Secretaria: ' + moeda(v.verba_total) : 'Cadastre em Configurações'));
      kpis.appendChild(kpi('rel-kpi-medio', 'i-grafico', 'Concedido', moeda(v.concedido), pct + '% do teto' + (v.devolvido ? ' · devolvido ' + moeda(v.devolvido) : ''), pct));
      kpis.appendChild(kpi('rel-kpi-verde', 'i-check', 'Disponível', moeda(v.saldo), v.teto > 0 ? Math.max(0, 100 - pct) + '% do teto' : '-'));
      var at = p.atencao, total = at.pendencias + at.devolucoes;
      var k = kpi('rel-kpi-atencao', 'i-alerta', 'Precisa de atenção', '', at.pendencias + ' pendências · ' + at.devolucoes + ' devoluções · ' + at.prazo_vencido + ' com prazo vencido');
      var num = $('.rel-kpi-num', k); num.textContent = total + ' '; num.appendChild(el('span', 'rel-kpi-un', total === 1 ? 'processo' : 'processos'));
      kpis.appendChild(k);
      $$('[data-conta]', tela).forEach(function (s) { s.textContent = p.por_situacao[s.dataset.conta] || 0; });
      preencherTabela($('[data-painel-fila]', tela), p.fila.map(function (x) { return linhaRel(x, false); }));
      preencherTabela($('[data-painel-prestacoes]', tela), p.prestacoes.map(function (x) { return linhaRel(x, true); }));
    }, falhou);
  }

  /* -------------------------------------------------------------- fila (S03) */
  function celula(rotulo) { var td = el('td'); td.dataset.col = rotulo; return td; }

  function linhaFila(p) {
    var c = p.competicao || {}, tr = el('tr');
    tr.dataset.situacao = p.situacao; tr.dataset.modalidade = c.modalidade || '';
    tr.dataset.busca = normal([p.pessoa.nome, p.responsavel && p.responsavel.nome, numero(p), p.id, c.nome_evento].join(' '));
    var t1 = celula('Ordem · entrada'); t1.appendChild(el('p', 't-forte', p.ordem ? '#' + p.ordem : '-')); t1.appendChild(el('p', 't-apoio c-texto-2', diaHora(p.enviado_em))); tr.appendChild(t1);
    var t2 = celula('Atleta'); t2.appendChild(el('p', 't-forte', p.pessoa.nome)); t2.appendChild(el('p', 't-apoio c-texto-2', p.responsavel ? 'Dependente · resp. ' + p.responsavel.nome : 'Próprio')); tr.appendChild(t2);
    var t3 = celula('Modalidade'); t3.appendChild(el('p', 't-corpo', c.modalidade || '-')); tr.appendChild(t3);
    var t4 = celula('Competição'); t4.appendChild(el('p', 't-corpo', dataBR(c.data_inicio))); t4.appendChild(el('p', 't-apoio c-texto-2', c.nome_evento || '')); tr.appendChild(t4);
    var t5 = celula('Status'); var v5 = el('div', 'v g-6'); v5.appendChild(pill(p.situacao));
    if (p.marcas.fora_da_janela) v5.appendChild(etiqueta('Fora da janela', 'bg-alerta-suave'));
    if (p.marcas.prazo_vencido) v5.appendChild(etiqueta('Prazo de correção vencido', 'bg-alerta-suave'));
    t5.appendChild(v5); tr.appendChild(t5);
    var t6 = celula('Desempate');
    if (p.marcas.empate) {
      var w = el('div', 'h g-6 wrap'); w.appendChild(etiqueta('Empate do dia'));
      if (p.marcas.modalidade_nao_contemplada) w.appendChild(etiqueta('Modalidade não contemplada'));
      if (p.marcas.nunca_recebeu) w.appendChild(etiqueta('Nunca recebeu'));
      t6.appendChild(w);
    } else t6.appendChild(el('p', 't-corpo c-texto-2', '-'));
    tr.appendChild(t6);
    var t7 = celula('Ação'), acoes = el('div', 'v g-4');
    if (p.situacao === 'Deferido') {
      var b = el('button', 'h g-6 py-12 px-0 ai-c self-start link'); b.type = 'button'; b.dataset.dialog = 'S09'; b.dataset.liberar = p.id;
      b.appendChild(el('span', 't-forte c-primaria d-block', 'Liberar')); b.insertAdjacentHTML('beforeend', ico('i-chev-r')); acoes.appendChild(b);
    }
    var a = el('a', 'h g-6 py-12 px-0 ai-c self-start link'); a.href = '#S04'; a.dataset.abrir = p.id;
    a.appendChild(el('span', 't-forte c-primaria d-block', 'Analisar')); a.insertAdjacentHTML('beforeend', ico('i-chev-r')); acoes.appendChild(a);
    t7.appendChild(acoes); tr.appendChild(t7);
    return tr;
  }

  function filtrarFila() {
    var tela = document.getElementById('S03');
    var sit = $('[data-fila-situacao]', tela).value, mod = $('[data-fila-modalidade]', tela).value, q = normal($('[data-fila-busca]', tela).value.trim());
    var n = 0;
    $$('tbody[data-fila] tr[data-situacao]', tela).forEach(function (tr) {
      var ok = (!sit || tr.dataset.situacao === sit) && (!mod || tr.dataset.modalidade === mod) && (!q || tr.dataset.busca.indexOf(q) > -1);
      tr.hidden = !ok; if (ok) n++;
    });
    var vazio = $('tbody[data-fila] .fila-vazia', tela); if (vazio) vazio.hidden = n > 0;
  }

  function carregarFila() {
    var tela = document.getElementById('S03'), tbody = $('tbody[data-fila]', tela);
    Api.pedir('GET', '/api/secretaria/fila').then(function (lista) {
      fila = lista;
      tbody.innerHTML = '';
      lista.forEach(function (p) { tbody.appendChild(linhaFila(p)); });
      var vazio = el('tr', 'fila-vazia'); var td = el('td', 't-corpo c-texto-2', 'Nenhum pedido na fila com esses filtros.'); td.colSpan = 7; vazio.appendChild(td); tbody.appendChild(vazio);
      var sel = $('[data-fila-modalidade]', tela), escolhida = sel.value;
      var mods = lista.map(function (p) { return p.competicao && p.competicao.modalidade; }).filter(Boolean)
        .filter(function (m, i, a) { return a.indexOf(m) === i; }).sort();
      sel.innerHTML = '<option value="">Todas</option>';
      mods.forEach(function (m) { var o = el('option', '', m); o.value = m; sel.appendChild(o); });
      sel.value = mods.indexOf(escolhida) > -1 ? escolhida : '';
      filtrarFila();
    }, falhou);
  }

  ['input', 'change'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (e.target.closest && e.target.closest('#S03 .filters')) filtrarFila();
      if (e.target.closest && e.target.closest('#S15 .filters')) filtrarEncerrados();
    });
  });

  /* --------------------------------------------------------- encerrados (S15) */
  function filtrarEncerrados() {
    var tela = document.getElementById('S15');
    var sit = $('[data-enc-situacao]', tela).value, q = normal($('[data-enc-busca]', tela).value.trim());
    $$('tbody[data-encerrados] tr[data-situacao]', tela).forEach(function (tr) {
      tr.hidden = !((!sit || tr.dataset.situacao === sit) && (!q || tr.dataset.busca.indexOf(q) > -1));
    });
  }

  function carregarEncerrados() {
    var tbody = $('#S15 tbody[data-encerrados]');
    Api.pedir('GET', '/api/secretaria/encerrados').then(function (lista) {
      encerrados = lista;
      tbody.innerHTML = '';
      if (!lista.length) { var tr0 = el('tr'), td0 = el('td', 't-corpo c-texto-2', 'Nenhum processo encerrado ainda.'); td0.colSpan = 6; tr0.appendChild(td0); tbody.appendChild(tr0); return; }
      lista.forEach(function (p) {
        var c = p.competicao || {}, tr = el('tr');
        tr.dataset.situacao = p.situacao; tr.dataset.busca = normal([p.pessoa.nome, numero(p), p.id, c.nome_evento].join(' '));
        var t1 = celula('Pedido'); t1.appendChild(el('p', 't-forte', numero(p))); tr.appendChild(t1);
        var t2 = celula('Atleta'); t2.appendChild(el('p', 't-forte', p.pessoa.nome)); if (p.responsavel) t2.appendChild(el('p', 't-apoio c-texto-2', 'resp. ' + p.responsavel.nome)); tr.appendChild(t2);
        var t3 = celula('Competição'); t3.appendChild(el('p', 't-corpo', c.nome_evento || '-')); t3.appendChild(el('p', 't-apoio c-texto-2', dataBR(c.data_inicio))); tr.appendChild(t3);
        var t4 = celula('Situação'); t4.appendChild(pill(p.situacao)); if (p.motivo) t4.appendChild(el('p', 't-apoio c-texto-2', p.motivo)); tr.appendChild(t4);
        var t5 = celula('Data'); t5.appendChild(el('p', 't-corpo', dataBR(p.enviado_em))); tr.appendChild(t5);
        var t6 = celula('Ação'), a = el('a', 'link', 'Ver'); a.href = '#S04'; a.dataset.abrir = p.id; t6.appendChild(a); tr.appendChild(t6);
        tbody.appendChild(tr);
      });
      filtrarEncerrados();
    }, falhou);
  }

  /* ----------------------------------------------------------- análise (S04) */
  var NOMES_DOC = {
    rg: 'RG', cnh: 'CNH', 'certidao-nascimento': 'Certidão de nascimento',
    requerimento: 'Requerimento assinado (Anexo I)', 'termo-compromisso': 'Termo de compromisso e imagem (Anexo IV)',
    'termo-pais': 'Autorização dos pais (Anexo III)', competicao: 'Comprovante da competição', curriculo: 'Comprovante do currículo',
    'residencia-atual': 'Comprovante de residência atual', 'residencia-antiga': 'Comprovante de residência de 1 ano atrás',
    'certidao-criminal': 'Certidão criminal negativa', 'boletim-ou-declaracao': 'Boletim ou declaração escolar',
    certificado: 'Certificado de participação', 'post-redes': 'Print da divulgação', 'comprovante-devolucao': 'Comprovante da devolução',
    'comprovante-deposito': 'Comprovante do depósito'
  };

  function bandeira(item) {
    var b = el('button', 'flag-btn icon-only'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', 'Sinalizar ' + item); b.dataset.item = item; b.innerHTML = ico('i-bandeira');
    return b;
  }
  function linha(rotulo, valor, item) {
    var d = el('div', 'h g-16 py-8 px-0 ai-c');
    d.appendChild(el('p', 't-corpo c-texto-2', rotulo));
    d.appendChild(el('p', 't-forte grow', valor === null || valor === undefined || valor === '' ? '-' : String(valor)));
    if (item !== false) d.appendChild(bandeira(item || rotulo));
    return d;
  }
  function cartao(titulo, linhas) {
    var s = el('section', 'card'); s.appendChild(el('h2', 't-m', titulo));
    linhas.forEach(function (l) { if (l) s.appendChild(l); });
    return s;
  }
  function endereco(e) { return e ? [e.rua + (e.numero ? ', ' + e.numero : ''), e.complemento, e.bairro, e.cidade + '/' + e.estado_uf].filter(Boolean).join(' · ') : '-'; }

  function docLinha(nome, id, sub) {
    var d = el('div', 'h g-12 py-12 px-16 ai-c r-10' + (id ? '' : ' bg-alerta-suave')); d.dataset.doc = nome;
    d.insertAdjacentHTML('beforeend', ico('i-arquivo'));
    var t = el('div', 'v g-2 grow'); t.appendChild(el('p', 't-forte', nome)); t.appendChild(el('p', id ? 't-apoio c-texto-2' : 't-apoio c-alerta', sub || (id ? 'Enviado' : 'Não enviado')));
    d.appendChild(t);
    if (id) {
      var ver = el('button', 'h g-6 py-12 px-0 ai-c link'); ver.type = 'button'; ver.dataset.verDoc = id;
      ver.insertAdjacentHTML('beforeend', ico('i-olho')); ver.appendChild(el('span', 't-forte c-primaria d-block', 'Ver'));
      d.appendChild(ver);
    }
    var f = el('button', 'flag-btn'); f.type = 'button'; f.setAttribute('aria-pressed', 'false'); f.dataset.item = nome;
    f.innerHTML = ico('i-bandeira'); f.appendChild(el('span', '', 'Sinalizar'));
    d.appendChild(f);
    return d;
  }

  function botao(texto, cls, dialogo) { var b = el('button', 'btn ' + cls, texto); b.type = 'button'; b.dataset.dialog = dialogo; return b; }

  function analisar() {
    var box = $('#S04 [data-analise]');
    var id = idGuardado();
    if (!id) { App.go('S03'); return; }
    box.innerHTML = '<p class="t-apoio c-texto-2">Carregando…</p>';
    Api.pedir('GET', '/api/secretaria/solicitacao?id=' + id).then(function (p) { atual = p; montarAnalise(box, p); }, function (erro) {
      box.innerHTML = ''; box.appendChild(el('p', 't-corpo c-alerta', erro.mensagem || 'Não foi possível abrir o pedido.'));
    });
  }

  function montarAnalise(box, p) {
    box.innerHTML = '';
    var pes = p.pessoa_dados || {}, c = p.competicao || {}, d = p.despesas || {};
    var topo = el('div', 'h g-16 ai-c n-titulo'), txt = el('div', 'v g-8 grow'), l1 = el('div', 'h g-12 ai-c wrap');
    l1.appendChild(el('h1', 't-g', pes.nome || 'Pedido')); l1.appendChild(pill(p.situacao));
    if (p.marcas.fora_da_janela) l1.appendChild(etiqueta('Fora da janela', 'bg-alerta-suave'));
    if (p.marcas.prazo_vencido) l1.appendChild(etiqueta('Prazo de correção vencido', 'bg-alerta-suave'));
    if (p.marcas.empate) l1.appendChild(etiqueta('Empate do dia'));
    if (p.marcas.modalidade_nao_contemplada) l1.appendChild(etiqueta('Modalidade não contemplada'));
    if (p.marcas.nunca_recebeu) l1.appendChild(etiqueta('Nunca recebeu'));
    txt.appendChild(l1);
    txt.appendChild(el('p', 't-corpo c-texto-2', [numero(p), p.eh_dependente ? 'Dependente' : 'Próprio', p.idade_no_envio !== null ? p.idade_no_envio + ' anos no envio' : '', p.ordem ? 'Ordem de entrada #' + p.ordem : '', dataHora(p.enviado_em)].filter(Boolean).join(' · ')));
    topo.appendChild(txt);
    var acoes = el('div', 'actions');
    acoes.appendChild(botao('Baixar PDF único', 'btn-secundario', 'S05'));
    if (p.situacao === 'Em análise') {
      acoes.appendChild(botao('Indeferir', 'btn-secundario', 'S08'));
      acoes.appendChild(botao('Pedir correções', 'btn-secundario', 'S07'));
      acoes.appendChild(botao('Deferir', 'btn-primario', 'S06'));
    } else if (p.situacao === 'Pendências') {
      acoes.appendChild(botao('Indeferir', 'btn-secundario', 'S08'));
    } else if (p.situacao === 'Deferido') {
      acoes.appendChild(botao('Liberar verba', 'btn-primario', 'S09'));
    }
    topo.appendChild(acoes);
    box.appendChild(topo);

    if (p.situacao === 'Pendências') {
      var al = el('div', 'alert ' + (p.marcas.prazo_vencido ? 'alert-alerta' : 'alert-info')); al.setAttribute('role', 'note'); al.innerHTML = ico('i-info');
      var ad = el('div'); ad.appendChild(el('p', 'alert-title', p.marcas.prazo_vencido ? 'O prazo de correção venceu' : 'Esperando as correções do solicitante'));
      ad.appendChild(el('p', '', p.marcas.prazo_vencido ? 'O solicitante não pode mais reenviar. Você pode indeferir com o motivo "Prazo de correção vencido".' : 'Quando ele reenviar, o pedido volta para Em análise, na mesma posição da fila.'));
      al.appendChild(ad); box.appendChild(al);
    }

    var cols = el('div', 'h g-24 n-colunas'), dados = el('div', 'v g-16 grow'), docs = el('div', 'v g-16');
    var ida = idade(pes.data_nascimento);
    dados.appendChild(cartao('Atleta', [
      linha('Nome', pes.nome), linha('CPF', cpf(pes.cpf)),
      linha('Nascimento', dataBR(pes.data_nascimento) + (ida !== null ? ' · ' + ida + ' anos' : '')),
      linha('RG', pes.rg ? pes.rg + (pes.rg_uf ? ' ' + pes.orgao_expedidor + '/' + pes.rg_uf : '') : '-'),
      linha('Modalidade principal', p.atleta && p.atleta.modalidade_principal),
      linha('Paratleta / Bolsa Atleta', p.atleta ? sn(p.atleta.paratleta) + ' / ' + sn(p.atleta.recebe_bolsa_atleta) : '-'),
      linha('Contrato formal com a entidade', p.atleta ? sn(p.atleta.contrato_formal_entidade) : '-'),
      linha('Endereço', endereco(pes.endereco)),
      linha('Celular', pes.telefones && pes.telefones.telefone_celular, false), linha('E-mail', pes.email, false)
    ]));
    if (p.responsavel) {
      var r = p.responsavel;
      dados.appendChild(cartao('Responsável', [linha('Nome', r.nome, 'Responsável · nome'), linha('Vínculo', r.vinculo, false), linha('CPF', cpf(r.cpf), 'Responsável · CPF'),
        linha('Celular', r.telefones && r.telefones.telefone_celular, false), linha('E-mail', r.email, false)]));
    }
    var dentro = c.data_inicio && p.enviado_em ? Math.round((new Date(c.data_inicio + 'T12:00:00') - new Date(p.enviado_em)) / 86400000) : null;
    dados.appendChild(cartao('Competição', [
      linha('Evento', c.nome_evento), linha('Realização', c.realizacao),
      linha('Data', dataBR(c.data_inicio) + (c.data_termino && c.data_termino !== c.data_inicio ? ' a ' + dataBR(c.data_termino) : '') + (dentro !== null ? ' · ' + dentro + ' dias depois do envio' + (p.marcas.fora_da_janela ? ' (fora de 45 a 90)' : ' (dentro de 45 a 90)') : '')),
      linha('Modalidade / categoria', [c.modalidade, c.categoria].filter(Boolean).join(' · ')), linha('Nível', c.nivel),
      linha('Cidade', c.cidade_uf), linha('Local', c.local)
    ]));
    var e = p.entidade || {};
    dados.appendChild(cartao('Entidade desportiva', [linha('Nome', e.nome, 'Entidade · nome'), linha('E-mail', e.email, 'Entidade · e-mail'),
      linha('Nº de atleta', e.numero_atleta, 'Entidade · nº de atleta'), linha('CNPJ', e.cnpj, 'Entidade · CNPJ')]));
    dados.appendChild(cartao('Currículo esportivo', p.curriculo.length ? p.curriculo.map(function (i) {
      return linha(i.nome_evento + ' · ' + dataBR(i.data), [i.colocacao, i.nivel].filter(Boolean).join(' · '), 'Currículo · ' + i.nome_evento);
    }) : [el('p', 't-corpo c-texto-2', 'Sem competições no currículo.')]));
    var precisa = [d.transporte && 'Transporte', d.hospedagem && 'Hospedagem' + (d.quant_diaria ? ' (' + d.quant_diaria + ' diárias)' : ''), d.alimentacao && 'Alimentação', d.taxa_inscricao && 'Taxa de inscrição'].filter(Boolean);
    dados.appendChild(cartao('Despesas', [linha('Precisa de', precisa.join(', '), 'Despesas'), linha('Relevância para o município', d.relevancia, 'Relevância')]));
    var cb = p.conta;
    dados.appendChild(cartao('Dados bancários', [
      linha('Conta', cb ? cb.banco + ' · ag. ' + cb.agencia + ' · ' + (cb.tipo_conta === 'Poupança' ? 'poupança' : 'c/c') + ' ' + cb.conta : '-', 'Dados bancários'),
      linha('Titular', cb ? (cb.titular === 'responsavel' && p.responsavel ? p.responsavel.nome + ' (responsável)' : pes.nome) : '-', 'Titular da conta')
    ]));
    dados.appendChild(cartao('Termos', [linha('Termos e compromissos', p.termos_aceitos_em ? 'Aceitos em ' + dataBR(p.termos_aceitos_em) : 'Não aceitos', false),
      linha('Declaração', p.declaracao_em ? 'Aceita em ' + dataBR(p.declaracao_em) : 'Não aceita', false)]));
    if (p.valor_auxilio !== null || p.motivo || p.liberado_em) {
      dados.appendChild(cartao('Decisão', [
        p.km_distancia !== null ? linha('Distância ida e volta', p.km_distancia + ' km', false) : null,
        p.valor_auxilio !== null ? linha('Valor concedido', moeda(p.valor_auxilio), false) : null,
        p.liberado_em ? linha('Depósito', dataBR(p.liberado_em), false) : null,
        p.motivo ? linha('Motivo', p.motivo, false) : null,
        p.motivo_descricao ? linha('Descrição', p.motivo_descricao, false) : null
      ]));
    }
    if (p.pendencias.length) {
      dados.appendChild(cartao('Correções pedidas', p.pendencias.map(function (x) {
        return linha(x.item, x.comentario + (x.prazo ? ' · prazo ' + dataBR(x.prazo) : '') + (x.resolvida_em ? ' · reenviado ' + dataBR(x.resolvida_em) : ' · aberta'), false);
      })));
    }
    dados.appendChild(cartao('Linha do tempo', p.eventos.map(function (x) { return linha(dataHora(x.quando), x.situacao + ' · ' + x.origem, false); })));

    // documentos: os exigidos pela idade no primeiro envio, e o que chegou
    var tem = {}; p.documentos.forEach(function (x) { (tem[x.categoria] = tem[x.categoria] || []).push(x); });
    var idadeEnvio = p.idade_no_envio !== null ? p.idade_no_envio : ida;
    var lista = el('section', 'card'); lista.appendChild(el('h2', 't-m', 'Documentos'));
    lista.appendChild(docLinha('Identidade (' + (p.identidade ? (NOMES_DOC[p.identidade.categoria] || 'RG') : 'RG ou CNH') + ')', p.identidade && p.identidade.id));
    if (idadeEnvio < 18) lista.appendChild(docLinha('Identidade do responsável', p.identidade_responsavel && p.identidade_responsavel.id));
    var exigidos = ['requerimento', 'termo-compromisso', 'competicao', 'residencia-atual', 'residencia-antiga'];
    if (idadeEnvio < 18) exigidos.push('termo-pais');
    if (idadeEnvio < 16) exigidos.push('boletim-ou-declaracao');
    if (idadeEnvio >= 18) exigidos.push('certidao-criminal');
    exigidos.forEach(function (cat) { var x = (tem[cat] || [])[0]; lista.appendChild(docLinha(NOMES_DOC[cat], x && x.id, x ? 'Enviado em ' + dataBR(x.enviado_em) : null)); });
    p.curriculo.forEach(function (i) { lista.appendChild(docLinha('Currículo · ' + i.nome_evento, i.comprovante)); });
    Object.keys(tem).forEach(function (cat) {
      if (exigidos.indexOf(cat) > -1) return;
      tem[cat].forEach(function (x) { lista.appendChild(docLinha(NOMES_DOC[cat] || cat, x.id, 'Enviado em ' + dataBR(x.enviado_em))); });
    });
    docs.appendChild(lista);
    var prev = el('section', 'card'); prev.dataset.previa = '';
    prev.appendChild(el('h2', 't-m', 'Visualização'));
    prev.appendChild(el('p', 't-corpo c-texto-2', 'Clique em "Ver" num documento. Imagens aparecem aqui; PDFs abrem em outra aba.'));
    docs.appendChild(prev);
    cols.appendChild(dados); cols.appendChild(docs);
    box.appendChild(cols);
    prepararDialogos(p);
  }

  // "Ver" documento: imagem na prévia, PDF em outra aba
  function verDocumento(id, botaoVer) {
    enquanto(botaoVer, function () {
      return Api.pedir('GET', '/api/documentos/arquivo?id=' + id).then(function (d) {
        var prev = $('#S04 [data-previa]');
        var nome = botaoVer.closest('[data-doc]').dataset.doc;
        if (d.tipo && d.tipo.indexOf('image/') === 0) {
          prev.innerHTML = ''; prev.appendChild(el('h2', 't-m', 'Visualização')); prev.appendChild(el('p', 't-corpo c-texto-2', nome));
          var img = el('img', 'doc-imagem'); img.src = d.arquivo; img.alt = nome; prev.appendChild(img);
          return;
        }
        var base64 = d.arquivo.split(',')[1], bin = atob(base64), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var url = URL.createObjectURL(new Blob([bytes], { type: d.tipo || 'application/pdf' }));
        var janela = window.open(url, '_blank', 'noopener');
        if (!janela) { var a = el('a'); a.href = url; a.download = slug(nome) + '.pdf'; document.body.appendChild(a); a.click(); a.remove(); }
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      });
    });
  }

  /* ------------------------------------------------------- diálogos (S06-S09) */
  function sub(p) { var c = p.competicao || {}; return [(p.pessoa_dados || p.pessoa || {}).nome, numero(p), c.nome_evento, c.cidade_uf].filter(Boolean).join(' · '); }

  function valorDaFaixa(km, faixas) {
    if (!(km > 0)) return null;
    var lista = (faixas || []).slice().sort(function (a, b) { return (a.ateKm === null ? Infinity : a.ateKm) - (b.ateKm === null ? Infinity : b.ateKm); });
    for (var i = 0; i < lista.length; i++) if (lista[i].ateKm === null || km <= lista[i].ateKm) return Number(lista[i].valor);
    return null;
  }

  function atualizarDeferir() {
    if (!atual) return;
    var km = Number((document.getElementById('S06-f1').value || '').replace(',', '.'));
    var valor = valorDaFaixa(km, atual.faixas_km);
    $('[data-deferir-valor]').textContent = valor === null ? 'Informe a distância' : moeda(valor);
    var v = atual.verba;
    $('[data-deferir-saldo]').textContent = !v.cadastrada ? 'A verba deste ano ainda não foi cadastrada (Configurações).'
      : moeda(v.saldo) + ' agora' + (valor !== null ? ' → ' + moeda(v.saldo - valor) + ' depois deste deferimento' + (v.saldo < valor ? '. Sem saldo: indefira com "Sem verba no ciclo".' : '.') : '.');
  }

  function prepararDialogos(p) {
    ['S06', 'S08', 'S09'].forEach(function (d) { var s = $('#' + d + ' [data-dlg-sub]'); if (s) s.textContent = sub(p); });
    var km = document.getElementById('S06-f1'); if (km) km.value = p.km_distancia || '';
    atualizarDeferir();
    var nomePdf = $('[data-pdf-nome]'); var cp = p.competicao || {};
    if (nomePdf) nomePdf.value = (cp.data_inicio ? cp.data_inicio.slice(8, 10) + '_' + cp.data_inicio.slice(5, 7) + '_' + cp.data_inicio.slice(0, 4) : '') + ' ' + ((p.pessoa_dados || {}).nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '') + '.pdf';
    var prazo = document.getElementById('S07-prazo'); if (prazo) prazo.value = dataBR(p.prazo_padrao);
    var aviso = $('[data-correcao-aviso]'); if (aviso) aviso.textContent = 'O pedido mantém a ordem de entrada' + (p.ordem ? ' (#' + p.ordem + ')' : '') + '. O solicitante vê os itens no app e corrige só o que foi pedido.';
    $('[data-liberar-valor]').textContent = moeda(p.valor_auxilio);
    var cb = p.conta;
    $('[data-liberar-conta]').textContent = cb ? cb.banco + ' · ag. ' + cb.agencia + ' · ' + cb.conta + ' (' + cb.tipo_conta + ')' : '-';
  }

  function itemCorrecao(nome) {
    var b = el('div', 'v g-8 p-16 bg-alerta-suave r-12'); b.dataset.correcao = nome;
    var h = el('div', 'h g-8 ai-c'); h.insertAdjacentHTML('beforeend', ico('i-bandeira')); h.appendChild(el('p', 't-forte grow', nome));
    var tirar = el('button', 'link-btn', 'Tirar'); tirar.type = 'button'; tirar.dataset.tirarCorrecao = ''; h.appendChild(tirar);
    b.appendChild(h);
    var f = el('div', 'field'), id = 'S07-c' + Math.random().toString(36).slice(2, 8);
    var lbl = el('label', '', 'O que corrigir'); lbl.htmlFor = id;
    var inp = el('input'); inp.id = id; inp.type = 'text'; inp.required = true; inp.maxLength = 1000; inp.placeholder = 'Ex.: Envie um comprovante emitido nos últimos 3 meses.';
    f.appendChild(lbl); f.appendChild(inp); b.appendChild(f);
    return b;
  }

  // antes do main.js abrir o diálogo: monta os itens sinalizados (S07) e o pedido escolhido para liberar (S09)
  document.addEventListener('click', function (e) {
    var abre = e.target.closest('[data-dialog]');
    if (abre && abre.dataset.dialog === 'S07') {
      var box = $('#S07 [data-correcoes]'); box.innerHTML = '';
      $$('#S04 .flag-btn.is-on').forEach(function (f) { box.appendChild(itemCorrecao(f.dataset.item)); });
      if (!box.children.length) box.appendChild(el('p', 't-corpo c-texto-2', 'Nenhum item sinalizado. Sinalize na análise ou adicione abaixo.'));
    }
    if (abre && abre.dataset.liberar) {
      var p = fila.filter(function (x) { return String(x.id) === abre.dataset.liberar; })[0];
      if (p) {
        atual = null;
        Api.pedir('GET', '/api/secretaria/solicitacao?id=' + p.id).then(function (d) { atual = d; prepararDialogos(d); }, falhou);
      }
    }
    var mais = e.target.closest('[data-correcao-mais]');
    if (mais) {
      var nome = (document.getElementById('S07-f9').value || '').trim();
      if (!nome) { App.toast('Escreva o item para corrigir.'); return; }
      var lista = $('#S07 [data-correcoes]'); var vazio = $('p', lista); if (vazio && !lista.querySelector('[data-correcao]')) vazio.remove();
      lista.appendChild(itemCorrecao(nome)); document.getElementById('S07-f9').value = '';
    }
    var tirar = e.target.closest('[data-tirar-correcao]');
    if (tirar) tirar.closest('[data-correcao]').remove();
    var abrir = e.target.closest('[data-abrir]');
    if (abrir) { guardar(abrir.dataset.abrir); if (App.telaAtual() && App.telaAtual().id === 'S04') analisar(); }
    var ver = e.target.closest('#S04 [data-ver-doc]');
    if (ver) verDocumento(ver.dataset.verDoc, ver);
  }, true);

  document.addEventListener('input', function (e) { if (e.target.id === 'S06-f1') atualizarDeferir(); });

  var arquivoDeposito = null;
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'S09-f2') return;
    var f = e.target.files && e.target.files[0];
    arquivoDeposito = null;
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { App.toast('O arquivo passa de 10 MB.'); return; }
    var leitor = new FileReader();
    leitor.onload = function () { arquivoDeposito = leitor.result; };
    leitor.readAsDataURL(f);
  });

  function depoisDaDecisao(dialogo, mensagem) {
    var d = document.getElementById(dialogo); if (d && d.open) d.close();
    App.toast(mensagem);
    var tela = App.telaAtual();
    if (tela && tela.id === 'S04') analisar(); else carregarFila();
  }

  function decidir(dialogo, corpo, botao, mensagem) {
    if (!atual) { App.toast('Abra o pedido de novo.'); return; }
    enquanto(botao, function () {
      return Api.pedir('POST', '/api/secretaria/decisao?id=' + atual.id, corpo).then(function () { depoisDaDecisao(dialogo, mensagem); }, falhou);
    });
  }

  antes.S06 = function (tela, href, botao) {
    var km = Number((document.getElementById('S06-f1').value || '').replace(',', '.'));
    if (!(km > 0)) { App.toast('Informe a distância de ida e volta, em km.'); return; }
    decidir('S06', { acao: 'deferir', km: km }, botao, 'Pedido deferido.');
  };

  antes.S07 = function (tela, href, botao) {
    var itens = $$('#S07 [data-correcao]').map(function (b) { return { item: b.dataset.correcao.slice(0, 100), comentario: $('input', b).value.trim() }; });
    if (!itens.length) { App.toast('Sinalize ou adicione ao menos um item.'); return; }
    var prazo = dataISO(document.getElementById('S07-prazo').value);
    if (!prazo) { App.toast('Informe o prazo (dd/mm/aaaa).'); return; }
    decidir('S07', { acao: 'corrigir', itens: itens, prazo: prazo }, botao, 'Correções enviadas ao solicitante.');
  };

  antes.S08 = function (tela, href, botao) {
    decidir('S08', { acao: 'indeferir', motivo: document.getElementById('S08-f0').value, descricao: document.getElementById('S08-f1').value.trim() }, botao, 'Pedido indeferido.');
  };

  antes.S09 = function (tela, href, botao) {
    if (!atual) { App.toast('Aguarde o pedido carregar.'); return; }
    var dia = dataISO(document.getElementById('S09-f1').value);
    if (!dia) { App.toast('Informe a data do depósito (dd/mm/aaaa).'); return; }
    var corpo = { liberado_em: dia }; if (arquivoDeposito) corpo.comprovante = arquivoDeposito;
    enquanto(botao, function () {
      return Api.pedir('POST', '/api/secretaria/liberacao?id=' + atual.id, corpo).then(function () {
        arquivoDeposito = null; depoisDaDecisao('S09', 'Liberação da verba registrada.');
      }, falhou);
    });
  };

  // S05: o PDF único é montado pela API (Fase 9)
  antes.S05 = function (tela, href, botao) {
    if (!atual) return;
    enquanto(botao, function () { return baixarPdf(atual.id).then(function () { var d = document.getElementById('S05'); if (d.open) d.close(); }); });
  };

  function baixarPdf(id) { return Api.baixar('/api/secretaria/pdf?id=' + id); }


  /* -------------------------------------------------------- configurações (S16) */
  function campoTexto(rotulo, id, valor, tipo, extra) {
    var f = el('div', 'field'), l = el('label', '', rotulo); l.htmlFor = id;
    var i = el(tipo === 'textarea' ? 'textarea' : 'input'); i.id = id;
    if (tipo !== 'textarea') i.type = tipo || 'text';
    if (valor !== null && valor !== undefined) i.value = valor;
    Object.keys(extra || {}).forEach(function (k) { i.setAttribute(k, extra[k]); });
    f.appendChild(l); f.appendChild(i); return f;
  }
  function caixa(rotulo, id, marcado) {
    var l = el('label', 'check'), i = el('input'); i.type = 'checkbox'; i.id = id; i.checked = !!marcado;
    l.appendChild(i); var b = el('span', 'check-box'); b.innerHTML = ico('i-check'); l.appendChild(b); l.appendChild(el('span', '', rotulo));
    return l;
  }
  function botaoAcao(texto, acao, cls) { var b = el('button', 'btn ' + (cls || 'btn-primario') + ' self-start', texto); b.type = 'button'; b.dataset.cfg = acao; return b; }
  function card(titulo, descricao) { var s = el('section', 'card v g-12'); s.appendChild(el('h2', 't-m', titulo)); if (descricao) s.appendChild(el('p', 't-corpo c-texto-2', descricao)); return s; }
  function numeroBR(v) { var n = Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? n : NaN; }

  var cfg = null;
  function configuracoes() {
    var box = $('#S16 [data-config]');
    Promise.all([
      Api.pedir('GET', '/api/secretaria/painel'), Api.pedir('GET', '/api/secretaria/feriados'),
      Api.pedir('GET', '/api/escolaridades'), Api.pedir('GET', '/api/nacionalidades'), Api.pedir('GET', '/api/leis')
    ]).then(function (r) {
      cfg = { painel: r[0], feriados: r[1], escolaridades: r[2], nacionalidades: r[3], leis: r[4] };
      montarConfig(box);
    }, falhou);
  }

  function montarConfig(box) {
    var p = cfg.painel, c = p.configuracao, v = p.verba;
    box.innerHTML = '';
    var verba = card('Verba do ano', 'A verba anual da Secretaria. O teto do programa é 1% dela (RN02).');
    verba.appendChild(campoTexto('Ano', 'S16-ano', p.ano, 'number', { min: '2020', max: '2100' }));
    verba.appendChild(campoTexto('Verba da Secretaria (R$)', 'S16-verba', v.cadastrada ? String(v.verba_total).replace('.', ',') : '', 'text', { inputmode: 'decimal', placeholder: 'Ex.: 4.800.000,00' }));
    verba.appendChild(el('p', 't-apoio c-texto-2', v.cadastrada ? 'Teto: ' + moeda(v.teto) + ' · concedido ' + moeda(v.concedido) + ' · saldo ' + moeda(v.saldo) : 'Ainda não cadastrada.'));
    verba.appendChild(botaoAcao('Salvar verba', 'verba'));
    box.appendChild(verba);

    var sol = card('Solicitações', 'Com as solicitações fechadas, o botão "Pedir auxílio" mostra a mensagem e nenhum pedido novo é enviado. Pedidos já enviados, correções e prestações seguem normais.');
    sol.appendChild(caixa('Solicitações fechadas', 'S16-fechadas', c.solicitacoes_fechadas));
    sol.appendChild(campoTexto('Mensagem para os atletas', 'S16-mensagem', c.mensagem_fechado || '', 'textarea', { rows: '3', maxlength: '300', placeholder: c.mensagem_padrao }));
    sol.appendChild(caixa('Bloquear novo pedido de quem tem prestação vencida ou devolução pendente', 'S16-bloqueio', c.bloqueio_por_prestacao));
    sol.appendChild(botaoAcao('Salvar', 'solicitacoes'));
    box.appendChild(sol);

    var km = card('Tabela de km (Anexo I)', 'Valor fixo pela distância de ida e volta. A última faixa vale para qualquer distância acima.');
    var faixas = c.faixas_km || [{ ateKm: 100, valor: 200 }, { ateKm: 200, valor: 300 }, { ateKm: null, valor: 400 }];
    var lista = el('div', 'v g-8'); lista.dataset.faixas = '';
    faixas.forEach(function (f, i) {
      var h = el('div', 'h g-12 ai-c wrap');
      if (f.ateKm === null) h.appendChild(el('p', 't-corpo', 'Acima da faixa anterior'));
      else h.appendChild(campoTexto('Até (km)', 'S16-km' + i, f.ateKm, 'number', { min: '1', 'data-ate': '' }));
      h.appendChild(campoTexto('Valor (R$)', 'S16-valor' + i, f.valor, 'number', { min: '1', step: '0.01', 'data-valor': '' }));
      lista.appendChild(h);
    });
    km.appendChild(lista);
    km.appendChild(campoTexto('Valor máximo por atleta no ano (R$, vazio = sem limite)', 'S16-maximo', c.valor_maximo_atleta || '', 'number', { min: '1', step: '0.01' }));
    km.appendChild(botaoAcao('Salvar tabela', 'faixas'));
    box.appendChild(km);

    var fer = card('Feriados', 'Não contam como dia útil no prazo da prestação de contas. Cadastre os nacionais e os de São Sebastião do Paraíso.');
    cfg.feriados.forEach(function (f) {
      var h = el('div', 'h g-12 ai-c'); h.appendChild(el('p', 't-forte', dataBR(f.dia))); h.appendChild(el('p', 't-corpo grow', f.descricao));
      var b = el('button', 'link-btn', 'Remover'); b.type = 'button'; b.dataset.cfg = 'feriado-remover'; b.dataset.dia = f.dia; h.appendChild(b); fer.appendChild(h);
    });
    if (!cfg.feriados.length) fer.appendChild(el('p', 't-apoio c-texto-2', 'Nenhum feriado cadastrado.'));
    fer.appendChild(campoTexto('Dia', 'S16-fer-dia', '', 'date'));
    fer.appendChild(campoTexto('Descrição', 'S16-fer-desc', '', 'text', { maxlength: '100', placeholder: 'Ex.: Aniversário da cidade' }));
    fer.appendChild(botaoAcao('Adicionar feriado', 'feriado', 'btn-secundario'));
    box.appendChild(fer);

    [['escolaridades', 'Escolaridades', 'id_escolaridade', 'descricao'], ['nacionalidades', 'Nacionalidades', 'id_nacionalidade', 'nacionalidade']].forEach(function (t) {
      var s = card(t[1], 'Opções do cadastro do atleta. Uma opção em uso não pode ser excluída.');
      cfg[t[0]].forEach(function (x) {
        var h = el('div', 'h g-12 ai-c'), i = el('input'); i.type = 'text'; i.value = x[t[3]]; i.maxLength = 50; i.className = 'grow'; i.setAttribute('aria-label', t[1] + ': ' + x[t[3]]);
        h.appendChild(i);
        var salvar = el('button', 'link-btn', 'Salvar'); salvar.type = 'button'; salvar.dataset.cfg = 'lista-salvar'; salvar.dataset.lista = t[0]; salvar.dataset.id = x[t[2]];
        var tirar = el('button', 'link-btn', 'Excluir'); tirar.type = 'button'; tirar.dataset.cfg = 'lista-excluir'; tirar.dataset.lista = t[0]; tirar.dataset.id = x[t[2]];
        h.appendChild(salvar); h.appendChild(tirar); s.appendChild(h);
      });
      s.appendChild(campoTexto('Nova opção', 'S16-novo-' + t[0], '', 'text', { maxlength: '50' }));
      var add = botaoAcao('Adicionar', 'lista-nova', 'btn-secundario'); add.dataset.lista = t[0]; s.appendChild(add);
      box.appendChild(s);
    });

    var leis = card('Leis e termos', 'Os PDFs que o atleta lê ao criar a conta.');
    cfg.leis.forEach(function (l) {
      var h = el('div', 'h g-12 ai-c wrap'), t = el('div', 'v g-2 grow');
      t.appendChild(el('p', 't-forte', l.titulo)); t.appendChild(el('p', 't-apoio c-texto-2', [l.numero, l.descricao].filter(Boolean).join(' · ')));
      h.appendChild(t);
      var a = el('a', 'link', 'Abrir PDF'); a.href = l.url; a.target = '_blank'; a.rel = 'noopener'; h.appendChild(a);
      var tirar = el('button', 'link-btn', 'Excluir'); tirar.type = 'button'; tirar.dataset.cfg = 'lei-excluir'; tirar.dataset.id = l.id_lei; h.appendChild(tirar);
      leis.appendChild(h);
    });
    leis.appendChild(campoTexto('Título', 'S16-lei-titulo', '', 'text', { maxlength: '200' }));
    leis.appendChild(campoTexto('Número', 'S16-lei-numero', '', 'text', { maxlength: '50', placeholder: 'Ex.: Lei nº 4.817/2021' }));
    leis.appendChild(campoTexto('Descrição', 'S16-lei-desc', '', 'text', { maxlength: '2000' }));
    leis.appendChild(campoTexto('PDF (até 10 MB)', 'S16-lei-pdf', null, 'file', { accept: 'application/pdf,.pdf' }));
    leis.appendChild(botaoAcao('Adicionar lei', 'lei', 'btn-secundario'));
    box.appendChild(leis);
  }

  function lerArquivo(input) {
    return new Promise(function (ok, falhar) {
      var f = input.files && input.files[0];
      if (!f) { falhar({ mensagem: 'Escolha o PDF.' }); return; }
      if (f.size > 10 * 1024 * 1024) { falhar({ mensagem: 'O PDF passa de 10 MB.' }); return; }
      var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { falhar({ mensagem: 'Não foi possível ler o arquivo.' }); }; r.readAsDataURL(f);
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('#S16 [data-cfg]');
    if (!b) return;
    var acao = b.dataset.cfg, val = function (id) { var x = document.getElementById(id); return x ? x.value.trim() : ''; };
    var feito = function (msg) { return function () { App.toast(msg); configuracoes(); }; };
    enquanto(b, function () {
      if (acao === 'verba') {
        var total = numeroBR(val('S16-verba'));
        if (!(total >= 0)) return Promise.reject({ mensagem: 'Informe a verba em reais.' });
        return Api.pedir('PUT', '/api/secretaria/verba', { ano: Number(val('S16-ano')), verba_total: total }).then(feito('Verba salva.'));
      }
      if (acao === 'solicitacoes') {
        return Api.pedir('PUT', '/api/secretaria/configuracao', {
          solicitacoes_fechadas: document.getElementById('S16-fechadas').checked,
          mensagem_fechado: val('S16-mensagem'),
          bloqueio_por_prestacao: document.getElementById('S16-bloqueio').checked
        }).then(feito('Configuração salva.'));
      }
      if (acao === 'faixas') {
        var faixas = $$('#S16 [data-faixas] > div').map(function (h) {
          var ate = $('[data-ate]', h), valor = $('[data-valor]', h);
          return { ateKm: ate ? Number(ate.value) : null, valor: Number(valor.value) };
        });
        var max = val('S16-maximo');
        return Api.pedir('PUT', '/api/secretaria/configuracao', { faixas_km: faixas, valor_maximo_atleta: max ? Number(max) : null }).then(feito('Tabela salva.'));
      }
      if (acao === 'feriado') return Api.pedir('POST', '/api/secretaria/feriados', { dia: val('S16-fer-dia'), descricao: val('S16-fer-desc') }).then(feito('Feriado cadastrado.'));
      if (acao === 'feriado-remover') return Api.pedir('DELETE', '/api/secretaria/feriados?dia=' + b.dataset.dia).then(feito('Feriado removido.'));
      var campo = b.dataset.lista === 'escolaridades' ? 'descricao' : 'nacionalidade';
      if (acao === 'lista-nova') { var corpo = {}; corpo[campo] = val('S16-novo-' + b.dataset.lista); return Api.pedir('POST', '/api/' + b.dataset.lista, corpo).then(feito('Opção adicionada.')); }
      if (acao === 'lista-salvar') { var c2 = {}; c2[campo] = $('input', b.parentNode).value.trim(); return Api.pedir('PUT', '/api/' + b.dataset.lista + '?id=' + b.dataset.id, c2).then(feito('Opção salva.')); }
      if (acao === 'lista-excluir') {
        if (!window.confirm('Excluir esta opção?')) return null;
        return Api.pedir('DELETE', '/api/' + b.dataset.lista + '?id=' + b.dataset.id).then(feito('Opção excluída.'));
      }
      if (acao === 'lei') {
        return lerArquivo(document.getElementById('S16-lei-pdf')).then(function (pdf) {
          return Api.pedir('POST', '/api/leis', { titulo: val('S16-lei-titulo'), numero: val('S16-lei-numero'), descricao: val('S16-lei-desc'), arquivo: pdf });
        }).then(feito('Lei adicionada.'));
      }
      if (acao === 'lei-excluir') {
        if (!window.confirm('Excluir esta lei? O PDF sai do site.')) return null;
        return Api.pedir('DELETE', '/api/leis?id=' + b.dataset.id).then(feito('Lei excluída.'));
      }
      return null;
    });
  });

  /* ------------------------------------------------------- carrega cada tela */
  var CARREGAR = { S02: painel, S03: carregarFila, S04: analisar, S15: carregarEncerrados, S16: configuracoes };
  // telas de outras fases ganham o próprio script (js/secretaria-prestacao.js) e se registram aqui
  window.Secretaria = { carregar: CARREGAR, numero: numero, moeda: moeda, dataBR: dataBR, dataISO: dataISO, el: el, ico: ico, pill: pill, falhou: falhou, enquanto: enquanto, guardar: guardar, idGuardado: idGuardado, baixarPdf: baixarPdf, antes: antes, docLinha: docLinha, verDocumento: verDocumento };

  function carregarTela() {
    if (estado !== 'logado') return;
    var tela = App.telaAtual();
    if (tela && CARREGAR[tela.id]) CARREGAR[tela.id]();
  }
  window.addEventListener('hashchange', function () { setTimeout(carregarTela, 0); });

  /* --------------------------------------------------------- para o main.js */
  window.Conta = {
    antes: antes,
    podeVer: function (tela) { return tela.dataset.auth !== 'in' || estado === 'logado'; },
    conferindo: function () { return estado === 'conferindo'; }
  };

  // abre a página: confere a sessão e mostra a tela que estava esperando
  conferir().then(function () {
    var alvo = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (estado === 'sem-conexao') App.toast('Sem conexão com o servidor. Tente de novo.');
    if (estado === 'logado' && (!alvo || alvo === 'S01')) { App.go('S02'); return; }
    if (estado === 'mfa' && alvo !== 'S01') { App.go('S01'); }
    App.mostrar(alvo || 'S01');
    carregarTela();
  });
})();
