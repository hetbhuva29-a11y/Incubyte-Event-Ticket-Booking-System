import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { registerSchema, type RegisterFormValues } from "../schemas/forms";
import type { AuthResponse } from "../types/api";

export function RegisterPage() {
  const { loginWithAuthResponse } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const mutation = useMutation({
    mutationFn: (values: RegisterFormValues) =>
      apiRequest<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: (data) => {
      loginWithAuthResponse(data);
      navigate("/");
    },
  });

  const errorMessage =
    mutation.error instanceof ApiClientError
      ? mutation.error.message
      : mutation.error
        ? "Registration failed. Please try again."
        : null;

  return (
    <div className="mx-auto max-w-md py-10">
      <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs sm:p-8">
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">New Account</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">Create your account</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Reserve tickets and keep receipts in one place.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-sm font-medium text-zinc-800">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              {...register("full_name")}
              className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
            />
            {errors.full_name && (
              <p className="mt-1 text-xs text-rose-600">{errors.full_name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-zinc-800">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              {...register("email")}
              className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-zinc-800">
              Password (min 8 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              {...register("password")}
              className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={mutation.isPending}
            className="w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {mutation.isPending ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-zinc-600">
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-zinc-950 underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
