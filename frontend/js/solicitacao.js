/* ==========================================================================
   Auxílio Atleta — pedido de auxílio (A01-A09 para si, D03-D10 para um
   dependente) ligado a /api/solicitacoes e /api/documentos.

   O rascunho fica no servidor: cada tela salva a sua seção no botão
   principal e os documentos sobem na hora. Dá para parar e continuar depois.
   Só o id do pedido fica na aba (sessionStorage); nada pessoal no aparelho.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App, Api = window.Api, Conta = window.Conta;
  if (!App || !Api || !Conta) return;
  var $ = App.$, $$ = App.$$;

  function campo(id) { return document.getElementById(id); }
  function valor(id) { var el = campo(id); return el ? el.value.trim() : ''; }
  function comOutra(id) { var v = valor(id); return /^Outr[oa]$/.test(v) && valor(id + '-outra') ? valor(id + '-outra') : v; }
  function simNao(nome) { var r = $('input[name="' + nome + '"]:checked'); return r ? r.value === 'Sim' : null; }
  function marcado(id) { var el = campo(id); return !!(el && el.checked); }
  function dataISO(v) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  function dataBR(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function falhou(erro) { App.toast(erro && erro.mensagem ? erro.mensagem : 'Algo deu errado. Tente de novo.'); }

  // um pedido por vez por botão
  function enquanto(botao, tarefa) {
    if (botao && botao.getAttribute('aria-busy') === 'true') return;
    if (botao) { botao.classList.add('is-loading'); botao.setAttribute('aria-busy', 'true'); }
    Promise.resolve().then(tarefa).catch(falhou).then(function () {
      if (botao) { botao.classList.remove('is-loading'); botao.removeAttribute('aria-busy'); }
    });
  }

  /* ----------------------------------------------------------- pedido atual */
  // fluxo 'a' (o próprio atleta) ou 'd' (dependente escolhido na D01)
  function fluxoDe(id) { return id.charAt(0) === 'D' ? 'd' : 'a'; }
  function pessoaDo(fluxo) {
    if (fluxo === 'a') return App.usuario && App.usuario.id;
    var dep = App.dependenteEscolhido();
    return dep && dep.id;
  }
  function chave(fluxo) { return 'auxilio:pedido:' + fluxo + ':' + pessoaDo(fluxo); }
  function pedidoAtual(fluxo) { try { return Number(sessionStorage.getItem(chave(fluxo))) || null; } catch (e) { return null; } }
  function guardarPedido(fluxo, id) { try { sessionStorage.setItem(chave(fluxo), String(id)); } catch (e) { /* ignora */ } }

  // reaproveita o rascunho aberto da pessoa ou abre um novo
  var abrindo = {};
  function garantirPedido(fluxo) {
    var pessoa = pessoaDo(fluxo);
    if (!pessoa) return Promise.reject({ mensagem: fluxo === 'd' ? 'Escolha o dependente primeiro.' : 'Entre na sua conta.' });
    var id = pedidoAtual(fluxo);
    if (id) return Promise.resolve(id);
    if (abrindo[pessoa]) return abrindo[pessoa];
    abrindo[pessoa] = Api.pedir('GET', '/api/solicitacoes').then(function (lista) {
      var aberto = lista.filter(function (p) { return p.pessoa === pessoa && (p.situacao === 'Rascunho' || p.situacao === 'Pendências'); })[0];
      if (aberto) return aberto.id;
      return Api.pedir('POST', '/api/solicitacoes', { pessoa: pessoa }).then(function (r) { return r.id; });
    }).then(function (novo) { guardarPedido(fluxo, novo); delete abrindo[pessoa]; return novo; },
      function (erro) { delete abrindo[pessoa]; throw erro; });
    return abrindo[pessoa];
  }

  function salvar(fluxo, secao, dados) {
    return garantirPedido(fluxo).then(function (id) {
      return Api.pedir('PUT', '/api/solicitacoes?id=' + id + '&secao=' + secao, dados);
    });
  }

  // salva e avança; erro de campo vai para o campo da tela
  function passo(tela, href, botao, tarefa, mapa) {
    enquanto(botao, function () {
      return tarefa().then(function () { App.avancar(tela.id, href); }, function (erro) {
        if (erro.campos && erro.campos.length && mapa) return Api.mostrarErros(erro, mapa);
        falhou(erro);
      });
    });
  }

  /* ------------------------------------------------------------------ telas */
  Conta.antes.A01 = function (tela, href, botao) {
    passo(tela, href, botao, function () {
      return salvar('a', 'atleta', {
        modalidade_principal: comOutra('A01-f1'), paratleta: simNao('a:voce-e-paratleta'),
        recebe_bolsa_atleta: simNao('a:recebe-bolsa-atleta'), contrato_formal_entidade: simNao('a:contrato-formal')
      });
    }, { modalidade_principal: 'A01-f1' });
  };

  function competicao(sid) {
    return {
      nome_evento: valor(sid + '-f1'), realizacao: valor(sid + '-f2'), modalidade: comOutra(sid + '-f3'),
      categoria: valor(sid + '-f4'), nivel: valor(sid + '-f5'), cidade_uf: valor(sid + '-f6'), local: valor(sid + '-f7'),
      data_inicio: dataISO(valor(sid + '-f8')), data_termino: dataISO(valor(sid + '-f9'))
    };
  }
  function despesas(sid) {
    var diarias = parseInt(valor(sid + '-diarias'), 10);
    return {
      transporte: marcado(sid + '-transporte'), hospedagem: marcado(sid + '-hospedagem'),
      quant_diaria: isNaN(diarias) ? null : diarias, alimentacao: marcado(sid + '-alimentacao'),
      taxa_inscricao: marcado(sid + '-taxa_inscricao'), relevancia: valor(sid + '-relevancia')
    };
  }
  function mapaCompeticao(sid) {
    return {
      nome_evento: sid + '-f1', realizacao: sid + '-f2', modalidade: sid + '-f3', categoria: sid + '-f4', nivel: sid + '-f5',
      cidade_uf: sid + '-f6', local: sid + '-f7', data_inicio: sid + '-f8', data_termino: sid + '-f9',
      quant_diaria: sid + '-diarias', relevancia: sid + '-relevancia', modalidade_principal: 'D03-modalidade-principal'
    };
  }
  function antesCompeticao(sid) {
    return function (tela, href, botao) {
      var fluxo = fluxoDe(sid);
      var d = despesas(sid);
      if (!(d.transporte || d.hospedagem || d.alimentacao || d.taxa_inscricao)) { App.toast('Marque ao menos uma despesa.'); return; }
      passo(tela, href, botao, function () {
        var antes = Promise.resolve();
        if (sid === 'D03') {
          antes = salvar('d', 'atleta', {
            modalidade_principal: valor('D03-modalidade-principal'), paratleta: simNao('d:paratleta'),
            recebe_bolsa_atleta: simNao('d:bolsa-atleta'), contrato_formal_entidade: simNao('d:contrato-formal')
          });
        }
        return antes.then(function () { return salvar(fluxo, 'competicao', competicao(sid)); })
          .then(function () { return salvar(fluxo, 'despesas', d); });
      }, mapaCompeticao(sid));
    };
  }
  Conta.antes.A02 = antesCompeticao('A02');
  Conta.antes.D03 = antesCompeticao('D03');

  function antesEntidade(sid) {
    return function (tela, href, botao) {
      passo(tela, href, botao, function () {
        return salvar(fluxoDe(sid), 'entidade', {
          nome: valor(sid + '-f1'), email: valor(sid + '-f2'), numero_atleta: valor(sid + '-f3'), cnpj: valor(sid + '-f4')
        });
      }, { nome: sid + '-f1', email: sid + '-f2', numero_atleta: sid + '-f3', cnpj: sid + '-f4' });
    };
  }
  Conta.antes.A03 = antesEntidade('A03');
  Conta.antes.D04 = antesEntidade('D04');

  // currículo, documentos: cada item e cada arquivo já foram gravados na hora
  ['A04', 'D05', 'A05', 'D06'].forEach(function (sid) {
    Conta.antes[sid] = function (tela, href) { App.avancar(sid, href); };
  });

  function antesConta(sid) {
    return function (tela, href, botao) {
      var titular = 'atleta';
      if (sid === 'D07') {
        var r = $$('input[name="d:titular-da-conta"]');
        if (r[1] && r[1].checked) titular = 'responsavel';
      }
      var tipo = $('#' + sid + ' input[name$="tipo-de-conta"]:checked');
      passo(tela, href, botao, function () {
        return salvar(fluxoDe(sid), 'conta', {
          titular: titular, banco: comOutra(sid + '-f1'), agencia: valor(sid + '-f2'), conta: valor(sid + '-f3'),
          tipo_conta: tipo ? tipo.value : ''
        });
      }, { banco: sid + '-f1', agencia: sid + '-f2', conta: sid + '-f3' });
    };
  }
  Conta.antes.A06 = antesConta('A06');
  Conta.antes.D07 = antesConta('D07');

  Conta.antes.A07 = function (tela, href, botao) { passo(tela, href, botao, function () { return salvar('a', 'termos', { aceito: true }); }); };
  Conta.antes.D08 = function (tela, href, botao) { passo(tela, href, botao, function () { return salvar('d', 'termos', { aceito: true }); }); };

  /* -------------------------------------------------------------- envio */
  var NOMES = {
    atleta: 'o perfil de atleta', competicao: 'a competição', entidade: 'a entidade desportiva', despesas: 'as despesas',
    conta: 'os dados bancários', termos: 'o aceite dos compromissos', declaracao: 'a declaração',
    'documento:identidade': 'o documento de identidade (RG ou CNH)', 'documento:identidade-responsavel': 'o seu documento de identidade, no "Meu cadastro"',
    'documento:requerimento': 'o requerimento assinado (Anexo I)', 'documento:termo-compromisso': 'o termo de compromisso assinado (Anexo IV)',
    'documento:termo-pais': 'o termo dos pais assinado (Anexo III)', 'documento:competicao': 'o comprovante da competição',
    'documento:residencia-atual': 'o comprovante de residência atual', 'documento:residencia-antiga': 'o comprovante de residência de 1 ano atrás',
    'documento:certidao-criminal': 'a certidão criminal', 'documento:boletim-ou-declaracao': 'o boletim ou a declaração da escola'
  };
  var TELA_DO_ITEM = {
    a: { atleta: 'A01', competicao: 'A02', despesas: 'A02', entidade: 'A03', conta: 'A06', termos: 'A07', documento: 'A05' },
    d: { atleta: 'D03', competicao: 'D03', despesas: 'D03', entidade: 'D04', conta: 'D07', termos: 'D08', documento: 'D06' }
  };

  function enviar(sid, href, botao) {
    var fluxo = fluxoDe(sid);
    enquanto(botao, function () {
      return salvar(fluxo, 'declaracao', { aceito: true }).then(function () {
        var id = pedidoAtual(fluxo);
        var mandar = function (confirmar) {
          return Api.pedir('POST', '/api/solicitacoes/enviar?id=' + id, confirmar ? { confirmar_fora_da_janela: true } : {});
        };
        return mandar(false).then(null, function (erro) {
          // fora da janela de 90 a 45 dias: pode enviar mesmo assim, a Secretaria decide (Q20)
          if (erro.codigo === 'FORA_DA_JANELA' && window.confirm(erro.mensagem + '\n\nEnviar mesmo assim?')) return mandar(true);
          throw erro;
        });
      }).then(function (r) {
        try { sessionStorage.removeItem(chave(fluxo)); } catch (e) { /* ignora */ }
        enviado[fluxo] = r;
        App.avancar(sid, href);
      }, function (erro) {
        if (erro.codigo === 'PEDIDO_INCOMPLETO' && erro.campos.length) {
          var falta = erro.campos.map(function (c) { return NOMES[c] || (c.indexOf('documento:curriculo') === 0 ? 'o comprovante de uma competição do currículo' : c); });
          App.toast('Falta ' + falta.slice(0, 3).join(', ') + (falta.length > 3 ? ' e mais ' + (falta.length - 3) : '') + '.');
          var primeiro = erro.campos[0].split(':')[0];
          var tela = TELA_DO_ITEM[fluxo][primeiro];
          if (tela) setTimeout(function () { App.go(tela); }, 1200);
          return;
        }
        if (erro.codigo === 'FORA_DA_JANELA') return; // a pessoa escolheu não enviar
        falhou(erro);
      });
    });
  }
  Conta.antes.A08 = function (tela, href, botao) { enviar('A08', href || 'A09', botao); };
  Conta.antes.D09 = function (tela, href, botao) { enviar('D09', href || 'D10', botao); };

  /* ----------------------------------------- formulários preenchidos (Q48) */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-baixar-anexo]'); if (!b) return;
    var tela = b.closest('.screen'); if (!tela) return;
    b.classList.add('is-loading');
    garantirPedido(fluxoDe(tela.id)).then(function (id) {
      return Api.baixar('/api/solicitacoes/formulario?id=' + id + '&anexo=' + b.dataset.baixarAnexo);
    }).catch(falhou).then(function () { b.classList.remove('is-loading'); });
  });

  /* -------------------------------------------------------- documentos */
  var anterior = Conta.enviarArquivo;
  var arquivoDoItem = {}; // comprovante do currículo, à espera do item ser criado

  function lerArquivo(file) {
    return new Promise(function (ok, falhar) {
      var leitor = new FileReader();
      leitor.onload = function () { ok(leitor.result); };
      leitor.onerror = function () { falhar({ mensagem: 'Não foi possível ler o arquivo.' }); };
      leitor.readAsDataURL(file);
    });
  }
  function subir(corpo, file) {
    return lerArquivo(file).then(function (b) { corpo.arquivo = b; return Api.pedir('POST', '/api/documentos', corpo); });
  }

  Conta.enviarArquivo = function (caixa, file) {
    var tipo = caixa.dataset.documento || '';
    var tela = caixa.closest('.screen');
    if (tipo.indexOf('pedido:') !== 0 && tipo.indexOf('identidade:') !== 0) return anterior && anterior(caixa, file);
    var fluxo = fluxoDe(tela.id);

    if (tipo === 'pedido:curriculo') { arquivoDoItem[fluxo] = file; App.setUpload(caixa, file.name); return; }

    var corpo;
    if (tipo === 'identidade:conta') {
      var r = $('input[name="a:vou-enviar"]:checked');
      corpo = Promise.resolve({ categoria: r && r.value === 'CNH' ? 'cnh' : 'rg' });
    } else if (tipo === 'identidade:dependente') {
      var dep = App.dependenteEscolhido();
      corpo = Promise.resolve({ categoria: dep && dep['d:rg'] ? 'rg' : 'certidao-nascimento', pessoa: dep && dep.id });
    } else {
      corpo = garantirPedido(fluxo).then(function (id) {
        return { categoria: tipo.slice(7), auxilio: id, pessoa: pessoaDo(fluxo) };
      });
    }
    caixa.classList.add('is-loading');
    corpo.then(function (c) { return subir(c, file); }).then(function () {
      App.setUpload(caixa, file.name);
      App.toast('Documento enviado.');
    }, function (erro) { App.setUpload(caixa, ''); falhou(erro); }).then(function () { caixa.classList.remove('is-loading'); });
  };

  /* -------------------------------------------------------- currículo */
  function carregarCurriculo(fluxo) {
    var id = pedidoAtual(fluxo); if (!id) return Promise.resolve();
    return Api.pedir('GET', '/api/solicitacoes?id=' + id).then(function (p) {
      App.definirCurriculo('curriculo:' + fluxo, p.curriculo);
      return p;
    });
  }

  Conta.adicionarCurriculo = function (form, listaId) {
    var fluxo = listaId.slice(-1);
    var campos = $$('input[type=text]', form), nivel = $('select', form);
    var item = { nome_evento: campos[0].value.trim(), data: dataISO(campos[1].value.trim()), colocacao: campos[2].value.trim(), nivel: nivel.value };
    var file = arquivoDoItem[fluxo];
    enquanto(null, function () {
      return garantirPedido(fluxo).then(function (id) {
        return Api.pedir('POST', '/api/solicitacoes/curriculo?id=' + id, item).then(function (r) {
          arquivoDoItem[fluxo] = null;
          if (!file) return;
          return subir({ categoria: 'curriculo', auxilio: id, pessoa: pessoaDo(fluxo), competicao: r.id }, file);
        });
      }).then(function () {
        campos.forEach(function (c) { c.value = ''; }); nivel.selectedIndex = 0;
        App.setUpload($('.upload', form), '');
        App.toast('Competição adicionada à lista.');
        return carregarCurriculo(fluxo);
      }, function (erro) {
        if (erro.codigo === 'DADOS_INVALIDOS' && erro.campos && erro.campos.indexOf('data') > -1) {
          App.toast('A competição precisa ser dos últimos 12 meses.'); return;
        }
        falhou(erro);
      });
    });
  };

  // "Editar" no currículo: o item sai da API e volta para o formulário
  Conta.removerCurriculo = function (idItem) {
    Api.pedir('DELETE', '/api/solicitacoes/curriculo?item=' + idItem).then(null, falhou);
  };

  /* ------------------------------------------------ revisão e enviado */
  function linha(dl, rotulo, texto) {
    var div = document.createElement('div');
    var dt = document.createElement('dt'); dt.textContent = rotulo;
    var dd = document.createElement('dd'); dd.textContent = texto || '-';
    div.appendChild(dt); div.appendChild(dd); dl.appendChild(div);
  }
  function cartao(box, titulo, editar, linhas) {
    var sec = document.createElement('section'); sec.className = 'card';
    var cab = document.createElement('div'); cab.className = 'h g-8 ai-c';
    var h = document.createElement('h2'); h.className = 't-m grow'; h.textContent = titulo; cab.appendChild(h);
    if (editar) { var a = document.createElement('a'); a.className = 'link'; a.href = '#' + editar; a.textContent = 'Editar'; cab.appendChild(a); }
    var dl = document.createElement('dl'); dl.className = 'summary';
    linhas.forEach(function (l) { linha(dl, l[0], l[1]); });
    sec.appendChild(cab); sec.appendChild(dl); box.appendChild(sec);
  }
  var sn = function (b) { return b === true ? 'Sim' : b === false ? 'Não' : '-'; };

  function revisar(sid) {
    var fluxo = fluxoDe(sid);
    var box = $('#' + sid + ' [data-revisao]'); if (!box) return;
    garantirPedido(fluxo).then(function (id) { return Api.pedir('GET', '/api/solicitacoes?id=' + id); }).then(function (p) {
      var t = TELA_DO_ITEM[fluxo];
      box.innerHTML = '';
      var at = p.atleta || {}, c = p.competicao || {}, e = p.entidade || {}, d = p.despesas || {}, cb = p.conta || {};
      cartao(box, 'Atleta', t.atleta, [['Modalidade principal', at.modalidade_principal], ['Paratleta / Bolsa Atleta', sn(at.paratleta) + ' / ' + sn(at.recebe_bolsa_atleta)], ['Contrato formal com a entidade', sn(at.contrato_formal_entidade)]]);
      cartao(box, 'Competição', t.competicao, [['Evento', c.nome_evento], ['Data', dataBR(c.data_inicio) + (c.data_termino ? ' a ' + dataBR(c.data_termino) : '')], ['Cidade', c.cidade_uf], ['Nível', c.nivel], ['Comprovante', c.comprovante ? 'Enviado' : 'Falta enviar']]);
      var lista = [d.transporte && 'Transporte', d.hospedagem && ('Hospedagem' + (d.quant_diaria ? ' (' + d.quant_diaria + ' diárias)' : '')), d.alimentacao && 'Alimentação', d.taxa_inscricao && 'Taxa de inscrição'].filter(Boolean).join(', ');
      cartao(box, 'Despesas', t.despesas, [['Precisa de', lista], ['Relevância', d.relevancia]]);
      cartao(box, 'Entidade desportiva', t.entidade, [['Nome', e.nome], ['CNPJ', e.cnpj]]);
      cartao(box, 'Currículo', fluxo === 'a' ? 'A04' : 'D05', [['Competições', String((p.curriculo || []).length)]]);
      cartao(box, 'Documentos', t.documento, [['Enviados', String((p.documentos || []).length + (p.identidade ? 1 : 0))]]);
      cartao(box, 'Dados bancários', t.conta, [['Titular', cb.titular === 'responsavel' ? 'Responsável' : 'Atleta'], ['Banco', cb.banco], ['Agência / conta', (cb.agencia || '') + ' / ' + (cb.conta || '')]]);
    }, falhou);
  }

  var enviado = {};
  function mostrarEnviado(sid) {
    var r = enviado[fluxoDe(sid)]; if (!r) return;
    var quando = new Date(r.enviado_em);
    var hh = function (n) { return ('0' + n).slice(-2); };
    var tela = campo(sid);
    var set = function (k, v) { var el = $('[data-enviado="' + k + '"]', tela); if (el) el.textContent = v; };
    set('numero', 'Nº ' + quando.getFullYear() + '-' + ('000' + r.id).slice(-4));
    set('entrada', hh(quando.getDate()) + '/' + hh(quando.getMonth() + 1) + '/' + quando.getFullYear() + ' às ' + hh(quando.getHours()) + ':' + hh(quando.getMinutes()));
    if (r.fora_da_janela) App.toast('Pedido enviado fora do prazo de 90 a 45 dias: a Secretaria vai decidir.');
  }

  // ao voltar a um rascunho: o que já está no servidor aparece como enviado (e não trava o validate)
  function marcarEnviados(sid) {
    var fluxo = fluxoDe(sid);
    garantirPedido(fluxo).then(function (id) { return Api.pedir('GET', '/api/solicitacoes?id=' + id); }).then(function (p) {
      var tem = {};
      (p.documentos || []).forEach(function (d) { tem['pedido:' + d.categoria] = true; });
      if (p.identidade) { tem['identidade:conta'] = true; tem['identidade:dependente'] = true; }
      $$('#' + sid + ' .upload[data-documento]').forEach(function (caixa) {
        if (tem[caixa.dataset.documento] && caixa.dataset.state !== 'enviado') App.setUpload(caixa, 'Enviado anteriormente');
      });
      // boletim ou declaração da escola: só para menor de 16 (RN08)
      if (sid === 'D06') {
        var dep = App.dependenteEscolhido(), n = dep && (dep['d:data-de-nascimento'] || '').split('/');
        var idade = n && n.length === 3 ? new Date().getFullYear() - Number(n[2]) - ((new Date().getMonth() + 1 < Number(n[1]) || (new Date().getMonth() + 1 === Number(n[1]) && new Date().getDate() < Number(n[0]))) ? 1 : 0) : 0;
        var boletim = $('#D06 .upload[data-documento="pedido:boletim-ou-declaracao"]');
        if (boletim) {
          var precisa = idade < 16;
          boletim.hidden = !precisa;
          if (precisa) boletim.setAttribute('data-required', ''); else boletim.removeAttribute('data-required');
        }
      }
    }, function () {});
  }

  /* ------------------------------------------------------- ao abrir */
  function aoAbrir() {
    var tela = App.telaAtual();
    if (!tela || !App.usuario) return;
    var id = tela.id;
    if (id === 'A01' || id === 'D03') garantirPedido(fluxoDe(id)).then(null, falhou);
    if (['A02', 'A05', 'A07', 'D03', 'D06', 'D08'].indexOf(id) > -1) marcarEnviados(id);
    if (id === 'A04' || id === 'D05') carregarCurriculo(fluxoDe(id));
    if (id === 'A08' || id === 'D09') revisar(id);
    if (id === 'A09' || id === 'D10') mostrarEnviado(id);
  }
  window.addEventListener('hashchange', function () { setTimeout(aoAbrir, 0); });
  window.addEventListener('auxilio:sessao', aoAbrir);
})();
