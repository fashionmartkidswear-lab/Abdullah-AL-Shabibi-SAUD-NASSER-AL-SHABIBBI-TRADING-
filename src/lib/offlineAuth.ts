/**
 * OFFLINE AUTH MOCK
 */

const API_AUTH = '/api/auth';

async function request(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  if (!response.ok) throw new Error(`Auth Error: ${response.statusText}`);
  return response.json();
}

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  isAnonymous: boolean;
  tenantId: string | null;
  phoneNumber: string | null;
  photoURL: string | null;
  providerId: string;
  providerData: {
    providerId: string;
    uid: string;
    displayName: string | null;
    email: string | null;
    phoneNumber: string | null;
    photoURL: string | null;
  }[];
  metadata: {
    creationTime?: string;
    lastSignInTime?: string;
  };
  getIdToken(): Promise<string>;
  getIdTokenResult(): Promise<any>;
  reload(): Promise<void>;
  delete(): Promise<void>;
  toJSON(): object;
}

const listeners: ((user: any) => void)[] = [];

export function getAuth(_app: any) {
  return {
    currentUser: JSON.parse(localStorage.getItem('offline_user') || 'null'),
    onAuthStateChanged: (callback: (user: any) => void) => {
      const user = JSON.parse(localStorage.getItem('offline_user') || 'null');
      callback(user);
      listeners.push(callback);
      return () => {
        const index = listeners.indexOf(callback);
        if (index > -1) listeners.splice(index, 1);
      };
    },
    signOut: async () => {
      localStorage.removeItem('offline_user');
      listeners.forEach(cb => cb(null));
      window.location.reload();
    }
  };
}

export async function signInWithEmailAndPassword(_auth: any, email: string, pass: string) {
  const user = await request(`${API_AUTH}/login`, {
    method: 'POST',
    body: JSON.stringify({ email, password: pass })
  });
  localStorage.setItem('offline_user', JSON.stringify(user));
  listeners.forEach(cb => cb(user));
  return { user };
}

export function onAuthStateChanged(auth: any, callback: (user: any) => void) {
  return auth.onAuthStateChanged(callback);
}

export function signOut(auth: any) {
  return auth.signOut();
}
