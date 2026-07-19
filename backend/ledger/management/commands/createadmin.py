"""Create the first ADMIN user (idempotent).

Reads ADMIN_USERNAME / ADMIN_EMAIL / ADMIN_PASSWORD from env (see .env.example),
or pass --username/--email/--password explicitly:

    python manage.py createadmin
    python manage.py createadmin --username boss --password s3cret123
"""
import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Create (or update) the first ADMIN user from env vars or CLI options."

    def add_arguments(self, parser):
        parser.add_argument("--username", default=os.environ.get("ADMIN_USERNAME", "admin"))
        parser.add_argument("--email", default=os.environ.get("ADMIN_EMAIL", "admin@example.com"))
        parser.add_argument("--password", default=os.environ.get("ADMIN_PASSWORD", "admin123"))

    def handle(self, *args, **options):
        User = get_user_model()
        user, created = User.objects.get_or_create(
            username=options["username"],
            defaults={"email": options["email"], "role": "ADMIN", "is_staff": True, "is_superuser": True},
        )
        user.role = "ADMIN"
        user.is_staff = True
        user.is_superuser = True
        user.is_active = True
        user.set_password(options["password"])
        user.save()
        verb = "Created" if created else "Updated"
        self.stdout.write(self.style.SUCCESS(f"{verb} ADMIN user '{user.username}'."))
