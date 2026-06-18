// The valuable part: analytics that mirror Emberos's must-haves.
// Each query maps to a bullet in their job description (see README).
//
// Run:  npm run queries
import { driver, run } from './connect.js';

async function section(title, cypher, params = {}) {
  console.log('\n' + '='.repeat(70));
  console.log(title);
  console.log('='.repeat(70));
  const rows = await run(cypher, params);
  if (rows.length === 0) console.log('(no rows)');
  else console.table(rows);
}

async function main() {
  // 1) SHARE-OF-PROMPT — of all prompts about a topic, what % mention each brand?
  await section(
    '1. Share-of-Prompt for "best vitamin C serum"',
    `MATCH (p:Prompt)-[:ABOUT]->(:Topic {name:$topic})
     WITH collect(DISTINCT p) AS prompts, count(DISTINCT p) AS total
     UNWIND prompts AS p
     MATCH (r:Response)-[:TO]->(p)
     MATCH (r)-[:MENTIONS]->(b:Brand)
     WITH b.name AS brand, count(DISTINCT p) AS mentionedInPrompts, total
     RETURN brand, mentionedInPrompts, total,
            round(100.0 * mentionedInPrompts / total, 1) AS shareOfPromptPct
     ORDER BY shareOfPromptPct DESC`,
    { topic: 'best vitamin C serum' }
  );

  // 2) COMPETITOR MENTION DETECTION — who shows up in the same answers as our brand?
  await section(
    '2. Competitors co-mentioned with our brand (Lumen Skincare)',
    `MATCH (r:Response)-[:MENTIONS]->(me:Brand {isClient:true})
     MATCH (r)-[:MENTIONS]->(other:Brand)
     WHERE other <> me
     RETURN other.name AS competitor, count(DISTINCT r) AS coMentions
     ORDER BY coMentions DESC`
  );

  // 3) SENTIMENT — how is each brand talked about across all AI answers?
  await section(
    '3. Sentiment breakdown per brand',
    `MATCH (r:Response)-[m:MENTIONS]->(b:Brand)
     RETURN b.name AS brand,
            sum(CASE WHEN m.sentiment='positive' THEN 1 ELSE 0 END) AS positive,
            sum(CASE WHEN m.sentiment='neutral'  THEN 1 ELSE 0 END) AS neutral,
            sum(CASE WHEN m.sentiment='negative' THEN 1 ELSE 0 END) AS negative,
            count(*) AS totalMentions
     ORDER BY totalMentions DESC`
  );

  // 4) VISIBILITY GAPS — prompts where competitors appear but WE don't (where to optimize)
  await section(
    '4. Visibility gaps: prompts mentioning competitors but NOT us',
    `MATCH (p:Prompt)-[:ABOUT]->(t:Topic)
     MATCH (r:Response)-[:TO]->(p)
     MATCH (r)-[:MENTIONS]->(comp:Brand)
     WHERE comp.isClient = false
       AND NOT (r)-[:MENTIONS]->(:Brand {isClient:true})
     RETURN t.name AS topic, p.text AS prompt,
            collect(DISTINCT comp.name) AS competitorsMentioned
     ORDER BY topic`
  );

  // 5) PROPAGATION / BLAST RADIUS — everything reachable within 3 hops of a topic.
  //    This is the graph superpower: variable-length traversal that is painful in SQL.
  await section(
    '5. Blast radius: nodes within 3 hops of "best vitamin C serum"',
    `MATCH (t:Topic {name:$topic})
     MATCH (t)-[*1..3]-(n)
     RETURN DISTINCT labels(n)[0] AS type, coalesce(n.name, n.text, n.id) AS node
     ORDER BY type, node`,
    { topic: 'best vitamin C serum' }
  );

  await driver.close();
}

main().catch(async (e) => { console.error(e); await driver.close(); process.exit(1); });
