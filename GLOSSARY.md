# SESSPSoft

Sistema do Auxílio Atleta da Secretaria de Esporte e Lazer de São Sebastião do Paraíso: o atleta (ou o responsável) pede o auxílio, a Secretaria analisa, libera a verba e confere a prestação de contas.

## Acesso

**Sessão**:
O período em que uma pessoa está identificada no sistema, com o papel e o nível de verificação com que entrou. Termina quando ela sai ou quando não pode mais ser renovada.
_Evite_: login (é o ato de entrar), token, cookie

**Papel**:
O que a pessoa da sessão pode fazer: **atleta** (pede auxílio para si ou para os dependentes) ou **secretaria** (servidor que analisa e decide). Uma conta da Secretaria nunca é usada como atleta.
_Evite_: perfil, tipo de usuário, admin (fora do banco)

**Verificação em duas etapas**:
A confirmação, com um código do aplicativo autenticador, que a Secretaria faz em toda sessão antes de agir.
_Evite_: MFA, 2FA, aal2 (nos textos para o usuário)

**Nível de acesso**:
O que uma ação exige de quem chama: **público** (ninguém identificado), **logado** (qualquer sessão de atleta) ou **secretaria** (papel secretaria com verificação em duas etapas).
_Evite_: permissão, autorização
