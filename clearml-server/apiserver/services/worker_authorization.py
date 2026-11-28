"""Authorization gate for machine agents that consume ClearML execution queues.

A UI label, user-supplied worker name or JWT role alone is insufficient.
The flag is read from the server-side auth database on every protected request.
"""
from apiserver.apierrors import errors
from apiserver.database.model.auth import User, Role


def require_approved_worker(call):
    identity = call.identity
    # Built-in ClearML internal services use dedicated system identities.
    if identity.role in (Role.system, Role.root):
        return
    worker_user = User.objects(
        id=identity.user,
        company=identity.company,
        role=Role.user,
        is_worker_service=True,
    ).only('id').first()
    if worker_user is None:
        raise errors.forbidden.RoleNotAllowed(
            'Only administrator-provisioned worker identities may run agents'
        )
