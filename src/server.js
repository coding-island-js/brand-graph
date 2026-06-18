// Tiny zero-dependency web server (Node built-ins only) that:
//   - serves the dashboard at  http://localhost:4000
//   - exposes /api/overview which runs the Cypher analytics and returns JSON
//     plus the raw nodes/edges so the page can draw the graph.
//
// Run:  npm run app   (after db:up + seed)
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { driver, run } from './connect.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = 4000;
const TOPIC = 'best vitamin C serum';

async function overview(topic) {
  const [shareOfPrompt, competitors, sentiment, gaps, nodes, edges] = await Promise.all([
    run(
      `MATCH (p:Prompt)-[:ABOUT]->(:Topic {name:$topic})
       WITH collect(DISTINCT p) AS prompts, count(DISTINCT p) AS total
       UNWIND prompts AS p
       MATCH (r:Response)-[:TO]->(p)
       MATCH (r)-[:MENTIONS]->(b:Brand)
       WITH b.name AS brand, b.isClient AS isClient, count(DISTINCT p) AS mentioned, total
       RETURN brand, isClient, mentioned, total,
              round(100.0 * mentioned / total, 1) AS pct
       ORDER BY pct DESC, brand`,
      { topic }
    ),
    run(
      `MATCH (r:Response)-[:MENTIONS]->(me:Brand {isClient:true})
       MATCH (r)-[:MENTIONS]->(other:Brand) WHERE other <> me
       RETURN other.name AS competitor, count(DISTINCT r) AS coMentions
       ORDER BY coMentions DESC`
    ),
    run(
      `MATCH (r:Response)-[m:MENTIONS]->(b:Brand)
       RETURN b.name AS brand, b.isClient AS isClient,
              sum(CASE WHEN m.sentiment='positive' THEN 1 ELSE 0 END) AS positive,
              sum(CASE WHEN m.sentiment='neutral'  THEN 1 ELSE 0 END) AS neutral,
              sum(CASE WHEN m.sentiment='negative' THEN 1 ELSE 0 END) AS negative
       ORDER BY brand`
    ),
    run(
      `MATCH (p:Prompt)-[:ABOUT]->(t:Topic)
       MATCH (r:Response)-[:TO]->(p)
       MATCH (r)-[:MENTIONS]->(comp:Brand)
       WHERE comp.isClient = false AND NOT (r)-[:MENTIONS]->(:Brand {isClient:true})
       RETURN t.name AS topic, p.text AS prompt,
              collect(DISTINCT comp.name) AS competitors
       ORDER BY topic`
    ),
    run(`MATCH (n) RETURN elementId(n) AS id, labels(n)[0] AS type,
                        coalesce(n.name, n.text, n.id) AS label, n.isClient AS isClient`),
    run(`MATCH (a)-[r]->(b)
         RETURN elementId(a) AS from, elementId(b) AS to, type(r) AS type, r.sentiment AS sentiment`),
  ]);
  return { topic, shareOfPrompt, competitors, sentiment, gaps, graph: { nodes, edges } };
}

const server = createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/overview')) {
      const data = await overview(TOPIC);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(data));
    }
    // serve the single page
    const html = await readFile(join(__dirname, '..', 'public', 'index.html'));
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('Error: ' + e.message + '\n\nIs Neo4j running and seeded? (npm run db:up && npm run seed)');
  }
});

server.listen(PORT, () => {
  console.log(`\n  Brand Perception Graph dashboard running:`);
  console.log(`  →  http://localhost:${PORT}\n`);
  console.log('  (Ctrl+C to stop)');
});

process.on('SIGINT', async () => { await driver.close(); process.exit(0); });
