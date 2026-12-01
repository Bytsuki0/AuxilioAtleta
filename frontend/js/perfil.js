/* ==========================================================================
   Auxílio Atleta — "Meu cadastro" (P06), dependentes (D01, D02) e os
   direitos da LGPD (baixar meus dados, excluir a conta).

   Fala com /api/perfil, /api/dependentes e /api/conta. Nada do cadastro vai
   para o localStorage: os campos da P06 não têm data-key.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api, Conta = window.Conta;
  if (!App || !Api || !Conta) return;
  var $ = App.$, $$ = App.$$;

  /* campo da API → id do input na P06 */
  var CAMPOS = {
    nome: 'P06-af1', data_nascimento: 'P06-af3', celular: 'P06-af5',
    rg: 'P06-bf1', orgao_expedidor: 'P06-bf2', rg_uf: 'P06-bf2b', genero: 'P06-bf3', estado_civil: 'P06-bf5',
    id_nacionalidade: 'P06-bf6', id_escolaridade: 'P06-bf7', vinculo_empregaticio: 'P06-bvinculo',
    nome_mae: 'P06-bf8', nome_pai: 'P06-bf9',
    cep: 'P06-cf1', rua: 'P06-cf2', numero: 'P06-cf3', complemento: 'P06-cf4', bairro: 'P06-cf5',
    mora_desde: 'P06-cf7', telefone_fixo: 'P06-cf8'
  };
  var CAMPOS_D02 = { nome: 'D02-f1', data_nascimento: 'D02-f2', cpf: 'D02-f3', rg: 'D02-f4', rg_uf: 'D02-f4b', genero: 'D02-f5', vinculo: 'D02-f6' };

  function campo(id) { return document.getElementById(id); }
  function valor(id) { var el = campo(id); return el ? el.value.trim() : ''; }
  function falhou(erro) { App.toast(erro && erro.mensagem ? erro.mensagem : 'Algo deu errado. Tente de novo.'); }

  // dd/mm/aaaa ↔ aaaa-mm-dd e mm/aaaa ↔ aaaa-mm
  function dataISO(v) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  function mesISO(v) { var m = /^(\d{2})\/(\d{4})$/.exec(v || ''); return m ? m[2] + '-' + m[1] : ''; }
  function dataBR(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function mesBR(v) { var m = /^(\d{4})-(\d{2})/.exec(v || ''); return m ? m[2] + '/' + m[1] : ''; }
  function cpfBR(c) { return c && c.length === 11 ? c.slice(0, 3) + '.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-' + c.slice(9) : (c || ''); }
  function cepBR(c) { return c && c.length === 8 ? c.slice(0, 5) + '-' + c.slice(5) : (c || ''); }
  function telBR(t) {
    if (!t) return '';
    return t.length === 11 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 7) + '-' + t.slice(7)
         : t.length === 10 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 6) + '-' + t.slice(6) : t;
  }

  // escreve no campo e avisa o select personalizado do main.js
  function preencher(id, v) {
    var el = campo(id); if (!el) return;
    if (el.tagName === 'SELECT' && v && !Array.prototype.some.call(el.options, function (o) { return o.value === String(v) || o.textContent === String(v); })) {
      var o = document.createElement('option'); o.textContent = String(v); el.appendChild(o); // ex.: gênero escrito em "Outro"
    }
    el.value = v === null || v === undefined ? '' : String(v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // um pedido por vez por botão
  function enquanto(botao, tarefa) {
    if (botao.getAttribute('aria-busy') === 'true') return;
    botao.classList.add('is-loading'); botao.setAttribute('aria-busy', 'true');
    Promise.resolve().then(tarefa).catch(falhou).then(function () {
      botao.classList.remove('is-loading'); botao.removeAttribute('aria-busy');
    });
  }

  /* ------------------------------------------------------------- P06: cadastro */
  var listasP06 = false;
  function carregarListas() {
    if (listasP06) return Promise.resolve();
    return Promise.all([
      Api.pedir('GET', '/api/escolaridades').then(function (l) {
        App.atualizarOpcoes(campo('P06-bf7'), l.map(function (e) { return { value: e.id_escolaridade, label: e.descricao }; }));
      }),
      Api.pedir('GET', '/api/nacionalidades').then(function (l) {
        App.atualizarOpcoes(campo('P06-bf6'), l.map(function (n) { return { value: n.id_nacionalidade, label: n.nacionalidade }; }));
      })
    ]).then(function () { listasP06 = true; });
  }

  function carregarPerfil() {
    return carregarListas().then(function () { return Api.pedir('GET', '/api/perfil'); }).then(function (p) {
      $('[data-perfil="cpf"]').textContent = cpfBR(p.cpf);
      $('[data-perfil="email"]').textContent = p.email || '-';
      preencher('P06-af1', p.nome); preencher('P06-af3', dataBR(p.data_nascimento)); preencher('P06-af5', telBR(p.celular));
      preencher('P06-bf1', p.rg); preencher('P06-bf2', p.orgao_expedidor); preencher('P06-bf2b', p.rg_uf);
      preencher('P06-bf3', p.genero); preencher('P06-bf5', p.estado_civil);
      preencher('P06-bf6', p.id_nacionalidade); preencher('P06-bf7', p.id_escolaridade);
      preencher('P06-bf8', p.nome_mae); preencher('P06-bf9', p.nome_pai);
      $$('input[name="perfil:vinculo"]').forEach(function (r) {
        r.checked = p.vinculo_empregaticio === null ? false : (r.value === 'Sim') === p.vinculo_empregaticio;
      });
      preencher('P06-cf1', cepBR(p.cep)); preencher('P06-cf2', p.rua); preencher('P06-cf3', p.numero);
      preencher('P06-cf4', p.complemento); preencher('P06-cf5', p.bairro); preencher('P06-cf7', mesBR(p.mora_desde));
      preencher('P06-cf8', telBR(p.telefone_fixo));
    }, falhou);
  }

  function dadosPerfil() {
    var vinc = $('input[name="perfil:vinculo"]:checked');
    return {
      nome: valor('P06-af1'), data_nascimento: dataISO(valor('P06-af3')), celular: valor('P06-af5'),
      rg: valor('P06-bf1'), orgao_expedidor: valor('P06-bf2'), rg_uf: valor('P06-bf2b'),
      genero: valor('P06-bf3'), estado_civil: valor('P06-bf5'),
      id_nacionalidade: Number(valor('P06-bf6')) || null, id_escolaridade: Number(valor('P06-bf7')) || null,
      vinculo_empregaticio: vinc ? vinc.value === 'Sim' : null,
      nome_mae: valor('P06-bf8'), nome_pai: valor('P06-bf9'),
      cep: valor('P06-cf1'), rua: valor('P06-cf2'), numero: valor('P06-cf3'), complemento: valor('P06-cf4'),
      bairro: valor('P06-cf5'), mora_desde: mesISO(valor('P06-cf7')), telefone_fixo: valor('P06-cf8')
    };
  }

  function salvarPerfil(botao) {
    var tela = campo('P06');
    if (!App.validate(tela)) return;
    enquanto(botao, function () {
      return Api.pedir('PUT', '/api/perfil', dadosPerfil()).then(function (p) {
        App.usuario = App.usuario || {};
        App.usuario.nome = p.nome;
        App.atualizarTopo();
        App.toast('Cadastro salvo.');
      }, function (erro) {
        if (erro.campos && erro.campos.length) return Api.mostrarErros(erro, CAMPOS);
        if (erro.codigo === 'CEP_FORA_DO_MUNICIPIO') return Api.mostrarErros({ campos: ['cep'], mensagem: erro.mensagem }, CAMPOS);
        falhou(erro);
      });
    });
  }

  /* ---------------------------------------------------- dependentes (P06, D01) */
  var dependentes = [];

  function carregarDependentes() {
    return Api.pedir('GET', '/api/dependentes').then(function (lista) {
      dependentes = lista;
      App.definirDependentes(lista);
      desenharDependentesP06();
    }, falhou);
  }

  function desenharDependentesP06() {
    var box = $('[data-perfil-dependentes]'); if (!box) return;
    box.innerHTML = '';
    dependentes.forEach(function (d) {
      var item = document.createElement('div');
      item.className = 'h g-12 p-16 ai-c bd-borda r-12';
      var texto = document.createElement('div');
      texto.className = 'v g-2 grow';
      var nome = document.createElement('p'); nome.className = 't-forte'; nome.textContent = d.nome;
      var info = document.createElement('p'); info.className = 't-apoio c-texto-2';
      info.textContent = d.idade + ' anos · ' + d.vinculo + (d.maior_de_idade ? ' · já pode ter a própria conta' : '');
      texto.appendChild(nome); texto.appendChild(info);
      var remover = document.createElement('button');
      remover.type = 'button'; remover.className = 'link n-remover';
      remover.dataset.removerDependente = d.id; remover.textContent = 'Remover';
      item.appendChild(texto); item.appendChild(remover);
      box.appendChild(item);
    });
    var vazio = $('[data-perfil-sem-dependentes]'); if (vazio) vazio.hidden = dependentes.length > 0;
  }

  // dois cliques para remover, como o "Apagar dados" do protótipo
  function removerDependente(botao) {
    if (botao.dataset.armado !== '1') {
      botao.dataset.armado = '1'; botao.textContent = 'Clique de novo para remover';
      setTimeout(function () { botao.dataset.armado = ''; botao.textContent = 'Remover'; }, 4000);
      return;
    }
    enquanto(botao, function () {
      return Api.pedir('DELETE', '/api/dependentes?id=' + encodeURIComponent(botao.dataset.removerDependente)).then(function () {
        App.toast('Dependente removido.');
        return carregarDependentes();
      }, falhou);
    });
  }

  // D02 · "Salvar e continuar": cadastra pela API, já deixa escolhido e segue para o pedido
  Conta.antes.D02 = function (tela, href, botao) {
    var genero = valor('D02-f5');
    if (/^Outr[oa]$/.test(genero) && valor('D02-f5-outra')) genero = valor('D02-f5-outra');
    var dados = {
      nome: valor('D02-f1'), data_nascimento: dataISO(valor('D02-f2')), cpf: valor('D02-f3'),
      rg: valor('D02-f4'), rg_uf: valor('D02-f4b'), genero: genero, vinculo: valor('D02-f6')
    };
    enquanto(botao, function () {
      return Api.pedir('POST', '/api/dependentes', dados).then(function (r) {
        App.toast('Dependente cadastrado.');
        return enviarPendenteD02(r.id, dados.rg).then(carregarDependentes).then(function () {
          App.selecionarDependente(r.id);
          App.avancar('D01', href || 'D03');
        });
      }, function (erro) {
        if (erro.campos && erro.campos.length) return Api.mostrarErros(erro, CAMPOS_D02);
        falhou(erro);
      });
    });
  };

  /* ------------------------------------------------------ documentos (Fase 4) */
  function lerArquivo(file) {
    return new Promise(function (ok, falhar) {
      var leitor = new FileReader();
      leitor.onload = function () { ok(leitor.result); };
      leitor.onerror = function () { falhar({ mensagem: 'Não foi possível ler o arquivo.' }); };
      leitor.readAsDataURL(file);
    });
  }

  function enviarDocumento(corpo, file) {
    return lerArquivo(file).then(function (base64) {
      corpo.arquivo = base64;
      return Api.pedir('POST', '/api/documentos', corpo);
    });
  }

  // D02 ainda não tem o id do dependente: o arquivo espera o cadastro (Conta.antes.D02)
  var pendenteD02 = null;
  function enviarPendenteD02(idDependente, rg) {
    if (!pendenteD02) return Promise.resolve();
    var file = pendenteD02; pendenteD02 = null;
    // com RG digitado, o arquivo é o RG; sem RG, é a certidão de nascimento (Q32)
    return enviarDocumento({ categoria: rg ? 'rg' : 'certidao-nascimento', pessoa: idDependente }, file).then(null, function (erro) {
      App.toast('Dependente cadastrado, mas o documento não subiu: ' + (erro.mensagem || 'tente de novo no "Meu cadastro".'));
    });
  }

  Conta.enviarArquivo = function (caixa, file) {
    if (caixa.dataset.documento === 'identidade-dependente') {
      pendenteD02 = file;
      App.setUpload(caixa, file.name);
      return;
    }
    if (caixa.dataset.documento !== 'identidade') return;
    var categoria = valor('P06-doc-tipo') === 'CNH' ? 'cnh' : 'rg';
    caixa.classList.add('is-loading');
    enviarDocumento({ categoria: categoria }, file).then(function () {
      App.setUpload(caixa, file.name);
      App.toast('Documento enviado.');
      return carregarIdentidade();
    }, function (erro) {
      App.setUpload(caixa, '');
      falhou(erro);
    }).then(function () { caixa.classList.remove('is-loading'); });
  };

  var NOME_DOC = { rg: 'RG', cnh: 'CNH', 'certidao-nascimento': 'Certidão de nascimento' };
  function carregarIdentidade() {
    return Api.pedir('GET', '/api/documentos').then(function (docs) {
      var id = docs.filter(function (d) { return !d.auxilio; }).pop();
      var linha = $('[data-identidade-atual]'); if (!linha) return;
      linha.textContent = '';
      if (!id) { linha.textContent = 'Nenhum documento enviado.'; return; }
      linha.appendChild(document.createTextNode(NOME_DOC[id.categoria] + ' enviado em ' + dataBR(id.enviado_em) + ' · '));
      var ver = document.createElement('button');
      ver.type = 'button'; ver.className = 'link'; ver.dataset.verDocumento = id.id; ver.textContent = 'Ver';
      linha.appendChild(ver);
    }, function () {});
  }

  // abre o arquivo numa aba nova (o conteúdo vem da API em base64)
  function verDocumento(botao) {
    var aba = window.open('', '_blank');
    enquanto(botao, function () {
      return Api.pedir('GET', '/api/documentos/arquivo?id=' + encodeURIComponent(botao.dataset.verDocumento)).then(function (d) {
        var partes = d.arquivo.split(','), bin = atob(partes[1]), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var url = URL.createObjectURL(new Blob([bytes], { type: d.tipo || 'application/octet-stream' }));
        if (aba) aba.location = url; else window.open(url, '_blank');
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      }, function (erro) { if (aba) aba.close(); falhou(erro); });
    });
  }

  /* ------------------------------------------------------------------ LGPD */
  function baixarMeusDados(botao) {
    enquanto(botao, function () {
      return Api.pedir('GET', '/api/perfil/exportar').then(function (dados) {
        var arquivo = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(arquivo);
        a.download = 'meus-dados-auxilio-atleta.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      }, falhou);
    });
  }

  function excluirConta(botao) {
    var senha = campo('excluir-senha');
    enquanto(botao, function () {
      return Api.pedir('DELETE', '/api/conta', { senha: senha.value }).then(function () {
        senha.value = '';
        campo('excluir-conta').close();
        App.usuario = null;
        App.limparDados();
        App.go('P00');
        App.toast('Sua conta foi excluída.');
      }, function (erro) {
        if (erro.campos && erro.campos.indexOf('senha') > -1) {
          var box = senha.closest('.field'); box.classList.add('is-error'); App.errMsg(box, erro.mensagem); senha.focus();
          return;
        }
        falhou(erro);
      });
    });
  }

  /* ---------------------------------------------------------------- eventos */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-salvar-perfil], [data-remover-dependente], [data-exportar], [data-confirmar-exclusao], [data-ver-documento]');
    if (!b) return;
    if (b.hasAttribute('data-salvar-perfil')) salvarPerfil(b);
    else if (b.hasAttribute('data-remover-dependente')) removerDependente(b);
    else if (b.hasAttribute('data-exportar')) baixarMeusDados(b);
    else if (b.hasAttribute('data-confirmar-exclusao')) excluirConta(b);
    else if (b.hasAttribute('data-ver-documento')) verDocumento(b);
  });

  // ao abrir a P06 ou a D01, os dados vêm da API (só com sessão: a guarda de tela já conferiu)
  function aoAbrir() {
    var tela = App.telaAtual();
    if (!tela || !App.usuario) return;
    if (tela.id === 'P06') { carregarPerfil(); carregarDependentes(); carregarIdentidade(); }
    if (tela.id === 'D01') carregarDependentes();
  }
  window.addEventListener('hashchange', function () { setTimeout(aoAbrir, 0); });
  document.addEventListener('DOMContentLoaded', function () { setTimeout(aoAbrir, 0); });
  window.addEventListener('auxilio:sessao', aoAbrir);
})();
