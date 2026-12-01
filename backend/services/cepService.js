import { json, erro } from '../http.js';

// O auxílio é só para quem mora em São Sebastião do Paraíso - MG
const IBGE_MUNICIPIO = '3164704';
const MUNICIPIO = 'sao sebastiao do paraiso';
const UF = 'MG';
const TEMPO_LIMITE_MS = 4000;
const CACHE = { cacheTtl: 86400, cacheEverything: true };

class CepService {
  
  static async consultar(valor) {
    const { situacao, endereco } = await this.verificar(valor);

    if (situacao === 'invalido') return erro(422, 'DADOS_INVALIDOS', 'Informe um CEP com 8 números.', ['cep']);
    if (situacao === 'nao_encontrado') return erro(404, 'CEP_NAO_ENCONTRADO', 'CEP não encontrado.', ['cep']);
    if (situacao === 'fora') return this.foraDoMunicipio();
    if (situacao === 'indisponivel') {
      return erro(503, 'CEP_INDISPONIVEL', 'Não foi possível consultar o CEP agora. Confira o endereço com atenção.');
    }

    const resposta = json(200, endereco);
    resposta.headers.set('Cache-Control', 'public, max-age=86400');
    return resposta;
  }

  
  static async verificar(valor) {
    const cep = String(valor ?? '').replace(/\D/g, '');
    if (!/^\d{8}$/.test(cep)) return { situacao: 'invalido' };

   
    const viaCep = await this.buscarViaCep(cep);
    const resultado = viaCep.endereco ? viaCep : await this.buscarBrasilApi(cep);

    
    if (!resultado.endereco) {
      return { situacao: resultado.situacao === 'nao_encontrado' ? 'nao_encontrado' : 'indisponivel' };
    }
    if (!this.doMunicipio(resultado.endereco, resultado.ibge)) return { situacao: 'fora' };
    return { situacao: 'ok', endereco: resultado.endereco };
  }

  static foraDoMunicipio() {
    return erro(422, 'CEP_FORA_DO_MUNICIPIO', 'O CEP precisa ser de São Sebastião do Paraíso - MG.', ['cep']);
  }

  // Auxiliares
  static async buscarViaCep(cep) {
    const dados = await this.buscarJson(`https://viacep.com.br/ws/${cep}/json/`, 'ViaCEP');
    if (dados === null) return { situacao: 'falha' };
    if (dados === undefined || dados.erro) return { situacao: 'nao_encontrado' };
    return {
      ibge: dados.ibge,
      endereco: this.endereco(cep, dados.logradouro, dados.bairro, dados.localidade, dados.uf),
    };
  }

  static async buscarBrasilApi(cep) {
    const dados = await this.buscarJson(`https://brasilapi.com.br/api/cep/v1/${cep}`, 'BrasilAPI');
    if (dados === null) return { situacao: 'falha' };
    if (dados === undefined) return { situacao: 'nao_encontrado' };
    return {
      ibge: dados.ibge?.city,
      endereco: this.endereco(cep, dados.street, dados.neighborhood, dados.city, dados.state),
    };
  }

  // Devolve o JSON, undefined quando o serviço diz que o CEP não existe (404/400) ou null quando o serviço falhou
  static async buscarJson(url, servico) {
    try {
      const resposta = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
        cf: CACHE,
      });
      if (resposta.status === 400 || resposta.status === 404) return undefined;
      if (!resposta.ok) {
        console.warn(`[cep] ${servico} respondeu ${resposta.status}`);
        return null;
      }
      return await resposta.json();
    } catch (e) {
      console.warn(`[cep] ${servico} falhou:`, e.name, e.message);
      return null;
    }
  }

  static endereco(cep, rua, bairro, cidade, uf) {
    const texto = (v) => (typeof v === 'string' ? v.trim() : '');
    return { cep, rua: texto(rua), bairro: texto(bairro), cidade: texto(cidade), uf: texto(uf).toUpperCase() };
  }

  static doMunicipio(endereco, ibge) {
    if (ibge) return String(ibge) === IBGE_MUNICIPIO;
    return this.semAcento(endereco.cidade) === MUNICIPIO && endereco.uf === UF;
  }

  static semAcento(texto) {
    return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
}

export default CepService;
