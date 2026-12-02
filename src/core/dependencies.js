import { sanitizeIdentifier } from '../db/database.js';

/**
 * Dependency Management & Where-Used Service.
 * Tracks all directed relationships between DDIC, CDS, and ABAP objects.
 */
export class DependencyManager {
  constructor(db, repository) {
    this.db = db;
    this.repository = repository;
  }

  /**
   * Replace all outgoing dependencies for an object.
   * @param {string} sourceType
   * @param {string} sourceName
   * @param {Array<{targetType: string, targetName: string, relation?: string}>} deps
   */
  setDependencies(sourceType, sourceName, deps) {
    const sType = this.repository.validateType(sourceType);
    const sName = sanitizeIdentifier(sourceName);

    this.db.transaction(() => {
      this.db
        .prepare(`DELETE FROM _sys_dependencies WHERE source_type = ? AND source_name = ?`)
        .run(sType, sName);

      const insert = this.db.prepare(
        `INSERT OR IGNORE INTO _sys_dependencies (source_type, source_name, target_type, target_name, relation)
         VALUES (?, ?, ?, ?, ?)`
      );

      for (const dep of deps) {
        if (!dep.targetType || !dep.targetName) continue;
        const tType = this.repository.validateType(dep.targetType);
        const tName = sanitizeIdentifier(dep.targetName);
        if (sType === tType && sName === tName) continue; // ignore self-edge
        insert.run(sType, sName, tType, tName, dep.relation || 'REFERENCES');
      }
    });
  }

  /**
   * What does this object depend on? (Upstream / References)
   */
  getDependencies(objType, objName) {
    const type = this.repository.validateType(objType);
    const name = sanitizeIdentifier(objName);
    return this.db
      .prepare(
        `SELECT d.target_type AS objType, d.target_name AS objName, d.relation,
                COALESCE(o.status, 'MISSING') AS status, COALESCE(o.description, '') AS description
         FROM _sys_dependencies d
         LEFT JOIN _sys_objects o ON o.obj_type = d.target_type AND o.obj_name = d.target_name
         WHERE d.source_type = ? AND d.source_name = ?
         ORDER BY d.target_type, d.target_name`
      )
      .all(type, name);
  }

  /**
   * Where-Used List: Which objects depend on this object? (Downstream / Dependents)
   */
  getWhereUsed(objType, objName) {
    const type = this.repository.validateType(objType);
    const name = sanitizeIdentifier(objName);
    return this.db
      .prepare(
        `SELECT d.source_type AS objType, d.source_name AS objName, d.relation,
                COALESCE(o.status, 'MISSING') AS status, COALESCE(o.description, '') AS description
         FROM _sys_dependencies d
         LEFT JOIN _sys_objects o ON o.obj_type = d.source_type AND o.obj_name = d.source_name
         WHERE d.target_type = ? AND d.target_name = ?
         ORDER BY d.source_type, d.source_name`
      )
      .all(type, name);
  }

  /**
   * Validate if an object can be safely deleted (no active dependents).
   */
  validateDeletion(objType, objName) {
    const dependents = this.getWhereUsed(objType, objName);
    if (dependents.length > 0) {
      return {
        canDelete: false,
        dependents,
        message: `Cannot delete ${objType} ${objName}: referenced by ${dependents
          .map((d) => `${d.objType}:${d.objName} (${d.relation})`)
          .join(', ')}`,
      };
    }
    return { canDelete: true, dependents: [] };
  }

  /**
   * Build full or focused dependency graph for the Object Dependency Viewer.
   */
  getDependencyGraph(focusType = null, focusName = null) {
    const nodesMap = new Map();
    const edges = [];

    const addNode = (objType, objName) => {
      const id = `${objType}:${objName}`;
      if (!nodesMap.has(id)) {
        const obj = this.repository.getObject(objType, objName);
        nodesMap.set(id, {
          id,
          objType,
          objName,
          status: obj ? obj.status : 'MISSING',
          description: obj ? obj.description : '',
        });
      }
      return id;
    };

    if (!focusType || !focusName) {
      const allObjs = this.repository.listObjects();
      for (const o of allObjs) {
        addNode(o.objType, o.objName);
      }
      const allDeps = this.db.prepare(`SELECT * FROM _sys_dependencies`).all();
      for (const d of allDeps) {
        const from = addNode(d.source_type, d.source_name);
        const to = addNode(d.target_type, d.target_name);
        edges.push({ from, to, relation: d.relation });
      }
      return { nodes: Array.from(nodesMap.values()), edges };
    }

    // BFS both upstream and downstream from focus node
    const fType = this.repository.validateType(focusType);
    const fName = sanitizeIdentifier(focusName);
    const rootId = addNode(fType, fName);
    const visited = new Set([rootId]);
    const queue = [{ objType: fType, objName: fName }];
    const edgeSet = new Set();

    while (queue.length > 0) {
      const curr = queue.shift();
      const upstream = this.getDependencies(curr.objType, curr.objName);
      for (const u of upstream) {
        const from = `${curr.objType}:${curr.objName}`;
        const to = addNode(u.objType, u.objName);
        const ek = `${from}->${to}:${u.relation}`;
        if (!edgeSet.has(ek)) {
          edgeSet.add(ek);
          edges.push({ from, to, relation: u.relation });
        }
        if (!visited.has(to)) {
          visited.add(to);
          queue.push({ objType: u.objType, objName: u.objName });
        }
      }

      const downstream = this.getWhereUsed(curr.objType, curr.objName);
      for (const d of downstream) {
        const from = addNode(d.objType, d.objName);
        const to = `${curr.objType}:${curr.objName}`;
        const ek = `${from}->${to}:${d.relation}`;
        if (!edgeSet.has(ek)) {
          edgeSet.add(ek);
          edges.push({ from, to, relation: d.relation });
        }
        if (!visited.has(from)) {
          visited.add(from);
          queue.push({ objType: d.objType, objName: d.objName });
        }
      }
    }

    return { focus: rootId, nodes: Array.from(nodesMap.values()), edges };
  }

  /**
   * Topological sort of objects for mass activation (targets first, dependents after).
   */
  topologicalSort(objects) {
    const key = (o) => `${o.objType}:${o.objName}`;
    const map = new Map(objects.map((o) => [key(o), o]));
    const visited = new Set();
    const visiting = new Set();
    const order = [];

    const visit = (id) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) {
        throw new Error(`Circular dependency detected involving ${id}`);
      }
      visiting.add(id);
      const obj = map.get(id);
      if (obj) {
        const deps = this.getDependencies(obj.objType, obj.objName);
        for (const dep of deps) {
          const depId = `${dep.objType}:${dep.objName}`;
          if (map.has(depId)) {
            visit(depId);
          }
        }
      }
      visiting.delete(id);
      visited.add(id);
      if (obj) order.push(obj);
    };

    for (const id of map.keys()) {
      visit(id);
    }
    return order;
  }
}
