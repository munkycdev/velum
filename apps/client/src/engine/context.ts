import { createContext } from 'react';

import type { EngineClient } from './client.js';

export const EngineContext = createContext<EngineClient | null>(null);
