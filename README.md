# BLACKE

Aplicativo React para recriar cenas de referência, gerar e editar imagens e produzir legendas e histórias.

## Vercel

1. Importe `SOFTX7X/playboy` na Vercel como projeto Vite.
2. Em **Settings → Environment Variables**, configure `GEMINI_API_KEY` para o ambiente desejado.
3. Faça o deploy ou redeploy. A função `/api/gemini` usa a chave no servidor.

A verificação de origem protege chamadas comuns de outros sites, mas a rota pública pode ser chamada por clientes que forjem esse cabeçalho. Para um lançamento público com faturamento, controle a cota do projeto Gemini ou configure proteção de acesso e limite de requisições na hospedagem.

Para conferir a compilação local: `npm ci` e `npm run build`. Para executar o frontend e a função juntos localmente, use `npx vercel dev` com a variável configurada.
