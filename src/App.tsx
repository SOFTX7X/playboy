import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// --- Funções Auxiliares ---

/**
 * Converte um objeto File em string Base64 (Data URL).
 * @param {File} file
 * @returns {Promise<string>}
 */
const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = (error) => reject(error);
    } catch (err) {
      reject(err);
    }
  });

/**
 * Converte uma URL (inclusive blob:) em string Base64.
 * @param {string} url
 * @returns {Promise<string>}
 */
const urlToBase64 = async (url) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Falha ao buscar imagem da URL (${response.status}).`);
  }
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

// Reduce only images that would otherwise exceed the hosted API's request limit.
const prepareGeminiRequest = async (options) => {
  const payload = JSON.parse(options.body);
  const images = payload.contents.flatMap(({ parts }) =>
    parts.flatMap(({ inlineData }) => inlineData ? [inlineData] : [])
  );

  for (const image of images) {
    if (image.data.startsWith('/9j/')) image.mimeType = 'image/jpeg';
  }

  let body = JSON.stringify(payload);
  if (new Blob([body]).size <= 4_000_000) return { ...options, body };

  for (const image of images) {
    const source = new Image();
    source.src = `data:${image.mimeType};base64,${image.data}`;
    await source.decode();

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    image.mimeType = 'image/jpeg';
    image.data = canvas.toDataURL(image.mimeType, 0.85).split(',')[1];
  }

  body = JSON.stringify(payload);
  if (new Blob([body]).size > 4_000_000) {
    throw new Error('AS IMAGENS SÃO GRANDES DEMAIS. ENVIE ARQUIVOS MENORES.');
  }

  return { ...options, body };
};

/**
 * Executa fetch com retentativas exponenciais para lidar com limites de taxa ou falhas transitórias.
 * @param {string} url
 * @param {RequestInit} options
 * @param {number} retries
 * @param {number} backoff
 * @returns {Promise<any>}
 */
const fetchWithRetry = async (url, options, retries = 5, backoff = 1000) => {
  const requestOptions = await prepareGeminiRequest(options);
  return new Promise((resolve, reject) => {
    const attempt = async (retryCount, delay) => {
      try {
        const response = await fetch(url, requestOptions);
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          if (response.status === 429 && retryCount > 0) {
            setTimeout(() => attempt(retryCount - 1, delay * 2), delay);
          } else if (response.status === 401) {
            reject(
              new Error(
                'A solicitação da API falhou com o status 401: Não autorizado. Verifique sua chave de API.'
              )
            );
          } else {
            reject(
              new Error(
                `Erro na API (${response.status}): ${
                  errorData.error?.message || 'Erro desconhecido'
                }`
              )
            );
          }
        } else {
          const data = await response.json();
          resolve(data);
        }
      } catch (error) {
        if (retryCount > 0) {
          setTimeout(() => attempt(retryCount - 1, delay * 2), delay);
        } else {
          reject(error);
        }
      }
    };
    attempt(retries, backoff);
  });
};

// --- Funções da API do Gemini ---

/**
 * Analisa a cena de referência ignorando traços físicos da pessoa para criar um prompt replicável.
 * @param {string} base64Image
 * @returns {Promise<string>}
 */
const generatePromptFromImage = async (base64Image) => {
  const apiUrl = '/api/gemini?mode=text';

  const systemPrompt = `Você é um engenheiro de prompts especialista para um gerador de imagens de IA. Sua tarefa é descrever a imagem fornecida com detalhes vívidos para recriar a cena, mas **ignorando as características físicas da pessoa**.

**REGRA CRÍTICA: NÃO descreva o rosto, cabelo, cor dos olhos, ou qualquer traço de identidade da pessoa na foto. Descreva apenas "uma pessoa" ou "uma mulher/homem".**

Foque em descrever os seguintes elementos:
- **Pose da Pessoa:** Descreva a linguagem corporal, a direção do olhar, a posição dos braços, pernas e cabeça de forma exata.
- **Roupas e Acessórios:** Detalhe cada peça de roupa, incluindo cor, tecido, estilo e quaisquer acessórios visíveis.
- **Cenário/Fundo:** Descreva o ambiente, os objetos, a arquitetura e a profundidade de campo.
- **Iluminação:** Especifique o tipo de luz (natural, artificial, suave, dura), sua direção, as sombras e a temperatura da cor.
- **Estilo da Foto:** Mencione o estilo (ex: retrato cinematográfico, foto de estúdio, casual, vintage), o ângulo da câmera e a composição geral.

Seja direto e literal. O objetivo é criar um prompt que permita a outra IA colocar uma pessoa *diferente* nesta mesma cena. Não inclua nenhum título, cabeçalho ou texto introdutório. A sua resposta deve começar diretamente com a descrição.`;

  const imageWithoutPrefix = base64Image.includes(',')
    ? base64Image.split(',')[1]
    : base64Image;

  const payload = {
    contents: [
      {
        parts: [
          {
            text: 'Crie um prompt detalhado a partir desta imagem, seguindo as regras de ignorar as características físicas da pessoa.',
          },
          {
            inlineData: {
              mimeType: 'image/png',
              data: imageWithoutPrefix,
            },
          },
        ],
      },
    ],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  const result = await fetchWithRetry(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const promptText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (promptText) return promptText;
  throw new Error('A API de análise de imagem não retornou um prompt.');
};

/**
 * Gera uma legenda envolvente em português para a imagem gerada.
 * @param {string} base64Image
 * @returns {Promise<string>}
 */
const generateCaptionForImage = async (base64Image) => {
  const apiUrl = '/api/gemini?mode=text';

  const systemPrompt = `Você é um copywriter e storyteller especialista em mídias sociais. Sua tarefa é criar uma legenda profundamente humana e envolvente para a imagem, em português. A legenda deve parecer que foi escrita por uma pessoa real, conectando-se com os desejos e sentimentos do espectador.

**REGRAS:**
1. **Conexão Emocional:** Capture a *essência* ou o *sentimento* da foto.
2. **Tom:** Autêntico e envolvente.
3. **Hashtags Obrigatórias:** SEMPRE inclua a hashtag #BlackStudio no final.
4. **Hashtags Relevantes:** Adicione 2-3 outras hashtags relevantes com base no conteúdo da imagem.
5. **Formato:** Apenas o texto da legenda. Não inclua cabeçalhos ou introduções.`;

  const imageWithoutPrefix = base64Image.includes(',')
    ? base64Image.split(',')[1]
    : base64Image;

  const payload = {
    contents: [
      {
        parts: [
          {
            text: 'Crie uma legenda cativante em português para esta imagem, incluindo hashtags.',
          },
          {
            inlineData: {
              mimeType: 'image/png',
              data: imageWithoutPrefix,
            },
          },
        ],
      },
    ],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  const result = await fetchWithRetry(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const captionText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (captionText) return captionText;
  throw new Error('A API não retornou uma legenda.');
};

/**
 * Gera uma micro-história criativa inspirada na imagem gerada.
 * @param {string} base64Image
 * @returns {Promise<string>}
 */
const generateStoryForImage = async (base64Image) => {
  const apiUrl = '/api/gemini?mode=text';

  const systemPrompt = `Você é um autor best-seller e diretor criativo.
Sua tarefa é escrever uma micro-história vívida e criativa (1 a 2 parágrafos) inspirada estritamente na imagem fornecida.
Concentre-se na atmosfera, no que a pessoa na foto pode estar sentindo ou pensando naquele exato momento, e no contexto cinematográfico ao redor dela.
Escreva em português, com um tom cativante e imersivo. Não inclua títulos. Apenas comece a história.`;

  const imageWithoutPrefix = base64Image.includes(',')
    ? base64Image.split(',')[1]
    : base64Image;

  const payload = {
    contents: [
      {
        parts: [
          { text: 'Conte-me a história por trás deste momento fascinante.' },
          {
            inlineData: {
              mimeType: 'image/png',
              data: imageWithoutPrefix,
            },
          },
        ],
      },
    ],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  const result = await fetchWithRetry(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const storyText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (storyText) return storyText;
  throw new Error('A API não retornou a história.');
};

/**
 * Enriquece uma ideia simples de variação fotográfica em um prompt mais descritivo.
 * @param {string} baseVariation
 * @returns {Promise<string>}
 */
const enhanceVariationPrompt = async (baseVariation) => {
  const apiUrl = '/api/gemini?mode=text';

  const systemPrompt = `Você é um Prompt Engineer mestre em fotografia cinematográfica.
O usuário vai te dar uma ideia simples para alterar uma foto. Sua função é transformar essa ideia básica em uma instrução visual altamente descritiva, detalhando iluminação, atmosfera, clima e texturas, mantendo-a em no máximo 2 ou 3 frases.
Retorne APENAS o prompt melhorado, em português, sem nenhuma explicação ou texto de introdução.`;

  const payload = {
    contents: [
      {
        parts: [
          { text: `Melhore esta ideia de variação fotográfica: "${baseVariation}"` },
        ],
      },
    ],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  const result = await fetchWithRetry(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const enhancedText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (enhancedText) return enhancedText.trim();
  throw new Error('A API não retornou a melhoria.');
};

/**
 * Chama o modelo de geração/edição de imagem com múltiplas tentativas em caso de falha.
 * @param {object} payload
 * @param {number} totalAttempts
 * @returns {Promise<string>}
 */
const generateImageWithRetry = async (payload, totalAttempts = 3) => {
  let lastError;
  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    try {
      const apiUrl = '/api/gemini?mode=image';

      const result = await fetchWithRetry(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const base64Data = result?.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData
      )?.inlineData?.data;

      if (base64Data) {
        return `data:image/png;base64,${base64Data}`;
      }

      lastError = new Error('A API não retornou dados de imagem.');
    } catch (error) {
      lastError = error;
    }

    if (attempt < totalAttempts) {
      const delay = 2500 * Math.pow(2, attempt - 1);
      await new Promise((res) => setTimeout(res, delay));
    }
  }
  throw new Error(
    `A geração de imagem falhou após ${totalAttempts} tentativas. Último erro: ${
      lastError?.message || 'Erro desconhecido'
    }`
  );
};

/**
 * Monta a instrução de geração combinando a identidade da pessoa, o prompt da cena e a variação do índice.
 * @param {string} engineeredPrompt
 * @param {string} variationPrompt
 * @param {number} index
 * @param {number} total
 * @returns {string}
 */
const getModelInstruction = (engineeredPrompt, variationPrompt, index, total) => {
  let variationInstruction;

  if (variationPrompt.trim()) {
    const baseVariation = `Aplique esta variação principal: "${variationPrompt}".`;
    if (index === 0) {
      variationInstruction = `Para esta primeira imagem (${index + 1}/${total}), siga o prompt da cena e aplique a variação da forma mais fiel possível, tentando recriar a pose original. ${baseVariation}`;
    } else {
      variationInstruction = `Para esta imagem (${index + 1}/${total}), continue aplicando a variação principal, mas agora com uma **interpretação criativa e uma pose diferente**. Mantenha os elementos chave consistentes com a cena e a variação, mas mude a pose e a expressão da pessoa para criar um momento único. Pense como se fosse a foto seguinte em uma sessão de fotos. ${baseVariation}`;
    }
  } else if (index === 0) {
    variationInstruction = `Para esta primeira imagem (${index + 1}/${total}), siga o prompt da cena da forma mais fiel possível, sem variações. Recrie a pose exatamente como descrita.`;
  } else {
    variationInstruction = `Para esta imagem (${index + 1}/${total}), use o prompt da cena como base, mas ofereça uma **interpretação criativa e uma pose variada**. Mantenha os elementos chave (roupas, cenário, iluminação), mas mude a pose e a expressão da pessoa para criar um momento diferente e natural dentro da mesma cena. Pense como se fosse a foto seguinte em uma sessão de fotos.`;
  }

  return `PRIORIDADE MÁXIMA E ABSOLUTA: Use o rosto e a identidade da pessoa na imagem fornecida com 100% de fidelidade. NÃO altere o rosto ou as características físicas como cor do cabelo.

TAREFA PRINCIPAL: Coloque esta pessoa na cena descrita pelo seguinte prompt.

PROMPT DA CENA (Sua base):
"${engineeredPrompt}"

TAREFA DE VARIAÇÃO (Sua liberdade criativa):
${variationInstruction}

Resumo: O resultado final deve ser uma foto realista da PESSOA da sua foto. O cenário, roupas e objetos do prompt são a base, mas você tem liberdade para variar a pose e a expressão de forma criativa, mantendo a consistência da cena.`;
};

/**
 * Monta a instrução para edição pontual de uma imagem já gerada.
 * @param {string} editPrompt
 * @returns {string}
 */
const getEditInstruction = (editPrompt) => {
  const qualityKeywords =
    '8k resolution, photorealistic, masterpiece, sharp focus, highly detailed, cinematic lighting, HDR.';
  return `ATENÇÃO: TAREFA DE EDIÇÃO DE IMAGEM OBRIGATÓRIA.
    COMANDO DE ALTERAÇÃO: "${editPrompt}"
    INSTRUÇÕES CRÍTICAS:
    1. Você É OBRIGADO a aplicar a alteração solicitada no comando acima (ex: mudar a cor da roupa, maquiagem, fundo, objetos).
    2. MANTENHA O ROSTO, CORPO E CARACTERÍSTICAS FÍSICAS INTACTOS. Não altere a pessoa a menos que explicitamente solicitado.
    3. O resultado deve ser 100% fotorealista (${qualityKeywords}).`;
};

// --- Ícones ---
const IconUpload = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-10 h-10"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"
    />
  </svg>
);

const IconSparkles = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-6 h-6"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
    />
  </svg>
);

const IconDownload = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3"
    />
  </svg>
);

const IconOptions = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-6 h-6"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 6.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 12.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 18.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z"
    />
  </svg>
);

const IconCopy = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75"
    />
  </svg>
);

const IconCheck = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2.5}
    stroke="currentColor"
    className="w-5 h-5 text-red-400"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="m4.5 12.75 6 6 9-13.5"
    />
  </svg>
);

const IconCaption = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M8.625 9.75a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375m-13.5 3.01c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443H21.5a.75.75 0 0 0 .75-.75V10.5a.75.75 0 0 0-.75-.75h-2.344M12 9.75V4.875c0-.621-.504-1.125-1.125-1.125H4.125A.75.75 0 0 0 3.375 4.5v10.322c0 .414.336.75.75.75h5.36l.24 1.144A4.186 4.186 0 0 1 12 15.75Z"
    />
  </svg>
);

const IconBook = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"
    />
  </svg>
);

const IconEdit = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.626a4.875 4.875 0 0 1-1.403-1.403l-.001-.001 4.43-4.43c.48-.48.73-.533 1.196 1.196 0 0 0 0 0 0l2.058-2.45Z"
    />
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M19.5 7.125 16.862 4.487l-4.43 4.43a4.875 4.875 0 0 0-1.403 1.403c.001.001 0 0 0 0 .533.47.533.717 0 1.197l-4.43 4.43a1.875 1.875 0 0 1-2.652-2.652L8.582 7.125 19.5 7.125Z"
    />
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10"
    />
  </svg>
);

const IconX = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2.5}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M6 18 18 6M6 6l12 12"
    />
  </svg>
);

// --- Componentes de Interface ---

const Button = ({ children, onClick, disabled, primary = false, className = '' }) => {
  const baseClass =
    'px-6 py-2 rounded-md font-bold uppercase tracking-wider transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed shadow-md';
  const themeClass = primary
    ? 'bg-gradient-to-r from-red-700 via-red-600 to-red-900 bg-[length:200%_auto] animate-[gradient-text-flow_3s_ease_infinite] text-white shadow-xl shadow-red-900/50 border-none hover:scale-105 hover:shadow-red-600/30'
    : 'bg-neutral-950 border border-red-900/60 text-red-100 hover:bg-red-950/60 hover:text-white';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${baseClass} ${themeClass} ${className}`}
    >
      {children}
    </button>
  );
};

const ImageUploader = ({ image, onImageUpload, title, isUploading }) => {
  const fileInputRef = useRef(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const handleFileSelect = useCallback(
    (e) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        onImageUpload(files[0]);
      }
      if (e.target) {
        e.target.value = '';
      }
    },
    [onImageUpload]
  );

  const handleDragEnter = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingOver(false);
      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        const file = files[0];
        if (file.type.startsWith('image/')) {
          onImageUpload(file);
        }
      }
    },
    [onImageUpload]
  );

  return (
    <div className="p-4 md:p-0">
      <h2 className="text-2xl font-bold uppercase mb-4 text-white">{title}</h2>
      <div
        className={`w-full aspect-square border-4 border-dashed rounded-xl flex items-center justify-center cursor-pointer transition-all duration-300 bg-[#000000] overflow-hidden shadow-inner shadow-black ${
          isDraggingOver
            ? 'border-red-500 scale-105'
            : 'border-red-900/60 hover:border-red-600'
        }`}
        onClick={() => !image && fileInputRef.current && fileInputRef.current.click()}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        {isUploading ? (
          <div className="flex flex-col items-center">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
            <p className="text-gray-300 font-bold uppercase mt-4">ENVIANDO...</p>
          </div>
        ) : image ? (
          <img src={image} alt="PREVIEW" className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center justify-center p-6 text-center text-red-500/70 pointer-events-none">
            <IconUpload />
            <p className="mt-4 text-lg font-bold uppercase text-gray-200">
              {isDraggingOver ? 'SOLTE PARA ENVIAR' : 'CLIQUE OU ARRASTE UMA IMAGEM'}
            </p>
          </div>
        )}
      </div>
      {image && !isUploading && (
        <Button
          onClick={() => fileInputRef.current && fileInputRef.current.click()}
          className="w-full mt-4"
          primary={false}
        >
          TROCAR IMAGEM
        </Button>
      )}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        accept="image/png, image/jpeg"
        className="hidden"
      />
    </div>
  );
};

const PhotoDisplay = ({
  imageUrl,
  onZoom,
  onDownload,
  onRegenerate,
  onGenerateCaption,
  caption,
  captionLoading,
  onGenerateStory,
  story,
  storyLoading,
  onEdit,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const menuRef = useRef(null);
  const downloadMenuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
      if (
        downloadMenuRef.current &&
        !downloadMenuRef.current.contains(event.target)
      ) {
        setIsDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleEditSubmit = () => {
    if (editPrompt.trim()) {
      onEdit(editPrompt);
      setIsEditing(false);
      setEditPrompt('');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="relative group bg-[#000000] rounded-xl shadow-lg shadow-black transition-all duration-300 hover:shadow-2xl hover:scale-[1.03] hover:shadow-red-900/40 border border-red-900/50 flex flex-col h-full font-bold uppercase"
    >
      <div
        className="rounded-t-xl overflow-hidden cursor-zoom-in relative"
        onClick={() => !isEditing && onZoom(imageUrl)}
      >
        <img src={imageUrl} alt="IMAGEM GERADA" className="w-full h-auto" />

        <AnimatePresence>
          {isEditing && (
            <motion.div
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              className="absolute bottom-0 left-0 right-0 p-3 bg-[#000000]/95 border-t border-red-600 z-20"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-xs font-bold uppercase text-red-400 mb-1">
                O QUE VOCÊ QUER ALTERAR NESTA IMAGEM?
              </p>
              <textarea
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                placeholder="EX: MUDE A COR DA ROUPA PARA VERMELHO..."
                className="w-full bg-neutral-950 text-white font-bold uppercase text-sm rounded p-2 mb-2 border border-red-900/60 focus:border-red-500 outline-none resize-none"
                rows={2}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="p-1.5 bg-neutral-900 rounded text-white hover:bg-neutral-800 border border-red-900/40"
                  aria-label="CANCELAR EDIÇÃO"
                >
                  <IconX />
                </button>
                <button
                  type="button"
                  onClick={handleEditSubmit}
                  className="p-1.5 bg-gradient-to-r from-red-700 to-red-600 rounded text-white hover:opacity-90"
                  aria-label="CONFIRMAR EDIÇÃO"
                >
                  <IconCheck />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsEditing(!isEditing)}
          className="p-2 rounded-full bg-[#000000]/85 text-white hover:bg-red-600 transition-colors shadow-lg border border-red-900/50"
          title="EDITAR DETALHES"
        >
          <IconEdit />
        </button>

        <div className="relative" ref={downloadMenuRef}>
          <button
            type="button"
            onClick={() => setIsDownloadMenuOpen(!isDownloadMenuOpen)}
            className="p-2 rounded-full bg-[#000000]/85 text-white hover:bg-red-600 transition-colors shadow-lg border border-red-900/50"
            title="BAIXAR"
          >
            <IconDownload />
          </button>
          {isDownloadMenuOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="absolute right-0 top-12 mt-2 w-44 bg-[#000000] rounded-lg shadow-2xl ring-1 ring-red-600/60 text-white font-bold uppercase text-sm flex flex-col p-1 z-50"
            >
              <div className="px-3 py-2 text-xs font-bold text-red-400 uppercase border-b border-red-900/40 mb-1">
                ESCOLHA O TAMANHO
              </div>
              <button
                type="button"
                onClick={() => {
                  onDownload(null);
                  setIsDownloadMenuOpen(false);
                }}
                className="text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors"
              >
                ORIGINAL
              </button>
              <button
                type="button"
                onClick={() => {
                  onDownload('1:1');
                  setIsDownloadMenuOpen(false);
                }}
                className="text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors"
              >
                1:1 (QUADRADO)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDownload('2:3');
                  setIsDownloadMenuOpen(false);
                }}
                className="text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors"
              >
                2:3 (RETRATO)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDownload('4:5');
                  setIsDownloadMenuOpen(false);
                }}
                className="text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors"
              >
                4:5 (FEED)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDownload('9:16');
                  setIsDownloadMenuOpen(false);
                }}
                className="text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors"
              >
                9:16 (STORIES)
              </button>
            </motion.div>
          )}
        </div>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="p-2 rounded-full bg-[#000000]/85 text-white hover:bg-red-600 transition-colors shadow-lg border border-red-900/50"
            aria-label="OPÇÕES"
          >
            <IconOptions />
          </button>
          {isMenuOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.1 }}
              className="absolute right-0 top-12 mt-2 w-52 origin-top-right bg-[#000000] rounded-lg shadow-2xl ring-1 ring-red-600/60 text-white font-bold uppercase text-sm flex flex-col p-1 z-50"
            >
              <button
                type="button"
                onClick={() => {
                  onRegenerate();
                  setIsMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors"
              >
                REFAZER
              </button>

              <button
                type="button"
                onClick={() => {
                  onGenerateCaption();
                  setIsMenuOpen(false);
                }}
                disabled={captionLoading}
                className="w-full text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 rounded-md transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <IconCaption />
                {captionLoading ? 'GERANDO...' : 'GERAR LEGENDA'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onGenerateStory();
                  setIsMenuOpen(false);
                }}
                disabled={storyLoading}
                className="w-full text-left px-3 py-2 font-bold uppercase hover:bg-red-600/30 text-red-400 rounded-md transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <IconBook />
                {storyLoading ? 'ESCREVENDO...' : 'CRIAR HISTÓRIA ✨'}
              </button>
            </motion.div>
          )}
        </div>
      </div>

      <div className="flex-grow">
        {(caption || captionLoading) && (
          <div className="p-4 pt-4 border-t border-red-900/40">
            {captionLoading ? (
              <div className="flex items-center gap-2 text-sm font-bold uppercase text-gray-300">
                <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-red-600" />
                <span>GERANDO LEGENDA...</span>
              </div>
            ) : (
              <div>
                <p className="text-xs text-red-500 uppercase tracking-wider font-bold mb-1 flex items-center gap-1">
                  <IconCaption /> LEGENDA
                </p>
                <p className="text-gray-200 font-bold uppercase text-sm whitespace-pre-wrap">
                  {caption}
                </p>
              </div>
            )}
          </div>
        )}

        {(story || storyLoading) && (
          <div className="p-4 pt-4 border-t border-red-900/40 bg-neutral-950 rounded-b-xl">
            {storyLoading ? (
              <div className="flex items-center gap-2 text-sm font-bold uppercase text-red-400">
                <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-red-500" />
                <span>ESCREVENDO UMA HISTÓRIA...</span>
              </div>
            ) : (
              <div>
                <p className="text-xs text-red-500 uppercase tracking-wider font-bold mb-1 flex items-center gap-1">
                  <IconBook /> HISTÓRIA DA FOTO
                </p>
                <p className="text-gray-200 font-bold uppercase text-sm whitespace-pre-wrap italic leading-relaxed border-l-2 border-red-600 pl-3">
                  {story}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};

const LoadingCard = ({ text = 'GERANDO...' }) => (
  <div className="bg-[#000000] rounded-xl shadow-md relative aspect-[3/4] border border-red-900/40">
    <div className="animate-pulse bg-neutral-950 rounded-xl w-full h-full" />
    <div className="absolute inset-0 flex flex-col items-center justify-center">
      <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600 mb-3" />
      <span className="text-gray-200 text-sm font-bold uppercase">{text}</span>
    </div>
  </div>
);

const ErrorCard = ({ onRegenerate }) => (
  <div className="relative transition-all duration-500 ease-in-out group bg-[#000000] rounded-xl shadow-md aspect-[3/4]">
    <div className="flex flex-col items-center justify-center text-center p-4 rounded-xl bg-neutral-950 border-2 border-dashed border-red-600/60 w-full h-full">
      <p className="text-red-500 font-bold uppercase mb-4">A GERAÇÃO FALHOU</p>
      {onRegenerate && (
        <Button onClick={onRegenerate} primary>
          TENTAR NOVAMENTE
        </Button>
      )}
    </div>
  </div>
);

const ErrorNotification = ({ message, onDismiss }) => {
  if (!message) return null;
  return (
    <div
      className="fixed top-5 left-1/2 z-50 w-full max-w-md p-4 bg-[#000000] border-2 border-red-600 text-white font-bold uppercase rounded-lg shadow-2xl shadow-red-950/60 flex items-center justify-between animate-fade-in-down"
      style={{ transform: 'translateX(-50%)' }}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="p-1 rounded-full hover:bg-red-950 transition-colors ml-4 text-red-400"
        aria-label="FECHAR ERRO"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
};

const ImageZoomModal = ({ imageUrl, onClose }) => {
  if (!imageUrl) return null;
  return (
    <div
      className="fixed inset-0 bg-[#000000]/95 z-50 flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="relative"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={imageUrl}
          alt="VISUALIZAÇÃO AMPLIADA"
          className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg shadow-2xl shadow-red-900/50 border border-red-900/40"
        />
        <button
          type="button"
          onClick={onClose}
          className="absolute top-0 right-0 -m-3 p-2 rounded-full bg-[#000000] text-white hover:bg-red-600 transition-colors border border-red-800"
          aria-label="FECHAR ZOOM"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            className="w-7 h-7"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 18 18 6M6 6l12 12"
            />
          </svg>
        </button>
      </motion.div>
    </div>
  );
};

// --- Componente Principal ---

const App = () => {
  const [sceneImage, setSceneImage] = useState(null);
  const [personImage, setPersonImage] = useState(null);
  const [generatedImages, setGeneratedImages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [error, setError] = useState(null);
  const [isUploading, setIsUploading] = useState({ scene: false, person: false });
  const [zoomedImage, setZoomedImage] = useState(null);
  const [variationPrompt, setVariationPrompt] = useState('');
  const [isEnhancingVariation, setIsEnhancingVariation] = useState(false);
  const [numberOfImages, setNumberOfImages] = useState(3);
  const [engineeredPrompt, setEngineeredPrompt] = useState('');
  const [isPromptCopied, setIsPromptCopied] = useState(false);
  const [promptState, setPromptState] = useState('idle');
  const resultsRef = useRef(null);

  const handleImageUpload = useCallback(async (type, file) => {
    if (file) {
      setIsUploading((prev) => ({ ...prev, [type]: true }));
      setError(null);
      try {
        const base64Image = await toBase64(file);
        if (type === 'scene') {
          setSceneImage(base64Image);
          setEngineeredPrompt('');
          setPromptState('idle');
          setGeneratedImages([]);
        }
        if (type === 'person') {
          setPersonImage(base64Image);
        }
      } catch (err) {
        setError('NÃO FOI POSSÍVEL PROCESSAR O ARQUIVO. TENTE OUTRO.');
      } finally {
        setIsUploading((prev) => ({ ...prev, [type]: false }));
      }
    }
  }, []);

  const handleCopyPrompt = () => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = engineeredPrompt;
      textArea.style.position = 'fixed';
      textArea.style.top = '0';
      textArea.style.left = '0';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setIsPromptCopied(true);
      setTimeout(() => setIsPromptCopied(false), 2000);
    } catch (err) {
      setError('NÃO FOI POSSÍVEL COPIAR O PROMPT PARA A ÁREA DE TRANSFERÊNCIA.');
    }
  };

  const handleAnalyzeClick = async () => {
    if (!sceneImage) {
      setError('POR FAVOR, ENVIE A FOTO DE REFERÊNCIA PRIMEIRO.');
      return;
    }
    setPromptState('generating');
    setError(null);
    setEngineeredPrompt('');
    setLoadingMessage('ANALISANDO A FOTO DE REFERÊNCIA...');

    try {
      const prompt = await generatePromptFromImage(sceneImage);
      setEngineeredPrompt(prompt);
      setPromptState('generated');
    } catch (err) {
      setError(
        (err.message || 'NÃO FOI POSSÍVEL ANALISAR A IMAGEM.').toUpperCase()
      );
      setPromptState('idle');
    } finally {
      setLoadingMessage('');
    }
  };

  const handleEnhanceVariationClick = async () => {
    if (!variationPrompt.trim()) return;
    setIsEnhancingVariation(true);
    setError(null);
    try {
      const enhanced = await enhanceVariationPrompt(variationPrompt);
      setVariationPrompt(enhanced.toUpperCase());
    } catch (err) {
      setError('FALHA AO MELHORAR A VARIAÇÃO.');
    } finally {
      setIsEnhancingVariation(false);
    }
  };

  const regenerateImageAtIndex = async (index) => {
    if (!engineeredPrompt || !personImage) {
      setError('NÃO FOI POSSÍVEL REFAZER. TENTE GERAR O CONJUNTO NOVAMENTE.');
      return;
    }

    setGeneratedImages((prev) =>
      prev.map((img, i) =>
        i === index ? { status: 'pending', loadingText: 'REFAZENDO...' } : img
      )
    );

    try {
      const personImageWithoutPrefix = personImage.includes(',')
        ? personImage.split(',')[1]
        : personImage;
      const modelInstruction = getModelInstruction(
        engineeredPrompt,
        variationPrompt,
        index,
        numberOfImages
      );
      const payload = {
        contents: [
          {
            parts: [
              { text: modelInstruction },
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: personImageWithoutPrefix,
                },
              },
            ],
          },
        ],
      };
      const imageUrl = await generateImageWithRetry(payload);
      setGeneratedImages((prev) =>
        prev.map((img, i) =>
          i === index
            ? {
                status: 'success',
                imageUrl,
                caption: '',
                captionLoading: false,
                story: '',
                storyLoading: false,
              }
            : img
        )
      );
    } catch (err) {
      setGeneratedImages((prev) =>
        prev.map((img, i) => (i === index ? { status: 'failed' } : img))
      );
    }
  };

  const handleEditImage = async (index, editInstructions) => {
    const originalImg = generatedImages[index];
    if (!originalImg || !originalImg.imageUrl) return;

    setGeneratedImages((prev) =>
      prev.map((img, i) =>
        i === index
          ? { ...img, status: 'pending', loadingText: 'APLICANDO EDIÇÃO...' }
          : img
      )
    );

    try {
      let base64Input = originalImg.imageUrl;
      if (originalImg.imageUrl.startsWith('blob:')) {
        base64Input = await urlToBase64(originalImg.imageUrl);
      }
      const imageWithoutPrefix = base64Input.includes(',')
        ? base64Input.split(',')[1]
        : base64Input;

      const editInstruction = getEditInstruction(editInstructions);
      const payload = {
        contents: [
          {
            parts: [
              { text: editInstruction },
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: imageWithoutPrefix,
                },
              },
            ],
          },
        ],
      };

      const newImageUrl = await generateImageWithRetry(payload);
      const newImageObj = {
        ...originalImg,
        status: 'success',
        imageUrl: newImageUrl,
      };
      setGeneratedImages((prev) =>
        prev.map((img, i) => (i === index ? newImageObj : img))
      );
    } catch (err) {
      setError('FALHA AO EDITAR A IMAGEM. TENTE NOVAMENTE.');
      setGeneratedImages((prev) =>
        prev.map((img, i) =>
          i === index ? { ...originalImg, status: 'success' } : img
        )
      );
    }
  };

  const handleGenerateCaption = async (index) => {
    const imageToCaption = generatedImages[index];
    if (!imageToCaption || !imageToCaption.imageUrl || imageToCaption.captionLoading)
      return;

    setGeneratedImages((prev) =>
      prev.map((img, i) =>
        i === index ? { ...img, captionLoading: true, caption: '' } : img
      )
    );

    try {
      let base64Input = imageToCaption.imageUrl;
      if (imageToCaption.imageUrl.startsWith('blob:')) {
        base64Input = await urlToBase64(imageToCaption.imageUrl);
      }
      const caption = await generateCaptionForImage(base64Input);
      setGeneratedImages((prev) =>
        prev.map((img, i) =>
          i === index
            ? { ...img, captionLoading: false, caption: caption.toUpperCase() }
            : img
        )
      );
    } catch (err) {
      setGeneratedImages((prev) =>
        prev.map((img, i) =>
          i === index
            ? { ...img, captionLoading: false, caption: 'FALHA AO GERAR LEGENDA.' }
            : img
        )
      );
    }
  };

  const handleGenerateStory = async (index) => {
    const imageToStory = generatedImages[index];
    if (!imageToStory || !imageToStory.imageUrl || imageToStory.storyLoading)
      return;

    setGeneratedImages((prev) =>
      prev.map((img, i) =>
        i === index ? { ...img, storyLoading: true, story: '' } : img
      )
    );

    try {
      let base64Input = imageToStory.imageUrl;
      if (imageToStory.imageUrl.startsWith('blob:')) {
        base64Input = await urlToBase64(imageToStory.imageUrl);
      }
      const story = await generateStoryForImage(base64Input);
      setGeneratedImages((prev) =>
        prev.map((img, i) =>
          i === index
            ? { ...img, storyLoading: false, story: story.toUpperCase() }
            : img
        )
      );
    } catch (err) {
      setGeneratedImages((prev) =>
        prev.map((img, i) =>
          i === index
            ? { ...img, storyLoading: false, story: 'FALHA AO GERAR A HISTÓRIA.' }
            : img
        )
      );
    }
  };

  const handleGenerateClick = async () => {
    if (!engineeredPrompt || !personImage) {
      setError('POR FAVOR, ANALISE A CENA E ENVIE SUA FOTO PARA COMEÇAR.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setGeneratedImages(
      Array(numberOfImages).fill({
        status: 'pending',
        loadingText: 'INICIANDO...',
        caption: '',
        captionLoading: false,
        story: '',
        storyLoading: false,
      })
    );

    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);

    try {
      const personImageWithoutPrefix = personImage.includes(',')
        ? personImage.split(',')[1]
        : personImage;

      const generationPromises = Array(numberOfImages)
        .fill(null)
        .map((_, i) => {
          return (async () => {
            try {
              setGeneratedImages((prev) =>
                prev.map((img, idx) =>
                  idx === i ? { ...img, loadingText: 'RENDERIZANDO...' } : img
                )
              );

              const modelInstruction = getModelInstruction(
                engineeredPrompt,
                variationPrompt,
                i,
                numberOfImages
              );
              const payload = {
                contents: [
                  {
                    parts: [
                      { text: modelInstruction },
                      {
                        inlineData: {
                          mimeType: 'image/png',
                          data: personImageWithoutPrefix,
                        },
                      },
                    ],
                  },
                ],
              };
              const imageUrl = await generateImageWithRetry(payload);
              return {
                status: 'success',
                imageUrl,
                caption: '',
                captionLoading: false,
                story: '',
                storyLoading: false,
              };
            } catch (err) {
              return { status: 'failed' };
            }
          })();
        });

      for (let i = 0; i < generationPromises.length; i++) {
        setLoadingMessage(`GERANDO FOTO ${i + 1} DE ${numberOfImages}...`);
        const result = await generationPromises[i];
        setGeneratedImages((prev) =>
          prev.map((img, index) => (index === i ? result : img))
        );
      }
    } catch (err) {
      setError(
        (err.message || 'OCORREU UM ERRO INESPERADO.').toUpperCase()
      );
      setGeneratedImages([]);
    } finally {
      setIsLoading(false);
      setLoadingMessage('');
    }
  };

  const handleDownload = async (imageUrl, aspectRatio = null) => {
    try {
      setError(null);
      if (aspectRatio) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = imageUrl;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        let srcW = img.width;
        let srcH = img.height;
        let srcX = 0;
        let srcY = 0;
        const [rw, rh] = aspectRatio.split(':').map(Number);
        const targetRatio = rw / rh;
        const currentRatio = srcW / srcH;

        if (currentRatio > targetRatio) {
          srcW = srcH * targetRatio;
          srcX = (img.width - srcW) / 2;
        } else {
          srcH = srcW / targetRatio;
          srcY = (img.height - srcH) / 2;
        }

        canvas.width = srcW;
        canvas.height = srcH;
        ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, 'image/png')
        );

        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `BLACKE-${aspectRatio.replace(':', 'x')}-${Date.now()}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
      } else {
        const response = await fetch(imageUrl);
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `BLACKE-Original-${Date.now()}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      setError(
        "FALHA NO DOWNLOAD. TENTE CLICAR COM O BOTÃO DIREITO E 'SALVAR IMAGEM'."
      );
    }
  };

  const handleStartOver = () => {
    setSceneImage(null);
    setPersonImage(null);
    setGeneratedImages([]);
    setError(null);
    setVariationPrompt('');
    setNumberOfImages(3);
    setEngineeredPrompt('');
    setPromptState('idle');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const progress =
    generatedImages.length > 0
      ? (generatedImages.filter((img) => img.status !== 'pending').length /
          generatedImages.length) *
        100
      : 0;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Inter:wght@700;800;900&display=swap');
        html, body, #root {
          background-color: #000000 !important;
          font-family: 'Inter', sans-serif;
          font-weight: 700;
          text-transform: uppercase;
        }
        .font-caveat {
          font-family: 'Caveat', cursive;
          text-transform: uppercase;
        }
        @keyframes gradient-text-flow {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes fade-in-down {
          0% { opacity: 0; transform: translateY(-20px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in-down {
          animation: fade-in-down 0.5s ease-out forwards;
        }
        @keyframes fade-in {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        .animate-fade-in {
          animation: fade-in 0.3s ease-out forwards;
        }
      `}</style>

      <ImageZoomModal imageUrl={zoomedImage} onClose={() => setZoomedImage(null)} />

      <div className="bg-[#000000] text-white font-bold uppercase min-h-screen flex flex-col items-center pb-20 w-full overflow-x-hidden">
        <ErrorNotification message={error} onDismiss={() => setError(null)} />

        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <header className="my-12 relative text-center">
            <h1 className="text-5xl md:text-7xl font-black tracking-tight uppercase bg-clip-text text-transparent bg-gradient-to-r from-red-500 via-red-600 to-red-800 bg-[length:200%_auto] animate-[gradient-text-flow_3s_ease_infinite] mx-auto">
              BLACKE
            </h1>
            <p className="mt-4 text-2xl md:text-4xl text-white font-black uppercase tracking-[0.15em] drop-shadow-lg">
              COPIADORES DE CENA
            </p>
            <p className="mt-4 text-lg font-bold uppercase text-gray-300 max-w-3xl mx-auto">
              SUBSTITUA A PESSOA DE UMA FOTO DE REFERÊNCIA POR VOCÊ, COPIANDO O CENÁRIO, AS ROUPAS E A POSE.
            </p>
          </header>

          <main>
            <div className="bg-[#000000] p-4 sm:p-8 rounded-2xl shadow-2xl shadow-black border border-red-900/50 mb-16">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                <ImageUploader
                  image={sceneImage}
                  onImageUpload={(file) => handleImageUpload('scene', file)}
                  title="1. FOTO DE REFERÊNCIA (POSE E ESTILO)"
                  isUploading={isUploading.scene}
                />
                <ImageUploader
                  image={personImage}
                  onImageUpload={(file) => handleImageUpload('person', file)}
                  title="2. SUA FOTO"
                  isUploading={isUploading.person}
                />

                {promptState === 'generated' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="lg:col-span-2 mt-4 px-4 md:px-0"
                  >
                    <label
                      htmlFor="engineered-prompt"
                      className="block text-sm font-bold uppercase text-red-400 mb-2"
                    >
                      PROMPT GERADO (EDITÁVEL)
                    </label>
                    <div className="relative">
                      <textarea
                        id="engineered-prompt"
                        value={engineeredPrompt}
                        onChange={(e) => setEngineeredPrompt(e.target.value)}
                        rows={5}
                        className="w-full bg-neutral-950 border border-red-900/60 rounded-lg py-2 px-4 focus:outline-none focus:ring-2 focus:ring-red-600 text-white font-mono font-bold uppercase text-sm shadow-inner resize-y"
                        placeholder="O PROMPT GERADO PELA IA APARECERÁ AQUI..."
                      />
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        className="absolute top-3 right-3 p-2 rounded-md bg-neutral-900 hover:bg-red-700 transition-colors text-white border border-red-900/40"
                        aria-label="COPIAR PROMPT"
                      >
                        {isPromptCopied ? <IconCheck /> : <IconCopy />}
                      </button>
                    </div>
                  </motion.div>
                )}
              </div>

              <div className="mt-10 border-t border-red-900/40 pt-8 px-4 md:px-0">
                <h2 className="text-lg sm:text-2xl font-bold uppercase mb-4 text-white whitespace-nowrap">
                  3. DETALHES E VARIAÇÕES
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div>
                    <label
                      htmlFor="variation-prompt"
                      className="text-sm font-bold uppercase text-gray-300 mb-2 flex justify-between items-end"
                    >
                      <span>IDEIAS PARA VARIAÇÕES (OPCIONAL)</span>
                      {variationPrompt.trim() && (
                        <button
                          type="button"
                          onClick={handleEnhanceVariationClick}
                          disabled={isEnhancingVariation}
                          className="text-xs text-red-400 font-bold uppercase hover:text-red-300 transition-colors flex items-center gap-1 bg-red-950/60 border border-red-800/50 px-2 py-1 rounded"
                        >
                          {isEnhancingVariation ? (
                            <span className="flex items-center gap-1">
                              <div className="animate-spin rounded-full h-3 w-3 border-t-2 border-b-2 border-red-500" />
                              MELHORANDO...
                            </span>
                          ) : (
                            '✨ MELHORAR'
                          )}
                        </button>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        id="variation-prompt"
                        placeholder="EX: MUDAR COR DA CAMISA PARA VERMELHO, NOITE..."
                        value={variationPrompt}
                        onChange={(e) => setVariationPrompt(e.target.value)}
                        className="w-full bg-neutral-950 border border-red-900/60 rounded-lg py-2 px-4 focus:outline-none focus:ring-2 focus:ring-red-600 text-white font-bold uppercase"
                      />
                    </div>
                    <p className="text-xs font-bold uppercase text-gray-400 mt-1">
                      DICA: ESCREVA ALGO SIMPLES E USE O BOTÃO &ldquo;✨ MELHORAR&rdquo; PARA QUE A IA ENRIQUEÇA A DESCRIÇÃO.
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="number-of-images"
                      className="block text-sm font-bold uppercase text-gray-300 mb-2"
                    >
                      NÚMERO DE FOTOS
                    </label>
                    <select
                      id="number-of-images"
                      value={numberOfImages}
                      onChange={(e) => setNumberOfImages(Number(e.target.value))}
                      className="w-full bg-neutral-950 border border-red-900/60 rounded-lg py-2 px-4 focus:outline-none focus:ring-2 focus:ring-red-600 text-white font-bold uppercase"
                    >
                      <option value={3}>3 FOTOS</option>
                      <option value={6}>6 FOTOS</option>
                      <option value={9}>9 FOTOS</option>
                      <option value={12}>12 FOTOS</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="mt-12 text-center px-4 md:px-0">
                {promptState !== 'generated' ? (
                  <Button
                    onClick={handleAnalyzeClick}
                    disabled={
                      !sceneImage || promptState === 'generating' || isUploading.scene
                    }
                    primary
                    className="text-lg px-12 py-4"
                  >
                    <div className="flex items-center gap-3">
                      {promptState === 'generating' ? (
                        <>
                          <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white" />
                          <span>{loadingMessage}</span>
                        </>
                      ) : (
                        <>
                          <IconSparkles />
                          <span>ANALISAR CENA</span>
                        </>
                      )}
                    </div>
                  </Button>
                ) : (
                  <Button
                    onClick={handleGenerateClick}
                    disabled={
                      !personImage || isLoading || isUploading.person
                    }
                    primary
                    className="text-lg px-12 py-4"
                  >
                    <div className="flex items-center gap-3">
                      {isLoading ? (
                        <>
                          <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white" />
                          <span>
                            {loadingMessage || `GERANDO... (${Math.round(progress)}%)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <IconSparkles />
                          <span>COPIAR CENA</span>
                        </>
                      )}
                    </div>
                  </Button>
                )}
              </div>
            </div>

            <div ref={resultsRef} className="px-4 md:px-0">
              {(isLoading || generatedImages.length > 0) && (
                <div className="mt-16">
                  <h2 className="text-3xl font-black uppercase text-white mb-8 text-center">
                    RESULTADOS
                  </h2>

                  {isLoading && (
                    <div className="w-full max-w-4xl mx-auto mb-8 text-center">
                      <div className="bg-neutral-950 rounded-full h-3 overflow-hidden shadow-md border border-red-900/40">
                        <motion.div
                          className="bg-gradient-to-r from-red-700 to-red-500 h-3 rounded-full"
                          initial={{ width: 0 }}
                          animate={{ width: `${progress}%` }}
                          transition={{ duration: 0.5 }}
                        />
                      </div>
                      <p className="text-gray-300 font-bold uppercase mt-4 text-sm">
                        {loadingMessage || 'POR FAVOR, AGUARDE.'}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10 mt-8 items-start">
                    {generatedImages.map((img, index) => {
                      switch (img.status) {
                        case 'success':
                          return (
                            <PhotoDisplay
                              key={index}
                              imageUrl={img.imageUrl}
                              onZoom={setZoomedImage}
                              onDownload={(ratio) =>
                                handleDownload(img.imageUrl, ratio)
                              }
                              onRegenerate={() => regenerateImageAtIndex(index)}
                              caption={img.caption}
                              captionLoading={img.captionLoading}
                              onGenerateCaption={() => handleGenerateCaption(index)}
                              story={img.story}
                              storyLoading={img.storyLoading}
                              onGenerateStory={() => handleGenerateStory(index)}
                              onEdit={(text) => handleEditImage(index, text)}
                            />
                          );
                        case 'failed':
                          return (
                            <ErrorCard
                              key={index}
                              onRegenerate={() => regenerateImageAtIndex(index)}
                            />
                          );
                        case 'pending':
                        default:
                          return (
                            <LoadingCard key={index} text={img.loadingText} />
                          );
                      }
                    })}
                  </div>
                </div>
              )}

              {!isLoading &&
                generatedImages.length > 0 &&
                generatedImages.every((img) => img.status !== 'pending') && (
                  <div className="text-center mt-16 mb-12 flex justify-center gap-6">
                    <Button onClick={handleStartOver} primary={false}>
                      COMEÇAR DE NOVO
                    </Button>
                  </div>
                )}
            </div>

            <footer className="w-full text-center py-8 border-t border-red-900/40 mt-16 flex flex-col items-center gap-3">
              <p className="text-red-500 font-bold uppercase text-sm">
                BLACKE © {new Date().getFullYear()}
              </p>
            </footer>
          </main>
        </div>
      </div>
    </>
  );
};

export default App;
