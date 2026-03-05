"""
Organization management API — multi-tenancy endpoints
"""
import logging
import secrets
from fastapi import APIRouter, Depends, HTTPException, Request, BackgroundTasks, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, get_super_admin_user, get_org_admin_user, hash_password
from app.models.user import User
from app.models.organization import Organization, OrganizationMember
from app.schemas.organization import (
    CreateOrgRequest, UpdateOrgRequest, OrgResponse, OrgMemberResponse,
    AddMemberRequest, ChangeMemberRoleRequest, CreateInviteRequest,
    OrgInviteResponse, AcceptInviteRequest, GrantOrgCreditsRequest,
    OrgCreditUsageResponse, OrgCreateUserRequest, OrgCreateUserResponse,
)
from app.services.org_service import (
    create_org, get_org, list_orgs, update_org, deactivate_org,
    add_member, remove_member, change_member_role, list_members,
    create_invite, accept_invite, list_invites, revoke_invite,
    grant_org_credits, get_org_credit_balance, get_org_usage_by_member,
    get_member_count,
)
from app.services.activity_service import log_activity
from app.services.credit_service import initialize_user_credits
from app.services.email_service import send_admin_created_account_email, send_org_invite_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/orgs", tags=["organizations"])


# ─── Helpers ──────────────────────────────────────────────────────────

def _require_org_access(db: Session, org_id, user: User):
    """Ensure user is super_admin or org_admin of this org."""
    if getattr(user, 'role', 'member') == 'super_admin':
        return
    member = db.query(OrganizationMember).filter(
        OrganizationMember.org_id == org_id,
        OrganizationMember.user_id == user.id,
        OrganizationMember.role == "org_admin",
    ).first()
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this organization")


def _build_org_response(db, org) -> OrgResponse:
    count = get_member_count(db, org.id)
    return OrgResponse(
        id=org.id,
        name=org.name,
        slug=org.slug,
        is_active=org.is_active,
        max_seats=org.max_seats,
        allowed_countries=org.allowed_countries,
        can_admin_create_users=getattr(org, 'can_admin_create_users', False) or False,
        can_admin_make_admins=getattr(org, 'can_admin_make_admins', False) or False,
        allowed_features=getattr(org, 'allowed_features', None),
        initial_credits=getattr(org, 'initial_credits', 3) or 3,
        total_credits=org.total_credits,
        used_credits=org.used_credits,
        remaining_credits=org.total_credits - org.used_credits,
        member_count=count,
        created_at=org.created_at,
    )


# ─── Organization CRUD ───────────────────────────────────────────────

@router.post("/", response_model=OrgResponse, status_code=status.HTTP_201_CREATED)
def api_create_org(
    body: CreateOrgRequest,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Create a new organization (super_admin only)."""
    org = create_org(
        db, body.name, body.slug, body.max_seats, body.allowed_countries, admin.id,
        can_admin_create_users=body.can_admin_create_users,
        can_admin_make_admins=body.can_admin_make_admins,
        allowed_features=body.allowed_features,
        initial_credits=body.initial_credits,
    )
    log_activity(db, admin.id, "create_org", "organization", org.id, {"name": body.name, "slug": body.slug})
    return _build_org_response(db, org)


@router.get("/", response_model=list[OrgResponse])
def api_list_orgs(
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """List all organizations (super_admin only)."""
    orgs = list_orgs(db)
    return [_build_org_response(db, o) for o in orgs]


@router.get("/my", response_model=OrgResponse)
def api_get_my_org(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get the organization the current user belongs to."""
    member = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == current_user.id
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="You are not a member of any organization")
    org = get_org(db, member.org_id)
    return _build_org_response(db, org)


@router.get("/{org_id}", response_model=OrgResponse)
def api_get_org(
    org_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get org details (org_admin of own org or super_admin)."""
    _require_org_access(db, org_id, current_user)
    org = get_org(db, org_id)
    return _build_org_response(db, org)


@router.patch("/{org_id}", response_model=OrgResponse)
def api_update_org(
    org_id: str,
    body: UpdateOrgRequest,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Update org settings (super_admin only)."""
    org = update_org(db, org_id, **body.model_dump(exclude_unset=True))
    log_activity(db, admin.id, "update_org", "organization", org.id, body.model_dump(exclude_unset=True))
    return _build_org_response(db, org)


@router.delete("/{org_id}")
def api_deactivate_org(
    org_id: str,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Deactivate an org (super_admin only)."""
    deactivate_org(db, org_id)
    log_activity(db, admin.id, "deactivate_org", "organization", org_id)
    return {"message": "Organization deactivated"}


# ─── Members ─────────────────────────────────────────────────────────

@router.get("/{org_id}/members", response_model=list[OrgMemberResponse])
def api_list_members(
    org_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List org members."""
    _require_org_access(db, org_id, current_user)
    return list_members(db, org_id)


@router.post("/{org_id}/members", response_model=OrgMemberResponse)
def api_add_member(
    org_id: str,
    body: AddMemberRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add a member (org_admin or super_admin)."""
    _require_org_access(db, org_id, current_user)
    member = add_member(db, org_id, str(body.user_id), body.role)
    user = db.query(User).filter(User.id == body.user_id).first()
    log_activity(db, current_user.id, "add_org_member", "organization", org_id, {"user_id": str(body.user_id)})
    return OrgMemberResponse(
        user_id=user.id, email=user.email, username=user.username,
        full_name=user.full_name, role=member.role, joined_at=member.joined_at,
    )


@router.delete("/{org_id}/members/{user_id}")
def api_remove_member(
    org_id: str,
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Remove a member."""
    _require_org_access(db, org_id, current_user)
    remove_member(db, org_id, user_id)
    log_activity(db, current_user.id, "remove_org_member", "organization", org_id, {"user_id": user_id})
    return {"message": "Member removed"}


@router.patch("/{org_id}/members/{user_id}/role")
def api_change_member_role(
    org_id: str,
    user_id: str,
    body: ChangeMemberRoleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Change a member's role."""
    _require_org_access(db, org_id, current_user)
    change_member_role(db, org_id, user_id, body.role)
    log_activity(db, current_user.id, "change_org_role", "organization", org_id, {"user_id": user_id, "new_role": body.role})
    return {"message": f"Role changed to {body.role}"}


# ─── Invitations ─────────────────────────────────────────────────────

@router.post("/{org_id}/invites", response_model=OrgInviteResponse)
async def api_create_invite(
    org_id: str,
    body: CreateInviteRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send an org invite with email notification."""
    _require_org_access(db, org_id, current_user)
    invite = create_invite(db, org_id, body.email, body.role, current_user.id)
    log_activity(db, current_user.id, "create_org_invite", "organization", org_id, {"email": body.email})

    # Send invite email
    org = get_org(db, org_id)
    origin = request.headers.get("origin") or request.headers.get("referer")
    frontend_url = origin.rstrip("/") if origin else None
    background_tasks.add_task(
        send_org_invite_email, body.email, org.name, invite.token,
        current_user.username, frontend_url,
    )

    return invite


@router.get("/{org_id}/invites", response_model=list[OrgInviteResponse])
def api_list_invites(
    org_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List pending invites."""
    _require_org_access(db, org_id, current_user)
    return list_invites(db, org_id)


@router.delete("/{org_id}/invites/{invite_id}")
def api_revoke_invite(
    org_id: str,
    invite_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke a pending invite."""
    _require_org_access(db, org_id, current_user)
    revoke_invite(db, org_id, invite_id)
    return {"message": "Invite revoked"}


@router.post("/accept-invite")
def api_accept_invite(
    body: AcceptInviteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Accept an org invite using the invite token."""
    accept_invite(db, body.token, current_user.id)
    log_activity(db, current_user.id, "accept_org_invite", "user", current_user.id)
    return {"message": "Successfully joined the organization"}


# ─── Org Credits ─────────────────────────────────────────────────────

@router.post("/{org_id}/credits")
def api_grant_org_credits(
    org_id: str,
    body: GrantOrgCreditsRequest,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Grant credits to an org pool (super_admin only)."""
    result = grant_org_credits(db, org_id, body.amount, admin.id, body.description)
    log_activity(db, admin.id, "grant_org_credits", "organization", org_id, {"amount": body.amount})
    return {"message": f"Granted {body.amount} credits", **result}


@router.get("/{org_id}/credits")
def api_get_org_credits(
    org_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get org credit balance."""
    _require_org_access(db, org_id, current_user)
    return get_org_credit_balance(db, org_id)


@router.get("/{org_id}/credits/usage", response_model=list[OrgCreditUsageResponse])
def api_get_org_usage(
    org_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get per-member credit usage for an org."""
    _require_org_access(db, org_id, current_user)
    return get_org_usage_by_member(db, org_id)


# ─── Org Admin Create User ───────────────────────────────────────────

@router.post("/{org_id}/users", response_model=OrgCreateUserResponse, status_code=status.HTTP_201_CREATED)
async def api_create_user_in_org(
    org_id: str,
    body: OrgCreateUserRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a user within an organization (org_admin with permission)."""
    _require_org_access(db, org_id, current_user)

    org = get_org(db, org_id)

    # Check org permission
    if not getattr(org, 'can_admin_create_users', False):
        raise HTTPException(status_code=403, detail="This organization does not allow admin user creation")

    if body.role == "org_admin" and not getattr(org, 'can_admin_make_admins', False):
        raise HTTPException(status_code=403, detail="This organization does not allow creating org admins")

    # Check uniqueness
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if db.query(User).filter(User.username == body.username).first():
        raise HTTPException(status_code=400, detail="Username already taken")

    temp_password = secrets.token_urlsafe(12)
    new_user = User(
        email=body.email,
        username=body.username,
        password_hash=hash_password(temp_password),
        full_name=body.full_name,
        phone=body.phone,
        is_active=True,
        is_verified=True,
        must_change_password=True,
        created_by=current_user.id,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Initialize credits using org's initial_credits
    org_credits = getattr(org, 'initial_credits', 3) or 3
    try:
        initialize_user_credits(db, new_user.id, org_credits)
    except Exception:
        pass

    # Add to org
    add_member(db, org_id, str(new_user.id), body.role)

    # Send email
    if body.send_email:
        origin = request.headers.get("origin") or request.headers.get("referer")
        frontend_url = origin.rstrip("/") if origin else None
        background_tasks.add_task(send_admin_created_account_email, new_user.email, new_user.username, temp_password, org.name, frontend_url)

    log_activity(db, current_user.id, "org_create_user", "organization", org_id, {"email": body.email, "role": body.role})

    return OrgCreateUserResponse(
        id=new_user.id,
        email=new_user.email,
        username=new_user.username,
        temp_password=temp_password,
        must_change_password=True,
        message=f"User created and added to {org.name}",
    )


# ─── Org Admin Self-Service Settings ─────────────────────────────────

@router.patch("/my")
def api_update_my_org(
    body: UpdateOrgRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update own organization settings (org_admin only, limited to name)."""
    member = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == current_user.id,
        OrganizationMember.role == "org_admin",
    ).first()
    if not member:
        raise HTTPException(status_code=403, detail="Must be an org admin")

    # Org admins can only update name
    allowed = {"name"}
    changes = body.model_dump(exclude_unset=True)
    filtered = {k: v for k, v in changes.items() if k in allowed}

    if not filtered:
        raise HTTPException(status_code=400, detail="No allowed fields to update")

    org = update_org(db, member.org_id, **filtered)
    log_activity(db, current_user.id, "org_admin_update_org", "organization", org.id, filtered)
    return _build_org_response(db, org)
