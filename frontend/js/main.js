/* ==========================================================================
   Auxílio Atleta — comportamento das telas
   Usado por index.html (portal do atleta) e secretaria.html (área da Secretaria).

   Os formulários começam vazios. O que a pessoa digita fica salvo no
   navegador só enquanto a aba está aberta (sessionStorage) e alimenta as telas.
   O pedido em si fica no servidor (js/solicitacao.js); nada pessoal vai para o localStorage.
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var isSec = document.body.classList.contains('app-sec');
  var APP = isSec ? 'secretaria' : 'index';
  var START = isSec ? 'S01' : 'P00';
  var HOME = isSec ? 'S02' : 'P05';
  var screens = $$('.screen');
  var current = null;
  var depth = 0;

  /* Diálogos da Secretaria: em qual tela cada um é aberto */
  var DIALOG_PARENT = { S05: 'S04', S06: 'S04', S07: 'S04', S08: 'S04', S09: 'S03', S12: 'S11', S13: 'S11' };

  /* ==================================================================
     Estado (dados digitados)
     ================================================================== */
  var STORE_KEY = 'auxilio-atleta:v1';
  var S = { v: {}, files: {}, lists: {}, depSel: -1 };
  var persist = !isSec;
  // versões antigas guardavam tudo no localStorage (dados pessoais ficavam no aparelho): limpa
  try { localStorage.removeItem(STORE_KEY); } catch (e) { /* sem storage */ }
  try { if (persist) { var raw = sessionStorage.getItem(STORE_KEY); if (raw) S = Object.assign(S, JSON.parse(raw)); } } catch (e) { /* sem storage */ }
  function save() { if (!persist) return; try { sessionStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignora */ } }
  function val(k) {
    var v = (S.v[k] || '').toString().trim();
    // "Outra"/"Outro" numa lista: usa o que a pessoa escreveu em "Qual?"
    if (/^Outr[oa]$/.test(v) && (S.v[k + ':outra'] || '').trim()) return S.v[k + ':outra'].trim();
    return v;
  }
  function resolveOutra(obj, k) {
    var v = obj[k] || '';
    return /^Outr[oa]$/.test(v) && obj[k + ':outra'] ? obj[k + ':outra'] : v;
  }
  function list(id) { return S.lists[id] || (S.lists[id] = []); }

  /* Campos que não são guardados: senhas, login e formulário "Adicionar competição" */
  function bindable(el) {
    if (!persist) return false;
    if (el.type === 'password') return false;
    if (el.closest('#P01')) return false;
    if (el.closest('[data-add-form]')) return false;
    return true;
  }
  /* apaga senha que versões antigas do protótipo guardaram no navegador */
  if (S.v['conta:senha'] !== undefined) { delete S.v['conta:senha']; save(); }

  /* ---------------------------------------------------------------- toast */
  var toastEl = $('.toast');
  var toastTimer;
  function toast(msg) {
    if (!toastEl || !msg) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    toastEl.style.animation = 'none';
    void toastEl.offsetWidth;
    toastEl.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3400);
  }

  /* ==================================================================
     Datas
     ================================================================== */
  function parseBR(s) {
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s || '').trim());
    if (!m) return null;
    var d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getMonth() === +m[2] - 1 ? d : null;
  }
  function fmtBR(d) {
    return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
  }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function idade(s) {
    var d = parseBR(s); if (!d) return null;
    var h = new Date(), a = h.getFullYear() - d.getFullYear();
    if (h.getMonth() < d.getMonth() || (h.getMonth() === d.getMonth() && h.getDate() < d.getDate())) a--;
    return a;
  }
  var HOJE = new Date(); HOJE.setHours(0, 0, 0, 0);
  var JAN_MIN = addDays(HOJE, 45), JAN_MAX = addDays(HOJE, 90);
  function naJanela(s) { var d = parseBR(s); return !!(d && d >= JAN_MIN && d <= JAN_MAX); }

  /* textos de ajuda do prazo, calculados a partir de hoje */
  $$('input[data-janela]').forEach(function (inp) {
    var h = inp.getAttribute('aria-describedby') && document.getElementById(inp.getAttribute('aria-describedby'));
    var span = h && $('span', h);
    if (!span) return;
    span.textContent = inp.closest('#A02e')
      ? 'Escolha uma data entre ' + fmtBR(JAN_MIN) + ' e ' + fmtBR(JAN_MAX) + '.'
      : 'Entre ' + fmtBR(JAN_MIN) + ' e ' + fmtBR(JAN_MAX) + ' (45 a 90 dias a partir de hoje, ' + fmtBR(HOJE) + ').';
  });

  /* ==================================================================
     Ligação dos campos com o estado
     ================================================================== */
  function fieldsByKey(k) { return $$('[data-key="' + k + '"]').filter(function (e) { return !e.classList.contains('upload') && bindable(e); }); }

  function setUpload(box, name) {
    var drop = $('.upload-drop', box), done = $('.upload-done', box), flag = $('.upload-flag', box);
    if (name) {
      if (drop) drop.hidden = true;
      if (flag) flag.hidden = true;
      if (done) { done.hidden = false; $('.upload-name', done).textContent = name; }
      box.dataset.state = 'enviado';
      box.classList.remove('is-error');
      var em = $('.err-msg', box); if (em) em.remove();
    } else {
      if (done) done.hidden = true;
      if (flag) flag.hidden = false;
      if (drop) drop.hidden = !!flag;
      box.dataset.state = flag ? 'sinalizado' : 'vazio';
      var inp = $('input[type=file]', box); if (inp) inp.value = '';
    }
  }

  function loadFields() {
    $$('input[data-key], select[data-key], textarea[data-key]').forEach(function (el) {
      if (!bindable(el)) return;
      var k = el.dataset.key;
      if (el.type === 'checkbox') el.checked = !!S.v[k];
      else if (el.tagName === 'SELECT') el.value = S.v[k] || '';
      else el.value = S.v[k] || '';
      if (el.tagName === 'SELECT' && !el.value) el.selectedIndex = 0;
    });
    $$('.chip input[type=radio]').forEach(function (r) {
      if (!bindable(r)) return;
      r.checked = S.v[r.name] === r.value;
    });
    $$('.upload[data-key]').forEach(function (box) {
      if (!bindable(box)) return;
      setUpload(box, S.files[alias(box.dataset.key)] || '');
    });
    $$('[data-counter-for]').forEach(updCounter);
    markSelects();
  }

  /* ==================================================================
     Lista de seleção própria (a opção sob o mouse fica em negrito).
     O <select> original continua no HTML, escondido, guardando o valor
     para validação e salvamento.
     ================================================================== */
  var csSeq = 0;
  function markSelect(sel) {
    var opt = sel.options[sel.selectedIndex];
    var vazio = !sel.value || (opt && opt.disabled);
    sel.classList.toggle('is-filled', !vazio);
    sel.classList.toggle('is-empty', vazio);
    var cs = sel._cs;
    if (cs && cs.outra) {
      var eraOculto = cs.outra.hidden;
      cs.outra.hidden = !/^Outr[oa]$/.test(sel.value);
      if (eraOculto && !cs.outra.hidden && sel._justChosen) { $('input', cs.outra).focus(); }
    }
    sel._justChosen = false;
    if (cs) {
      cs.val.textContent = opt ? opt.textContent : 'Selecione';
      cs.btn.classList.toggle('is-empty', vazio);
      cs.items.forEach(function (li) {
        var on = !vazio && li.dataset.value === sel.value;
        li.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
  }
  function markSelects() { $$('.select select').forEach(markSelect); }
  document.addEventListener('change', function (e) { if (e.target.matches('.select select')) markSelect(e.target); });

  function enhanceSelect(sel) {
    if (sel._cs) return;
    var wrap = sel.closest('.select');
    var id = sel.id || ('cs' + (++csSeq));
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cs-btn';
    btn.id = id + '-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="cs-val"></span>';
    var list = document.createElement('ul');
    list.className = 'cs-list';
    list.id = id + '-list';
    list.setAttribute('role', 'listbox');
    list.tabIndex = -1;
    list.hidden = true;
    btn.setAttribute('aria-controls', list.id);
    var items = [];
    Array.prototype.forEach.call(sel.options, function (o) {
      if (o.disabled && !o.value) return; // "Selecione" fica só como dica
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.id = list.id + '-' + items.length;
      li.dataset.value = o.value;
      li.textContent = o.textContent;
      list.appendChild(li);
      items.push(li);
    });
    var label = sel.id && document.querySelector('label[for="' + sel.id + '"]');
    if (label) { label.setAttribute('for', btn.id); label.id = label.id || (btn.id + '-l'); list.setAttribute('aria-labelledby', label.id); }
    sel.classList.add('cs-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    sel.insertAdjacentElement('afterend', btn);
    btn.insertAdjacentElement('afterend', list);
    sel._cs = { btn: btn, list: list, val: $('.cs-val', btn), items: items, wrap: wrap };

    // campo "Qual?" para a opção Outra/Outro (só em campos de formulário)
    var temOutra = Array.prototype.some.call(sel.options, function (o) { return /^Outr[oa]$/.test(o.textContent.trim()); });
    if (temOutra && sel.dataset.key) {
      var nomeCampo = label ? label.textContent.replace('*', '').trim() : '';
      var box = document.createElement('div');
      box.className = 'field outra-field';
      box.hidden = true;
      var inpId = id + '-outra';
      box.innerHTML = '<label for="' + inpId + '">Qual? <span class="req" aria-hidden="true">*</span></label>' +
        '<input id="' + inpId + '" type="text" required data-key="' + sel.dataset.key + ':outra" autocomplete="off">';
      $('input', box).placeholder = nomeCampo ? 'Escreva ' + artigo(nomeCampo) + ' ' + nomeCampo.toLowerCase() : 'Escreva aqui';
      wrap.insertAdjacentElement('afterend', box);
      sel._cs.outra = box;
    }
    btn._sel = sel;
    markSelect(sel);
  }

  var csOpen = null, csActive = -1, csType = '', csTypeTimer;
  function csSetActive(i) {
    if (!csOpen) return;
    var items = csOpen._cs.items;
    items.forEach(function (li) { li.classList.remove('is-active'); });
    csActive = Math.max(0, Math.min(items.length - 1, i));
    var li = items[csActive];
    if (!li) return;
    li.classList.add('is-active');
    csOpen._cs.btn.setAttribute('aria-activedescendant', li.id);
    var L = csOpen._cs.list;
    if (li.offsetTop < L.scrollTop) L.scrollTop = li.offsetTop;
    else if (li.offsetTop + li.offsetHeight > L.scrollTop + L.clientHeight) L.scrollTop = li.offsetTop + li.offsetHeight - L.clientHeight;
  }
  function csOpenList(sel) {
    if (csOpen && csOpen !== sel) csClose();
    var cs = sel._cs;
    csOpen = sel;
    cs.list.hidden = false;
    cs.btn.setAttribute('aria-expanded', 'true');
    cs.wrap.classList.add('is-open');
    // abre para cima se não couber embaixo
    var r = cs.btn.getBoundingClientRect();
    cs.wrap.classList.toggle('cs-up', window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom);
    var cur = cs.items.findIndex(function (li) { return li.dataset.value === sel.value; });
    csSetActive(cur > -1 ? cur : 0);
  }
  function csClose(focusBtn) {
    if (!csOpen) return;
    var cs = csOpen._cs;
    cs.list.hidden = true;
    cs.btn.setAttribute('aria-expanded', 'false');
    cs.btn.removeAttribute('aria-activedescendant');
    cs.wrap.classList.remove('is-open', 'cs-up');
    cs.items.forEach(function (li) { li.classList.remove('is-active'); });
    if (focusBtn) cs.btn.focus();
    csOpen = null; csActive = -1;
  }
  function csChoose(sel, value) {
    sel.value = value;
    csClose(true);
    sel._justChosen = true;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function artigo(nome) {
    var n = nome.toLowerCase();
    if (/^(banco|gênero|tipo|nível|vínculo)/.test(n)) return 'o';
    return 'a';
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.cs-btn');
    if (btn) { if (csOpen === btn._sel) csClose(); else csOpenList(btn._sel); return; }
    var li = e.target.closest('.cs-list li');
    if (li && csOpen) { csChoose(csOpen, li.dataset.value); return; }
    if (csOpen && !e.target.closest('.cs-list')) csClose();
  });
  document.addEventListener('mouseover', function (e) {
    var li = e.target.closest('.cs-list li');
    if (li && csOpen) csSetActive(csOpen._cs.items.indexOf(li));
  });
  document.addEventListener('keydown', function (e) {
    var btn = e.target.closest && e.target.closest('.cs-btn');
    if (!btn) return;
    var sel = btn._sel, open = csOpen === sel;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { csOpenList(sel); return; }
      csSetActive(csActive + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Home' && open) { e.preventDefault(); csSetActive(0); }
    else if (e.key === 'End' && open) { e.preventDefault(); csSetActive(sel._cs.items.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) csOpenList(sel);
      else if (sel._cs.items[csActive]) csChoose(sel, sel._cs.items[csActive].dataset.value);
    } else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); csClose(true); }
    else if (e.key === 'Tab' && open) { csClose(); }
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      clearTimeout(csTypeTimer);
      csType += e.key.toLowerCase();
      csTypeTimer = setTimeout(function () { csType = ''; }, 700);
      var norm = function (t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
      var i = sel._cs.items.findIndex(function (li) { return norm(li.textContent).indexOf(norm(csType)) === 0; });
      if (i > -1) { if (!open) csOpenList(sel); csSetActive(i); }
    }
  });
  window.addEventListener('resize', function () { csClose(); });

  $$('.select select').forEach(enhanceSelect);

  /* troca as opções de uma lista (ex.: vindas da API) e refaz a lista visível */
  function atualizarOpcoes(sel, opcoes) {
    var guardado = sel.dataset.key ? S.v[sel.dataset.key] : sel.value;
    var dica = Array.prototype.find.call(sel.options, function (o) { return o.disabled && !o.value; });
    sel.innerHTML = '';
    if (dica) sel.appendChild(dica);
    opcoes.forEach(function (op) {
      var o = document.createElement('option');
      o.value = String(op.value); o.textContent = op.label;
      sel.appendChild(o);
    });
    var existe = opcoes.some(function (op) { return String(op.value) === String(guardado); });
    if (existe) sel.value = String(guardado);
    else {
      if (dica) dica.selected = true; else sel.selectedIndex = -1;
      if (sel.dataset.key && S.v[sel.dataset.key] !== undefined) { delete S.v[sel.dataset.key]; save(); }
    }
    var cs = sel._cs;
    if (cs) {
      cs.list.innerHTML = ''; cs.items = [];
      Array.prototype.forEach.call(sel.options, function (o) {
        if (o.disabled && !o.value) return;
        var li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.id = cs.list.id + '-' + cs.items.length;
        li.dataset.value = o.value;
        li.textContent = o.textContent;
        cs.list.appendChild(li);
        cs.items.push(li);
      });
    }
    markSelect(sel);
  }

  /* ==================================================================
     Processos atuais (C01) e Histórico (C11): agrupados por prioridade
     ================================================================== */
  var PRIORIDADES = {
    C01: [
      { id: 'acao', titulo: 'Precisa da sua ação', desc: 'Resolva primeiro: estes processos têm prazo correndo.', ic: 'alerta', urgente: true,
        resumo: ['precisa da sua ação', 'precisam da sua ação'],
        st: ['st-correcao-da-prestacao', 'st-pendencias', 'st-devolucao', 'st-prestacao-de-contas-aberta'] },
      { id: 'andamento', titulo: 'Em andamento', desc: 'Tudo certo por enquanto. Fique de olho nos próximos passos.', ic: 'seta',
        resumo: ['em andamento', 'em andamento'], st: ['st-verba-liberada', 'st-deferido'] },
      { id: 'aguardando', titulo: 'Aguardando a Secretaria', desc: 'Nada a fazer agora. Você recebe um aviso quando houver novidade.', ic: 'historico',
        resumo: ['aguardando a Secretaria', 'aguardando a Secretaria'], st: ['st-em-analise', 'st-prestacao-em-analise', 'st-rascunho'] }
    ],
    C11: [
      { id: 'acao', titulo: 'Precisa da sua ação', desc: 'Ainda falta uma etapa para fechar estes processos.', ic: 'alerta', urgente: true,
        resumo: ['precisa da sua ação', 'precisam da sua ação'], st: ['st-devolucao'] },
      { id: 'encerrados', titulo: 'Encerrados', desc: 'Concluídos com a prestação de contas aprovada.', ic: 'check',
        resumo: ['encerrado', 'encerrados'], st: ['st-encerrado'] },
      { id: 'indeferidos', titulo: 'Indeferidos', desc: 'Pedidos que não foram aprovados pela Secretaria.', ic: 'fechar',
        resumo: ['indeferido', 'indeferidos'], st: ['st-indeferido'] }
    ]
  };
  function dataDoCard(a) {
    // usa a data da linha "Nº ... · dd/mm/aaaa" (ou mm/aaaa)
    var t = a.textContent, m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
    m = /·\s*(\d{2})\/(\d{4})/.exec(t);
    return m ? new Date(+m[2], +m[1] - 1, 1).getTime() : 0;
  }
  function organizarPorPrioridade(telaId) {
    var tela = document.getElementById(telaId), GRUPOS = PRIORIDADES[telaId];
    if (!tela || !GRUPOS) return;
    var col = $('.column', tela);
    // cada processo é um bloco direto da coluna que tem uma etiqueta de status
    var cards = Array.prototype.filter.call(col.children, function (el) {
      return !el.classList.contains('intro') && $('.status', el);
    });
    if (!cards.length) return;
    function grupoDe(a) {
      var cls = $('.status', a).className;
      for (var i = 0; i < GRUPOS.length; i++) {
        if (GRUPOS[i].st.some(function (s) { return cls.indexOf(s) > -1; })) return GRUPOS[i].id;
      }
      return GRUPOS[GRUPOS.length - 1].id;
    }
    function prazo(a) {
      var m = /(\d{2}\/\d{2}\/\d{4})/.exec(($('.n-pendencia', a) || {}).textContent || '');
      var d = m && parseBR(m[1]);
      return d ? d.getTime() : Infinity;
    }
    var porGrupo = {};
    cards.forEach(function (a) { var g = grupoDe(a); (porGrupo[g] = porGrupo[g] || []).push(a); });
    var marcador = document.createElement('div');
    cards[0].parentNode.insertBefore(marcador, cards[0]);
    GRUPOS.forEach(function (g) {
      var lista = porGrupo[g.id];
      if (!lista || !lista.length) return;
      if (g.urgente) lista.sort(function (x, y) { return prazo(x) - prazo(y); });
      else lista.sort(function (x, y) { return dataDoCard(y) - dataDoCard(x); }); // mais recentes primeiro
      var hid = 'prio-' + telaId + '-' + g.id;
      var sec = document.createElement('section');
      sec.className = 'prio prio-' + g.id;
      sec.setAttribute('aria-labelledby', hid);
      sec.innerHTML = '<header class="prio-head"><span class="prio-ic"><svg class="ic" aria-hidden="true"><use href="#i-' + g.ic + '"/></svg></span>' +
        '<h2 class="prio-title" id="' + hid + '">' + g.titulo + '</h2><span class="prio-count">' + lista.length + '</span></header>' +
        '<p class="prio-desc">' + g.desc + '</p>';
      lista.forEach(function (a, i) {
        a.classList.add('prio-card');
        if (g.urgente && i === 0 && lista.length > 1) a.classList.add('is-urgente');
        sec.appendChild(a);
      });
      marcador.parentNode.insertBefore(sec, marcador);
    });
    marcador.remove();

    // área "Filtrar por situação": um botão por situação presente na tela
    var situacoes = [];
    $$('.prio-card', col).forEach(function (a) { // na ordem de prioridade
      var nome = $('.status', a).textContent.trim();
      a.dataset.situacao = nome;
      var s = situacoes.find(function (x) { return x.nome === nome; });
      if (s) s.n++; else situacoes.push({ nome: nome, cls: $('.status', a).className.replace('status', '').trim(), n: 1 });
    });
    var filtro = document.createElement('div');
    filtro.className = 'filtro-situacao';
    filtro.setAttribute('role', 'group');
    filtro.setAttribute('aria-label', 'Filtrar por situação');
    var botoes = '<button type="button" class="filtro-btn" aria-pressed="true" data-situacao="">Todas <span class="filtro-n">' + cards.length + '</span></button>';
    situacoes.forEach(function (s) {
      botoes += '<button type="button" class="filtro-btn" aria-pressed="false" data-situacao="' + s.nome + '">' +
        '<span class="filtro-dot ' + s.cls + '" aria-hidden="true"></span>' + s.nome + ' <span class="filtro-n">' + s.n + '</span></button>';
    });
    filtro.innerHTML = '<p class="filtro-label">Filtrar por situação</p><div class="filtro-opcoes">' + botoes + '</div>';
    var intro = $('.intro', col);
    if (intro) intro.insertAdjacentElement('afterend', filtro);

    filtro.addEventListener('click', function (e) {
      var b = e.target.closest('.filtro-btn');
      if (!b) return;
      var alvo = b.dataset.situacao;
      $$('.filtro-btn', filtro).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      cards.forEach(function (a) { a.hidden = !!alvo && a.dataset.situacao !== alvo; });
      $$('.prio', col).forEach(function (sec) {
        var visiveis = $$('.prio-card', sec).filter(function (a) { return !a.hidden; }).length;
        sec.hidden = visiveis === 0;
        var c = $('.prio-count', sec); if (c) c.textContent = visiveis;
      });
    });
  }
  organizarPorPrioridade('C01');
  organizarPorPrioridade('C11');

  /* ==================================================================
     Painel da Secretaria (S02) em formato de relatório
     ================================================================== */
  function painelRelatorio() {
    var tela = document.getElementById('S02');
    if (!tela || !tela.classList.contains('screen-relatorio')) return;
    var normal = function (t) { return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var DIA = 86400000;
    var SIT_ATENCAO = ['Pendências', 'Correção da prestação', 'Devolução', 'Prestação de contas aberta'];

    // selos de prazo e linhas que exigem atenção
    $$('tr[data-situacao]', tela).forEach(function (tr) {
      if (SIT_ATENCAO.indexOf(tr.dataset.situacao) > -1) tr.classList.add('is-atencao');
      if (!tr.dataset.prazo) return;
      var p = tr.dataset.prazo.split('-');
      var prazo = new Date(+p[0], +p[1] - 1, +p[2]);
      var dias = Math.round((prazo - HOJE) / DIA);
      var lbl = $('[data-prazo-label]', tr);
      var txt, cls;
      if (dias < 0) { txt = 'Prazo vencido há ' + (-dias) + (dias === -1 ? ' dia' : ' dias'); cls = 'is-vencido'; tr.classList.add('is-atencao'); }
      else if (dias === 0) { txt = 'Vence hoje'; cls = 'is-vencido'; tr.classList.add('is-atencao'); }
      else if (dias <= 5) { txt = 'Vence em ' + dias + (dias === 1 ? ' dia' : ' dias'); cls = 'is-proximo'; tr.classList.add('is-proximo'); }
      else { txt = 'Faltam ' + dias + ' dias'; cls = ''; }
      if (lbl) { lbl.textContent = txt; if (cls) lbl.classList.add(cls); }
    });

    // filtros
    var form = $('[data-rel-filtros]', tela);
    var sel = $('#rel-sit', tela);
    function aplicar(avisar) {
      var ini = $('#rel-ini', tela).value, fim = $('#rel-fim', tela).value;
      var sit = sel.value, q = normal($('#rel-busca', tela).value.trim());
      var total = 0;
      $$('[data-rel-tabela]', tela).forEach(function (tab) {
        var n = 0;
        $$('tbody tr[data-situacao]', tab).forEach(function (tr) {
          var d = tr.dataset.data;
          var ok = (!ini || d >= ini) && (!fim || d <= fim) && (!sit || tr.dataset.situacao === sit) && (!q || normal(tr.textContent).indexOf(q) > -1);
          tr.hidden = !ok;
          if (ok) n++;
        });
        var vazio = $('.rel-vazio', tab); if (vazio) vazio.hidden = n > 0;
        total += n;
      });
      $$('[data-rel-sit]', tela).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.relSit === sit ? 'true' : 'false'); });
      if (avisar) toast(total === 1 ? '1 item encontrado.' : total + ' itens encontrados.');
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); aplicar(true); });
    // atalhos "Por situação": clicar de novo limpa o filtro
    $$('[data-rel-sit]', tela).forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.relSit;
        sel.value = v;
        if (!v) sel.selectedIndex = 0;
        markSelect(sel);
        aplicar(true);
      });
    });

    // menu "Ações"
    var btn = $('[data-rel-acoes]', tela), menu = $('.rel-menu', tela);
    function fechar() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var abrir = menu.hidden;
      menu.hidden = !abrir;
      btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
      if (abrir) { var f = $('[role="menuitem"]', menu); if (f) f.focus(); }
    });
    menu.addEventListener('click', function (e) { if (e.target.closest('[role="menuitem"]')) fechar(); });
    document.addEventListener('click', function (e) { if (!menu.hidden && !e.target.closest('.rel-acoes')) fechar(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { fechar(); btn.focus(); } });

    // exportar planilha (CSV) com o que está visível nas tabelas
    var csvBtn = $('[data-rel-csv]', tela);
    csvBtn.addEventListener('click', function () {
      var linhas = [['Tabela', 'Atleta', 'Detalhes', 'Situação']];
      $$('[data-rel-tabela]', tela).forEach(function (tab) {
        var nome = $('h2', tab.closest('.rel-bloco')).textContent.trim();
        $$('tbody tr[data-situacao]', tab).forEach(function (tr) {
          if (tr.hidden) return;
          var c = tr.cells;
          linhas.push([nome, $('.rel-nome', c[0]).textContent.trim(), c[1].innerText.replace(/\s+/g, ' ').trim(), tr.dataset.situacao]);
        });
      });
      var csv = '﻿' + linhas.map(function (l) { return l.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
      try {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = 'painel-secretaria.csv';
        document.body.appendChild(a); a.click(); a.remove();
      } catch (er) { /* o download pode ser bloqueado em visualizadores */ }
      toast('Planilha gerada: painel-secretaria.csv');
    });

    aplicar(false);
  }
  painelRelatorio();

  /* ==================================================================
     Código de verificação de 6 dígitos (R02 e P04c)
     ================================================================== */
  var destinoRecuperacao = '';
  var destinoConfirmacao = '';
  var reenvioTimer = null;
  function digitosDe(cod) { return $$('.codigo-dig', cod); }
  function erroCodigo(cod, msg) {
    var e = $('.codigo-erro', cod);
    cod.classList.toggle('is-error', !!msg);
    if (e) { e.hidden = !msg; if (msg) $('span', e).textContent = msg; }
  }
  function codigoCompleto(cod) {
    var ds = digitosDe(cod);
    var vazio = ds.find(function (d) { return !/^\d$/.test(d.value); });
    if (vazio) {
      erroCodigo(cod, 'Digite os 6 dígitos do código.');
      vazio.focus();
      toast('Falta completar o código de 6 dígitos.');
      return false;
    }
    erroCodigo(cod, '');
    return true;
  }
  function prepararCodigo(tela) {
    var cod = $('[data-codigo]', tela);
    digitosDe(cod).forEach(function (d) { d.value = ''; d.classList.remove('is-filled'); });
    erroCodigo(cod, '');
    // e-mail de destino
    var alvo = $('[data-email-destino]', tela);
    if (alvo) {
      var email = tela.id === 'P04c' ? (destinoConfirmacao || val('conta:e-mail')) : destinoRecuperacao;
      alvo.textContent = email || (tela.id === 'P04c' ? 'o e-mail informado' : 'o e-mail cadastrado');
    }
    iniciarReenvio(tela);
    setTimeout(function () { var d = digitosDe(cod)[0]; if (d) d.focus({ preventScroll: true }); }, 50);
  }
  function iniciarReenvio(tela) {
    var b = $('[data-reenviar]', tela);
    if (!b) return;
    clearInterval(reenvioTimer);
    var resta = 60;
    b.disabled = true;
    var pinta = function () {
      if (resta <= 0) { clearInterval(reenvioTimer); b.disabled = false; b.textContent = 'Reenviar código'; return; }
      b.textContent = 'Reenviar código em ' + Math.floor(resta / 60) + ':' + ('0' + (resta % 60)).slice(-2);
      resta--;
    };
    pinta();
    reenvioTimer = setInterval(pinta, 1000);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-reenviar]');
    if (!b || b.disabled) return;
    var tela = b.closest('.screen');
    var cod = $('[data-codigo]', tela);
    // o envio de verdade fica com o conta.js; aqui só a tela
    var envio = window.Conta && Conta.reenviar ? Conta.reenviar(tela.id) : Promise.resolve();
    b.disabled = true;
    envio.then(function () {
      digitosDe(cod).forEach(function (d) { d.value = ''; d.classList.remove('is-filled'); });
      erroCodigo(cod, '');
      toast('Enviamos um novo código para ' + $('[data-email-destino]', tela).textContent + '.');
      iniciarReenvio(tela);
      digitosDe(cod)[0].focus();
    }, function () { b.disabled = false; });
  });
  // digitação: só números, avança sozinho, Backspace volta, colar preenche tudo
  document.addEventListener('input', function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains('codigo-dig')) return;
    var cod = d.closest('[data-codigo]'), ds = digitosDe(cod), i = ds.indexOf(d);
    var nums = d.value.replace(/\D/g, '');
    if (nums.length > 1) { // colou ou o celular preencheu o código todo
      nums.split('').slice(0, 6 - i).forEach(function (n, k) { ds[i + k].value = n; ds[i + k].classList.add('is-filled'); });
      var prox = ds[Math.min(i + nums.length, 5)]; prox.focus();
    } else {
      d.value = nums;
      d.classList.toggle('is-filled', !!nums);
      if (nums && i < 5) ds[i + 1].focus();
    }
    if (ds.every(function (x) { return /^\d$/.test(x.value); })) erroCodigo(cod, '');
  });
  document.addEventListener('keydown', function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains('codigo-dig')) return;
    var cod = d.closest('[data-codigo]'), ds = digitosDe(cod), i = ds.indexOf(d);
    if (e.key === 'Backspace' && !d.value && i > 0) { e.preventDefault(); ds[i - 1].value = ''; ds[i - 1].classList.remove('is-filled'); ds[i - 1].focus(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); ds[i - 1].focus(); }
    else if (e.key === 'ArrowRight' && i < 5) { e.preventDefault(); ds[i + 1].focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); var bt = $('.btn-primario', d.closest('.screen')); if (bt) bt.click(); }
    else if (e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); }
  });
  document.addEventListener('paste', function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains('codigo-dig')) return;
    var txt = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/\D/g, '');
    if (!txt) { e.preventDefault(); return; }
    e.preventDefault();
    var cod = d.closest('[data-codigo]'), ds = digitosDe(cod), i = ds.indexOf(d);
    txt.split('').slice(0, 6 - i).forEach(function (n, k) { ds[i + k].value = n; ds[i + k].classList.add('is-filled'); });
    ds[Math.min(i + txt.length, 5)].focus();
    if (ds.every(function (x) { return /^\d$/.test(x.value); })) erroCodigo(cod, '');
  });
  document.addEventListener('focusin', function (e) { if (e.target.classList && e.target.classList.contains('codigo-dig')) e.target.select(); });

  /* documentos do dependente reaproveitados na D06 */
  var ALIAS = { 'd:rg-do-lucas': 'd:rg-ou-certidao-de-nascimento', 'd:cpf-do-lucas': 'd:cpf' };
  function alias(k) { return ALIAS[k] || k; }

  document.addEventListener('input', onEdit);
  document.addEventListener('change', onEdit);
  function onEdit(e) {
    var el = e.target;
    clearError(el);
    if (el.matches('input[type=radio]') && bindable(el)) {
      S.v[el.name] = el.value; save(); applyDynamic(); return;
    }
    if (!el.dataset || !el.dataset.key || !bindable(el) || el.type === 'file') return;
    var k = el.dataset.key;
    S.v[k] = el.type === 'checkbox' ? el.checked : el.value;
    save();
    if (e.type === 'change' || el.tagName === 'SELECT') {
      fieldsByKey(k).forEach(function (o) { if (o !== el && o.type !== 'checkbox') o.value = el.value; });
      applyDynamic();
    }
  }

  /* ==================================================================
     Validação dos campos obrigatórios
     ================================================================== */
  function isHidden(el) { return !!el.closest('[hidden], [data-novalidate], template'); }
  function errMsg(container, txt) {
    if ($('.err-msg', container)) return;
    var p = document.createElement('p');
    p.className = 'help err-msg';
    p.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-alerta"/></svg><span></span>';
    p.lastChild.textContent = txt;
    container.appendChild(p);
  }
  function clearError(el) {
    var box = el.closest && el.closest('.field, .choice, .check, .upload');
    if (!box || !box.classList.contains('is-error')) return;
    if (box.classList.contains('field') && box.dataset.origError) return;
    box.classList.remove('is-error');
    var m = $('.err-msg', box); if (m) m.remove();
    $$('[aria-invalid]', box).forEach(function (i) { i.removeAttribute('aria-invalid'); });
  }
  function validate(scope) {
    var bad = [];
    $$('input[required], select[required], textarea[required]', scope).forEach(function (el) {
      if (isHidden(el) || el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return;
      var f = el.closest('.field');
      var v = (el.value || '').trim();
      var msg = '';
      if (!v) msg = 'Campo obrigatório.';
      else if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = 'Digite um e-mail válido.';
      else if (el.minLength > 0 && v.length < el.minLength) msg = 'Use pelo menos ' + el.minLength + ' caracteres.';
      else if (el.dataset.mask === 'data' && !parseBR(v)) msg = 'Data inválida. Use dd/mm/aaaa.';
      else if (el.dataset.mask === 'cpf' && v.replace(/\D/g, '').length !== 11) msg = 'CPF incompleto.';
      if (msg && f) { f.classList.add('is-error'); el.setAttribute('aria-invalid', 'true'); errMsg(f, msg); bad.push(el); }
    });
    $$('fieldset.choice[data-required]', scope).forEach(function (fs) {
      if (isHidden(fs) || $('input:checked', fs)) return;
      fs.classList.add('is-error'); errMsg(fs, 'Escolha uma opção.'); bad.push($('input', fs));
    });
    $$('.check input[required]', scope).forEach(function (c) {
      if (isHidden(c) || c.checked) return;
      var l = c.closest('.check'); l.classList.add('is-error'); bad.push(c);
    });
    $$('.upload[data-required]', scope).forEach(function (u) {
      if (isHidden(u) || u.dataset.state === 'enviado') return;
      u.classList.add('is-error'); errMsg(u, 'Anexe o arquivo.'); bad.push($('input[type=file]', u));
    });
    if (bad.length) {
      var first = bad[0];
      var box = first.closest('.field, .choice, .check, .upload') || first;
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var alvo = first._cs ? first._cs.btn : first;
      setTimeout(function () { try { alvo.focus({ preventScroll: true }); } catch (e) {} }, 300);
      toast(bad.length === 1 ? 'Falta preencher 1 item obrigatório.' : 'Faltam ' + bad.length + ' itens obrigatórios.');
    }
    return !bad.length;
  }
  /* o erro original do Figma (A02e, C04) fica marcado */
  $$('.field.is-error').forEach(function (f) { f.dataset.origError = '1'; });

  /* ==================================================================
     Telas com conteúdo calculado a partir dos dados
     ================================================================== */
  var originals = new Map();
  function textNodes(root) {
    var out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  function replaceIn(root, pairs) {
    textNodes(root).forEach(function (n) {
      if (!originals.has(n)) originals.set(n, n.nodeValue);
      var t = originals.get(n);
      pairs.forEach(function (p) { if (p[1]) t = t.split(p[0]).join(p[1]); });
      if (n.nodeValue !== t) n.nodeValue = t;
    });
  }
  function first(n) { return (n || '').split(/\s+/)[0]; }

  function setDD(screen, label, value) {
    $$('#' + screen + ' dt').forEach(function (dt) {
      if (dt.textContent.trim() === label) {
        var dd = dt.nextElementSibling;
        if (dd) { dd.textContent = value || 'Não informado'; dd.classList.toggle('is-missing', !value); }
      }
    });
  }
  function sn(v) { return v === 'Sim' ? 'Sim' : v === 'Não' ? 'Não' : '—'; }
  function joinNonEmpty(arr, sep) { return arr.filter(Boolean).join(sep); }

  function countDocs(ids) {
    var seen = {}, total = 0, ok = 0;
    ids.forEach(function (id) {
      $$('#' + id + ' .upload[data-required]').forEach(function (u) {
        var h = u.closest('[hidden]');
        if (h && !h.classList.contains('screen')) return;
        var k = alias(u.dataset.key);
        if (seen[k]) return; seen[k] = 1; total++;
        if (S.files[k]) ok++;
      });
    });
    return ok + ' de ' + total;
  }
  function contaTxt(p) {
    var tipo = val(p + ':tipo-de-conta') === 'Poupança' ? 'c/p' : 'c/c';
    return joinNonEmpty([val(p + ':banco'), val(p + ':agencia') && 'ag. ' + val(p + ':agencia'), val(p + ':conta') && tipo + ' ' + val(p + ':conta')], ' · ');
  }
  function periodo(p) {
    var a = val(p + ':data-de-inicio'), b = val(p + ':data-de-termino');
    return a && b ? a + ' a ' + b : a;
  }

  function applyDynamic() {
    markSelects();
    if (isSec) return;
    var nome = val('conta:nome-completo'), cpf = val('conta:cpf');
    var dep = val('d:nome-completo'), depIdade = idade(val('d:data-de-nascimento'));
    var depTxt = dep ? dep + (depIdade !== null ? ', ' + depIdade + ' anos' : '') : '';

    // textos com nomes: titular da conta, responsável, dependente
    var pairsA = [['Ana Souza', nome], ['123.456.789-09', cpf]];
    ['P05', 'A01', 'A02', 'A02e', 'A03', 'A04', 'A05', 'A06', 'A07', 'C06', 'C07'].forEach(function (id) {
      var el = document.getElementById(id); if (el) replaceIn(el, pairsA);
    });
    var greet = $('#P05 h1');
    if (greet) {
      if (!originals.has(greet.firstChild)) originals.set(greet.firstChild, greet.firstChild.nodeValue);
      greet.firstChild.nodeValue = nome ? 'Olá, ' + first(nome) + '! O que você quer fazer?' : 'Olá! O que você quer fazer?';
    }
    var pairsD = [['Lucas Lima, 14 anos', depTxt], ['Lucas Lima', dep], ['Marcos Lima', nome], ['987.654.321-00', cpf],
                  ['Lucas', first(dep)], ['Marcos', first(nome)]];
    $$('.screen[id^="D"]').forEach(function (el) { if (el.id !== 'D01') replaceIn(el, pairsD); });

    // titular da conta (preenchido a partir do cadastro)
    setAuto('a:nome-do-titular', nome); setAuto('a:cpf-do-titular', cpf);
    var tit = val('d:titular-da-conta');
    var atleta = tit.indexOf('(atleta)') > -1, resp = tit.indexOf('(responsável)') > -1;
    setAuto('d:nome-do-titular', atleta ? dep : resp ? nome : '');
    setAuto('d:cpf-do-titular', atleta ? val('d:cpf') : resp ? cpf : '');

    // A05: RG + CPF ou CNH
    var a05 = $$('#A05 .upload');
    if (a05.length >= 2) {
      var cnh = val('a:vou-enviar') === 'CNH';
      var lbl = $('.upload-label', a05[0]);
      if (!lbl.dataset.orig) lbl.dataset.orig = lbl.innerHTML;
      lbl.innerHTML = cnh ? 'CNH (frente e verso) <span class="req" aria-hidden="true">*</span>' : lbl.dataset.orig;
      a05[1].hidden = cnh;
    }

    // D06: boletim só para menores de 16
    var bol = $('#D06 .upload[data-key*="boletim"]');
    if (bol) { var card = bol.closest('.card'); card.hidden = depIdade !== null && depIdade >= 16; }

    // revisão (A08)
    var ida = idade(val('conta:data-de-nascimento'));
    setDD('A08', 'Nome', nome && nome + (ida !== null ? ' · ' + ida + ' anos' : ''));
    setDD('A08', 'Modalidade', val('a:modalidade-principal'));
    setDD('A08', 'Paratleta / Bolsa Atleta', (val('a:voce-e-paratleta') || val('a:recebe-bolsa-atleta')) && sn(val('a:voce-e-paratleta')) + ' / ' + sn(val('a:recebe-bolsa-atleta')));
    setDD('A08', 'Evento', val('a:nome-do-evento'));
    setDD('A08', 'Data', periodo('a'));
    setDD('A08', 'Cidade', val('a:cidade-uf'));
    setDD('A08', 'Nível', val('a:nivel'));
    $$('#A08 dt').forEach(function (dt) { if (dt.textContent.trim() === 'Nome' && dt.closest('.card') !== $('#A08 .card')) { dt.nextElementSibling.textContent = val('a:nome-da-entidade') || 'Não informado'; } });
    var ca = list('curriculo:a').length;
    setDD('A08', 'Competições', ca ? ca + ' de 10, todas com comprovante' : 'Nenhuma adicionada');
    setDD('A08', 'Anexados', countDocs(['A02', 'A05']));
    setDD('A08', 'Conta', contaTxt('a'));
    setDD('A08', 'Titular', nome);

    // revisão (D09)
    setDD('D09', 'Nome', dep && dep + (depIdade !== null ? ' · ' + depIdade + ' anos' : ''));
    setDD('D09', 'Modalidade', val('d:modalidade-principal'));
    setDD('D09', 'Paratleta / Bolsa Atleta', (val('d:e-paratleta') || val('d:recebe-bolsa-atleta')) && sn(val('d:e-paratleta')) + ' / ' + sn(val('d:recebe-bolsa-atleta')));
    setDD('D09', 'Responsável', nome);
    setDD('D09', 'Evento', val('d:nome-do-evento'));
    setDD('D09', 'Data', periodo('d'));
    setDD('D09', 'Cidade', val('d:cidade-uf'));
    setDD('D09', 'Nível', val('d:nivel'));
    $$('#D09 dt').forEach(function (dt) { if (dt.textContent.trim() === 'Nome' && dt.closest('.card') !== $('#D09 .card')) { dt.nextElementSibling.textContent = val('d:nome-da-entidade') || 'Não informado'; } });
    var cd = list('curriculo:d').length;
    setDD('D09', 'Competições', cd ? cd + ' de 10, todas com comprovante' : 'Nenhuma adicionada');
    setDD('D09', 'Anexados', countDocs(['D02', 'D03', 'D06']));
    setDD('D09', 'Conta', contaTxt('d'));
    setDD('D09', 'Titular', val('d:nome-do-titular'));

    // confirmação (A09 / D10)
    [['A09', 'a'], ['D10', 'd']].forEach(function (x) {
      var id = x[0], p = x[1];
      if (S.v[p + ':enviado-em']) setDD(id, 'Entrada registrada', S.v[p + ':enviado-em']);
      if (val(p + ':nome-do-evento')) setDD(id, 'Competição', val(p + ':nome-do-evento') + (val(p + ':data-de-inicio') ? ' · ' + val(p + ':data-de-inicio') : ''));
      var fim = val(p + ':data-de-termino') || val(p + ':data-de-inicio');
      $$('#' + id + ' .timeline .t-apoio').forEach(function (s) {
        if (/^até 3 dias após/.test(s.textContent) && fim) s.textContent = 'até 3 dias após ' + fim;
      });
      var ft = $('#' + id + ' .tl-feito .t-apoio');
      if (ft && S.v[p + ':enviado-em']) ft.textContent = S.v[p + ':enviado-em'].split(' ')[0];
    });

    // A02e: texto do aviso conforme a data digitada
    var d = parseBR(val('a:data-de-inicio')), al = $('#A02e .alert p:last-child');
    if (al) {
      if (!al.dataset.orig) al.dataset.orig = al.textContent;
      if (d && d < JAN_MIN) al.textContent = 'O pedido deve ser feito de 45 a 90 dias antes do início da competição (Lei 4.817/2021). Para esta data, o prazo terminou em ' + fmtBR(addDays(d, -45)) + '.';
      else if (d && d > JAN_MAX) al.textContent = 'O pedido deve ser feito de 45 a 90 dias antes do início da competição (Lei 4.817/2021). Para esta data, o prazo só abre em ' + fmtBR(addDays(d, -90)) + '.';
      else al.textContent = al.dataset.orig;
    }

    renderLists();
    updateChrome(current);
  }
  function setAuto(k, v) { fieldsByKey(k).forEach(function (el) { el.value = v || ''; }); S.v[k] = v || ''; }

  /* ==================================================================
     Listas: currículo, comprovantes e dependentes
     ================================================================== */
  function moeda(n) { return 'R$ ' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function num(s) { return parseFloat((s || '').replace(/[^\d,]/g, '').replace(',', '.')) || 0; }

  function renderLists() {
    $$('[data-list]').forEach(function (box) {
      var id = box.dataset.list, tpl = $('template[data-tpl="' + id + '"]'), items = list(id);
      box.innerHTML = '';
      items.forEach(function (it, i) {
        var el = tpl.content.firstElementChild.cloneNode(true);
        el.dataset.index = i;
        var ps = $$('.n-texto > *', el);
        if (id.indexOf('curriculo') === 0) {
          ps[0].textContent = it.nome; ps[1].textContent = joinNonEmpty([it.data, it.col, it.nivel], ' · '); ps[2].textContent = it.arquivo;
          var ed = $('.n-editar', el); ed.removeAttribute('data-toast'); ed.dataset.edit = id;
        } else if (id === 'comprovantes') {
          ps[0].textContent = it.tipo + ' · ' + it.valor; ps[1].textContent = joinNonEmpty([it.desc, it.data], ' · ');
          var rm = document.createElement('button');
          rm.type = 'button'; rm.className = 'link n-remover'; rm.dataset.remove = id; rm.textContent = 'Remover';
          el.appendChild(rm);
        } else if (id === 'dependentes') {
          var a = idade(it['d:data-de-nascimento']);
          $('.avatar', el).textContent = (first(it['d:nome-completo'])[0] || '') + ((it['d:nome-completo'] || '').split(/\s+/).slice(-1)[0][0] || '');
          ps[0].textContent = it['d:nome-completo'];
          ps[1].textContent = joinNonEmpty([a !== null ? a + ' anos' : '', resolveOutra(it, 'd:modalidade-principal')], ' · ');
          var sel = i === S.depSel;
          el.classList.toggle('is-selected', sel);
          el.setAttribute('role', 'radio'); el.setAttribute('aria-checked', sel ? 'true' : 'false'); el.tabIndex = 0;
          el.dataset.selectDep = i;
        }
        box.appendChild(el);
      });
      var empty = $('[data-empty="' + id + '"]'); if (empty) empty.hidden = items.length > 0;
      var cnt = $('[data-count="' + id + '"]'); if (cnt) cnt.textContent = items.length + ' de 10';
    });
    var tot = list('comprovantes').reduce(function (s, it) { return s + num(it.valor); }, 0);
    $$('#C06 dt').forEach(function (dt) { if (dt.textContent.trim() === 'Total comprovado') dt.nextElementSibling.textContent = moeda(tot) + ' de R$ 600,00'; });
  }

  function addCurriculo(btn) {
    var form = btn.closest('[data-add-form]');
    var id = btn.closest('.screen').id === 'D05' ? 'curriculo:d' : 'curriculo:a';
    if (!validateAdd(form)) return;
    // pedido ligado à API: o solicitacao.js grava o item e o comprovante no servidor
    if (window.Conta && Conta.adicionarCurriculo) { Conta.adicionarCurriculo(form, id); return; }
    var inputs = $$('input[type=text]', form), nivel = $('select', form), file = $('input[type=file]', form);
    var items = list(id);
    if (items.length >= 10) { toast('Limite de 10 competições atingido.'); return; }
    items.push({ nome: inputs[0].value.trim(), data: inputs[1].value, col: inputs[2].value.trim(), nivel: nivel.value, arquivo: $('.upload-name', form).textContent });
    save();
    inputs.forEach(function (i) { i.value = ''; }); nivel.selectedIndex = 0; file.value = '';
    setUpload(file.closest('.upload'), '');
    renderLists(); applyDynamic();
    toast('Competição adicionada à lista.');
  }
  function validateAdd(form) {
    form.removeAttribute('data-novalidate');
    var ok = validate(form);
    form.setAttribute('data-novalidate', '');
    return ok;
  }
  function editCurriculo(btn) {
    var id = btn.dataset.edit, i = +btn.closest('[data-index]').dataset.index, it = list(id)[i];
    var form = $('[data-add-form]', btn.closest('.screen'));
    var inputs = $$('input[type=text]', form);
    inputs[0].value = it.nome; inputs[1].value = it.data; inputs[2].value = it.col;
    $('select', form).value = it.nivel;
    setUpload($('.upload', form), it.arquivo);
    if (it.idApi && window.Conta && Conta.removerCurriculo) Conta.removerCurriculo(it.idApi);
    list(id).splice(i, 1); save(); renderLists(); applyDynamic();
    inputs[0].focus(); form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('Edite os dados e clique em "Adicionar à lista".');
  }

  function saveDependente() {
    var snap = {};
    $$('#D02 input[data-key], #D02 select[data-key]').forEach(function (e) { snap[e.dataset.key] = S.v[e.dataset.key] || ''; });
    $$('#D02 .chip input').forEach(function (r) { snap[r.name] = S.v[r.name] || ''; });
    $$('#D02 .upload[data-key]').forEach(function (u) { snap['file:' + u.dataset.key] = S.files[u.dataset.key] || ''; });
    var deps = list('dependentes');
    var idx = deps.findIndex(function (d) { return d['d:cpf'] && d['d:cpf'] === snap['d:cpf']; });
    if (idx > -1) deps[idx] = snap; else { deps.push(snap); idx = deps.length - 1; }
    S.depSel = idx; save();
  }
  function selectDependente(i) {
    var dep = list('dependentes')[i]; if (!dep) return;
    S.depSel = i;
    Object.keys(dep).forEach(function (k) {
      if (k.indexOf('file:') === 0) S.files[k.slice(5)] = dep[k]; else S.v[k] = dep[k];
    });
    save(); loadFields(); applyDynamic();
  }
  function novoDependente() {
    $$('#D02 [data-key]').forEach(function (e) { var k = e.dataset.key; delete S.v[k]; delete S.files[k]; });
    $$('#D02 .chip input').forEach(function (r) { delete S.v[r.name]; });
    save(); loadFields();
  }

  /* ==================================================================
     Navegação
     ================================================================== */
  function idFromHash() { return decodeURIComponent(location.hash.replace(/^#/, '')); }

  function show(id) {
    var dialogToOpen = null;
    if (DIALOG_PARENT[id] && document.getElementById(id) && document.getElementById(id).tagName === 'DIALOG') {
      dialogToOpen = id; id = DIALOG_PARENT[id];
    }
    var target = document.getElementById(id);
    if (!target || !target.classList.contains('screen')) target = document.getElementById(START);
    // tela de quem está logado: espera a API dizer quem é; sem sessão (ou sem conexão), vai para o login
    if (window.Conta && Conta.podeVer && !Conta.podeVer(target)) {
      if (Conta.conferindo && Conta.conferindo()) { aguardarSessao(); return; }
      location.replace('#' + (isSec ? 'S01' : 'P01')); return;
    }
    registrarAvanco(target);
    // passo de assistente: só abre se os anteriores foram concluídos
    var aberto = primeiroPassoAberto(target.id);
    if (aberto !== target.id) { location.replace('#' + aberto); return; }
    document.body.removeAttribute('aria-busy');
    if (current === target) { if (dialogToOpen) openDialog(dialogToOpen); return; }

    $$('dialog[open]').forEach(function (d) { d.close(); });
    screens.forEach(function (s) { s.hidden = s !== target; });
    current = target;
    document.body.classList.toggle('is-auth', target.dataset.auth !== 'out');
    document.body.classList.toggle('is-hero', target.hasAttribute('data-hero'));
    document.body.classList.toggle('rough-ui', isSec || target.id !== 'P00');
    applyDynamic();
    updateChrome(target);
    if ($('[data-codigo]', target)) prepararCodigo(target);
    window.scrollTo(0, 0);
    var main = $('#main'); if (main) main.focus({ preventScroll: true });
    closeSidebar();
    if (dialogToOpen) openDialog(dialogToOpen);
    // chegou ao fim do assistente (pedido enviado): o próximo pedido começa do primeiro passo
    var fim = assistenteDe(target.id);
    if (fim && fim[fim.length - 1] === target.id) { fim.forEach(function (p) { delete passos()[p]; }); save(); }
  }

  // Enquanto a API não responde quem está logado, nenhuma tela de quem está logado aparece
  function aguardarSessao() {
    screens.forEach(function (s) { s.hidden = true; });
    current = null;
    document.body.setAttribute('aria-busy', 'true');
  }

  /* ------------------------------------------------- passos dos assistentes
     Um passo só abre depois que o anterior passou no botão principal.
     É só experiência de uso: quem protege os dados é a API. */
  var ASSISTENTES = [
    ['P02', 'P03', 'P04'],
    ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09'],
    ['D01', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10']
  ];
  var avancoLiberado = null; // passo que acabou de passar no botão principal
  function passos() { return S.passos || (S.passos = {}); }
  function assistenteDe(id) {
    for (var i = 0; i < ASSISTENTES.length; i++) if (ASSISTENTES[i].indexOf(id) >= 0) return ASSISTENTES[i];
    return null;
  }
  function primeiroPassoAberto(id) {
    var a = assistenteDe(id);
    if (!a) return id;
    for (var k = 0; k < a.indexOf(id); k++) if (!passos()[a[k]]) return a[k];
    return id;
  }
  function registrarAvanco(target) {
    var de = avancoLiberado;
    avancoLiberado = null;
    var a = de && assistenteDe(de);
    if (a && a[a.indexOf(de) + 1] === target.id) { passos()[de] = true; save(); }
  }
  function avancar(de, para) { avancoLiberado = de; go(para); }

  function updateChrome(s) {
    if (!s) return;
    var name = s.dataset.name || '';
    var label = name.split(' · ').slice(1).join(' · ');
    document.title = (label ? label + ' · ' : '') + (isSec ? 'Auxílio Atleta · Secretaria' : 'Auxílio Atleta');
    if (!isSec) {
      var nome = (App && App.usuario && App.usuario.nome) || val('conta:nome-completo');
      var title = $('[data-topbar-title]'); if (title) title.textContent = s.dataset.title || 'Auxílio Atleta';
      var back = $('[data-topbar-back]'); if (back) back.hidden = s.dataset.back !== '1';
      var av = $('[data-avatar]'); if (av) av.textContent = initials(nome);
      var un = $('[data-username]'); if (un) un.textContent = nome || 'Minha conta';
      var brand = $('[data-brand]'); if (brand) brand.setAttribute('href', s.dataset.auth === 'out' ? '#P00' : '#P05');
    }
    $$('[data-nav-key]').forEach(function (a) {
      if (a.dataset.navKey === s.dataset.nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function initials(name) {
    if (!name) return '';
    var p = name.trim().split(/\s+/);
    return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }

  window.addEventListener('hashchange', function () { depth++; show(idFromHash()); });
  function goBack() {
    if (depth > 0) { depth -= 2; history.back(); }
    else location.hash = current && current.dataset.auth === 'out' ? START : HOME;
  }
  function go(id) { location.hash = id; }

  /* -------------------------------------------------------------- diálogos */
  function openDialog(id) {
    var d = document.getElementById(id);
    if (!d || typeof d.showModal !== 'function') return;
    if (!d.open) d.showModal();
    var f = $('input:not([readonly]), textarea, select', d); if (f) f.focus();
  }

  /* ==================================================================
     Regras antes de avançar (botão principal)
     ================================================================== */
  function beforeNext(el, e) {
    var scope = el.closest('dialog') || el.closest('.screen');
    if (!scope) return true;
    var sid = scope.id;
    var href = (el.getAttribute('href') || '').slice(1);

    if (sid === 'D01') {
      var escolhido = list('dependentes')[S.depSel];
      if (S.depSel < 0 || !escolhido) { toast('Cadastre ou escolha um dependente para continuar.'); return false; }
      // com 18 anos, o pedido é feito pela conta dele (Q36)
      if (escolhido.maior) { toast('Com 18 anos, o dependente faz o pedido pela própria conta. Peça para ele criar uma conta.'); return false; }
      return true;
    }
    if (!validate(scope)) return false;

    // telas de código (R02, P04c): exigem os 6 dígitos
    var cod = $('[data-codigo]', scope);
    if (cod && !codigoCompleto(cod)) return false;

    // telas ligadas à API (js/conta.js): o handler chama a API e navega quando ela responder
    if (window.Conta && Conta.antes && Conta.antes[sid]) { Conta.antes[sid](scope, href, el); return false; }

    if ((sid === 'A02' || sid === 'D03')) {
      var inp = $('input[data-janela]', scope);
      if (!naJanela(inp.value)) {
        if (sid === 'A02') { go('A02e'); return false; }
        var f = inp.closest('.field'); f.classList.add('is-error'); errMsg(f, 'Data fora do prazo de 45 a 90 dias.');
        toast('Escolha uma data entre ' + fmtBR(JAN_MIN) + ' e ' + fmtBR(JAN_MAX) + '.');
        return false;
      }
    }
    if (sid === 'D02') { saveDependente(); }
    if (sid === 'C06' && el.classList.contains('btn-primario') && !list('comprovantes').length) {
      toast('Adicione pelo menos um comprovante de gasto.'); return false;
    }
    if (sid === 'C07') {
      list('comprovantes').push({
        tipo: val('C07:tipo-de-despesa'), valor: val('C07:valor'), data: val('C07:data-de-emissao'),
        desc: val('C07:descricao') || val('C07:cnpj-do-emissor'), arquivo: S.files['C07:nota-fiscal-foto-ou-pdf'] || ''
      });
      $$('#C07 [data-key]').forEach(function (x) { delete S.v[x.dataset.key]; delete S.files[x.dataset.key]; });
      save(); loadFields(); renderLists();
      toast('Comprovante salvo.');
    }
    if (sid === 'A08' || sid === 'D09') {
      var n = new Date();
      S.v[(sid === 'A08' ? 'a' : 'd') + ':enviado-em'] = fmtBR(n) + ' às ' + ('0' + n.getHours()).slice(-2) + ':' + ('0' + n.getMinutes()).slice(-2);
      save(); applyDynamic();
    }
    return true;
  }

  /* ==================================================================
     Cliques
     ================================================================== */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('a, button, label, [data-select-dep]');
    if (!el) return;

    if (el.hasAttribute('data-back')) { e.preventDefault(); goBack(); return; }
    if (el.dataset.focus) {
      var alvo = $(el.dataset.focus);
      if (alvo) { alvo.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(function () { alvo.focus({ preventScroll: true }); }, 350); }
      return;
    }
    if (el.dataset.selectDep !== undefined) { selectDependente(+el.dataset.selectDep); return; }
    if (el.dataset.edit) { editCurriculo(el); return; }
    if (el.dataset.remove) {
      list(el.dataset.remove).splice(+el.closest('[data-index]').dataset.index, 1);
      save(); renderLists(); toast('Comprovante removido.'); return;
    }
    if (el.classList.contains('n-adicionar-dependente')) { novoDependente(); }

    // botão principal (avançar/confirmar) valida antes
    if (el.classList.contains('btn-primario') && (el.hasAttribute('href') || el.hasAttribute('data-close'))) {
      if (!beforeNext(el, e)) { e.preventDefault(); e.stopPropagation(); return; }
      var passo = el.closest('.screen');
      if (passo) avancoLiberado = passo.id;
    }

    if (el.dataset.dialog) { e.preventDefault(); openDialog(el.dataset.dialog); return; }
    if (el.hasAttribute('data-close')) {
      var dlg = el.closest('dialog');
      if (dlg) dlg.close();
      if (el.dataset.toast) toast(el.dataset.toast);
      return;
    }
    if (el.hasAttribute('data-sidebar-open')) { if (sidebar && sidebar.classList.contains('is-open')) closeSidebar(); else openSidebar(); return; }
    if (el.classList.contains('flag-btn')) { toggleFlag(el); return; }
    if (el.hasAttribute('data-valida-data')) { validaEContinua(el); return; }
    if (el.hasAttribute('data-add-curriculo')) { addCurriculo(el); return; }
    if (el.dataset.toast && el.tagName === 'BUTTON') toast(el.dataset.toast);
  });

  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.selectDep !== undefined) {
      e.preventDefault(); selectDependente(+e.target.dataset.selectDep);
    }
    if (e.key === 'Escape') closeSidebar();
  });

  document.addEventListener('click', function (e) {
    if (e.target.matches('[data-sidebar-close]')) closeSidebar();
    if (e.target.tagName === 'DIALOG') {
      var r = e.target.getBoundingClientRect();
      if (!(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) e.target.close();
    }
  });

  /* A02e: corrigir a data */
  function validaEContinua(btn) {
    var inp = $('input[data-janela]', btn.closest('.screen'));
    if (inp && naJanela(inp.value)) { go(btn.dataset.validaData); }
    else {
      btn.classList.remove('is-shake'); void btn.offsetWidth; btn.classList.add('is-shake');
      if (inp) inp.focus();
      toast('Corrija a data de início para continuar.');
    }
  }
  $$('input[data-janela]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var scr = inp.closest('.screen').id, ok = naJanela(inp.value);
      if (scr === 'A02' && inp.value && !ok && parseBR(inp.value)) go('A02e');
      else if (scr === 'A02e' && ok) { go('A02'); toast('Data dentro do prazo.'); }
    });
  });

  /* ------------------------------------------------------- menu lateral */
  var sidebar = $('#sidebar');
  var menuBtn = $('[data-sidebar-open]');
  function openSidebar() { if (sidebar) { sidebar.classList.add('is-open'); if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true'); } }
  function closeSidebar() { if (sidebar) sidebar.classList.remove('is-open'); if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false'); }

  /* -------------------------------------------------------- sinalizar */
  function toggleFlag(btn) {
    var on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('is-on', on);
    var span = $('span', btn); if (span) span.textContent = on ? 'Sinalizado' : 'Sinalizar';
    toast(on ? 'Item sinalizado para correção.' : 'Sinalização removida.');
  }

  /* ----------------------------------------------- abrir diálogo por chip */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('input[type=radio][data-dialog-on-check]') && t.checked) openDialog(t.dataset.dialogOnCheck);
    if (t.matches('input[type=file]')) onFile(t, t.files && t.files[0]);
  });

  /* --------------------------------------------------------------- upload */
  function onFile(input, file) {
    if (!file) return;
    var box = input.closest('.upload'); if (!box) return;
    if (file.size > 10 * 1024 * 1024) { toast('Arquivo maior que 10 MB. Escolha outro.'); input.value = ''; return; }
    // caixa ligada à API (data-documento): o perfil.js envia e marca "Enviado" quando a API confirmar
    if (box.dataset.documento && window.Conta && Conta.enviarArquivo) { Conta.enviarArquivo(box, file); return; }
    setUpload(box, file.name);
    if (box.dataset.key && bindable(box)) { S.files[alias(box.dataset.key)] = file.name; save(); applyDynamic(); }
    toast('Arquivo anexado: ' + file.name);
  }
  $$('.upload-drop').forEach(function (drop) {
    var box = drop.closest('.upload');
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); box.classList.add('is-drag'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); box.classList.remove('is-drag'); }); });
    drop.addEventListener('drop', function (e) { onFile($('input[type=file]', box), e.dataTransfer && e.dataTransfer.files[0]); });
  });

  /* ------------------------------------------------------------ contador */
  function updCounter(c) {
    var ta = document.getElementById(c.dataset.counterFor); if (!ta) return;
    c.textContent = ta.value.length + '/' + ta.getAttribute('maxlength');
  }
  $$('[data-counter-for]').forEach(function (c) {
    var ta = document.getElementById(c.dataset.counterFor);
    if (ta) ta.addEventListener('input', function () { updCounter(c); });
  });

  /* -------------------------------------------------------------- máscaras */
  function fmt(d, max, seps) {
    d = d.slice(0, max);
    var out = '';
    for (var i = 0; i < d.length; i++) {
      for (var j = 0; j < seps.length; j++) if (seps[j][0] === i) out += seps[j][1];
      out += d[i];
    }
    return out;
  }
  var MASKS = {
    cpf: function (d) { return fmt(d, 11, [[3, '.'], [6, '.'], [9, '-']]); },
    cnpj: function (d) { return fmt(d, 14, [[2, '.'], [5, '.'], [8, '/'], [12, '-']]); },
    cep: function (d) { return fmt(d, 8, [[5, '-']]); },
    data: function (d) { return fmt(d, 8, [[2, '/'], [4, '/']]); },
    mesano: function (d) { return fmt(d, 6, [[2, '/']]); },
    cel: function (d) { d = d.slice(0, 11); return d.length < 3 ? (d ? '(' + d : '') : '(' + d.slice(0, 2) + ') ' + (d.length > 7 ? d.slice(2, 7) + '-' + d.slice(7) : d.slice(2)); },
    tel: function (d) { d = d.slice(0, 10); return d.length < 3 ? (d ? '(' + d : '') : '(' + d.slice(0, 2) + ') ' + (d.length > 6 ? d.slice(2, 6) + '-' + d.slice(6) : d.slice(2)); },
    moeda: function (d) {
      if (!d) return '';
      var n = (parseInt(d, 10) / 100).toFixed(2).split('.');
      return 'R$ ' + n[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + n[1];
    }
  };
  $$('input[data-mask]').forEach(function (inp) {
    var m = MASKS[inp.dataset.mask]; if (!m) return;
    inp.addEventListener('input', function () { inp.value = m(inp.value.replace(/\D/g, '')); });
  });

  /* ------------------------------------------- busca nas tabelas */
  $$('input[type=search]').forEach(function (inp) {
    var tableWrap = inp.closest('.screen') && $('.table-wrap', inp.closest('.screen'));
    if (!tableWrap) return;
    inp.addEventListener('input', function () {
      var q = inp.value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      $$('tbody tr', tableWrap).forEach(function (tr) {
        var txt = tr.textContent.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        tr.hidden = q && txt.indexOf(q) === -1;
      });
    });
  });

  /* ------------------------------------------------- ponte para o conta.js */
  function limparDados() {
    try { sessionStorage.removeItem(STORE_KEY); } catch (er) {}
    S = { v: {}, files: {}, lists: {}, depSel: -1 };
    loadFields(); applyDynamic();
  }
  var App = window.App = {
    usuario: null, // { id, email, nome } quando há sessão (preenchido pelo conta.js)
    $: $, $$: $$,
    toast: toast, go: go, val: val, save: save,
    errMsg: errMsg, clearError: clearError, validate: validate, erroCodigo: erroCodigo,
    atualizarOpcoes: atualizarOpcoes, limparDados: limparDados,
    atualizarTopo: function () { updateChrome(current); },
    telaAtual: function () { return current; },
    mostrar: function (id) { show(id); },
    avancar: avancar, // (de, para): avança no assistente marcando o passo `de` como concluído
    // Dependentes vindos da API (js/perfil.js). Guarda no formato das telas D (chaves d:*), mantendo o escolhido
    definirDependentes: function (deps) {
      var antes = list('dependentes')[S.depSel], idAntes = antes && antes.id;
      S.lists.dependentes = deps.map(function (d) {
        var n = d.data_nascimento.split('-'), c = d.cpf || '';
        return {
          id: d.id, maior: !!d.maior_de_idade,
          'd:nome-completo': d.nome,
          'd:data-de-nascimento': n[2] + '/' + n[1] + '/' + n[0],
          'd:cpf': c.length === 11 ? c.slice(0, 3) + '.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-' + c.slice(9) : c,
          'd:rg': d.rg || '', 'd:rg-uf': d.rg_uf || '', 'd:genero': d.genero || '',
          'd:seu-vinculo-com-o-dependente': d.vinculo
        };
      });
      S.depSel = idAntes ? S.lists.dependentes.findIndex(function (x) { return x.id === idAntes; }) : -1;
      save(); renderLists();
    },
    setUpload: setUpload, // (caixa, nome): mostra o arquivo como enviado; nome vazio limpa
    // itens do currículo vindos da API (lista 'curriculo:a' ou 'curriculo:d')
    definirCurriculo: function (id, itens) {
      S.lists[id] = itens.map(function (i) {
        var d = (i.data || '').split('-');
        return { nome: i.nome_evento, data: d.length === 3 ? d[2] + '/' + d[1] + '/' + d[0] : '', col: i.colocacao, nivel: i.nivel,
                 arquivo: i.comprovante ? 'Comprovante enviado' : 'Sem comprovante', idApi: i.id };
      });
      save(); renderLists(); applyDynamic();
    },
    // correção de um pedido já enviado: libera todos os passos do assistente ('a' ou 'd') para ir direto ao que corrigir
    liberarPassos: function (fluxo) {
      var a = assistenteDe(fluxo === 'd' ? 'D03' : 'A01');
      if (a) { a.forEach(function (p) { passos()[p] = true; }); save(); }
    },
    // o dependente escolhido na D01 ({ id, maior, 'd:*' }) ou null
    dependenteEscolhido: function () { return list('dependentes')[S.depSel] || null; },
    selecionarDependente: function (id) {
      var i = list('dependentes').findIndex(function (x) { return x.id === id; });
      if (i > -1) selectDependente(i);
    },
    definirDestino: function (tela, email) { if (tela === 'P04c') destinoConfirmacao = email; else destinoRecuperacao = email; }
  };

  /* ------------------------------------------------------------- início */
  // larguras vindas de dados (a CSP não aceita style="" no HTML)
  $$('[data-largura]').forEach(function (el) { el.style.width = el.dataset.largura + '%'; });

  loadFields();
  markSelects();
  // a primeira tela abre só depois que todos os scripts carregaram (o conta.js decide quem está logado)
  function abrirPrimeiraTela() { show(idFromHash() || START); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', abrirPrimeiraTela);
  else abrirPrimeiraTela();
})();
