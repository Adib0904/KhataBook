from datetime import datetime

from django.contrib.auth import get_user_model
from django.db.models import Count, DecimalField, F, Q, Sum, Value
from django.db.models.functions import Coalesce, TruncMonth
from rest_framework import status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Customer, Order, Payment
from .permissions import IsAdminRole
from .serializers import (
    CustomerSerializer,
    MeSerializer,
    OrderDetailSerializer,
    OrderSerializer,
    PaymentSerializer,
    UserSerializer,
)

User = get_user_model()

ZERO = Value(0, output_field=DecimalField(max_digits=12, decimal_places=2))


# ------------------------------------------------------------------------ auth
class LoginView(ObtainAuthToken):
    """POST {username, password} -> {token, user}. Open endpoint."""

    def post(self, request, *args, **kwargs):
        serializer = self.serializer_class(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        if not user.is_active:
            return Response({"detail": "Account is deactivated."}, status=status.HTTP_403_FORBIDDEN)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "user": MeSerializer(user).data})


class LogoutView(APIView):
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({"detail": "Logged out."})


class MeView(APIView):
    def get(self, request):
        return Response(MeSerializer(request.user).data)


# ----------------------------------------------------------------------- users
class UserViewSet(viewsets.ModelViewSet):
    """Full user CRUD — ADMIN role only (STAFF gets 403)."""

    queryset = User.objects.all().order_by("username")
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]

    def destroy(self, request, *args, **kwargs):
        if self.get_object() == request.user:
            return Response(
                {"detail": "You cannot delete your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)

    def _set_active(self, request, active):
        user = self.get_object()
        if user == request.user and not active:
            return Response(
                {"detail": "You cannot deactivate your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = active
        user.save(update_fields=["is_active"])
        return Response(UserSerializer(user).data)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        return self._set_active(request, True)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        return self._set_active(request, False)


# ------------------------------------------------------------------- customers
class CustomerViewSet(viewsets.ModelViewSet):
    """Customer CRUD; every row carries total_billed / total_paid / balance."""

    serializer_class = CustomerSerializer
    filter_backends = [SearchFilter]
    search_fields = ["name", "phone"]

    def get_queryset(self):
        return Customer.with_balances()


# ---------------------------------------------------------------------- orders
class OrderViewSet(viewsets.ModelViewSet):
    """Order CRUD. Filters: ?customer=<id> and ?status=PENDING|PAID."""

    def get_serializer_class(self):
        if self.action == "retrieve":
            return OrderDetailSerializer
        return OrderSerializer

    def get_queryset(self):
        qs = Order.with_totals().prefetch_related("payments")
        customer = self.request.query_params.get("customer")
        if customer:
            qs = qs.filter(customer_id=customer)
        status_param = (self.request.query_params.get("status") or "").upper()
        if status_param == "PAID":
            qs = qs.filter(balance__lte=0)
        elif status_param == "PENDING":
            qs = qs.filter(balance__gt=0)
        return qs

    def _annotated(self, pk):
        return Order.with_totals().get(pk=pk)

    # Re-serialize from the annotated queryset so computed fields
    # (amount_received/balance/status) are present in write responses too.
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        data = OrderSerializer(self._annotated(instance.pk)).data
        return Response(data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        serializer = self.get_serializer(self.get_object(), data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        return Response(OrderSerializer(self._annotated(instance.pk)).data)


# -------------------------------------------------------------------- payments
class PaymentViewSet(viewsets.ModelViewSet):
    """Payments: list (filter by ?order=<id>), create, delete."""

    serializer_class = PaymentSerializer
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        qs = Payment.objects.select_related("order", "order__customer")
        order = self.request.query_params.get("order")
        if order:
            qs = qs.filter(order_id=order)
        return qs


# ------------------------------------------------------------------- dashboard
class DashboardView(APIView):
    """Aggregated dashboard data.

    Query params (all optional):
        customer  — scope EVERYTHING to one customer
        date_from, date_to (YYYY-MM-DD) — scope total_received + the payments
                    time series. Outstanding / order counts are current-state
                    numbers, so the date range does not apply to them.
        group     — 'day' (default) or 'month' for the time series buckets.
    """

    def get(self, request):
        customer_id = request.query_params.get("customer")
        date_from = self._parse_date(request.query_params.get("date_from"))
        date_to = self._parse_date(request.query_params.get("date_to"))
        group = request.query_params.get("group", "day")

        orders = Order.with_totals()
        payments = Payment.objects.all()
        if customer_id:
            orders = orders.filter(customer_id=customer_id)
            payments = payments.filter(order__customer_id=customer_id)

        payments_in_range = payments
        if date_from:
            payments_in_range = payments_in_range.filter(payment_date__gte=date_from)
        if date_to:
            payments_in_range = payments_in_range.filter(payment_date__lte=date_to)

        # ---- summary cards (single aggregate query over annotated orders)
        totals = orders.aggregate(
            total_billed=Coalesce(Sum("total_amount"), ZERO),
            pending_orders=Count("id", filter=Q(balance__gt=0)),
            paid_orders=Count("id", filter=Q(balance__lte=0)),
        )
        received_all_time = payments.aggregate(t=Coalesce(Sum("amount"), ZERO))["t"]
        received_in_range = payments_in_range.aggregate(t=Coalesce(Sum("amount"), ZERO))["t"]

        # ---- payments time series for the chart
        # payment_date is already a DateField, so daily buckets need no Trunc;
        # monthly buckets use TruncMonth (DateField-safe on every backend).
        if group == "month":
            series_qs = payments_in_range.annotate(bucket=TruncMonth("payment_date"))
        else:
            series_qs = payments_in_range.annotate(bucket=F("payment_date"))
        series = (
            series_qs.values("bucket")
            .annotate(total=Sum("amount"), count=Count("id"))
            .order_by("bucket")
        )
        time_series = [
            {"date": row["bucket"].isoformat(), "total": row["total"], "count": row["count"]}
            for row in series
        ]

        # ---- top customers by outstanding balance
        debtors = Customer.with_balances().filter(balance__gt=0).order_by("-balance")
        if customer_id:
            debtors = debtors.filter(pk=customer_id)
        top_customers = [
            {"id": c.pk, "name": c.name, "phone": c.phone, "balance": c.balance}
            for c in debtors[:8]
        ]

        # ---- recent activity feed (latest orders + payments, newest first)
        recent_orders = orders.order_by("-created_at")[:6]
        recent_payments = payments.select_related("order", "order__customer").order_by("-created_at")[:6]
        activity = [
            {
                "type": "order",
                "id": o.pk,
                "customer_id": o.customer_id,
                "customer": o.customer.name,
                "description": o.description,
                "amount": o.total_amount,
                "date": o.order_date.isoformat(),
                "created_at": o.created_at.isoformat(),
            }
            for o in recent_orders
        ] + [
            {
                "type": "payment",
                "id": p.pk,
                "order_id": p.order_id,
                "customer_id": p.order.customer_id,
                "customer": p.order.customer.name,
                "description": p.note or p.order.description,
                "amount": p.amount,
                "date": p.payment_date.isoformat(),
                "created_at": p.created_at.isoformat(),
            }
            for p in recent_payments
        ]
        activity.sort(key=lambda item: item["created_at"], reverse=True)

        return Response(
            {
                "total_billed": totals["total_billed"],
                "total_received": received_all_time,
                "received_in_range": received_in_range,
                "total_outstanding": totals["total_billed"] - received_all_time,
                "pending_orders": totals["pending_orders"],
                "paid_orders": totals["paid_orders"],
                "time_series": time_series,
                "top_customers": top_customers,
                "activity": activity[:10],
            }
        )

    @staticmethod
    def _parse_date(value):
        if not value:
            return None
        try:
            return datetime.strptime(value, "%Y-%m-%d").date()
        except ValueError:
            return None
