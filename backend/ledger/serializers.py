from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import Customer, Order, Payment

User = get_user_model()


# --------------------------------------------------------------------- users
class UserSerializer(serializers.ModelSerializer):
    """ADMIN-only user management. Password is write-only and properly hashed."""

    password = serializers.CharField(
        write_only=True, required=False, allow_blank=False, style={"input_type": "password"}
    )

    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "role", "is_active", "password"]

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        password = validated_data.pop("password", None)
        if not password:
            raise serializers.ValidationError({"password": "Password is required for new users."})
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        user = super().update(instance, validated_data)
        if password:
            user.set_password(password)
            user.save(update_fields=["password"])
        return user


class MeSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "role"]


# ----------------------------------------------------------------- customers
class CustomerSerializer(serializers.ModelSerializer):
    # Computed by Customer.with_balances(); read-only on the API.
    total_billed = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    total_paid = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    balance = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Customer
        fields = ["id", "name", "phone", "notes", "created_at", "total_billed", "total_paid", "balance"]
        read_only_fields = ["created_at"]


# ------------------------------------------------------------------ payments
class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ["id", "order", "amount", "payment_date", "note", "created_at"]
        read_only_fields = ["created_at"]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than 0.")
        return value


# -------------------------------------------------------------------- orders
class OrderSerializer(serializers.ModelSerializer):
    # Computed via Order.with_totals() annotations — never stored on the row.
    amount_received = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    balance = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    status = serializers.SerializerMethodField()
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    customer_phone = serializers.CharField(source="customer.phone", read_only=True)

    class Meta:
        model = Order
        fields = [
            "id", "customer", "customer_name", "customer_phone",
            "description", "total_amount", "order_date", "created_at",
            "amount_received", "balance", "status",
        ]
        read_only_fields = ["created_at"]

    def get_status(self, obj):
        balance = getattr(obj, "balance", None)
        if balance is None:  # instance not annotated (e.g. right after create)
            received = sum(p.amount for p in obj.payments.all())
            balance = obj.total_amount - received
        return "PAID" if balance <= 0 else "PENDING"

    def validate_total_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than 0.")
        return value


class OrderDetailSerializer(OrderSerializer):
    """Order + inline payments timeline (EMIs visible at a glance)."""

    payments = PaymentSerializer(many=True, read_only=True)

    class Meta(OrderSerializer.Meta):
        fields = OrderSerializer.Meta.fields + ["payments"]
