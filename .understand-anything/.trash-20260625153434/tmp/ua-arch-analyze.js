const fs = require('fs');

const inputPath = process.argv[2];
const outputPath = process.argv[3];

if (!inputPath || !outputPath) {
  console.error('Usage: node ua-arch-analyze.js <input.json> <output.json>');
  process.exit(1);
}

try {
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf-8'));
  const { fileNodes, importEdges, allEdges } = input;

  // A. Directory Grouping
  const filePaths = fileNodes.map(n => n.filePath);
  const allNodeIds = fileNodes.map(n => n.id);

  // Find common prefix
  function findCommonPrefix(paths) {
    if (paths.length === 0) return '';
    const splitPaths = paths.map(p => p.replace(/\\/g, '/').split('/'));
    let prefix = [];
    const minLen = Math.min(...splitPaths.map(p => p.length));
    for (let i = 0; i < minLen - 1; i++) {
      const seg = splitPaths[0][i];
      if (splitPaths.every(p => p[i] === seg)) {
        prefix.push(seg);
      } else {
        break;
      }
    }
    return prefix.length > 0 ? prefix.join('/') + '/' : '';
  }

  const commonPrefix = findCommonPrefix(filePaths);
  const directoryGroups = {};
  const groupClassifications = {};

  // Pattern matching for directories
  const dirPatterns = {
    'routes': 'api', 'api': 'api', 'controllers': 'api', 'endpoints': 'api', 'handlers': 'api',
    'services': 'service', 'core': 'service', 'lib': 'service', 'domain': 'service', 'logic': 'service',
    'models': 'data', 'db': 'data', 'data': 'data', 'persistence': 'data', 'repository': 'data', 'entities': 'data',
    'components': 'ui', 'views': 'ui', 'pages': 'ui', 'ui': 'ui', 'layouts': 'ui', 'screens': 'ui',
    'middleware': 'middleware', 'plugins': 'middleware', 'interceptors': 'middleware', 'guards': 'middleware',
    'utils': 'utility', 'helpers': 'utility', 'common': 'utility', 'shared': 'utility', 'tools': 'utility',
    'config': 'config', 'constants': 'config', 'env': 'config', 'settings': 'config',
    '__tests__': 'test', 'test': 'test', 'tests': 'test', 'spec': 'test', 'specs': 'test',
    'types': 'types', 'interfaces': 'types', 'schemas': 'types', 'contracts': 'types', 'dtos': 'types',
    'hooks': 'hooks', 'store': 'state', 'state': 'state', 'reducers': 'state', 'actions': 'state', 'slices': 'state',
    'assets': 'assets', 'static': 'assets', 'public': 'assets',
    'migrations': 'data', 'management': 'config', 'commands': 'config', 'templatetags': 'utility', 'signals': 'service',
    'serializers': 'api', 'cmd': 'entry', 'internal': 'service', 'pkg': 'utility',
    'composables': 'service', 'blueprints': 'api', 'mailers': 'service', 'jobs': 'service', 'channels': 'service',
    'bin': 'entry', 'docs': 'documentation', 'documentation': 'documentation', 'wiki': 'documentation',
    'deploy': 'infrastructure', 'deployment': 'infrastructure', 'infra': 'infrastructure', 'infrastructure': 'infrastructure',
    '.github': 'ci-cd', '.gitlab': 'ci-cd', '.circleci': 'ci-cd',
    'k8s': 'infrastructure', 'kubernetes': 'infrastructure', 'helm': 'infrastructure', 'charts': 'infrastructure',
    'terraform': 'infrastructure', 'tf': 'infrastructure', 'docker': 'infrastructure',
    'sql': 'data', 'database': 'data', 'schema': 'data'
  };

  for (const node of fileNodes) {
    const relPath = node.filePath.replace(/\\/g, '/');
    let group;
    if (commonPrefix && relPath.startsWith(commonPrefix)) {
      const afterPrefix = relPath.substring(commonPrefix.length);
      const parts = afterPrefix.split('/');
      group = parts.length > 1 ? parts[0] : '__root__';
    } else {
      const parts = relPath.split('/');
      group = parts.length > 1 ? parts[0] : '__root__';
    }

    // Special: .understand-anything is tool config
    if (node.filePath.startsWith('.understand-anything')) {
      group = '__tool_config__';
    }

    if (!directoryGroups[group]) directoryGroups[group] = [];
    directoryGroups[group].push(node.id);

    // Classify
    if (!groupClassifications[group]) {
      groupClassifications[group] = dirPatterns[group] || null;
    }
  }

  // File-level pattern matching
  const filePatterns = {};
  for (const node of fileNodes) {
    const name = node.name;
    if (/\.test\./.test(name) || /\.spec\./.test(name) || /^test_/.test(name) || /_test\./.test(name)) {
      filePatterns[node.id] = 'test';
    } else if (/\.d\.ts$/.test(name)) {
      filePatterns[node.id] = 'types';
    } else if (/^(index\.ts|index\.js|__init__\.py)$/.test(name)) {
      filePatterns[node.id] = 'entry';
    } else if (/^(Dockerfile|docker-compose)/.test(name)) {
      filePatterns[node.id] = 'infrastructure';
    } else if (/\.tf$/.test(name) || /\.tfvars$/.test(name)) {
      filePatterns[node.id] = 'infrastructure';
    } else if (/\.github\/workflows\//.test(node.filePath) || /\.gitlab-ci\.yml$/.test(name) || /^Jenkinsfile$/.test(name)) {
      filePatterns[node.id] = 'ci-cd';
    } else if (/\.sql$/.test(name)) {
      filePatterns[node.id] = 'data';
    } else if (/\.(graphql|gql|proto)$/.test(name)) {
      filePatterns[node.id] = 'types';
    } else if (/\.(md|rst)$/.test(name)) {
      filePatterns[node.id] = 'documentation';
    } else if (/^Makefile$/.test(name)) {
      filePatterns[node.id] = 'infrastructure';
    }
  }

  // B. Node Type Grouping
  const nodeTypeGroups = {};
  for (const node of fileNodes) {
    if (!nodeTypeGroups[node.type]) nodeTypeGroups[node.type] = [];
    nodeTypeGroups[node.type].push(node.id);
  }

  // C. Import Adjacency Matrix
  const fanIn = {};
  const fanOut = {};
  for (const node of fileNodes) {
    fanIn[node.id] = 0;
    fanOut[node.id] = 0;
  }
  for (const edge of importEdges) {
    fanOut[edge.source] = (fanOut[edge.source] || 0) + 1;
    fanIn[edge.target] = (fanIn[edge.target] || 0) + 1;
  }

  // D. Cross-Category Dependency Analysis
  const crossCatMap = {};
  for (const edge of allEdges) {
    const srcNode = fileNodes.find(n => n.id === edge.source);
    const tgtNode = fileNodes.find(n => n.id === edge.target);
    if (!srcNode || !tgtNode) continue;
    const key = `${srcNode.type} -> ${tgtNode.type}: ${edge.type}`;
    crossCatMap[key] = (crossCatMap[key] || 0) + 1;
  }
  const crossCategoryEdges = Object.entries(crossCatMap).map(([key, count]) => {
    const match = key.match(/^(.+?) -> (.+?): (.+)$/);
    return { fromType: match[1], toType: match[2], edgeType: match[3], count };
  });

  // E. Inter-Group Import Frequency
  const interGroupMap = {};
  // Use allEdges for related edges too since there are no imports
  const groupOf = {};
  for (const [group, ids] of Object.entries(directoryGroups)) {
    for (const id of ids) groupOf[id] = group;
  }

  for (const edge of importEdges) {
    const fromGroup = groupOf[edge.source];
    const toGroup = groupOf[edge.target];
    if (fromGroup && toGroup && fromGroup !== toGroup) {
      const key = `${fromGroup} -> ${toGroup}`;
      interGroupMap[key] = (interGroupMap[key] || 0) + 1;
    }
  }
  // Also count related edges as inter-group connections
  for (const edge of allEdges) {
    if (edge.type === 'related' || edge.type === 'documents') {
      const fromGroup = groupOf[edge.source];
      const toGroup = groupOf[edge.target];
      if (fromGroup && toGroup && fromGroup !== toGroup) {
        const key = `${fromGroup} -> ${toGroup}`;
        interGroupMap[key] = (interGroupMap[key] || 0) + 1;
      }
    }
  }

  const interGroupImports = Object.entries(interGroupMap).map(([key, count]) => {
    const [from, to] = key.split(' -> ');
    return { from, to, count };
  });

  // F. Intra-Group Import Density
  const intraGroupDensity = {};
  for (const [group, ids] of Object.entries(directoryGroups)) {
    const idSet = new Set(ids);
    let internalEdges = 0;
    let totalEdges = 0;
    for (const edge of allEdges) {
      const srcInGroup = idSet.has(edge.source);
      const tgtInGroup = idSet.has(edge.target);
      if (srcInGroup || tgtInGroup) {
        totalEdges++;
        if (srcInGroup && tgtInGroup) internalEdges++;
      }
    }
    intraGroupDensity[group] = {
      internalEdges,
      totalEdges,
      density: totalEdges > 0 ? internalEdges / totalEdges : 0
    };
  }

  // G. Directory Pattern Matching
  const patternMatches = {};
  for (const group of Object.keys(directoryGroups)) {
    if (group === '__root__' || group === '__tool_config__') continue;
    if (groupClassifications[group]) {
      patternMatches[group] = groupClassifications[group];
    }
  }

  // H. Deployment Topology Detection
  const infraFiles = fileNodes
    .filter(n => {
      const name = n.name.toLowerCase();
      return /dockerfile|docker-compose|\.tf$|\.tfvars$/.test(name) ||
        (n.tags && n.tags.includes('infrastructure'));
    })
    .map(n => n.filePath);

  const ciFiles = fileNodes
    .filter(n => n.filePath.includes('.github/workflows') || /gitlab-ci|jenkinsfile/i.test(n.name))
    .map(n => n.filePath);

  const deploymentTopology = {
    hasDockerfile: fileNodes.some(n => /^dockerfile$/i.test(n.name)),
    hasCompose: fileNodes.some(n => /^docker-compose/i.test(n.name)),
    hasK8s: false,
    hasTerraform: false,
    hasCI: ciFiles.length > 0,
    infraFiles: [...infraFiles, ...ciFiles]
  };

  // I. Data Pipeline Detection
  const dataPipeline = {
    schemaFiles: fileNodes.filter(n => /\.(sql|graphql|gql|proto|prisma)$/.test(n.name)).map(n => n.filePath),
    migrationFiles: [],
    dataModelFiles: [],
    apiHandlerFiles: []
  };

  // J. Documentation Coverage
  const groupsWithDocs = new Set();
  for (const node of fileNodes) {
    if (node.type === 'document' || /\.(md|rst)$/i.test(node.name)) {
      const relPath = node.filePath.replace(/\\/g, '/');
      let group;
      if (commonPrefix && relPath.startsWith(commonPrefix)) {
        const afterPrefix = relPath.substring(commonPrefix.length);
        const parts = afterPrefix.split('/');
        group = parts.length > 1 ? parts[0] : '__root__';
      } else {
        const parts = relPath.split('/');
        group = parts.length > 1 ? parts[0] : '__root__';
      }
      if (node.filePath.startsWith('.understand-anything')) group = '__tool_config__';
      groupsWithDocs.add(group);
    }
  }
  const allGroups = Object.keys(directoryGroups).filter(g => g !== '__tool_config__');
  const docCoverage = {
    groupsWithDocs: groupsWithDocs.size,
    totalGroups: allGroups.length,
    coverageRatio: allGroups.length > 0 ? groupsWithDocs.size / allGroups.length : 0,
    undocumentedGroups: allGroups.filter(g => !groupsWithDocs.has(g))
  };

  // K. Dependency Direction
  const dependencyDirection = [];
  const pairMap = {};
  for (const edge of importEdges) {
    const fromGroup = groupOf[edge.source];
    const toGroup = groupOf[edge.target];
    if (fromGroup && toGroup && fromGroup !== toGroup) {
      const fwd = `${fromGroup}->${toGroup}`;
      const rev = `${toGroup}->${fromGroup}`;
      pairMap[fwd] = (pairMap[fwd] || 0) + 1;
    }
  }
  for (const [key, count] of Object.entries(pairMap)) {
    const [from, to] = key.split('->');
    const reverseKey = `${to}->${from}`;
    const reverseCount = pairMap[reverseKey] || 0;
    if (count > reverseCount) {
      dependencyDirection.push({ dependent: from, dependsOn: to });
    }
  }

  // File stats
  const filesPerGroup = {};
  for (const [group, ids] of Object.entries(directoryGroups)) {
    filesPerGroup[group] = ids.length;
  }
  const nodeTypeCounts = {};
  for (const [type, ids] of Object.entries(nodeTypeGroups)) {
    nodeTypeCounts[type] = ids.length;
  }

  const result = {
    scriptCompleted: true,
    directoryGroups,
    nodeTypeGroups,
    crossCategoryEdges,
    interGroupImports,
    intraGroupDensity,
    patternMatches,
    deploymentTopology,
    dataPipeline,
    docCoverage,
    dependencyDirection,
    fileStats: {
      totalFileNodes: fileNodes.length,
      filesPerGroup,
      nodeTypeCounts
    },
    fileFanIn: fanIn,
    fileFanOut: fanOut
  };

  fs.writeFileSync(outputPath, JSON.stringify(result, null, 2), 'utf-8');
  process.exit(0);
} catch (err) {
  console.error(err);
  process.exit(1);
}
