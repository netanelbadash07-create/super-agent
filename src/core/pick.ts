import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import type { Part } from '../ai/gemini';

export interface Picked { name: string; part: Part; kind: 'text' | 'image' | 'pdf' }

const TEXT_EXT = /\.(txt|md|csv|json|html?|js|ts|tsx|css|xml|log)$/i;

/** Let the user choose one file. Only the chosen file is read. */
export async function pickAttachment(): Promise<Picked | null> {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: ['text/*', 'application/json', 'application/pdf', 'image/*'] });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const mime = a.mimeType ?? '';
  const size = a.size ?? 0;
  if (mime.startsWith('image/')) {
    if (size > 4_000_000) throw new Error('התמונה גדולה מ־4MB');
    const data = await readBase64(a);
    return { name: a.name, kind: 'image', part: { inlineData: { mimeType: mime, data } } };
  }
  if (mime === 'application/pdf') {
    if (size > 10_000_000) throw new Error('ה־PDF גדול מ־10MB');
    const data = await readBase64(a);
    return { name: a.name, kind: 'pdf', part: { inlineData: { mimeType: 'application/pdf', data } } };
  }
  if (mime.startsWith('text/') || mime === 'application/json' || TEXT_EXT.test(a.name)) {
    const text = await readText(a);
    return { name: a.name, kind: 'text', part: { text: `קובץ מצורף "${a.name}":\n${text.slice(0, 200_000)}` } };
  }
  throw new Error('סוג הקובץ לא נתמך. אפשר לצרף טקסט, PDF או תמונה.');
}

async function readBase64(a: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if ((a as any).file && typeof FileReader !== 'undefined') {
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = rej; fr.readAsDataURL((a as any).file); });
  }
  return FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
}
async function readText(a: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if ((a as any).file) return (a as any).file.text();
  return FileSystem.readAsStringAsync(a.uri);
}
