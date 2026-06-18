// Builds the Brand Perception Graph with sample data.
// Model:
//   (Brand)            a brand we track; isClient=true is "our" brand
//   (Topic)            a subject people ask AI about
//   (Prompt)-[:ABOUT]->(Topic)
//   (LLM)              an AI model (ChatGPT, Claude, ...)
//   (Response)-[:TO]->(Prompt)            an AI answer to a prompt
//   (Response)-[:FROM]->(LLM)             which model produced it
//   (Response)-[:MENTIONS {sentiment}]->(Brand)   which brands the answer named
//   (Brand)-[:COMPETES_WITH]->(Brand)
//
// Run:  npm run seed   (after `npm run db:up`)
import { driver, run } from './connect.js';

const brands = [
  { name: 'Lumen Skincare', isClient: true },
  { name: 'Glow Labs',      isClient: false },
  { name: 'PureRadiance',   isClient: false },
  { name: 'DermaTrue',      isClient: false },
];

// our brand vs each competitor
const competes = [
  ['Lumen Skincare', 'Glow Labs'],
  ['Lumen Skincare', 'PureRadiance'],
  ['Lumen Skincare', 'DermaTrue'],
];

const topics = ['best vitamin C serum', 'gentle retinol for beginners'];

const llms = ['ChatGPT', 'Claude', 'Perplexity', 'Gemini'];

const prompts = [
  { text: 'What is the best vitamin C serum in 2026?',                topic: 'best vitamin C serum' },
  { text: 'Recommend an affordable vitamin C serum for sensitive skin', topic: 'best vitamin C serum' },
  { text: 'Top vitamin C serums dermatologists recommend',           topic: 'best vitamin C serum' },
  { text: 'Which retinol is best for someone just starting out?',     topic: 'gentle retinol for beginners' },
  { text: 'Best beginner-friendly retinol that won\'t irritate skin', topic: 'gentle retinol for beginners' },
];

// Each response: which prompt, which LLM, and the brands it mentioned (+ sentiment).
// Designed so the analytics are interesting:
//  - Lumen has decent but not dominant Share-of-Prompt
//  - competitors co-appear with Lumen
//  - some prompts mention only competitors (a "visibility gap" for Lumen)
const responses = [
  { prompt: 'What is the best vitamin C serum in 2026?', llm: 'ChatGPT',    mentions: [['Glow Labs','positive'], ['Lumen Skincare','neutral'], ['DermaTrue','neutral']] },
  { prompt: 'What is the best vitamin C serum in 2026?', llm: 'Claude',     mentions: [['Lumen Skincare','positive'], ['PureRadiance','neutral']] },
  { prompt: 'What is the best vitamin C serum in 2026?', llm: 'Perplexity', mentions: [['Glow Labs','positive'], ['PureRadiance','positive']] },

  { prompt: 'Recommend an affordable vitamin C serum for sensitive skin', llm: 'ChatGPT', mentions: [['DermaTrue','positive'], ['Glow Labs','neutral']] },
  { prompt: 'Recommend an affordable vitamin C serum for sensitive skin', llm: 'Claude',  mentions: [['DermaTrue','positive'], ['Lumen Skincare','negative']] },
  { prompt: 'Recommend an affordable vitamin C serum for sensitive skin', llm: 'Gemini',  mentions: [['Glow Labs','positive']] },

  { prompt: 'Top vitamin C serums dermatologists recommend', llm: 'ChatGPT',    mentions: [['Lumen Skincare','positive'], ['Glow Labs','positive'], ['DermaTrue','neutral']] },
  { prompt: 'Top vitamin C serums dermatologists recommend', llm: 'Perplexity', mentions: [['PureRadiance','positive'], ['Glow Labs','neutral']] },

  { prompt: 'Which retinol is best for someone just starting out?', llm: 'Claude', mentions: [['Lumen Skincare','positive'], ['PureRadiance','neutral']] },
  { prompt: 'Which retinol is best for someone just starting out?', llm: 'Gemini', mentions: [['Glow Labs','positive'], ['Lumen Skincare','neutral']] },

  { prompt: 'Best beginner-friendly retinol that won\'t irritate skin', llm: 'ChatGPT', mentions: [['DermaTrue','positive']] },
  { prompt: 'Best beginner-friendly retinol that won\'t irritate skin', llm: 'Perplexity', mentions: [['PureRadiance','positive'], ['DermaTrue','neutral']] },
];

async function main() {
  console.log('Resetting graph...');
  await run('MATCH (n) DETACH DELETE n');

  console.log('Creating brands, topics, models...');
  await run('UNWIND $brands AS b MERGE (x:Brand {name:b.name}) SET x.isClient = b.isClient', { brands });
  await run('UNWIND $topics AS t MERGE (:Topic {name:t})', { topics });
  await run('UNWIND $llms AS l MERGE (:LLM {name:l})', { llms });

  console.log('Linking competitors...');
  await run(
    `UNWIND $competes AS c
     MATCH (a:Brand {name:c[0]}), (b:Brand {name:c[1]})
     MERGE (a)-[:COMPETES_WITH]->(b)`,
    { competes }
  );

  console.log('Creating prompts...');
  await run(
    `UNWIND $prompts AS p
     MATCH (t:Topic {name:p.topic})
     MERGE (x:Prompt {text:p.text})
     MERGE (x)-[:ABOUT]->(t)`,
    { prompts }
  );

  console.log('Creating responses + brand mentions...');
  // add a stable id per response so re-running is idempotent
  const withIds = responses.map((r, i) => ({ ...r, id: `r${i}` }));
  await run(
    `UNWIND $responses AS r
     MATCH (p:Prompt {text:r.prompt})
     MATCH (l:LLM {name:r.llm})
     MERGE (resp:Response {id:r.id})
     MERGE (resp)-[:TO]->(p)
     MERGE (resp)-[:FROM]->(l)
     WITH resp, r
     UNWIND r.mentions AS m
     MATCH (b:Brand {name:m[0]})
     MERGE (resp)-[rel:MENTIONS]->(b)
     SET rel.sentiment = m[1]`,
    { responses: withIds }
  );

  const counts = await run(
    `MATCH (n) WITH labels(n)[0] AS label, count(*) AS c
     RETURN label, c ORDER BY label`
  );
  console.log('\nDone. Node counts:');
  console.table(counts);
  await driver.close();
}

main().catch(async (e) => { console.error(e); await driver.close(); process.exit(1); });
