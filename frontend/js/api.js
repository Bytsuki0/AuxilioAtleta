/* ==========================================================================
   Auxílio Atleta — porta única para a API (/api/...)
   O front nunca fala com o Supabase: tudo passa por aqui.
   A sessão vai sozinha nos cookies HttpOnly (sb_access / sb_refresh).
   ========================================================================== */
(function () {
  'use strict';

  var SEM_CONEXAO = { status: 0, codigo: 'SEM_CONEXAO', mensagem: 'Sem conexão com o servidor. Tente de novo.', campos: [] };

  /* Faz a chamada e resolve com os dados, ou rejeita com { status, codigo, mensagem, campos } */
  function pedir(metodo, caminho, corpo, opcoes) {
    var init = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (corpo !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(corpo); }
    if (opcoes && opcoes.signal) init.signal = opcoes.signal;

    return fetch(caminho, init).then(function (res) {
      return res.text().then(function (texto) {
        var dados = null;
        try { dados = texto ? JSON.parse(texto) : null; } catch (e) { dados = null; }
        if (res.ok) return dados;
        var e = (dados && dados.erro) || {};
        return Promise.reject({
          status: res.status,
          codigo: e.codigo || 'ERRO_INTERNO',
          mensagem: e.mensagem || 'Algo deu errado. Tente de novo.',
          campos: e.campos || []
        });
      });
    }, function (falha) {
      if (falha && falha.name === 'AbortError') return Promise.reject({ status: 0, codigo: 'CANCELADO', mensagem: '', campos: [] });
      return Promise.reject(SEM_CONEXAO);
    });
  }

  /* Marca na tela os campos que a API recusou. `mapa` liga o nome do campo da API ao id do input.
     Vai para a tela do primeiro campo com erro, se ela não for a atual. */
  function mostrarErros(erro, mapa, textos) {
    var App = window.App;
    var primeiro = null;
    (erro.campos || []).forEach(function (campo) {
      var el = document.getElementById(mapa[campo] || '');
      if (!el) return;
      var box = el.closest('.field, .choice, .check');
      if (!box) return;
      box.classList.add('is-error');
      if (el.matches('input, select, textarea')) el.setAttribute('aria-invalid', 'true');
      if (!box.classList.contains('check')) App.errMsg(box, (textos && textos[campo]) || mensagemDoCampo(campo, erro));
      if (!primeiro) primeiro = el;
    });
    if (primeiro) {
      // o erro pode ser de um passo anterior do cadastro: volta para a tela dele
      var tela = primeiro.closest('.screen');
      if (tela && App.telaAtual() !== tela) { App.go(tela.id); App.mostrar(tela.id); }
      var alvo = primeiro._cs ? primeiro._cs.btn : primeiro;
      setTimeout(function () { try { alvo.focus(); } catch (e) {} }, 120);
    }
    if (erro.mensagem) App.toast(erro.mensagem);
  }

  // um campo só com mensagem própria (ex.: "CEP não encontrado.") usa a da API; senão, o texto do campo
  var GENERICA = 'Confira os campos destacados.'; // AuthService.dadosInvalidos
  function mensagemDoCampo(campo, erro) {
    if (erro.campos && erro.campos.length === 1 && erro.mensagem && erro.mensagem !== GENERICA) return erro.mensagem;
    return MENSAGENS[campo] || 'Confira este campo.';
  }

  /* Textos para cada campo quando a API só manda "Confira os campos destacados." */
  var MENSAGENS = {
    nome: 'Informe o nome completo (até 150 letras).',
    cpf: 'CPF inválido.',
    data_nascimento: 'É preciso ter 18 anos ou mais.',
    email: 'Digite um e-mail válido.',
    celular: 'Celular com DDD: 11 números.',
    senha: 'Mínimo de 8 caracteres, com letras e números.',
    confirmar_senha: 'As senhas não são iguais.',
    cep: 'O CEP precisa ser de São Sebastião do Paraíso - MG.',
    mora_desde: 'É preciso morar no município há pelo menos 1 ano. Use mm/aaaa.',
    telefone_fixo: 'Telefone fixo com DDD: 10 números.',
    id_nacionalidade: 'Escolha uma opção.',
    id_escolaridade: 'Escolha uma opção.'
  };

  /* ------------------------------------------------- Turnstile (opcional)
     Liga quando /api/config traz a chave pública (as duas chaves existem na API).
     Cada envio protegido pede um token novo; o desafio só aparece se a
     Cloudflare precisar de uma interação. */
  var turnstile = { chave: null, script: null, widget: null, pendente: null };
  // a chave vem de /api/config na primeira chamada protegida
  var configPronta = null;
  function lerConfig() {
    if (!configPronta) configPronta = pedir('GET', '/api/config').then(function (c) { turnstile.chave = (c && c.turnstile) || null; }, function () {});
    return configPronta;
  }
  var SEM_VERIFICACAO = { status: 0, codigo: 'VERIFICACAO_HUMANA', mensagem: 'Não foi possível confirmar que você não é um robô. Tente de novo.', campos: [] };

  function carregarTurnstile() {
    if (turnstile.script) return turnstile.script;
    turnstile.script = new Promise(function (ok, falhar) {
      var s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = ok;
      s.onerror = function () { turnstile.script = null; falhar(SEM_VERIFICACAO); };
      document.head.appendChild(s);
    });
    return turnstile.script;
  }

  function tokenTurnstile() {
    return carregarTurnstile().then(function () {
      return new Promise(function (ok, falhar) {
        turnstile.pendente = { ok: ok, falhar: falhar };
        if (turnstile.widget === null) {
          var caixa = document.createElement('div');
          caixa.className = 'turnstile-caixa';
          document.body.appendChild(caixa);
          turnstile.widget = window.turnstile.render(caixa, {
            sitekey: turnstile.chave, execution: 'execute', appearance: 'interaction-only', language: 'pt-br',
            callback: function (token) { var p = turnstile.pendente; turnstile.pendente = null; if (p) p.ok(token); },
            'error-callback': function () { var p = turnstile.pendente; turnstile.pendente = null; if (p) p.falhar(SEM_VERIFICACAO); }
          });
        } else {
          window.turnstile.reset(turnstile.widget);
        }
        window.turnstile.execute(turnstile.widget);
      });
    });
  }

  // POST com o token do Turnstile no campo `turnstile`, quando ele está ligado
  function pedirProtegido(caminho, corpo) {
    return lerConfig().then(function () {
      if (!turnstile.chave) return corpo;
      return tokenTurnstile().then(function (token) { corpo.turnstile = token; return corpo; });
    }).then(function (c) { return pedir('POST', caminho, c); });
  }

  /* Baixa um arquivo da API (PDF) com o nome que ela mandar em Content-Disposition */
  function baixar(caminho, nomePadrao) {
    return fetch(caminho, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          var e = (j && j.erro) || {};
          return Promise.reject({ status: r.status, codigo: e.codigo || 'ERRO_INTERNO', mensagem: e.mensagem || 'Não foi possível baixar o arquivo.', campos: [] });
        });
      }
      var m = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get('Content-Disposition') || '');
      var nome = m ? decodeURIComponent(m[1]) : (nomePadrao || 'arquivo.pdf');
      return r.blob().then(function (b) {
        var url = URL.createObjectURL(b), a = document.createElement('a');
        a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      });
    }, function () { return Promise.reject(SEM_CONEXAO); });
  }

  window.Api = { pedir: pedir, pedirProtegido: pedirProtegido, mostrarErros: mostrarErros, baixar: baixar };
})();
