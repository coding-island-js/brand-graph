// Single place that opens the Neo4j connection and runs Cypher.
// Everything else imports run() from here.
import neo4j from 'neo4j-driver';

const URI  = process.env.NEO4J_URI      || 'bolt://localhost:7688';
const USER = process.env.NEO4J_USER     || 'neo4j';
const PASS = process.env.NEO4J_PASSWORD || 'brandgraph123';

export const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASS));

// Neo4j returns its own Integer type and wraps nodes/relationships in objects.
// This turns results into plain JS so console.table prints them nicely.
function normalize(v) {
  if (neo4j.isInt(v)) return v.toNumber();
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if (v.properties) return normalize(v.properties);   // a node or relationship
    const out = {};
    for (const k of Object.keys(v)) out[k] = normalize(v[k]);
    return out;
  }
  return v;
}

// Run one Cypher statement and get back an array of plain objects.
export async function run(cypher, params = {}) {
  const session = driver.session();
  try {
    const res = await session.run(cypher, params);
    return res.records.map((r) => normalize(r.toObject()));
  } finally {
    await session.close();
  }
}
