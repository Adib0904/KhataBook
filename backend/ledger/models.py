"""
Data model for the credit ledger.

IMPORTANT: models are intentionally database-agnostic (plain Django ORM,
standard field types only) so the project runs unchanged on PostgreSQL
(production) or SQLite (local dev) — only settings.py decides the backend.

Balance is NEVER stored: it is always derived as
    total_amount - SUM(payments.amount)
via queryset annotations (see querysets below), so partial payments / EMIs
are just extra Payment rows and the ledger can never drift out of sync.
"""
from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator, RegexValidator
from django.db import models
from django.db.models import DecimalField, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone


class User(AbstractUser):
    """Portal user. ADMIN manages users; STAFF manages customers/orders/payments."""

    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        STAFF = "STAFF", "Staff"

    role = models.CharField(max_length=10, choices=Role.choices, default=Role.STAFF)

    @property
    def is_admin(self):
        return self.role == self.Role.ADMIN

    def __str__(self):
        return f"{self.username} ({self.role})"


# Digits only, international format without '+', e.g. 919876543210 — ready for wa.me links.
phone_validator = RegexValidator(
    regex=r"^\d{8,15}$",
    message="Phone must be 8-15 digits in international format, e.g. 919876543210 (no +, spaces or dashes).",
)

MONEY = dict(max_digits=12, decimal_places=2)
ZERO_MONEY = Value(0, output_field=DecimalField(**MONEY))


class Customer(models.Model):
    name = models.CharField(max_length=200)
    phone = models.CharField(max_length=15, validators=[phone_validator])
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @classmethod
    def with_balances(cls):
        """Annotate total_billed / total_paid / balance without join fan-out.

        Subqueries (instead of multi-join Sum) keep the two aggregates
        independent, so a customer with 3 orders and 5 payments is never
        double-counted.
        """
        orders_total = (
            Order.objects.filter(customer=OuterRef("pk"))
            .values("customer")
            .annotate(t=Sum("total_amount"))
            .values("t")
        )
        payments_total = (
            Payment.objects.filter(order__customer=OuterRef("pk"))
            .values("order__customer")
            .annotate(t=Sum("amount"))
            .values("t")
        )
        return cls.objects.annotate(
            total_billed=Coalesce(
                Subquery(orders_total, output_field=DecimalField(**MONEY)), ZERO_MONEY
            ),
            total_paid=Coalesce(
                Subquery(payments_total, output_field=DecimalField(**MONEY)), ZERO_MONEY
            ),
            balance=models.F("total_billed") - models.F("total_paid"),
        )


class Order(models.Model):
    """Goods given on credit. amount_received/balance/status are computed, never stored."""

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="orders")
    description = models.CharField(max_length=500)
    total_amount = models.DecimalField(
        **MONEY, validators=[MinValueValidator(0.01, "Amount must be greater than 0.")]
    )
    order_date = models.DateField(default=timezone.localdate)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-order_date", "-id"]

    def __str__(self):
        return f"#{self.pk} {self.description[:30]} ({self.customer.name})"

    @classmethod
    def with_totals(cls):
        """Annotate amount_received + balance in one query (no N+1)."""
        return cls.objects.select_related("customer").annotate(
            amount_received=Coalesce(
                Sum("payments__amount"), ZERO_MONEY, output_field=DecimalField(**MONEY)
            ),
            balance=models.F("total_amount") - models.F("amount_received"),
        )


class Payment(models.Model):
    """One repayment. EMIs/partials are simply multiple Payment rows per order."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(
        **MONEY, validators=[MinValueValidator(0.01, "Amount must be greater than 0.")]
    )
    payment_date = models.DateField(default=timezone.localdate)
    note = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-payment_date", "-id"]

    def __str__(self):
        return f"Rs {self.amount} on {self.payment_date} (order #{self.order_id})"
