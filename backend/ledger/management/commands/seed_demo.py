"""Seed demo data so the app shows something immediately.

Creates (idempotently, keyed by name/username):
  - 1 ADMIN user  (admin / admin123)
  - 1 STAFF user  (staff / staff123)
  - 2 customers, 3 orders, several payments — including an EMI example
    ("EMI 1 of 3", "EMI 2 of 3") and one fully-paid order.

Run:  python manage.py seed_demo
"""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from ledger.models import Customer, Order, Payment


class Command(BaseCommand):
    help = "Seed demo users, customers, orders and payments."

    def handle(self, *args, **options):
        User = get_user_model()
        today = timezone.localdate()

        # ---- users
        admin, _ = User.objects.get_or_create(
            username="admin",
            defaults={"email": "admin@example.com", "role": "ADMIN", "is_staff": True, "is_superuser": True},
        )
        admin.set_password("admin123")
        admin.role, admin.is_staff, admin.is_superuser = "ADMIN", True, True
        admin.save()

        staff, _ = User.objects.get_or_create(
            username="staff",
            defaults={"email": "staff@example.com", "role": "STAFF"},
        )
        staff.set_password("staff123")
        staff.role = "STAFF"
        staff.save()

        # ---- customers
        ramesh, _ = Customer.objects.get_or_create(
            name="Ramesh Kumar",
            defaults={"phone": "919876543210", "notes": "Buys hardware supplies monthly."},
        )
        sunita, _ = Customer.objects.get_or_create(
            name="Sunita Traders",
            defaults={"phone": "918765432109", "notes": "Wholesale customer, prefers EMI."},
        )

        if Order.objects.exists():
            self.stdout.write(self.style.WARNING("Orders already exist — skipping order/payment seed."))
            return

        # ---- order 1: partially paid (one-off partial payment)
        o1 = Order.objects.create(
            customer=ramesh,
            description="Cement bags x 20",
            total_amount=Decimal("12000.00"),
            order_date=today - timedelta(days=40),
        )
        Payment.objects.create(order=o1, amount=Decimal("5000.00"),
                               payment_date=today - timedelta(days=30), note="cash")

        # ---- order 2: EMI example — 3 installments, 2 paid so far
        o2 = Order.objects.create(
            customer=sunita,
            description="Steel rods bundle",
            total_amount=Decimal("30000.00"),
            order_date=today - timedelta(days=75),
        )
        Payment.objects.create(order=o2, amount=Decimal("10000.00"),
                               payment_date=today - timedelta(days=60), note="EMI 1 of 3")
        Payment.objects.create(order=o2, amount=Decimal("10000.00"),
                               payment_date=today - timedelta(days=30), note="EMI 2 of 3")

        # ---- order 3: fully paid
        o3 = Order.objects.create(
            customer=ramesh,
            description="Paint buckets x 5",
            total_amount=Decimal("4500.00"),
            order_date=today - timedelta(days=15),
        )
        Payment.objects.create(order=o3, amount=Decimal("4500.00"),
                               payment_date=today - timedelta(days=10), note="UPI full settlement")

        self.stdout.write(self.style.SUCCESS(
            "Seeded: admin/admin123, staff/staff123, 2 customers, 3 orders, 4 payments (incl. EMI example)."
        ))
