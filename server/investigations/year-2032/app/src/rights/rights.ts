import type { Person } from './people.ts';

export interface Trip {
  id: number;
  companyId: number;
  travelerId: number;
  /** Отдел записан в поездку в день заказа. */
  departmentId: number;
  department: string;
  total: number;
  status: string;
}

export type Decision = { allowed: true; as: 'member' | 'deputy' } | { allowed: false; why: string };

/** Может ли этот человек согласовать эту поездку. В базу не ходит: всё, что нужно знать, ему принесли. */
export function canApprove(who: Person, trip: Trip): Decision {
  const no = (why: string): Decision => ({ allowed: false, why });
  if (who.companyId !== trip.companyId) return no('other company');
  if (who.role !== 'approver') return no('not an approver');
  if (who.id === trip.travelerId) return no('own trip');
  if (who.limit !== null && trip.total > who.limit) return no('over limit');
  if (who.departments.includes(trip.departmentId)) return { allowed: true, as: 'member' };
  if (who.deputyFor.includes(trip.departmentId)) return { allowed: true, as: 'deputy' };
  return no('other department');
}
