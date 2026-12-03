import { z } from 'zod';
import type { Profile } from './contracts';
import type { ClinicalState } from './demo-state';

export const operationSchema = z.object({
  id: z.string().uuid(),
  occurredAt: z.string().datetime(),
  method: z.enum(['POST', 'PATCH', 'DELETE']),
  path: z.string().max(180).regex(/^\/[\w-]+(?:\/[\w-]+){0,2}$/),
  body: z.record(z.unknown()),
}).strict();
export type Operation = z.infer<typeof operationSchema>;
export interface Snapshot {
  revision: number;
  state: ClinicalState;
}
export interface SignedIn {
  profile: Profile;
  token: string;
  expiresAt: number;
}
