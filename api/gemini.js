const models = new Map([
  ['text', 'gemini-3-flash-preview'],
  ['image', 'gemini-3.1-flash-image'],
]);

function errorResponse(status, message, headers = {}) {
  return Response.json({ error: { message } }, { status, headers });
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Método não permitido.', { Allow: 'POST' });
    }

    const expectedOrigin = new URL(request.url).origin;
    if (request.headers.get('origin') !== expectedOrigin) {
      return errorResponse(403, 'Origem da solicitação inválida.');
    }

    const model = models.get(new URL(request.url).searchParams.get('mode'));
    if (!model) return errorResponse(400, 'Operação inválida.');

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return errorResponse(503, 'O serviço Gemini ainda não foi configurado.');

    let payload;
    try {
      payload = await request.json();
    } catch {
      return errorResponse(400, 'Solicitação inválida.');
    }

    if (!Array.isArray(payload?.contents) || payload.contents.length === 0) {
      return errorResponse(400, 'O conteúdo da solicitação é obrigatório.');
    }

    try {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(55_000),
        },
      );

      if (!upstream.ok) {
        const message = upstream.status === 429
          ? 'Limite temporário do Gemini atingido. Tente novamente em instantes.'
          : 'O Gemini não conseguiu concluir a operação.';
        return errorResponse(upstream.status, message);
      }

      return new Response(upstream.body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    } catch {
      return errorResponse(502, 'Não foi possível conectar ao Gemini.');
    }
  },
};
