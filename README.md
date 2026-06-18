# Brand Perception Graph

A small **Neo4j knowledge graph** that models **how AI models (LLMs) represent brands** across their answers — the emerging field of **AEO/GEO** (Answer Engine / Generative Engine Optimization).

When someone asks ChatGPT or Claude "what's the best vitamin C serum?", which brands get named, how often, in what sentiment, and alongside which competitors? This graph stores those relationships and answers exactly those questions.

> Built as a hands-on graph-data-modeling project. It mirrors the kind of "Brand Knowledge Graph" used to measure AI visibility, so it doubles as a working demo of graph modeling + LLM integration.

![Brand Perception Graph dashboard](dashboard.png)

## The data model

Nodes and relationships:

```
(Brand)                         a brand we track (isClient=true = "our" brand)
(Topic)                         a subject people ask AI about
(Prompt)   -[:ABOUT]->          (Topic)
(LLM)                           an AI model: ChatGPT, Claude, Perplexity, Gemini
(Response) -[:TO]->             (Prompt)        an AI answer to a prompt
(Response) -[:FROM]->           (LLM)           which model produced it
(Response) -[:MENTIONS {sentiment}]-> (Brand)   which brands the answer named
(Brand)    -[:COMPETES_WITH]->  (Brand)
```

Why a graph instead of tables: the value here is in the **relationships and traversals** ("everything within 3 hops of this topic," "competitors co-mentioned with us"). Those are awkward JOINs/recursive CTEs in SQL but natural in graph.

## Run it

```bash
npm install
npm run db:up      # starts Neo4j in Docker (browser at http://localhost:7475, user neo4j / pass brandgraph123)
npm run seed       # builds the graph with sample data (no API calls)
npm run queries    # prints the analytics below
```

Stop the database with `npm run db:down`.

### Optional: populate from a real LLM
```bash
# Windows PowerShell:
$env:ANTHROPIC_API_KEY="sk-..."; npm run ingest -- "best vitamin C serum"
```
`src/ingest_llm.js` asks Claude real prompts, stores the answers as `(:Response)` nodes, and links the brands each answer mentioned. This is the graph + LLM integration in one flow.

## The analytics (and what each maps to)

Each query in `src/queries.js` mirrors a real "Brand Knowledge Graph" capability:

| Query | What it answers | Maps to |
|-------|-----------------|---------|
| **1. Share-of-Prompt** | Of all prompts about a topic, what % of answers mention each brand? | "scoring logic including Share-of-Prompt" |
| **2. Competitor mention detection** | Which competitors appear in the same answers as us? | "competitor mention detection" |
| **3. Sentiment per brand** | Positive / neutral / negative mentions per brand | "sentiment analysis" |
| **4. Visibility gaps** | Prompts where competitors are named but we aren't (where to optimize) | "predictive optimization... where changes impact AI visibility" |
| **5. Blast radius** | Everything within 3 hops of a topic | "model how changes to one node propagate and affect visibility elsewhere" |

## Stack
- **Neo4j 5** (graph database) via Docker
- **Cypher** query language
- **Node.js** + the official `neo4j-driver`
- Optional: **Anthropic Claude** API for live ingestion

## What I took from building this
- Graph modeling is entity/relationship modeling with relationships promoted to first-class, traversable objects — the same modeling discipline as relational/document, with traversals replacing JOINs.
- Cypher's `MATCH` patterns read like the picture of the graph; variable-length `-[*1..3]-` traversals are the payoff over SQL.
- Pairing the graph with LLM output (ingest script) is what makes it a knowledge graph, not just a database.
