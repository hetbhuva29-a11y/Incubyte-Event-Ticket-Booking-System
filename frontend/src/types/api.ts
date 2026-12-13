export interface UserPublic {
  id: string;
  email: string;
  full_name: string;
  roles: string[];
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserPublic;
}

export interface EventPublic {
  id: string;
  event_code: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  starts_at: string;
  ticket_price: string;
  capacity: number;
  available_seats: number;
  status: "draft" | "published" | "cancelled" | "completed";
  created_at: string;
  updated_at: string;
}

export interface BookingEventSummary {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  starts_at: string;
  status: string;
}

export interface BookingPublic {
  id: string;
  receipt_number: string;
  user_id: string;
  event_id: string;
  quantity: number;
  unit_price: string;
  total_price: string;
  status: "confirmed" | "cancelled";
  booked_at: string;
  cancelled_at: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  event: BookingEventSummary | null;
}

export interface AdminOverviewResponse {
  total_events: number;
  published_events: number;
  total_capacity: number;
  total_available_seats: number;
  total_confirmed_bookings: number;
  total_tickets_sold: number;
  total_revenue: string;
  recent_bookings: BookingPublic[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface PaymentConfigResponse {
  razorpay_enabled: boolean;
  key_id: string | null;
  currency: string;
}

export interface CreateOrderResponse {
  payment_id: string;
  order_id: string;
  amount_paise: number;
  currency: string;
  key_id: string;
  event_name: string;
}

export interface RazorpayCheckoutSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
