import { HttpError } from './auth.js';
import type { Store, Task, Group } from './store/types.js';
import { ownerPart } from './visibility.js';

export type AccessChoice = { selectOnly: boolean; marks: Record<string, boolean> };
export type GroupStore = Pick<Store, 'listItems' | 'comparePutItem' | 'getGroup' | 'comparePutGroup' | 'addMembership' | 'removeMembership' | 'listMemberships' | 'claimKey' | 'deleteKey'>;
