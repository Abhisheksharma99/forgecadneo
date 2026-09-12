/**
 * Organizations API — cad-backend/app/api/organizations.py
 *
 * Only the self-service subset is exposed here. Creating, updating and
 * deleting organizations is super_admin-only and lives in the web admin panel.
 * Member/invite management requires org_admin of that org (or super_admin).
 */
import { apiClient, isApiStatus } from './client';
import type { MessageResponse, OrgCreditBalance, OrgInvite, OrgMember, Organization } from '../types/api';

/** GET /api/orgs/my — null when the user is not a member of any organization (404). */
export async function getMyOrganization(): Promise<Organization | null> {
  try {
    const { data } = await apiClient.get<Organization>('/api/orgs/my');
    return data;
  } catch (error) {
    if (isApiStatus(error, 404)) return null;
    throw error;
  }
}

export async function getOrganization(orgId: string): Promise<Organization> {
  const { data } = await apiClient.get<Organization>(`/api/orgs/${orgId}`);
  return data;
}

export async function listMembers(orgId: string): Promise<OrgMember[]> {
  const { data } = await apiClient.get<OrgMember[]>(`/api/orgs/${orgId}/members`);
  return data;
}

export async function removeMember(orgId: string, userId: string): Promise<MessageResponse> {
  const { data } = await apiClient.delete<MessageResponse>(`/api/orgs/${orgId}/members/${userId}`);
  return data;
}

export async function changeMemberRole(orgId: string, userId: string, role: 'org_admin' | 'member'): Promise<MessageResponse> {
  const { data } = await apiClient.patch<MessageResponse>(`/api/orgs/${orgId}/members/${userId}/role`, { role });
  return data;
}

export async function createInvite(orgId: string, email: string, role: 'org_admin' | 'member'): Promise<OrgInvite> {
  const { data } = await apiClient.post<OrgInvite>(`/api/orgs/${orgId}/invites`, { email, role });
  return data;
}

export async function listInvites(orgId: string): Promise<OrgInvite[]> {
  const { data } = await apiClient.get<OrgInvite[]>(`/api/orgs/${orgId}/invites`);
  return data;
}

export async function revokeInvite(orgId: string, inviteId: string): Promise<MessageResponse> {
  const { data } = await apiClient.delete<MessageResponse>(`/api/orgs/${orgId}/invites/${inviteId}`);
  return data;
}

export async function acceptInvite(token: string): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>('/api/orgs/accept-invite', { token });
  return data;
}

export async function getOrgCredits(orgId: string): Promise<OrgCreditBalance> {
  const { data } = await apiClient.get<OrgCreditBalance>(`/api/orgs/${orgId}/credits`);
  return data;
}
