import { getSecret, setSecret } from './secrets';
import type { TokenStore } from './connections';
export const tokenStore: TokenStore = { get: (id) => getSecret(`conn_${id}`), set: (id, v) => setSecret(`conn_${id}`, v) };
