import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Calendar, CheckCircle2, MapPin, Receipt, Tag, Users } from "lucide-react";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { BookingReceiptModal } from "../components/BookingReceiptModal";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../features/auth/AuthContext";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { queryClient } from "../lib/query-client";
import { loadRazorpayScript } from "../lib/razorpay";
import { bookTicketsSchema, type BookTicketsFormValues } from "../schemas/forms";
import type {
  BookingPublic,
  CreateOrderResponse,
  EventPublic,
  PaymentConfigResponse,
  RazorpayCheckoutSuccess,
} from "../types/api";

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { isAuthenticated, user } = useAuth();
  const [confirmedBooking, setConfirmedBooking] = useState<BookingPublic | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const { data: paymentConfig } = useQuery({
    queryKey: ["payments", "config"],
    queryFn: () => apiRequest<PaymentConfigResponse>("/api/payments/config"),
    staleTime: 60_000,
  });

  const {
    data: event,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["event", eventId],
    queryFn: () => apiRequest<EventPublic>(`/api/events/${eventId}`),
    enabled: Boolean(eventId),
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<BookTicketsFormValues>({
    resolver: zodResolver(bookTicketsSchema),
    defaultValues: { quantity: 1 },
  });

  const quantity = watch("quantity") || 1;

  const bookMutation = useMutation({
    mutationFn: (values: BookTicketsFormValues) =>
      apiRequest<BookingPublic>(`/api/events/${eventId}/book`, {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({ quantity: values.quantity }),
      }),
    onSuccess: (booking) => {
      setConfirmedBooking(booking);
      setPaymentError(null);
      idempotencyKeyRef.current = crypto.randomUUID();
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
    },
    onError: () => {
      idempotencyKeyRef.current = crypto.randomUUID();
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
    },
  });

  const handleCheckout = async (values: BookTicketsFormValues) => {
    setPaymentError(null);
    const isPaidEvent = Number(event?.ticket_price ?? 0) > 0;

    if (!paymentConfig?.razorpay_enabled || !isPaidEvent) {
      bookMutation.mutate(values);
      return;
    }

    setIsPaying(true);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setPaymentError("Unable to load Razorpay Checkout. Check your network connection.");
        setIsPaying(false);
        return;
      }

      const order = await apiRequest<CreateOrderResponse>("/api/payments/razorpay/order", {
        method: "POST",
        body: JSON.stringify({ event_id: eventId, quantity: values.quantity }),
      });

      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: "StagePass",
        description: `${order.event_name} (${values.quantity} ticket${values.quantity > 1 ? "s" : ""})`,
        order_id: order.order_id,
        prefill: {
          name: user?.full_name,
          email: user?.email,
        },
        theme: { color: "#09090b" },
        handler: async (response: RazorpayCheckoutSuccess) => {
          try {
            const booking = await apiRequest<BookingPublic>("/api/payments/razorpay/verify", {
              method: "POST",
              body: JSON.stringify(response),
            });
            setConfirmedBooking(booking);
            setShowReceipt(true);
            queryClient.invalidateQueries({ queryKey: ["event", eventId] });
            queryClient.invalidateQueries({ queryKey: ["events"] });
            queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
          } catch (err) {
            setPaymentError(
              err instanceof ApiClientError ? err.message : "Payment verification failed.",
            );
          } finally {
            setIsPaying(false);
          }
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
            setPaymentError("Payment was cancelled before completion.");
          },
        },
      });
      rzp.open();
    } catch (err) {
      setIsPaying(false);
      setPaymentError(
        err instanceof ApiClientError ? err.message : "Failed to start payment checkout.",
      );
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl animate-pulse rounded-xl border border-zinc-200 bg-white p-8">
        <div className="h-8 w-2/3 rounded bg-zinc-200" />
        <div className="mt-4 h-24 rounded bg-zinc-100" />
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <p className="font-semibold">Unable to load event</p>
        <p className="mt-1 text-sm">{(error as Error)?.message ?? "Event not found."}</p>
        <Link to="/" className="mt-4 inline-flex items-center gap-1 text-sm font-medium underline">
          <ArrowLeft className="h-4 w-4" /> Back to events
        </Link>
      </div>
    );
  }

  const isSoldOut = event.available_seats <= 0;
  const isStarted = new Date(event.starts_at).getTime() <= Date.now();
  const isNotPublished = event.status !== "published";
  const bookingDisabled = isSoldOut || isStarted || isNotPublished;
  const estimatedTotal = (Number(event.ticket_price) * Number(quantity || 0)).toFixed(2);

  const apiError =
    paymentError ??
    (bookMutation.error instanceof ApiClientError
      ? bookMutation.error.message
      : bookMutation.error
        ? "Booking failed. Please try again."
        : null);

  const isBusy = bookMutation.isPending || isPaying;
  const useRazorpay = Boolean(paymentConfig?.razorpay_enabled && Number(event.ticket_price) > 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All events
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="space-y-6 rounded-xl border border-zinc-200 bg-white p-6 sm:p-8 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="rounded border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 font-mono text-xs font-medium text-zinc-700">
              {event.event_code}
            </span>
            <StatusBadge status={isSoldOut ? "sold_out" : event.status} />
          </div>

          <div>
            <h1 className="text-3xl font-bold tracking-tight text-zinc-950">{event.name}</h1>
            {event.description && (
              <p className="mt-3 leading-relaxed text-zinc-600">{event.description}</p>
            )}
          </div>

          <dl className="grid grid-cols-1 gap-4 border-t border-zinc-200 pt-6 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2.5 text-zinc-700">
              <Calendar className="mt-0.5 h-4 w-4 text-zinc-500" aria-hidden="true" />
              <div>
                <dt className="text-xs text-zinc-500">Date & Time</dt>
                <dd className="font-medium text-zinc-950">
                  {new Date(event.starts_at).toLocaleString()}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-zinc-700">
              <MapPin className="mt-0.5 h-4 w-4 text-zinc-500" aria-hidden="true" />
              <div>
                <dt className="text-xs text-zinc-500">Venue</dt>
                <dd className="font-medium text-zinc-950">{event.venue}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-zinc-700">
              <Tag className="mt-0.5 h-4 w-4 text-zinc-500" aria-hidden="true" />
              <div>
                <dt className="text-xs text-zinc-500">Category</dt>
                <dd className="font-medium text-zinc-950">{event.category}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-zinc-700">
              <Users className="mt-0.5 h-4 w-4 text-zinc-500" aria-hidden="true" />
              <div>
                <dt className="text-xs text-zinc-500">Availability</dt>
                <dd className="font-medium text-zinc-950">
                  {event.available_seats} of {event.capacity} seats left
                </dd>
              </div>
            </div>
          </dl>

          {confirmedBooking && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  Reservation Confirmed · {confirmedBooking.receipt_number}
                </div>
                <button
                  type="button"
                  onClick={() => setShowReceipt(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  View Receipt
                </button>
              </div>
              <p className="mt-1 text-sm text-emerald-800">
                Reserved {confirmedBooking.quantity} ticket(s) for ${confirmedBooking.total_price}.{" "}
                <Link to="/bookings" className="font-semibold underline">
                  Go to My Bookings
                </Link>
              </p>
            </div>
          )}
        </div>

        <aside className="h-fit rounded-xl border border-zinc-200 bg-white p-6">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Ticket Price</p>
          <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-zinc-950">
            ${event.ticket_price}
          </p>

          {!isAuthenticated ? (
            <div className="mt-6 space-y-3 border-t border-zinc-200 pt-5">
              <p className="text-sm text-zinc-600">Sign in to reserve seats for this event.</p>
              <Link
                to="/login"
                className="block w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-zinc-800"
              >
                Log in to Book
              </Link>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit(handleCheckout)}
              className="mt-6 space-y-4 border-t border-zinc-200 pt-5"
            >
              <div>
                <label htmlFor="book-qty" className="block text-xs font-medium text-zinc-700">
                  Quantity
                </label>
                <input
                  id="book-qty"
                  type="number"
                  min={1}
                  max={Math.max(1, event.available_seats)}
                  disabled={bookingDisabled || isBusy}
                  {...register("quantity")}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 disabled:bg-zinc-100"
                />
                {errors.quantity && (
                  <p className="mt-1 text-xs text-rose-600">{errors.quantity.message}</p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-sm">
                <span className="text-zinc-600">Subtotal</span>
                <span className="font-mono text-lg font-bold tabular-nums text-zinc-950">
                  ${estimatedTotal}
                </span>
              </div>

              <button
                type="submit"
                disabled={bookingDisabled || isBusy}
                className="w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500"
              >
                {isSoldOut
                  ? "Sold Out"
                  : isStarted
                    ? "Event Already Started"
                    : isNotPublished
                      ? "Unavailable"
                      : isBusy
                        ? "Processing..."
                        : useRazorpay
                          ? "Pay & Book Tickets"
                          : "Confirm Booking"}
              </button>

              {apiError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
                >
                  {apiError}
                </div>
              )}
            </form>
          )}
        </aside>
      </div>

      {showReceipt && confirmedBooking && (
        <BookingReceiptModal
          booking={confirmedBooking}
          onClose={() => setShowReceipt(false)}
        />
      )}
    </div>
  );
}
