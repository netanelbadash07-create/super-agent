/** Unwrap provider responses that arrive as JSON wrapped inside text. */
export function cleanProviderText(raw: string): string {
  let text = (raw || '').trim();
  for (let depth = 0; depth < 3; depth++) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : text).trim();
    if (!candidate.startsWith('{')) break;
    try {
      const value: any = JSON.parse(candidate);
      const inner = value?.choices?.[0]?.message?.content ?? value?.text ?? value?.content;
      if (typeof inner !== 'string' || !inner.trim()) break;
      text = inner.trim();
    } catch { break; }
  }
  return text.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim();
}
