"""Server-side permission check for management of ClearML queues.

Normal researchers can read queues and submit tasks, but may not create,
rename/update, delete, clear or edit queue metadata.
"""
from apiserver.apierrors import errors
from apiserver.database.model.auth import Role, User


def require_queue_admin(call):
    identity = call.identity
    # Internal server identities and the built-in root administrator are trusted.
    if identity.role in (Role.system, Role.root):
        return

    # Do not trust user-submitted flags, worker names, or Authentik UI roles.
    # For a regular session the effective ClearML auth DB role must be admin.
    admin = User.objects(
        id=identity.user,
        company=identity.company,
        role=Role.admin,
    ).only('id').first()
    if admin is None:
        raise errors.forbidden.RoleNotAllowed(
            'Only ClearML administrators may manage execution queues'
        )
