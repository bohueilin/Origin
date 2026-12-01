import type { ApprovalPacket } from '../types'

/**
 * The approval a `/passport?approve=<id>` link points at: the id of a pending, generic
 * (not snaplii.purchase) approval, for the owner only; otherwise null. A link only selects
 * the approval; the owner approves it with a press, so a crafted link can never approve.
 */
export function linkedApproval(
  snap: { approvals: readonly Pick<ApprovalPacket, 'approval_id' | 'status' | 'capability'>[] } | null,
  id: string | null,
  isOwner: boolean,
): string | null {
  if (!id || !isOwner || !snap) return null
  const p = snap.approvals.find(
    (a) => a.approval_id === id && a.status === 'pending' && a.capability !== 'snaplii.purchase',
  )
  return p ? p.approval_id : null
}
