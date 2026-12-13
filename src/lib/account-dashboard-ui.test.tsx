// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const doubles = vi.hoisted(() => ({
  useQuery: vi.fn(),
  refetch: vi.fn(),
  user: { id: "fixture-account" },
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: doubles.useQuery }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({ useRouteContext: () => ({ user: doubles.user }) }),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/lib/counsel", () => ({ listIssues: vi.fn() }));
vi.mock("@/components/counsel/page", () => ({
  CounselPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  StateBox: ({ kind, children }: { kind: string; children: ReactNode }) => (
    <div role={kind === "error" ? "alert" : "status"}>{children}</div>
  ),
  WorkspaceNav: () => null,
  tw: {},
}));

import { Dashboard } from "@/routes/_authenticated/dashboard.index";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("private research dashboard", () => {
  it("uses the verified account identity for the issue-list cache and renders account data", () => {
    doubles.useQuery.mockReturnValue({ data: [{ id: "fixture-issue", title: "Synthetic saved issue" }] });
    render(<Dashboard />);
    expect(doubles.useQuery).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["issues", "fixture-account"] }));
    expect(screen.getByText("Synthetic saved issue")).toBeTruthy();
  });

  it("shows a generic retry on a provider failure, without previously returned data", () => {
    doubles.useQuery.mockReturnValue({
      error: new Error("synthetic provider details"),
      data: [{ id: "fixture-issue", title: "Synthetic stale issue" }],
      refetch: doubles.refetch,
    });
    render(<Dashboard />);
    expect(screen.getByRole("alert").textContent).toContain("Could not load your issues.");
    expect(screen.queryByText("synthetic provider details")).toBeNull();
    expect(screen.queryByText("Synthetic stale issue")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(doubles.refetch).toHaveBeenCalledOnce();
  });

  it("keeps loading separate from a genuinely empty response", () => {
    doubles.useQuery.mockReturnValue({ isLoading: true });
    const view = render(<Dashboard />);
    expect(screen.getByText("Loading your issues…")).toBeTruthy();
    expect(screen.queryByText(/No issues yet/)).toBeNull();
    doubles.useQuery.mockReturnValue({ data: [] });
    view.rerender(<Dashboard />);
    expect(screen.queryByText("Loading your issues…")).toBeNull();
    expect(screen.getByText(/No issues yet/)).toBeTruthy();
  });
});
