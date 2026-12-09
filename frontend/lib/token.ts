const prefix = "lf-token-";

export function getToken(id: number | string): string {
  try {
    return localStorage.getItem(`${prefix}${id}`) ?? "";
  } catch {
    return "";
  }
}

export function saveToken(id: number | string, token: string) {
  try {
    localStorage.setItem(`${prefix}${id}`, token);
  } catch {}
}

export function clearToken(id: number | string) {
  try {
    localStorage.removeItem(`${prefix}${id}`);
  } catch {}
}
