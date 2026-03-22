"""
Organization service — CRUD, membership, invitations, credit pool
"""
import logging
import secrets
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc
from fastapi import HTTPException, status

from app.models.organization import Organization, OrganizationMember, OrgInvite
from app.models.credit import CreditTransaction
from app.models.user import User

logger = logging.getLogger(__name__)


# ─── Organization CRUD ────────────────────────────────────────────────

def create_org(db: Session, name: str, slug: str, max_seats: int, allowed_countries: list | None, created_by, **kwargs) -> Organization:
    existing = db.query(Organization).filter(Organization.slug == slug).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Organization slug already exists")

    org = Organization(
        name=name,
        slug=slug,
        max_seats=max_seats,
        allowed_countries=allowed_countries or [],
        created_by=created_by,
    )
    # Apply optional permission fields
    for key in ("can_admin_create_users", "can_admin_make_admins", "allowed_features", "initial_credits"):
        if key in kwargs and kwargs[key] is not None:
            setattr(org, key, kwargs[key])

    db.add(org)
    db.commit()
    db.refresh(org)
    return org


def get_org(db: Session, org_id) -> Organization:
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    return org


def list_orgs(db: Session) -> list[Organization]:
    return db.query(Organization).order_by(Organization.created_at.desc()).all()


def update_org(db: Session, org_id, **kwargs) -> Organization:
    org = get_org(db, org_id)
    for k, v in kwargs.items():
        if v is not None:
            setattr(org, k, v)
    db.commit()
    db.refresh(org)
    return org


def deactivate_org(db: Session, org_id) -> Organization:
    org = get_org(db, org_id)
    org.is_active = False
    db.commit()
    return org


# ─── Membership ───────────────────────────────────────────────────────

def get_member_count(db: Session, org_id) -> int:
    return db.query(sqlfunc.count(OrganizationMember.id)).filter(
        OrganizationMember.org_id == org_id
    ).scalar() or 0


def add_member(db: Session, org_id, user_id, role: str = "member") -> OrganizationMember:
    org = get_org(db, org_id)

    # Seat limit check
    count = get_member_count(db, org_id)
    if count >= org.max_seats:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Organization has reached its seat limit ({org.max_seats})",
        )

    # Check not already a member
    existing = db.query(OrganizationMember).filter(
        OrganizationMember.org_id == org_id,
        OrganizationMember.user_id == user_id,
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already a member")

    member = OrganizationMember(org_id=org_id, user_id=user_id, role=role)
    db.add(member)

    # Update user role if becoming org_admin
    if role == "org_admin":
        user = db.query(User).filter(User.id == user_id).first()
        if user and user.role == "member":
            user.role = "org_admin"

    db.commit()
    db.refresh(member)
    return member


def remove_member(db: Session, org_id, user_id):
    member = db.query(OrganizationMember).filter(
        OrganizationMember.org_id == org_id,
        OrganizationMember.user_id == user_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    # Prevent removing last org_admin
    if member.role == "org_admin":
        admin_count = db.query(sqlfunc.count(OrganizationMember.id)).filter(
            OrganizationMember.org_id == org_id,
            OrganizationMember.role == "org_admin",
        ).scalar()
        if admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot remove the last org admin",
            )

    db.delete(member)

    # Reset user role if they have no other org_admin memberships
    other_admin = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == user_id,
        OrganizationMember.role == "org_admin",
        OrganizationMember.org_id != org_id,
    ).first()
    if not other_admin:
        user = db.query(User).filter(User.id == user_id).first()
        if user and user.role == "org_admin":
            user.role = "member"

    db.commit()


def change_member_role(db: Session, org_id, user_id, new_role: str):
    member = db.query(OrganizationMember).filter(
        OrganizationMember.org_id == org_id,
        OrganizationMember.user_id == user_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    old_role = member.role
    member.role = new_role

    # Update user role
    user = db.query(User).filter(User.id == user_id).first()
    if new_role == "org_admin" and user and user.role == "member":
        user.role = "org_admin"
    elif new_role == "member" and old_role == "org_admin" and user:
        # Check if they are admin in any other org
        other_admin = db.query(OrganizationMember).filter(
            OrganizationMember.user_id == user_id,
            OrganizationMember.role == "org_admin",
            OrganizationMember.org_id != org_id,
        ).first()
        if not other_admin and user.role == "org_admin":
            user.role = "member"

    db.commit()
    db.refresh(member)
    return member


def list_members(db: Session, org_id) -> list[dict]:
    members = db.query(OrganizationMember).filter(OrganizationMember.org_id == org_id).all()
    result = []
    for m in members:
        user = db.query(User).filter(User.id == m.user_id).first()
        if user:
            result.append({
                "user_id": user.id,
                "email": user.email,
                "username": user.username,
                "full_name": user.full_name,
                "role": m.role,
                "joined_at": m.joined_at,
            })
    return result


# ─── Invitations ──────────────────────────────────────────────────────

def create_invite(db: Session, org_id, email: str, role: str, invited_by) -> OrgInvite:
    org = get_org(db, org_id)

    # Seat limit pre-check (current members + pending invites)
    member_count = get_member_count(db, org_id)
    pending_count = db.query(sqlfunc.count(OrgInvite.id)).filter(
        OrgInvite.org_id == org_id,
        OrgInvite.accepted == False,
        OrgInvite.expires_at > datetime.now(timezone.utc),
    ).scalar() or 0

    if member_count + pending_count >= org.max_seats:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Organization has reached its seat limit ({org.max_seats})",
        )

    # Check if already invited
    existing = db.query(OrgInvite).filter(
        OrgInvite.org_id == org_id,
        OrgInvite.email == email,
        OrgInvite.accepted == False,
        OrgInvite.expires_at > datetime.now(timezone.utc),
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invite already pending for this email")

    invite = OrgInvite(
        org_id=org_id,
        email=email,
        role=role,
        token=secrets.token_urlsafe(32),
        invited_by=invited_by,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)
    return invite


def accept_invite(db: Session, token: str, user_id) -> OrganizationMember:
    invite = db.query(OrgInvite).filter(OrgInvite.token == token, OrgInvite.accepted == False).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invalid or already used invite")

    if invite.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Invite has expired")

    # Verify user email matches invite
    user = db.query(User).filter(User.id == user_id).first()
    if not user or user.email != invite.email:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This invite is not for your account")

    member = add_member(db, invite.org_id, user_id, invite.role)
    invite.accepted = True
    db.commit()
    return member


def list_invites(db: Session, org_id) -> list[OrgInvite]:
    return db.query(OrgInvite).filter(
        OrgInvite.org_id == org_id,
        OrgInvite.accepted == False,
    ).order_by(OrgInvite.created_at.desc()).all()


def revoke_invite(db: Session, org_id, invite_id):
    invite = db.query(OrgInvite).filter(
        OrgInvite.id == invite_id,
        OrgInvite.org_id == org_id,
    ).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    db.delete(invite)
    db.commit()


# ─── Org Credits ──────────────────────────────────────────────────────

def grant_org_credits(db: Session, org_id, amount: int, admin_id, description: str = None) -> dict:
    org = db.query(Organization).filter(Organization.id == org_id).with_for_update().first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")

    org.total_credits += amount

    tx = CreditTransaction(
        user_id=admin_id,
        org_id=org_id,
        amount=amount,
        transaction_type="org_grant",
        description=description or f"Granted {amount} credits to org",
        admin_user_id=admin_id,
    )
    db.add(tx)
    db.commit()

    return {
        "total_credits": org.total_credits,
        "used_credits": org.used_credits,
        "remaining": org.total_credits - org.used_credits,
    }


def get_org_credit_balance(db: Session, org_id) -> dict:
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    return {
        "total_credits": org.total_credits,
        "used_credits": org.used_credits,
        "remaining": org.total_credits - org.used_credits,
    }


def get_org_usage_by_member(db: Session, org_id) -> list[dict]:
    """Get credit usage broken down by member."""
    members = db.query(OrganizationMember).filter(OrganizationMember.org_id == org_id).all()
    result = []
    for m in members:
        used = db.query(sqlfunc.count(CreditTransaction.id)).filter(
            CreditTransaction.user_id == m.user_id,
            CreditTransaction.org_id == org_id,
            CreditTransaction.amount < 0,
        ).scalar() or 0
        user = db.query(User).filter(User.id == m.user_id).first()
        if user:
            result.append({
                "user_id": user.id,
                "username": user.username,
                "email": user.email,
                "credits_used": used,
            })
    return result


# ─── Geofence Check ──────────────────────────────────────────────────

def validate_geofence(db: Session, org_id, country_code: str | None) -> bool:
    """Check if a country code is allowed for this org. Returns True if OK."""
    if not country_code:
        return True  # Can't determine country, allow

    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org or not org.allowed_countries:
        return True  # No restrictions

    return country_code in org.allowed_countries
