import { initializeApp } from 'firebase/app';
import { 
  getFirestore,
  collection as fsCollection,
  doc as fsDoc,
  getDocs as fsGetDocs,
  getDoc as fsGetDoc,
  addDoc as fsAddDoc,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  deleteDoc as fsDeleteDoc,
  query as fsQuery,
  orderBy as fsOrderBy,
  limit as fsLimit,
  where as fsWhere,
  onSnapshot as fsOnSnapshot,
  writeBatch as fsWriteBatch,
  runTransaction as fsRunTransaction,
  serverTimestamp as fsServerTimestamp,
  Timestamp as fsTimestamp
} from 'firebase/firestore';
import { 
  getAuth,
  onAuthStateChanged as fsOnAuthStateChanged,
  signInWithEmailAndPassword as fsSignInWithEmailAndPassword,
  signOut as fsSignOut
} from 'firebase/auth';

import * as offlineFirestore from './offlineFirestore';
import * as offlineAuth from './offlineAuth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize firebase standard app
const app = initializeApp(firebaseConfig);
const onlineDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const onlineAuthObject = getAuth(app);

// Check configuration / LocalStorage
const getDbMode = () => {
  return 'offline';
};

export const isOffline = () => true;

// Proxy DB
export const db: any = {
  get type() { return isOffline() ? 'offline' : 'online'; },
  toJSON: () => ({})
};

// Proxy Auth
const offlineAuthObject = offlineAuth.getAuth({ name: 'offline-app' });
export const auth: any = {
  get currentUser() {
    return isOffline() ? offlineAuthObject.currentUser : onlineAuthObject.currentUser;
  }
};

// Firestore proxy functions
export function collection(...args: any[]) {
  if (isOffline()) {
    return offlineFirestore.collection(...args);
  } else {
    // collection(db, 'path') or collection(parent, 'path')
    // args[0] might be the proxied 'db' object. If so, replace with 'onlineDb'
    const targetDb = args[0] === db ? onlineDb : args[0];
    return fsCollection(targetDb, args[1], ...args.slice(2));
  }
}

export function doc(...args: any[]) {
  if (isOffline()) {
    return offlineFirestore.doc(...args);
  } else {
    const targetDb = args[0] === db ? onlineDb : args[0];
    return fsDoc(targetDb, args[1], ...args.slice(2));
  }
}

export async function getDocs(q: any) {
  if (isOffline()) {
    return offlineFirestore.getDocs(q);
  } else {
    const snap = await fsGetDocs(q);
    return snap;
  }
}

export async function getDoc(d: any) {
  if (isOffline()) {
    return offlineFirestore.getDoc(d);
  } else {
    const snap = await fsGetDoc(d);
    return snap;
  }
}

export async function addDoc(col: any, data: any) {
  if (isOffline()) {
    return offlineFirestore.addDoc(col, data);
  } else {
    return await fsAddDoc(col, data);
  }
}

export async function setDoc(d: any, data: any, options?: any) {
  if (isOffline()) {
    return offlineFirestore.setDoc(d, data, options);
  } else {
    return await fsSetDoc(d, data, options);
  }
}

export async function updateDoc(d: any, data: any) {
  if (isOffline()) {
    return offlineFirestore.updateDoc(d, data);
  } else {
    return await fsUpdateDoc(d, data);
  }
}

export async function deleteDoc(d: any) {
  if (isOffline()) {
    return offlineFirestore.deleteDoc(d);
  } else {
    return await fsDeleteDoc(d);
  }
}

export function query(col: any, ...constraints: any[]) {
  if (isOffline()) {
    return offlineFirestore.query(col, ...constraints);
  } else {
    // If we are online, col is a CollectionReference
    return fsQuery(col, ...constraints);
  }
}

export function orderBy(field: string, dir: 'asc' | 'desc' = 'asc') {
  if (isOffline()) {
    return offlineFirestore.orderBy(field, dir);
  } else {
    return fsOrderBy(field, dir);
  }
}

export function limit(n: number) {
  if (isOffline()) {
    return offlineFirestore.limit(n);
  } else {
    return fsLimit(n);
  }
}

export function where(field: string, op: any, val: any) {
  if (isOffline()) {
    return offlineFirestore.where(field, op, val);
  } else {
    return fsWhere(field, op, val);
  }
}

export function onSnapshot(q: any, next: (snapshot: any) => void, error?: (err: any) => void) {
  if (isOffline()) {
    return offlineFirestore.onSnapshot(q, next, error);
  } else {
    return fsOnSnapshot(q, next, error);
  }
}

export function writeBatch(_db: any) {
  if (isOffline()) {
    return offlineFirestore.writeBatch(_db);
  } else {
    return fsWriteBatch(onlineDb);
  }
}

export async function runTransaction(_db: any, updateFunction: (transaction: any) => Promise<any>) {
  if (isOffline()) {
    return offlineFirestore.runTransaction(_db, updateFunction);
  } else {
    return fsRunTransaction(onlineDb, updateFunction);
  }
}

export const serverTimestamp = () => {
  return isOffline() ? offlineFirestore.serverTimestamp() : fsServerTimestamp();
};

export const Timestamp = {
  now: () => isOffline() ? offlineFirestore.Timestamp.now() : fsTimestamp.now(),
  fromDate: (date: Date) => isOffline() ? offlineFirestore.Timestamp.fromDate(date) : fsTimestamp.fromDate(date),
};

// --- AUTH PROXIES ---
export function onAuthStateChanged(_auth: any, callback: (user: any) => void) {
  if (isOffline()) {
    return offlineAuth.onAuthStateChanged(offlineAuthObject, callback);
  } else {
    return fsOnAuthStateChanged(onlineAuthObject, callback);
  }
}

export async function signInWithEmailAndPassword(_auth: any, email: string, pass: string) {
  if (isOffline()) {
    return offlineAuth.signInWithEmailAndPassword(offlineAuthObject, email, pass);
  } else {
    return fsSignInWithEmailAndPassword(onlineAuthObject, email, pass);
  }
}

export async function signOut(_auth: any) {
  if (isOffline()) {
    return offlineAuth.signOut(offlineAuthObject);
  } else {
    return fsSignOut(onlineAuthObject);
  }
}

export type { User } from 'firebase/auth';
