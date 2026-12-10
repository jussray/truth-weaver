import { createFileRoute, Outlet } from "@tanstack/react-router";

// Keep the dashboard index and its inquiry inbox as distinct nested pages.
export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Outlet,
});
