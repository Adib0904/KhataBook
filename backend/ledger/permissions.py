from rest_framework.permissions import BasePermission


class IsAdminRole(BasePermission):
    """Allow only active users whose role is ADMIN (user management, etc.)."""

    message = "Only ADMIN users may perform this action."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and user.is_admin)
