import { statSync } from 'fs';

export async function fileExists(pathStr) {
  try {
    return !!statSync(pathStr);
  } catch {
    return false;
  }
}
