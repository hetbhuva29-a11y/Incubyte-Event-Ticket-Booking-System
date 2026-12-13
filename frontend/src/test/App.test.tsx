import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BookingReceiptModal } from "../components/BookingReceiptModal";
import { AuthProvider } from "../features/auth/AuthContext";
import { AdminEventsPage } from "../pages/AdminEventsPage";
import { EventDetailPage } from "../pages/EventDetailPage";
import { EventsPage } from "../pages/EventsPage";
import { LoginPage } from "../pages/LoginPage";

function renderWithProviders(ui: React.ReactElement, initialRoute = "/") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialRoute]}>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("StagePass Frontend", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders upcoming events from API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "11111111-1111-1111-1111-111111111111",
              event_code: "JAZZ-01",
              name: "Midnight Jazz",
              description: "Live quartet",
              venue: "Blue Note",
              category: "Music",
              starts_at: new Date(Date.now() + 86400000).toISOString(),
              ticket_price: "45.00",
              capacity: 50,
              available_seats: 12,
              status: "published",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          page_size: 9,
          total_pages: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    renderWithProviders(<EventsPage />);
    expect(await screen.findByText("Midnight Jazz")).toBeInTheDocument();
    expect(screen.getByText("12 / 50 seats left")).toBeInTheDocument();
    expect(screen.getByText("$45.00")).toBeInTheDocument();
  });

  it("disables booking button for sold-out events", async () => {
    localStorage.setItem("stagepass_access_token", "fake-token");
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "u1",
              email: "alice@example.com",
              full_name: "Alice",
              roles: ["customer"],
              is_active: true,
              created_at: new Date().toISOString(),
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "22222222-2222-2222-2222-222222222222",
            event_code: "SOLD-01",
            name: "Sold Out Show",
            description: "No seats left",
            venue: "Arena",
            category: "Music",
            starts_at: new Date(Date.now() + 86400000).toISOString(),
            ticket_price: "99.00",
            capacity: 100,
            available_seats: 0,
            status: "published",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }),
          { status: 200 },
        ),
      );
    });

    renderWithProviders(
      <Routes>
        <Route path="/events/:eventId" element={<EventDetailPage />} />
      </Routes>,
      "/events/22222222-2222-2222-2222-222222222222",
    );

    await waitFor(() => {
      expect(screen.getByText("Sold Out Show")).toBeInTheDocument();
    });
    const btn = screen.getByRole("button", { name: /sold out/i });
    expect(btn).toBeDisabled();
  });

  it("renders login form with accessible labels", () => {
    renderWithProviders(<LoginPage />);
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
  });

  it("renders printable booking receipt modal with itemized total", () => {
    renderWithProviders(
      <BookingReceiptModal
        booking={{
          id: "b1111111-1111-1111-1111-111111111111",
          receipt_number: "RCP-B1111111",
          user_id: "u1",
          event_id: "e1",
          quantity: 2,
          unit_price: "50.00",
          total_price: "100.00",
          status: "confirmed",
          booked_at: new Date().toISOString(),
          cancelled_at: null,
          customer_name: "Alice Smith",
          customer_email: "alice@example.com",
          event: {
            id: "e1",
            event_code: "SYMPH-2026",
            name: "Midnight Symphony",
            venue: "Grand Hall",
            category: "Music",
            starts_at: new Date(Date.now() + 86400000).toISOString(),
            status: "published",
          },
        }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("RCP-B1111111")).toBeInTheDocument();
    expect(screen.getByText("Midnight Symphony")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /print \/ save pdf/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download \.txt/i })).toBeInTheDocument();
  });

  it("shows admin access prompt when visiting /admin unauthenticated", () => {
    renderWithProviders(<AdminEventsPage />);
    expect(screen.getByText(/admin panel access required/i)).toBeInTheDocument();
  });
});
