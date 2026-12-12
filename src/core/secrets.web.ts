// Web preview only: the key stays in this browser's storage.
export const getSecret = async (k: string) => { try { return localStorage.getItem(`secret.${k}`); } catch { return null; } };
export const setSecret = async (k: string, v: string) => { try { v ? localStorage.setItem(`secret.${k}`, v) : localStorage.removeItem(`secret.${k}`); } catch { /* ignore */ } };
