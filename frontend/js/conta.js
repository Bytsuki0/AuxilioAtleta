/* ==========================================================================
   Auxílio Atleta — telas ligadas à API: login, cadastro (P01–P04c),
   recuperar senha (R01–R03), sessão, "Sair", CEP e pop-up dos termos.

   O main.js chama Conta.antes[idDaTela] quando o botão principal passa no
   validate(). Cada handler chama a API e só navega quando ela responde.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api;
  if (!App || !Api) return;
  var $ = App.$, $$ = App.$$;

  // 'conferindo' até /api/auth/sessao responder; depois 'logado', 'deslogado' ou 'sem-conexao'
  var estadoSessao = 'conferindo';
  var emailCodigo = '';        // e-mail que recebeu o código de confirmação (P04c)
  var emailRecuperacao = '';   // e-mail que recebeu o código de recuperação (R02)
  var codigoRecuperacao = '';  // código digitado na R02, enviado junto com a nova senha na R03

  /* campo da API → id do input na tela */
  var CAMPOS = {
    nome: 'P02-f1', cpf: 'P02-f2', data_nascimento: 'P02-f3', email: 'P02-f4', celular: 'P02-f5',
    senha: 'P02-f6', confirmar_senha: 'P02-f6b', aceite_termos: 'P02-f7',
    rg: 'P03-f1', orgao_expedidor: 'P03-f2', rg_uf: 'P03-f2b', genero: 'P03-f3', estado_civil: 'P03-f5',
    id_nacionalidade: 'P03-f6', id_escolaridade: 'P03-f7', vinculo_empregaticio: 'P03-vinculo',
    nome_mae: 'P03-f8', nome_pai: 'P03-f9',
    cep: 'P04-f1', rua: 'P04-f2', numero: 'P04-f3', complemento: 'P04-f4', bairro: 'P04-f5',
    mora_desde: 'P04-f7', telefone_fixo: 'P04-f8'
  };

  /* ------------------------------------------------------------ auxiliares */
  function campo(id) { return document.getElementById(id); }
  function valor(id) { var el = campo(id); return el ? el.value.trim() : ''; }

  // dd/mm/aaaa → aaaa-mm-dd
  function dataISO(v) {
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || '');
    return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
  }
  // mm/aaaa → aaaa-mm
  function mesISO(v) {
    var m = /^(\d{2})\/(\d{4})$/.exec(v || '');
    return m ? m[2] + '-' + m[1] : '';
  }
  function genero() {
    var v = valor('P03-f3');
    return /^Outr[oa]$/.test(v) && valor('P03-f3-outra') ? valor('P03-f3-outra') : v;
  }
  function vinculo() {
    var r = $('input[name="conta:tem-vinculo-empregaticio"]:checked');
    return r ? r.value === 'Sim' : null;
  }
  function codigoDe(tela) {
    return $$('.codigo-dig', tela).map(function (d) { return d.value; }).join('');
  }

  // marca um campo com erro (a mensagem vai embaixo dele)
  function marcar(id, mensagem) {
    var el = campo(id);
    var box = el && el.closest('.field, .choice, .check');
    if (!box) return;
    box.classList.add('is-error');
    el.setAttribute('aria-invalid', 'true');
    if (mensagem && !box.classList.contains('check')) App.errMsg(box, mensagem);
    var tela = el.closest('.screen');
    if (tela && App.telaAtual() !== tela) { App.go(tela.id); App.mostrar(tela.id); }
    setTimeout(function () { try { el.focus(); } catch (e) {} }, 120);
  }

  // erro sem campo: mostra a mensagem da API
  function falhou(erro) { App.toast(erro && erro.mensagem ? erro.mensagem : 'Algo deu errado. Tente de novo.'); }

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

  /* --------------------------------------------------------------- sessão */
  function definirUsuario(u) {
    App.usuario = u || null;
    App.atualizarTopo();
  }

  // depois de login, confirmação ou nova senha: busca o nome e vai para o início
  function entrou(resposta) {
    return Api.pedir('GET', '/api/auth/sessao').then(function (u) {
      if (u && u.papel === 'secretaria') { App.toast('Esta conta é da Secretaria. Use a área da Secretaria.'); u = null; }
      definirUsuario(u);
    }, function () {
      definirUsuario(resposta ? { id: resposta.id, email: resposta.email, nome: null } : null);
    }).then(function () {
      estadoSessao = App.usuario ? 'logado' : 'deslogado';
      App.go(App.usuario ? 'P05' : 'P01');
    });
  }

  // Sem resposta em 10 s, trata como sem conexão (nenhuma tela de quem está logado abre)
  var limite = typeof AbortController === 'function' ? new AbortController() : null;
  var relogio = limite && setTimeout(function () { limite.abort(); }, 10000);
  Api.pedir('GET', '/api/auth/sessao', undefined, limite ? { signal: limite.signal } : undefined).then(function (u) {
    // conta da Secretaria não é usada como atleta (decisão Q5): no portal, conta como deslogado
    if (u && u.papel === 'secretaria') {
      App.toast('Esta conta é da Secretaria. Use a área da Secretaria.');
      u = null;
    }
    definirUsuario(u);
    estadoSessao = u ? 'logado' : 'deslogado';
  }, function (erro) {
    definirUsuario(null);
    estadoSessao = erro.status === 401 ? 'deslogado' : 'sem-conexao';
  }).then(function () {
    clearTimeout(relogio);
    var alvo = decodeURIComponent(location.hash.replace(/^#/, ''));
    var tela = alvo && document.getElementById(alvo);
    if (estadoSessao === 'sem-conexao' && tela && tela.dataset.auth === 'in') {
      App.toast('Sem conexão com o servidor. Entre de novo quando a conexão voltar.');
    }
    if (App.usuario && (alvo === 'P00' || alvo === 'P01' || !alvo)) App.go('P05');
    else App.mostrar(alvo || 'P00'); // a tela que esperava a sessão abre agora (ou vai para o login)
    // avisa os outros scripts (ex.: perfil.js carrega a P06 depois de um recarregar)
    window.dispatchEvent(new Event('auxilio:sessao'));
  });

  /* "Sair": encerra a sessão na API e apaga os dados guardados no navegador */
  document.addEventListener('click', function (e) {
    var sair = e.target.closest('[data-sair]');
    if (!sair) return;
    e.preventDefault();
    Api.pedir('POST', '/api/auth/logout').catch(function () {}).then(function () {
      definirUsuario(null);
      estadoSessao = 'deslogado';
      App.limparDados();
      App.go('P00');
      App.toast('Você saiu da sua conta.');
    });
  });

  /* ------------------------------------------------- listas da API (P03) */
  var listasCarregadas = false;
  function carregarListas() {
    var esc = Api.pedir('GET', '/api/escolaridades').then(function (lista) {
      App.atualizarOpcoes(campo('P03-f7'), lista.map(function (e) { return { value: e.id_escolaridade, label: e.descricao }; }));
    });
    var nac = Api.pedir('GET', '/api/nacionalidades').then(function (lista) {
      App.atualizarOpcoes(campo('P03-f6'), lista.map(function (n) { return { value: n.id_nacionalidade, label: n.nacionalidade }; }));
    });
    Promise.all([esc, nac]).then(function () { listasCarregadas = true; }, function () { /* tenta de novo ao abrir a P03 */ });
  }
  carregarListas();
  window.addEventListener('hashchange', function () {
    if (!listasCarregadas && location.hash === '#P03') carregarListas();
  });

  /* ------------------------------------------------------------- cadastro */
  function dadosAcesso() {
    return {
      nome: valor('P02-f1'),
      cpf: valor('P02-f2'),
      data_nascimento: dataISO(valor('P02-f3')),
      email: valor('P02-f4').toLowerCase(),
      celular: valor('P02-f5'),
      senha: campo('P02-f6').value,
      confirmar_senha: campo('P02-f6b').value,
      aceite_termos: campo('P02-f7').checked
    };
  }
  function dadosCadastro() {
    var d = dadosAcesso();
    d.rg = valor('P03-f1');
    d.orgao_expedidor = valor('P03-f2');
    d.rg_uf = valor('P03-f2b');
    d.genero = genero();
    d.estado_civil = valor('P03-f5');
    d.id_nacionalidade = Number(valor('P03-f6')) || null;
    d.id_escolaridade = Number(valor('P03-f7')) || null;
    d.vinculo_empregaticio = vinculo();
    d.nome_mae = valor('P03-f8');
    d.nome_pai = valor('P03-f9');
    d.cep = valor('P04-f1');
    d.rua = valor('P04-f2');
    d.numero = valor('P04-f3');
    d.complemento = valor('P04-f4');
    d.bairro = valor('P04-f5');
    d.mora_desde = mesISO(valor('P04-f7'));
    d.telefone_fixo = valor('P04-f8');
    return d;
  }

  // 409 (CPF/e-mail em uso) e 422 (campos) do verificar e do cadastro
  function errosDoCadastro(erro) {
    if (erro.codigo === 'CPF_EM_USO') return Api.mostrarErros({ campos: ['cpf'], mensagem: erro.mensagem }, CAMPOS);
    if (erro.codigo === 'EMAIL_EM_USO') return Api.mostrarErros({ campos: ['email'], mensagem: erro.mensagem }, CAMPOS);
    if (erro.codigo === 'SENHA_FRACA') return Api.mostrarErros({ campos: ['senha'], mensagem: erro.mensagem }, CAMPOS);
    if (erro.campos && erro.campos.length) return Api.mostrarErros(erro, CAMPOS);
    falhou(erro);
  }

  function senhasIguais() {
    if (campo('P02-f6').value === campo('P02-f6b').value) return true;
    marcar('P02-f6b', 'As senhas não são iguais.');
    return false;
  }

  // POST com o token do Turnstile, quando ele está ligado (js/api.js)
  var pedirProtegido = Api.pedirProtegido;

  var antes = {};

  // P02 · Passo 1: confere os dados e se CPF e e-mail estão livres
  antes.P02 = function (tela, href, botao) {
    if (!senhasIguais()) return;
    enquanto(botao, function () {
      return pedirProtegido('/api/auth/verificar', dadosAcesso()).then(function () { App.avancar('P02', href || 'P03'); }, errosDoCadastro);
    });
  };

  // P04 · Passo 3: confere o CEP, envia tudo e o código vai para o e-mail
  antes.P04 = function (tela, href, botao) {
    // a senha não fica guardada no navegador: se a página recarregou, ela some
    if (!campo('P02-f6').value) { marcar('P02-f6', 'Digite a senha de novo.'); return; }
    if (!senhasIguais()) return;
    enquanto(botao, function () {
      return conferirCep().then(function (ok) {
        if (!ok) return;
        var dados = dadosCadastro();
        return pedirProtegido('/api/auth/cadastro', dados).then(function () {
          emailCodigo = dados.email;
          App.definirDestino('P04c', dados.email);
          App.go(href || 'P04c');
        }, function (erro) {
          if (erro.codigo === 'MUITAS_TENTATIVAS') return falhou(erro);
          errosDoCadastro(erro);
        });
      });
    });
  };

  // P04c · confirma o e-mail com o código: grava o cadastro e já entra
  antes.P04c = function (tela, href, botao) {
    var email = emailCodigo || valor('P02-f4').toLowerCase();
    if (!email) { App.toast('Informe seu e-mail de novo.'); App.go('P01'); return; }
    enquanto(botao, function () {
      return Api.pedir('POST', '/api/auth/confirmar', { email: email, codigo: codigoDe(tela) }).then(function (r) {
        App.toast('E-mail confirmado. Bem-vindo(a) ao Auxílio Atleta!');
        return entrou(r);
      }, function (erro) {
        if (erro.codigo === 'CODIGO_INVALIDO') return App.erroCodigo($('[data-codigo]', tela), erro.mensagem);
        falhou(erro);
      });
    });
  };

  /* ---------------------------------------------------------------- login */
  antes.P01 = function (tela, href, botao) {
    var email = valor('P01-f1').toLowerCase();
    enquanto(botao, function () {
      return pedirProtegido('/api/auth/login', { email: email, senha: campo('P01-f2').value }).then(function (r) {
        campo('P01-f2').value = '';
        return entrou(r);
      }, function (erro) {
        if (erro.codigo === 'CREDENCIAIS_INVALIDAS') { marcar('P01-f2', erro.mensagem); return; }
        if (erro.codigo === 'EMAIL_NAO_CONFIRMADO') {
          // manda um código novo e leva para a tela de confirmação
          return Api.pedir('POST', '/api/auth/reenviar', { email: email }).catch(function () {}).then(function () {
            emailCodigo = email;
            App.definirDestino('P04c', email);
            App.toast('Confirme seu e-mail: enviamos um novo código.');
            App.go('P04c');
          });
        }
        falhou(erro);
      });
    });
  };

  /* -------------------------------------------------------- recuperar senha */
  antes.R01 = function (tela, href, botao) {
    var email = valor('R01-f1').toLowerCase();
    enquanto(botao, function () {
      return pedirProtegido('/api/auth/recuperar', { email: email }).then(function () {
        emailRecuperacao = email;
        App.definirDestino('R02', email);
        App.toast('Se o e-mail estiver cadastrado, o código chega em instantes.');
        App.go(href || 'R02');
      }, falhou);
    });
  };

  // R02 · só guarda o código: a API confere junto com a nova senha (R03)
  antes.R02 = function (tela, href) {
    if (!emailRecuperacao) { App.toast('Informe seu e-mail de novo.'); App.go('R01'); return; }
    codigoRecuperacao = codigoDe(tela);
    App.go(href || 'R03');
  };

  antes.R03 = function (tela, href, botao) {
    var s1 = $('[data-nova-senha]', tela), s2 = $('[data-confirma-senha]', tela);
    if (s1.value !== s2.value) { marcar(s2.id, 'As senhas não são iguais.'); return; }
    if (!emailRecuperacao || !codigoRecuperacao) { App.toast('Peça um código novo.'); App.go('R01'); return; }
    enquanto(botao, function () {
      return Api.pedir('POST', '/api/auth/novaSenha', { email: emailRecuperacao, codigo: codigoRecuperacao, senha: s1.value }).then(function (r) {
        s1.value = ''; s2.value = '';
        codigoRecuperacao = '';
        App.toast('Senha alterada.');
        return entrou(r);
      }, function (erro) {
        if (erro.codigo === 'CODIGO_INVALIDO') {
          App.go('R02'); App.mostrar('R02');
          App.erroCodigo($('#R02 [data-codigo]'), erro.mensagem);
          return;
        }
        if (erro.status === 422) { marcar(s1.id, erro.codigo === 'DADOS_INVALIDOS' ? 'Mínimo de 8 caracteres, com letras e números.' : erro.mensagem); return; }
        falhou(erro);
      });
    });
  };

  /* "Reenviar código" (o main.js chama e espera a promessa) */
  function reenviar(idTela) {
    var pedido = idTela === 'R02'
      ? (emailRecuperacao && Api.pedir('POST', '/api/auth/recuperar', { email: emailRecuperacao }))
      : ((emailCodigo || valor('P02-f4')) && Api.pedir('POST', '/api/auth/reenviar', { email: emailCodigo || valor('P02-f4').toLowerCase() }));
    if (!pedido) { App.toast('Informe seu e-mail de novo.'); return Promise.reject(); }
    return pedido.catch(function (erro) { falhou(erro); return Promise.reject(erro); });
  }

  /* ------------------------------------------------------------------ CEP */
  var cepInput = campo('P04-f1');
  var cep = { digitos: '', situacao: '', mensagem: '' }; // situacao: '' | 'ok' | 'erro' | 'indisponivel'
  var cepTimer = null, cepControle = null, cepPedido = null;

  function ajudaCep(texto, tipo) {
    var box = cepInput.closest('.field');
    var p = $('[data-cep-ajuda]', box);
    if (!p) {
      p = document.createElement('p');
      p.className = 'help';
      p.id = 'P04-f1-h';
      p.setAttribute('data-cep-ajuda', '');
      p.setAttribute('aria-live', 'polite');
      cepInput.insertAdjacentElement('afterend', p);
      cepInput.setAttribute('aria-describedby', p.id);
    }
    p.textContent = texto || '';
    p.hidden = !texto;
    p.classList.toggle('c-sucesso', tipo === 'ok');
    p.classList.toggle('cep-alerta', tipo === 'alerta');
  }

  // preenche rua e bairro só se estiverem vazios ou se vieram de outro CEP
  function preencher(id, texto) {
    var el = campo(id);
    if (!el || !texto || (el.value.trim() && el.dataset.autoCep !== '1')) return;
    el.value = texto;
    el.dataset.autoCep = '1';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  ['P04-f2', 'P04-f5'].forEach(function (id) {
    var el = campo(id);
    if (el) el.addEventListener('input', function (e) { if (e.isTrusted) delete el.dataset.autoCep; });
  });

  // devolve uma promessa com true quando dá para seguir com esse CEP
  function conferirCep() {
    var d = cepInput.value.replace(/\D/g, '');
    if (d.length !== 8) { marcar('P04-f1', 'Digite os 8 números do CEP.'); return Promise.resolve(false); }
    if (cep.digitos === d && (cep.situacao === 'ok' || cep.situacao === 'indisponivel')) return Promise.resolve(true);
    if (cep.digitos === d && cep.situacao === 'erro') { marcar('P04-f1', cep.mensagem); return Promise.resolve(false); }
    if (cepPedido && cep.digitos === d) return cepPedido;

    if (cepControle) cepControle.abort();
    cepControle = new AbortController();
    cep = { digitos: d, situacao: '' };
    ajudaCep('Buscando o endereço…');

    var pedido = Api.pedir('GET', '/api/cep?cep=' + d, undefined, { signal: cepControle.signal }).then(function (end) {
      cep.situacao = 'ok';
      ajudaCep('CEP de São Sebastião do Paraíso ✓', 'ok');
      preencher('P04-f2', end.rua);
      preencher('P04-f5', end.bairro);
      return true;
    }, function (erro) {
      if (erro.codigo === 'CANCELADO') return false;
      // serviço de CEP fora do ar: deixa seguir (o backend aceita também)
      if (erro.status === 503 || erro.codigo === 'SEM_CONEXAO') {
        cep.situacao = 'indisponivel';
        ajudaCep('Não foi possível conferir o CEP agora. Confira o endereço com atenção.', 'alerta');
        return true;
      }
      cep.situacao = 'erro';
      cep.mensagem = erro.mensagem;
      ajudaCep('');
      var box = cepInput.closest('.field');
      var antiga = $('.err-msg', box); if (antiga) antiga.remove();
      marcar('P04-f1', erro.mensagem);
      return false;
    });
    cepPedido = pedido;
    pedido.then(function () { if (cepPedido === pedido) cepPedido = null; });
    return pedido;
  }

  if (cepInput) {
    cepInput.addEventListener('input', function () {
      var d = cepInput.value.replace(/\D/g, '');
      if (d !== cep.digitos) { cep = { digitos: '', situacao: '' }; ajudaCep(''); }
      clearTimeout(cepTimer);
      if (d.length === 8) cepTimer = setTimeout(conferirCep, 300);
    });
    // CEP que já veio preenchido do navegador
    if (cepInput.value.replace(/\D/g, '').length === 8) {
      window.addEventListener('hashchange', function primeiraVez() {
        if (location.hash !== '#P04') return;
        window.removeEventListener('hashchange', primeiraVez);
        conferirCep();
      });
      if (location.hash === '#P04') conferirCep();
    }
  }

  /* ------------------------------------------------------ pop-up dos termos */
  var dialogo = campo('termos');
  var abas = dialogo && $('[data-termos-abas]', dialogo);
  var painel = dialogo && $('[data-termos-painel]', dialogo);
  var leis = null;          // lista vinda de /api/leis
  var disponivel = {};      // id_lei → promessa (o PDF existe?)
  var telaGrande = window.matchMedia('(min-width: 900px)');

  function el(tag, classe, texto) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto) n.textContent = texto;
    return n;
  }

  function carregarLeis() {
    if (leis) return Promise.resolve(leis);
    return Api.pedir('GET', '/api/leis').then(function (lista) {
      leis = lista;
      abas.innerHTML = '';
      lista.forEach(function (lei, i) {
        var b = el('button', 'termos-aba', lei.numero || lei.titulo);
        b.type = 'button';
        b.id = 'termos-aba-' + lei.id_lei;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', 'termos-painel');
        b.dataset.lei = String(i);
        abas.appendChild(b);
      });
      return lista;
    });
  }

  function mostrarLei(i) {
    var lei = leis[i];
    if (!lei) return;
    $$('.termos-aba', abas).forEach(function (b, k) {
      b.setAttribute('aria-selected', k === i ? 'true' : 'false');
      b.tabIndex = k === i ? 0 : -1;
    });
    painel.setAttribute('aria-labelledby', 'termos-aba-' + lei.id_lei);
    painel.innerHTML = '';
    painel.appendChild(el('h3', 't-p', lei.titulo));
    if (lei.numero) painel.appendChild(el('p', 't-apoio c-texto-2', lei.numero));
    if (lei.descricao) painel.appendChild(el('p', 't-corpo c-texto-2', lei.descricao));
    var doc = el('div', 'termos-doc');
    doc.appendChild(el('p', 't-apoio', 'Abrindo o documento…'));
    painel.appendChild(doc);

    // confere se o PDF já está no ar antes de mostrar
    if (!disponivel[lei.id_lei]) {
      disponivel[lei.id_lei] = Api.pedir('HEAD', lei.url).then(function () { return true; }, function () { return false; });
    }
    disponivel[lei.id_lei].then(function (ok) {
      if (leis[i] !== lei || !painel.contains(doc)) return;
      doc.innerHTML = '';
      if (!ok) {
        var aviso = el('div', 'alert alert-alerta');
        aviso.setAttribute('role', 'note');
        aviso.appendChild(el('p', '', 'Documento indisponível no momento. Tente de novo mais tarde ou procure a Secretaria de Esportes.'));
        doc.appendChild(aviso);
        return;
      }
      if (telaGrande.matches) {
        var quadro = el('iframe', 'termos-pdf');
        quadro.title = lei.titulo;
        quadro.src = lei.url;
        quadro.loading = 'lazy';
        doc.appendChild(quadro);
      }
      var abrir = el('a', 'btn btn-secundario termos-abrir', telaGrande.matches ? 'Abrir em outra aba' : 'Abrir documento');
      abrir.href = lei.url;
      abrir.target = '_blank';
      abrir.rel = 'noopener';
      doc.appendChild(abrir);
    });
  }

  if (dialogo) {
    // abre pelo link do passo 1 (o main.js abre o <dialog> pelo data-dialog)
    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-dialog="termos"]')) return;
      carregarLeis().then(function () {
        var atual = $('.termos-aba[aria-selected="true"]', abas);
        mostrarLei(atual ? Number(atual.dataset.lei) : 0);
      }, function (erro) {
        painel.innerHTML = '';
        var aviso = el('div', 'alert alert-alerta');
        aviso.appendChild(el('p', '', erro.mensagem || 'Não foi possível carregar os documentos.'));
        painel.appendChild(aviso);
      });
    });
    abas.addEventListener('click', function (e) {
      var b = e.target.closest('.termos-aba');
      if (b) mostrarLei(Number(b.dataset.lei));
    });
    abas.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var todas = $$('.termos-aba', abas);
      var i = todas.indexOf(document.activeElement);
      if (i < 0) return;
      var prox = (i + (e.key === 'ArrowRight' ? 1 : todas.length - 1)) % todas.length;
      mostrarLei(prox);
      todas[prox].focus();
    });
    // "Li e aceito": marca a caixa do passo 1 e fecha
    dialogo.addEventListener('click', function (e) {
      if (!e.target.closest('[data-aceitar-termos]')) return;
      var caixa = campo('P02-f7');
      if (caixa && !caixa.checked) {
        caixa.checked = true;
        caixa.dispatchEvent(new Event('change', { bubbles: true }));
      }
      dialogo.close();
      App.toast('Termos aceitos.');
    });
  }

  /* --------------------------------------------------------- para o main.js */
  window.Conta = {
    antes: antes,
    reenviar: reenviar,
    // telas de quem está logado só abrem depois que a API confirmou a sessão
    podeVer: function (tela) { return tela.dataset.auth !== 'in' || (estadoSessao === 'logado' && !!App.usuario); },
    conferindo: function () { return estadoSessao === 'conferindo'; }
  };
})();
