import type { CloudClient } from './client';
// The app registers its cloud client here so agent tools can reach it without a hard dependency.
let provider: () => CloudClient | null = () => null;
export function setCloudProvider(p: () => CloudClient | null) { provider = p; }
export const currentCloud = () => provider();
