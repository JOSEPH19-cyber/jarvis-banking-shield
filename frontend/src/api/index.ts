import { DATA_MODE } from './config';
import { httpService } from './httpService';
import { mockService } from './mockService';
import type { JarvisService } from './service';

export const api: JarvisService = DATA_MODE === 'api' ? httpService : mockService;
export { DATA_MODE, API_BASE_URL, switchDataMode } from './config';
export { errorMessage, ApiError } from './errors';
export type { JarvisService } from './service';
