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
  user_id: string;
  event_id: string;
  quantity: number;
  unit_price: string;
  total_price: string;
  status: "confirmed" | "cancelled";
  booked_at: string;
  cancelled_at: string | null;
  event: BookingEventSummary | null;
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
