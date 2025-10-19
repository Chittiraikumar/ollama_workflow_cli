import fetch from 'node-fetch';

const OLLAMA_API = process.env.OLLAMA_API_URL ?? 'http://127.0.0.1:11434/api/generate';

export async function callOllama(model, promptBody) {
  const body = {
    model,
    prompt: promptBody,
    stream: false
  };

  const res = await fetch(OLLAMA_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const txt = await res.text();
    const err = new Error(`Ollama API error ${res.status}: ${txt}`);
    err.status = res.status;
    err.body = txt;
    throw err;
  }

  const j = await res.json();
  return j?.response ?? j?.output ?? j?.choices?.[0]?.message?.content ?? JSON.stringify(j);
}
