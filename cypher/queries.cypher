// Paste these into the Neo4j Browser (http://localhost:7474) to explore visually.
// Same queries as src/queries.js, annotated for learning.

// --- See the whole graph ---
MATCH (n) RETURN n LIMIT 100;

// --- 1. Share-of-Prompt: % of prompts about a topic that mention each brand ---
MATCH (p:Prompt)-[:ABOUT]->(:Topic {name:'best vitamin C serum'})
WITH collect(DISTINCT p) AS prompts, count(DISTINCT p) AS total
UNWIND prompts AS p
MATCH (r:Response)-[:TO]->(p)
MATCH (r)-[:MENTIONS]->(b:Brand)
WITH b.name AS brand, count(DISTINCT p) AS mentionedInPrompts, total
RETURN brand, mentionedInPrompts, total,
       round(100.0 * mentionedInPrompts / total, 1) AS shareOfPromptPct
ORDER BY shareOfPromptPct DESC;

// --- 2. Competitor mention detection: who co-appears with our brand ---
MATCH (r:Response)-[:MENTIONS]->(me:Brand {isClient:true})
MATCH (r)-[:MENTIONS]->(other:Brand)
WHERE other <> me
RETURN other.name AS competitor, count(DISTINCT r) AS coMentions
ORDER BY coMentions DESC;

// --- 3. Sentiment per brand ---
MATCH (r:Response)-[m:MENTIONS]->(b:Brand)
RETURN b.name AS brand,
       sum(CASE WHEN m.sentiment='positive' THEN 1 ELSE 0 END) AS positive,
       sum(CASE WHEN m.sentiment='neutral'  THEN 1 ELSE 0 END) AS neutral,
       sum(CASE WHEN m.sentiment='negative' THEN 1 ELSE 0 END) AS negative,
       count(*) AS totalMentions
ORDER BY totalMentions DESC;

// --- 4. Visibility gaps: competitors mentioned, we are not ---
MATCH (p:Prompt)-[:ABOUT]->(t:Topic)
MATCH (r:Response)-[:TO]->(p)
MATCH (r)-[:MENTIONS]->(comp:Brand)
WHERE comp.isClient = false
  AND NOT (r)-[:MENTIONS]->(:Brand {isClient:true})
RETURN t.name AS topic, p.text AS prompt,
       collect(DISTINCT comp.name) AS competitorsMentioned
ORDER BY topic;

// --- 5. Propagation / blast radius: nodes within 3 hops of a topic ---
MATCH (t:Topic {name:'best vitamin C serum'})
MATCH (t)-[*1..3]-(n)
RETURN DISTINCT labels(n)[0] AS type, coalesce(n.name, n.text, n.id) AS node
ORDER BY type, node;
