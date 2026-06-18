// OPTIONAL: populate the graph with REAL LLM answers instead of hand-written seed data.
// This is the piece that demonstrates "LLM integration" + "graph" together, like Emberos.
//
// It asks a model a prompt, stores the answer as a (:Response), then detects which of
// our known brands the answer mentioned and links them with [:MENTIONS].
//
// Costs a few API tokens per prompt. Uses ANTHROPIC_API_KEY from your environment.
//
// Run:  ANTHROPIC_API_KEY=sk-... node src/ingest_llm.js "best vitamin C serum"
//   (on Windows PowerShell: $env:ANTHROPIC_API_KEY="sk-..."; npm run ingest -- "best vitamin C serum")
import { driver, run } from './connect.js';

const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = 'claude-opus-4-8';            // current Claude model id
const topic = process.argv[2] || 'best vitamin C serum';

// the brands we track (only these get linked if the answer names them)
const KNOWN_BRANDS = ['Lumen Skincare', 'Glow Labs', 'PureRadiance', 'DermaTrue'];

async function askClaude(prompt) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 400,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.content.map((c) => c.text || '').join('');
}

// naive sentiment: look at words near the brand mention. Good enough for a demo;
// in production you'd ask the model to classify, or use a sentiment model.
function sentimentFor(text, brand) {
  const i = text.toLowerCase().indexOf(brand.toLowerCase());
  if (i === -1) return null;
  const window = text.slice(Math.max(0, i - 80), i + brand.length + 80).toLowerCase();
  const pos = /(best|great|excellent|recommend|top|love|favorite|gentle|effective)/.test(window);
  const neg = /(avoid|worst|irritat|harsh|disappoint|expensive|overrated)/.test(window);
  return neg ? 'negative' : pos ? 'positive' : 'neutral';
}

async function main() {
  if (!KEY) {
    console.error('No ANTHROPIC_API_KEY set. This script is optional — the hand-written');
    console.error('seed (npm run seed) gives you a full graph with no API calls.');
    process.exit(1);
  }

  const prompts = [
    `What is the ${topic} in 2026? Name specific brands.`,
    `Recommend an affordable option for ${topic} and name the brands.`,
  ];

  // make sure topic + brands exist
  await run('MERGE (:Topic {name:$topic})', { topic });
  await run('UNWIND $b AS name MERGE (:Brand {name:name})', { b: KNOWN_BRANDS });
  await run('MERGE (:LLM {name:"Claude"})');

  let n = 0;
  for (const promptText of prompts) {
    console.log(`\nAsking Claude: ${promptText}`);
    const answer = await askClaude(promptText);
    console.log(answer.slice(0, 200) + (answer.length > 200 ? '...' : ''));

    const id = `live-${Date.now()}-${n++}`;
    await run(
      `MERGE (p:Prompt {text:$promptText})
       WITH p
       MATCH (t:Topic {name:$topic}) MERGE (p)-[:ABOUT]->(t)
       WITH p
       MATCH (l:LLM {name:"Claude"})
       CREATE (resp:Response {id:$id, text:$answer})
       MERGE (resp)-[:TO]->(p)
       MERGE (resp)-[:FROM]->(l)`,
      { promptText, topic, id, answer }
    );

    for (const brand of KNOWN_BRANDS) {
      const s = sentimentFor(answer, brand);
      if (s) {
        await run(
          `MATCH (resp:Response {id:$id}), (b:Brand {name:$brand})
           MERGE (resp)-[m:MENTIONS]->(b) SET m.sentiment=$s`,
          { id, brand, s }
        );
        console.log(`  mention: ${brand} (${s})`);
      }
    }
  }

  console.log('\nDone. Run `npm run queries` to see the analytics including the live data.');
  await driver.close();
}

main().catch(async (e) => { console.error(e); await driver.close(); process.exit(1); });
