const fs = require('fs');

try {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3];

  if (!inputPath || !outputPath) {
    console.error('Usage: node ua-tour-analyze.js <input.json> <output.json>');
    process.exit(1);
  }

  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const { nodes, edges, layers } = input;

  // Build adjacency maps
  const fanIn = {};  // node id -> count of incoming edges
  const fanOut = {}; // node id -> count of outgoing edges
  const incomingEdges = {}; // node id -> list of source node ids
  const outgoingEdges = {}; // node id -> list of target node ids

  nodes.forEach(n => {
    fanIn[n.id] = 0;
    fanOut[n.id] = 0;
    incomingEdges[n.id] = [];
    outgoingEdges[n.id] = [];
  });

  edges.forEach(e => {
    if (fanOut[e.source] !== undefined) fanOut[e.source]++;
    if (fanIn[e.target] !== undefined) fanIn[e.target]++;
    if (outgoingEdges[e.source]) outgoingEdges[e.source].push(e.target);
    if (incomingEdges[e.target]) incomingEdges[e.target].push(e.source);
  });

  // A. Fan-In Ranking
  const fanInRanking = nodes
    .map(n => ({ id: n.id, fanIn: fanIn[n.id], name: n.name }))
    .sort((a, b) => b.fanIn - a.fanIn)
    .slice(0, 20);

  // B. Fan-Out Ranking
  const fanOutRanking = nodes
    .map(n => ({ id: n.id, fanOut: fanOut[n.id], name: n.name }))
    .sort((a, b) => b.fanOut - a.fanOut)
    .slice(0, 20);

  // C. Entry Point Candidates
  const entryPointNames = [
    'index.ts', 'index.js', 'main.ts', 'main.js', 'app.ts', 'app.js',
    'server.ts', 'server.js', 'mod.rs', 'main.go', 'main.py', 'main.rs',
    'manage.py', 'app.py', 'wsgi.py', 'asgi.py', 'run.py', '__main__.py',
    'Application.java', 'Main.java', 'Program.cs', 'config.ru', 'index.php',
    'App.swift', 'Application.kt', 'main.cpp', 'main.c'
  ];

  const fanOutValues = Object.values(fanOut);
  const fanOutP90 = fanOutValues.sort((a, b) => b - a)[Math.floor(fanOutValues.length * 0.1)] || 0;
  const fanInValues = Object.values(fanIn).sort((a, b) => a - b);
  const fanInP25 = fanInValues[Math.floor(fanInValues.length * 0.25)] || 0;

  const entryCandidates = nodes.map(n => {
    let score = 0;
    const filePath = n.filePath || '';

    if (n.type === 'document') {
      if (filePath === 'README.md') score += 5;
      else if (filePath.endsWith('.md') && !filePath.includes('/') && !filePath.includes('\\')) score += 2;
    }

    if (n.type === 'file' || n.type === 'config') {
      if (entryPointNames.includes(n.name)) score += 3;
      const depth = filePath.split(/[/\\]/).length;
      if (depth <= 2) score += 1;
      if (fanOut[n.id] >= fanOutP90) score += 1;
      if (fanIn[n.id] <= fanInP25) score += 1;
    }

    return { id: n.id, score, name: n.name, summary: n.summary || '' };
  }).sort((a, b) => b.score - a.score).slice(0, 5);

  // D. Dependency Chains (BFS from top code entry point)
  const codeEntryCandidate = entryCandidates.find(c => {
    const node = nodes.find(n => n.id === c.id);
    return node && (node.type === 'file' || node.type === 'config');
  }) || entryCandidates[0];

  const bfsTraversal = { startNode: codeEntryCandidate.id, order: [], depthMap: {}, byDepth: {} };
  {
    const visited = new Set();
    const queue = [{ id: codeEntryCandidate.id, depth: 0 }];
    visited.add(codeEntryCandidate.id);

    while (queue.length > 0) {
      const { id, depth } = queue.shift();
      bfsTraversal.order.push(id);
      bfsTraversal.depthMap[id] = depth;
      if (!bfsTraversal.byDepth[depth]) bfsTraversal.byDepth[depth] = [];
      bfsTraversal.byDepth[depth].push(id);

      const targets = outgoingEdges[id] || [];
      for (const target of targets) {
        if (!visited.has(target)) {
          visited.add(target);
          queue.push({ id: target, depth: depth + 1 });
        }
      }
    }
  }

  // E. Non-Code File Inventory
  const nonCodeFiles = { documentation: [], infrastructure: [], data: [], config: [] };
  nodes.forEach(n => {
    const entry = { id: n.id, name: n.name, summary: n.summary || '' };
    if (n.type === 'document') nonCodeFiles.documentation.push(entry);
    else if (['service', 'pipeline', 'resource'].includes(n.type)) nonCodeFiles.infrastructure.push(entry);
    else if (['table', 'schema', 'endpoint'].includes(n.type)) nonCodeFiles.data.push(entry);
    else if (n.type === 'config') nonCodeFiles.config.push(entry);
  });

  // F. Tightly Coupled Clusters
  const bidirectionalPairs = [];
  for (const e1 of edges) {
    for (const e2 of edges) {
      if (e1.source === e2.target && e1.target === e2.source && e1.source < e2.source) {
        bidirectionalPairs.push([e1.source, e1.target]);
      }
    }
  }

  // Also group by related edges
  const clusters = [];
  const clustered = new Set();

  // Build edge map for quick lookup
  const edgeSet = new Set();
  edges.forEach(e => edgeSet.add(e.source + '->' + e.target));

  // Find groups of nodes that are connected
  const visited = new Set();
  function bfs(start) {
    const group = [];
    const q = [start];
    visited.add(start);
    while (q.length > 0) {
      const curr = q.shift();
      group.push(curr);
      const neighbors = [...(outgoingEdges[curr] || []), ...(incomingEdges[curr] || [])];
      for (const nb of neighbors) {
        if (!visited.has(nb)) {
          visited.add(nb);
          q.push(nb);
        }
      }
    }
    return group;
  }

  for (const n of nodes) {
    if (!visited.has(n.id)) {
      const group = bfs(n.id);
      if (group.length >= 2 && group.length <= 10) {
        const edgeCount = edges.filter(e => group.includes(e.source) && group.includes(e.target)).length;
        clusters.push({ nodes: group, edgeCount });
      }
    }
  }
  clusters.sort((a, b) => b.edgeCount - a.edgeCount);

  // G. Layer List
  const layerInfo = {
    count: layers.length,
    list: layers.map(l => ({ id: l.id, name: l.name, description: l.description }))
  };

  // H. Node Summary Index
  const nodeSummaryIndex = {};
  nodes.forEach(n => {
    nodeSummaryIndex[n.id] = { name: n.name, type: n.type, summary: n.summary || '' };
  });

  const result = {
    scriptCompleted: true,
    entryPointCandidates: entryCandidates,
    fanInRanking,
    fanOutRanking,
    bfsTraversal,
    nonCodeFiles,
    clusters,
    layers: layerInfo,
    nodeSummaryIndex,
    totalNodes: nodes.length,
    totalEdges: edges.length
  };

  fs.writeFileSync(outputPath, JSON.stringify(result, null, 2), 'utf8');
  console.log('Analysis complete. Output written to ' + outputPath);
  process.exit(0);

} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
