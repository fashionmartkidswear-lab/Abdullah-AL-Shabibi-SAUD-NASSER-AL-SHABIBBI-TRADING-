/**
 * OFFLINE FIRESTORE MOCK
 * This file replaces the firebase/firestore imports to use the local SQLite backend.
 */

const API_BASE = '/api/db';

async function request(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  if (!response.ok) {
    let errMsg = `Offline DB Error: ${response.statusText}`;
    try {
      const data = await response.json();
      if (data && data.error) {
        errMsg = data.error;
      }
    } catch {
      // Ignored: fallback to statusText
    }
    throw new Error(errMsg);
  }
  return response.json();
}

export const db: any = { type: 'offline', toJSON: () => ({}) };

export function collection(...args: any[]) {
  // collection(db, 'path') or collection(parent, 'path')
  const path = typeof args[0] === 'string' ? args[0] : args[1];
  return { collection: path, type: 'collection' };
}

export function doc(...args: any[]) {
  // doc(db, 'col', 'id') or doc(colRef, 'id') or doc(db, 'path/id') or doc(colRef)
  let col = '';
  let id = '';
  
  if (args.length === 3) {
    col = args[1];
    id = args[2];
  } else if (args.length === 2) {
    if (typeof args[0] === 'string') {
      const parts = args[0].split('/');
      col = parts[0];
      id = parts[1] || Math.random().toString(36).substring(2, 11);
    } else {
      col = args[0].collection;
      id = args[1];
    }
  } else if (args.length === 1) {
    if (args[0].type === 'collection') {
      col = args[0].collection;
      id = Math.random().toString(36).substring(2, 11);
    } else if (typeof args[0] === 'string') {
      const parts = args[0].split('/');
      col = parts[0];
      id = parts[1] || Math.random().toString(36).substring(2, 11);
    }
  }
  
  return { collection: col, id: id, type: 'doc' };
}

export async function getDocs(q: any) {
  let url = `${API_BASE}/${q.collection}`;
  const constraints = q.constraints || [];
  
  if (constraints.length > 0) {
    const queryParams = new URLSearchParams();
    constraints.forEach((c: any) => {
      if (c.type === 'where') queryParams.append(`where_${c.field}_${c.op}`, String(c.val));
      if (c.type === 'orderBy') {
        queryParams.append('orderBy', c.field);
        queryParams.append('orderDir', c.dir);
      }
      if (c.type === 'limit') queryParams.append('limit', String(c.n));
    });
    const queryString = queryParams.toString();
    if (queryString) url += `?${queryString}`;
  }

  const data = await request(url);
  return {
    docs: data.map((d: any) => ({
      id: d.id,
      data: () => d,
      exists: () => true
    })),
    empty: data.length === 0
  };
}

export async function getDoc(d: any) {
  try {
    const data = await request(`${API_BASE}/${d.collection}/${d.id}`);
    return {
      id: d.id,
      data: () => data,
      exists: () => true
    };
  } catch (e) {
    return { id: d.id, exists: () => false, data: () => null };
  }
}

export async function addDoc(col: any, data: any) {
  return await request(`${API_BASE}/${col.collection}`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function setDoc(d: any, data: any, options?: { merge?: boolean }) {
  const method = options?.merge ? 'PATCH' : 'POST';
  return await request(`${API_BASE}/${d.collection}/${d.id}`, {
    method: method,
    body: JSON.stringify(data)
  });
}

export async function updateDoc(d: any, data: any) {
  return await request(`${API_BASE}/${d.collection}/${d.id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}
export async function deleteDoc(d: any) {
  return await request(`${API_BASE}/${d.collection}/${d.id}`, {
    method: 'DELETE'
  });
}

export function query(col: any, ...constraints: any[]) {
  return { ...col, constraints: constraints || [] };
}

export function orderBy(field: string, dir: string = 'asc') { return { type: 'orderBy', field, dir }; }
export function limit(n: number) { return { type: 'limit', n }; }
export function where(field: string, op: string, val: any) { return { type: 'where', field, op, val }; }

export function onSnapshot(q: any, next: (snapshot: any) => void, error?: (err: any) => void) {
  // In a true offline desktop app, we could use a WebSocket or just poll.
  // Given the "no internet" rule, let's just do an immediate fetch and then a interval.
  let active = true;
  
  const poll = async () => {
    if (!active) return;
    try {
      if (q.id) {
        // It's a single doc
        const snap = await getDoc(q);
        next(snap);
      } else {
        // It's a collection
        const snap = await getDocs(q);
        next(snap);
      }
    } catch (e) {
      if (error) error(e);
    }
  };

  poll();
  const interval = setInterval(poll, 3000); // 3s polling for "reactive" feel offline

  return () => {
    active = false;
    clearInterval(interval);
  };
}

export function writeBatch(_db: any) {
  const operations: any[] = [];
  const batch = {
    set: (doc: any, data: any, options?: any) => {
      operations.push({ 
        type: 'set', 
        collection: doc.collection, 
        id: doc.id, 
        data, 
        merge: options?.merge || false 
      });
      return batch;
    },
    update: (doc: any, data: any) => {
      operations.push({ type: 'update', collection: doc.collection, id: doc.id, data });
      return batch;
    },
    delete: (doc: any) => {
      operations.push({ type: 'delete', collection: doc.collection, id: doc.id });
      return batch;
    },
    commit: async () => {
      return await request(`${API_BASE}/batch`, {
        method: 'POST',
        body: JSON.stringify({ operations })
      });
    }
  };
  return batch;
}

export async function runTransaction(_db: any, updateFunction: (transaction: any) => Promise<any>) {
  // Simple offline implementation of transaction
  // In a standalone app, this just runs the updates sequentially or in a batch
  const operations: any[] = [];
  const transaction = {
    get: async (d: any) => await getDoc(d),
    set: (doc: any, data: any) => operations.push({ type: 'set', collection: doc.collection, id: doc.id, data }),
    update: (doc: any, data: any) => operations.push({ type: 'update', collection: doc.collection, id: doc.id, data }),
    delete: (doc: any) => operations.push({ type: 'delete', collection: doc.collection, id: doc.id })
  };
  
  const result = await updateFunction(transaction);
  
  // Commit operations
  await request(`${API_BASE}/batch`, {
    method: 'POST',
    body: JSON.stringify({ operations })
  });
  
  return result;
}

export const serverTimestamp = () => new Date().toISOString();

export const Timestamp = {
  now: () => new Date(),
  fromDate: (date: Date) => date,
};
