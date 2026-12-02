/**
 * REST API Client for Mini-NetWeaver Backend.
 */
async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok && data.ok !== false) {
    data.ok = false;
  }
  return data;
}

export const api = {
  getSystemInfo: () => request('/api/system/info'),
  listObjects: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.type) qs.set('type', params.type);
    if (params.search) qs.set('search', params.search);
    if (params.status) qs.set('status', params.status);
    return request(`/api/repository/objects?${qs.toString()}`);
  },
  getObject: (type, name) => request(`/api/repository/objects/${encodeURIComponent(type)}/${encodeURIComponent(name)}`),

  // SE11 DDIC
  saveDdic: (payload) => request('/api/ddic/save', { method: 'POST', body: JSON.stringify(payload) }),
  validateDdic: (payload) => request('/api/ddic/validate', { method: 'POST', body: JSON.stringify(payload) }),
  activateDdic: (objType, objName) =>
    request('/api/ddic/activate', { method: 'POST', body: JSON.stringify({ objType, objName }) }),
  deleteDdic: (objType, objName) =>
    request(`/api/ddic/${encodeURIComponent(objType)}/${encodeURIComponent(objName)}`, { method: 'DELETE' }),
  runSearchHelp: (shlpName, filters = {}) =>
    request(`/api/ddic/search-help/${encodeURIComponent(shlpName)}`, { method: 'POST', body: JSON.stringify({ filters }) }),

  // Locks (ENQU / SM12)
  listLocks: (table = '') => request(`/api/locks${table ? `?table=${encodeURIComponent(table)}` : ''}`),
  enqueue: (payload) => request('/api/locks/enqueue', { method: 'POST', body: JSON.stringify(payload) }),
  dequeue: (payload) => request('/api/locks/dequeue', { method: 'POST', body: JSON.stringify(payload) }),

  // SE16 Data Browser
  browseData: (objName, payload = {}) =>
    request(`/api/se16/${encodeURIComponent(objName)}`, { method: 'POST', body: JSON.stringify(payload) }),
  insertRow: (tableName, row, owner = 'DEVELOPER') =>
    request(`/api/se16/${encodeURIComponent(tableName)}/insert`, { method: 'POST', body: JSON.stringify({ row, owner }) }),
  updateRow: (tableName, keyValues, changes, owner = 'DEVELOPER') =>
    request(`/api/se16/${encodeURIComponent(tableName)}/update`, {
      method: 'POST',
      body: JSON.stringify({ keyValues, changes, owner }),
    }),
  deleteRow: (tableName, keyValues, owner = 'DEVELOPER') =>
    request(`/api/se16/${encodeURIComponent(tableName)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ keyValues, owner }),
    }),

  // CDS
  saveCds: (payload) => request('/api/cds/save', { method: 'POST', body: JSON.stringify(payload) }),
  validateCds: (payload) => request('/api/cds/validate', { method: 'POST', body: JSON.stringify(payload) }),
  activateCds: (objType, objName) =>
    request('/api/cds/activate', { method: 'POST', body: JSON.stringify({ objType, objName }) }),
  deleteCds: (objType, objName) =>
    request(`/api/cds/${encodeURIComponent(objType)}/${encodeURIComponent(objName)}`, { method: 'DELETE' }),

  // ABAP & Debugger
  saveAbap: (payload) => request('/api/abap/save', { method: 'POST', body: JSON.stringify(payload) }),
  validateAbap: (payload) => request('/api/abap/validate', { method: 'POST', body: JSON.stringify(payload) }),
  activateAbap: (objName) => request('/api/abap/activate', { method: 'POST', body: JSON.stringify({ objName }) }),
  runAbap: (payload) => request('/api/abap/run', { method: 'POST', body: JSON.stringify(payload) }),
  debugStart: (payload) => request('/api/abap/debug/start', { method: 'POST', body: JSON.stringify(payload) }),
  debugStep: (sessionId) => request('/api/abap/debug/step', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  debugContinue: (sessionId, breakpoints) =>
    request('/api/abap/debug/continue', { method: 'POST', body: JSON.stringify({ sessionId, breakpoints }) }),
  debugStop: (sessionId) => request('/api/abap/debug/stop', { method: 'POST', body: JSON.stringify({ sessionId }) }),

  // Dependencies & Activation Logs & Compatibility Matrix
  getDependencyGraph: (type = '', name = '') => {
    const qs = new URLSearchParams();
    if (type) qs.set('type', type);
    if (name) qs.set('name', name);
    return request(`/api/dependencies/graph?${qs.toString()}`);
  },
  getActivationLogs: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.type) qs.set('type', params.type);
    if (params.name) qs.set('name', params.name);
    if (params.severity) qs.set('severity', params.severity);
    return request(`/api/activation/logs?${qs.toString()}`);
  },
  clearActivationLogs: () => request('/api/activation/logs', { method: 'DELETE' }),
  getCompatibilityMatrix: () => request('/api/compatibility-matrix'),
};
