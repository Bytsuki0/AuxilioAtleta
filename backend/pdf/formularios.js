/**
 * Formulários da SESPP gerados em PDF (ADR-11, Q48): Anexo I (requerimento),
 * Anexo III (autorização dos pais, menor de 18) e Anexo IV (compromisso e
 * imagem), com o texto dos modelos da pasta "Secretaria Atual", preenchidos
 * com os dados do pedido. Também a lista de despesas da prestação (Q46) e a
 * montagem do PDF único (juntar páginas de PDFs e imagens).
 *
 * Funções puras sobre o pdf-lib: recebem os dados já lidos do banco e
 * devolvem o PDFDocument; nada de banco ou rede aqui.
 */

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const A4 = [595.28, 841.89];
const MARGEM = 50;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Texto que as fontes padrão (WinAnsi) conseguem escrever. */
export function limpo(texto) {
  return String(texto ?? '')
    .replace(/[–—−]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/•/g, '-').replace(/…/g, '...').replace(/[\r\t]/g, ' ')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '');
}
export const dataBR = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d ?? '') ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const moeda = (v) => (v === null || v === undefined ? '' : `R$ ${Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`);
const cpf = (v) => (v && v.length === 11 ? `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}` : v ?? '');
const cnpj = (v) => (v && v.length === 14 ? `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}` : v ?? '');
const marca = (sim) => (sim ? '( X )' : '(    )');
const dataPorExtenso = (d) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;

/** Folha A4 com quebra de linha e de página. */
class Folha {
  constructor(doc, fontes) {
    this.doc = doc;
    this.f = fontes;
    this.novaPagina();
  }

  novaPagina() {
    this.pagina = this.doc.addPage(A4);
    this.y = A4[1] - MARGEM;
  }

  espaco(n = 6) {
    this.y -= n;
    if (this.y < MARGEM) this.novaPagina();
  }

  // escreve com quebra de linha; `partes` é texto ou [[texto, negrito], ...]
  texto(partes, { tamanho = 10, recuo = 0, centro = false, entre = 3 } = {}) {
    const lista = typeof partes === 'string' ? [[partes, false]] : partes;
    const largura = A4[0] - 2 * MARGEM - recuo;
    const palavras = [];
    for (const [t, negrito] of lista) {
      for (const [i, linha] of limpo(t).split('\n').entries()) {
        if (i > 0) palavras.push({ quebra: true });
        for (const p of linha.split(/(\s+)/)) if (p) palavras.push({ t: p, fonte: negrito ? this.f.negrito : this.f.normal });
      }
    }
    const linhas = [[]];
    let usado = 0;
    for (const w of palavras) {
      if (w.quebra) { linhas.push([]); usado = 0; continue; }
      const lw = w.fonte.widthOfTextAtSize(w.t, tamanho);
      if (usado + lw > largura && linhas[linhas.length - 1].length && w.t.trim()) { linhas.push([]); usado = 0; }
      if (!linhas[linhas.length - 1].length && !w.t.trim()) continue;
      linhas[linhas.length - 1].push(w);
      usado += lw;
    }
    for (const l of linhas) {
      if (this.y - tamanho < MARGEM) this.novaPagina();
      this.y -= tamanho;
      const total = l.reduce((s, w) => s + w.fonte.widthOfTextAtSize(w.t, tamanho), 0);
      let x = MARGEM + recuo + (centro ? (largura - total) / 2 : 0);
      for (const w of l) {
        this.pagina.drawText(w.t, { x, y: this.y, size: tamanho, font: w.fonte, color: rgb(0, 0, 0) });
        x += w.fonte.widthOfTextAtSize(w.t, tamanho);
      }
      this.y -= entre;
    }
  }

  campo(rotulo, valor, opcoes) {
    this.texto([[`${rotulo}: `, true], [valor === null || valor === undefined || valor === '' ? '-' : String(valor), false]], opcoes);
  }

  secao(titulo) {
    this.espaco(8);
    this.texto([[titulo, true]], { tamanho: 11 });
    this.espaco(2);
  }

  linhaHorizontal() {
    this.espaco(4);
    this.pagina.drawLine({ start: { x: MARGEM, y: this.y }, end: { x: A4[0] - MARGEM, y: this.y }, thickness: 0.5, color: rgb(0.4, 0.4, 0.4) });
    this.espaco(8);
  }

  cabecalho(anexo, titulo) {
    this.texto([['PREFEITURA DE SÃO SEBASTIÃO DO PARAÍSO - MG', true]], { tamanho: 11, centro: true });
    this.texto('Secretaria de Esporte e Lazer', { centro: true });
    this.texto('Av. Monsenhor Mancini, 755 - Vila Dalva · (35) 3531-2807 · esporte@ssparaiso.mg.gov.br', { tamanho: 8, centro: true });
    this.linhaHorizontal();
    this.texto([[anexo, true]], { tamanho: 12, centro: true });
    this.texto([[titulo, true]], { tamanho: 11, centro: true });
    this.espaco(8);
  }

  assinatura(rotulo, hoje) {
    this.espaco(24);
    this.texto(`São Sebastião do Paraíso - MG, ${dataPorExtenso(hoje)}.`);
    this.espaco(36);
    this.texto('_________________________________________________', { centro: true });
    this.texto(rotulo, { centro: true });
  }
}

async function novoDoc(titulo) {
  const doc = await PDFDocument.create();
  doc.setTitle(limpo(titulo));
  doc.setProducer('SESSPSoft - Auxílio Atleta');
  doc.setCreator('SESSPSoft');
  const fontes = { normal: await doc.embedFont(StandardFonts.Helvetica), negrito: await doc.embedFont(StandardFonts.HelveticaBold) };
  return { doc, folha: new Folha(doc, fontes) };
}

const GENEROS = { Feminino: 'Feminino', Masculino: 'Masculino' };

/** Anexo I: requerimento do auxílio atleta (modalidade individual). */
export async function anexoI(d) {
  const { doc, folha: f } = await novoDoc('Anexo I - Requerimento do Auxílio Atleta');
  const a = d.atleta, c = d.competicao ?? {}, e = d.entidade ?? {}, des = d.despesas ?? {}, ct = d.conta ?? {};
  f.cabecalho('ANEXO I', 'REQUERIMENTO DO AUXÍLIO ATLETA (Modalidade individual)');
  f.texto(`ATLETA ${marca(!a.paratleta)}      PARATLETA ${marca(!!a.paratleta)}`);

  f.secao('1. IDENTIFICAÇÃO DO SOLICITANTE');
  f.campo('Nome completo', a.nome);
  f.campo('Data de nascimento', dataBR(a.nascimento));
  f.campo('Nacionalidade', a.nacionalidade);
  f.campo('RG/Órgão expedidor', [a.rg, [a.orgao, a.rg_uf].filter(Boolean).join('/')].filter(Boolean).join(' '));
  f.campo('CPF', cpf(a.cpf));
  const g = GENEROS[a.genero];
  f.campo('Sexo/Gênero', `${marca(g === 'Feminino')} Feminino   ${marca(g === 'Masculino')} Masculino   ${marca(a.genero && !g)} LGBTQIA+${a.genero && !g ? ` (${a.genero})` : ''}`);
  f.campo('Estado civil', a.estado_civil);
  f.campo('Escolaridade', a.escolaridade);
  f.campo('Filiação - Pai', a.pai);
  f.campo('Filiação - Mãe', a.mae);
  // raça/cor saiu do cadastro (Q19, Q49b): o item fica em branco
  f.campo('Raça/Cor', '(    ) Preta   (    ) Parda   (    ) Amarela   (    ) Indígena   (    ) Branca');
  f.campo('Endereço', a.endereco);
  f.campo('Cidade/UF', a.cidade_uf);
  f.campo('CEP', a.cep);
  f.campo('Tempo de residência no município', a.mora_desde ? `desde ${a.mora_desde.slice(5, 7)}/${a.mora_desde.slice(0, 4)}` : '');
  f.campo('Telefone fixo', a.fixo);
  f.campo('Telefone celular', a.celular);
  f.campo('E-mail', a.email);
  f.campo('Recebe Bolsa Atleta?', `Sim ${marca(a.bolsa === true)}   Não ${marca(a.bolsa === false)}`);
  f.campo('Possui contrato formal de trabalho com a entidade desportiva?', `Sim ${marca(a.contrato === true)}   Não ${marca(a.contrato === false)}`);
  const r = d.responsavel;
  f.campo('Responsável pelo solicitante (menor de 18 anos)', r?.nome ?? '');
  f.campo('RG/Órgão expedidor', r ? [r.rg, [r.orgao, r.rg_uf].filter(Boolean).join('/')].filter(Boolean).join(' ') : '');
  f.campo('CPF', r ? cpf(r.cpf) : '');

  f.secao('2. ENTIDADE DESPORTIVA À QUAL ESTÁ VINCULADO(A)');
  f.campo('Nome da entidade', e.nome);
  f.campo('CNPJ', cnpj(e.cnpj));
  f.campo('E-mail', e.email);
  f.campo('Nº de registro do atleta/paratleta na entidade', e.numero_atleta);

  f.secao('3. PARTICIPAÇÃO EM COMPETIÇÕES NOS ÚLTIMOS 12 MESES');
  if (!d.curriculo?.length) f.texto('Nenhuma competição informada.');
  for (const i of d.curriculo ?? []) {
    f.texto([[`${i.data ? `${i.data.slice(5, 7)}/${i.data.slice(0, 4)}` : ''} · `, true], [`${i.nome_evento} · Resultado: ${i.colocacao ?? '-'} · Nível: ${i.nivel ?? '-'}`, false]], { recuo: 8 });
  }
  f.campo('Material de comprovação e nível da competição', d.curriculo?.length ? 'comprovantes anexados a este pedido' : '');

  f.secao('4. IDENTIFICAÇÃO DA COMPETIÇÃO');
  f.campo('Evento', c.nome_evento);
  f.campo('Modalidade', c.modalidade);
  f.campo('Categoria', c.categoria);
  f.campo('Local (Cidade/UF)', [c.local, c.cidade_uf].filter(Boolean).join(' - '));
  f.campo('Data', dataBR(c.data_inicio) + (c.data_termino && c.data_termino !== c.data_inicio ? ` a ${dataBR(c.data_termino)}` : ''));
  f.campo('Nível', c.nivel);
  f.campo('Realização (quem está realizando o evento)', c.realizacao);
  f.campo('Material de comprovação da competição pleiteada', 'anexado a este pedido');

  f.secao('5. QUAL A RELEVÂNCIA, PARA O MUNICÍPIO, DE SUA PARTICIPAÇÃO NESTE EVENTO?');
  f.texto(des.relevancia || '-');

  f.secao('6. AUXÍLIO');
  f.texto('Tabela de auxílio financeiro (atleta individual, competições municipal, estadual, nacional e internacional), pela distância de ida e volta, independente do tempo de duração do evento:');
  const faixas = d.faixas ?? [{ ateKm: 100, valor: 200 }, { ateKm: 200, valor: 300 }, { ateKm: null, valor: 400 }];
  let anterior = 0;
  for (const fx of faixas) {
    const escolhida = d.valor_auxilio !== null && d.valor_auxilio !== undefined && Number(d.valor_auxilio) === Number(fx.valor);
    const faixa = fx.ateKm === null ? `Acima de ${anterior} km` : anterior ? `De ${anterior + 1} a ${fx.ateKm} km` : `Até ${fx.ateKm} km`;
    f.texto(`${marca(escolhida)} ${faixa} - ${moeda(fx.valor)}`, { recuo: 8 });
    if (fx.ateKm !== null) anterior = fx.ateKm;
  }
  f.espaco(4);
  f.texto([['Tipo de despesa', true]]);
  f.texto(`Transporte: Sim ${marca(des.transporte)}  Não ${marca(!des.transporte)}`, { recuo: 8 });
  f.texto(`Hospedagem: Sim ${marca(des.hospedagem)}  Não ${marca(!des.hospedagem)}${des.hospedagem ? ` · diárias: ${des.quant_diaria ?? '-'}` : ''}`, { recuo: 8 });
  f.texto(`Alimentação: Sim ${marca(des.alimentacao)}  Não ${marca(!des.alimentacao)}`, { recuo: 8 });
  f.texto(`Taxa de inscrição: Sim ${marca(des.taxa_inscricao)}  Não ${marca(!des.taxa_inscricao)}`, { recuo: 8 });

  f.secao('7. DADOS BANCÁRIOS');
  f.campo('Banco', ct.banco);
  f.campo('Agência', ct.agencia);
  f.campo('Conta', [ct.conta, ct.tipo_conta ? `(${ct.tipo_conta})` : ''].filter(Boolean).join(' '));
  f.campo('Nome completo do titular da conta', ct.titular_nome);
  f.campo('CPF', cpf(ct.titular_cpf));
  f.campo('RG', ct.titular_rg);

  f.secao('8. TERMO DE COMPROMISSO');
  f.texto('Sendo autorizado o Auxílio Atleta, DECLARO estar ciente das formas legais de sua utilização, tudo conforme determina a Lei Municipal nº 4.817, de 23 de novembro de 2021, bem como apresentar prestação de contas no prazo de 03 (três) dias úteis após o retorno da competição, e ciente também que o descumprimento da prestação de contas suspenderá automaticamente a liberação de novos recursos desta natureza em meu nome, além da aplicação das sanções previstas em lei.');
  f.assinatura('Assinatura do atleta ou responsável', d.hoje);
  return doc;
}

/** Anexo III: autorização dos pais ou responsáveis (menores de 18 anos). */
export async function anexoIII(d) {
  const { doc, folha: f } = await novoDoc('Anexo III - Termo de Autorização dos Pais ou Responsáveis');
  const r = d.responsavel ?? {}, a = d.atleta, c = d.competicao ?? {};
  f.cabecalho('ANEXO III', 'TERMO DE AUTORIZAÇÃO DOS PAIS OU RESPONSÁVEIS (MENORES DE 18 ANOS)');
  const datas = dataBR(c.data_inicio) + (c.data_termino && c.data_termino !== c.data_inicio ? ` a ${dataBR(c.data_termino)}` : '');
  f.texto([
    ['Eu, ', false], [r.nome || '__________________', true],
    [`, nacionalidade ${r.nacionalidade || '__________'}, estado civil ${r.estado_civil || '__________'}, titular da cédula de identidade RG nº ${r.rg || '__________'} e CPF nº ${cpf(r.cpf) || '__________'}, domiciliado(a) na ${r.endereco || '__________'}, na cidade/UF ${r.cidade_uf || '__________'}, como representante legal, `, false],
    ['AUTORIZO EXPRESSAMENTE', true], [' o(a) menor ', false], [a.nome, true],
    [`, sob o RG ${a.rg || '__________'} e CPF ${cpf(a.cpf) || '__________'}, com data de nascimento em ${dataBR(a.nascimento)} e ${d.idade ?? '__'} anos de idade, a requerer o `, false],
    ['AUXÍLIO ATLETA', true],
    [`, a fim de participar do evento/competição ${c.nome_evento || '__________'}, que será realizado no(s) dia(s) ${datas || '__________'}, na cidade/UF ${c.cidade_uf || '__________'}.`, false],
  ], { tamanho: 11, entre: 5 });
  f.assinatura('Assinatura do responsável legal do menor', d.hoje);
  return doc;
}

/** Anexo IV: termo de compromisso e autorização (cessão de imagem). */
export async function anexoIV(d) {
  const { doc, folha: f } = await novoDoc('Anexo IV - Termo de Compromisso e Autorização');
  const a = d.atleta;
  f.cabecalho('ANEXO IV', 'TERMO DE COMPROMISSO E AUTORIZAÇÃO');
  f.texto([['PROGRAMA AUXÍLIO AOS ATLETAS E EQUIPES ESPORTIVAS PARAISENSES', true]], { centro: true });
  f.espaco(10);
  f.texto([['Eu, ', false], [a.nome, true], [`, inscrito(a) no CPF sob o nº ${cpf(a.cpf)}, declaro, para efeito de inscrição e aprovação na obtenção dos benefícios do Programa de Auxílio aos Atletas e Equipes Esportivas Paraisenses, de acordo com a Lei nº 4.817/2021:`, false]], { tamanho: 11, entre: 5 });
  f.espaco(6);
  for (const item of [
    'Me comprometer em representar o município em eventos esportivos públicos e/ou privados, sempre que convocado pela Secretaria de Esporte e Lazer;',
    'Compromisso de cessão de direitos de imagem ao município;',
    'Citar e divulgar o nome da Prefeitura Municipal de São Sebastião do Paraíso e do "Programa de Auxílio aos Atletas e Equipes Esportivas Paraisenses" como apoiadores, em toda a mídia, antes, durante e após a competição pleiteada;',
    'Prestar contas dos recursos financeiros recebidos, de acordo com a Lei nº 4.817/2021 e os modelos constantes no site da Prefeitura.',
  ]) f.texto(`- ${item}`, { tamanho: 11, recuo: 12, entre: 5 });
  f.espaco(8);
  f.texto('Pede deferimento.', { tamanho: 11 });
  f.assinatura(d.responsavel ? 'Assinatura do responsável' : 'Assinatura do(a) atleta', d.hoje);
  return doc;
}

/** Página automática da prestação (Q46): a lista de despesas, em ordem de data. */
export async function listaDeDespesas(d) {
  const { doc, folha: f } = await novoDoc('Prestação de contas - lista de despesas');
  const c = d.competicao ?? {};
  f.cabecalho('PRESTAÇÃO DE CONTAS', 'LISTA DE DESPESAS');
  f.campo('Atleta', d.atleta.nome);
  f.campo('Competição', `${c.nome_evento ?? ''} · ${dataBR(c.data_inicio)}${c.data_termino && c.data_termino !== c.data_inicio ? ` a ${dataBR(c.data_termino)}` : ''} · ${c.cidade_uf ?? ''}`);
  f.campo('Valor concedido', moeda(d.prestacao.valor_concedido));
  if (d.prestacao.colocacao) f.campo('Colocação', d.prestacao.colocacao);
  if (d.prestacao.relatorio) f.campo('Relatório', d.prestacao.relatorio);
  f.espaco(8);
  const notas = [...d.prestacao.notas].sort((x, y) => String(x.data).localeCompare(String(y.data)));
  notas.forEach((n, i) => {
    f.texto([[`${i + 1}. ${dataBR(n.data)} · ${n.tipo} · ${moeda(n.valor)}`, true],
      [` · em nome de: ${n.em_nome_de ?? '-'}${n.cnpj ? ` · CNPJ ${cnpj(n.cnpj)}` : ''}${n.descricao ? ` · ${n.descricao}` : ''} · ${n.situacao === 'Aprovado' ? 'aprovada' : n.situacao === 'Reprovado' ? 'recusada' : 'em análise'}`, false]]);
  });
  f.espaco(8);
  f.campo('Total das notas', moeda(d.prestacao.total_gasto));
  f.campo('Total aprovado', moeda(d.prestacao.total_aprovado));
  if (d.prestacao.devolucao_valor) f.campo('Valor a devolver', moeda(d.prestacao.devolucao_valor));
  return doc;
}

/** Página com um aviso (documento que faltou ou não pôde ser lido). */
export async function paginaDeAviso(titulo, texto) {
  const { doc, folha: f } = await novoDoc(titulo);
  f.texto([[titulo, true]], { tamanho: 12 });
  f.espaco(6);
  f.texto(texto);
  return doc;
}

/**
 * Junta as partes num PDF só. `partes`: [{ nome, doc } | { nome, bytes, mime }].
 * PDF com proteção ou corrompido vira uma página de aviso, para não perder o resto.
 */
export async function juntar(partes, titulo) {
  const final = await PDFDocument.create();
  final.setTitle(limpo(titulo));
  final.setProducer('SESSPSoft - Auxílio Atleta');
  for (const p of partes) {
    try {
      if (p.doc) {
        const paginas = await final.copyPages(p.doc, p.doc.getPageIndices());
        paginas.forEach((pg) => final.addPage(pg));
      } else if (p.mime === 'application/pdf') {
        const origem = await PDFDocument.load(p.bytes, { ignoreEncryption: true });
        const paginas = await final.copyPages(origem, origem.getPageIndices());
        paginas.forEach((pg) => final.addPage(pg));
      } else {
        const img = p.mime === 'image/png' ? await final.embedPng(p.bytes) : await final.embedJpg(p.bytes);
        const pagina = final.addPage(A4);
        const escala = Math.min((A4[0] - 2 * 30) / img.width, (A4[1] - 2 * 30) / img.height, 1);
        const w = img.width * escala, h = img.height * escala;
        pagina.drawImage(img, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h });
      }
    } catch (e) {
      const aviso = await paginaDeAviso(`Não foi possível incluir: ${p.nome}`, 'O arquivo enviado está protegido ou corrompido. Peça uma nova cópia ao atleta.');
      const [pg] = await final.copyPages(aviso, [0]);
      final.addPage(pg);
    }
  }
  return final;
}

/** Nome do arquivo (Q47): DD_MM_AAAA Nome do Atleta.pdf, com a data de início da competição. */
export function nomeDoArquivo(dataInicio, nome) {
  const semAcento = limpo(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').replace(/\s+/g, ' ').trim();
  const d = /^\d{4}-\d{2}-\d{2}/.test(dataInicio ?? '') ? `${dataInicio.slice(8, 10)}_${dataInicio.slice(5, 7)}_${dataInicio.slice(0, 4)}` : 'sem_data';
  return `${d} ${semAcento || 'Atleta'}.pdf`;
}
