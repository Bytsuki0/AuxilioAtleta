import { json, metodoNaoPermitido} from '../../backend/http.js';


// GET /api/health (se quiser testar no insomnia, é só colocar localhost:8788/api/health)
export function onRequestGet() {
  return json(200, { status: 'ok', servico: 'sesspsoft-api' });
}

//Qualquer outro método
export const onRequest = metodoNaoPermitido;