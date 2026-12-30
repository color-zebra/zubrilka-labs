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

/** Какие поездки видит этот человек: директор — всю компанию, руководитель — свои отделы, остальные — только себя. */
export function visibleTrips(who: Person): { where: string; values: unknown[] } {
  if (who.role === 'director') return { where: 't.company_id = $1', values: [who.companyId] };
  if (who.role === 'approver') return { where: 't.company_id = $1 AND t.department_id = ANY($2)', values: [who.companyId, who.departments] };
  return { where: 't.company_id = $1 AND t.traveler_id = $2', values: [who.companyId, who.id] };
}
