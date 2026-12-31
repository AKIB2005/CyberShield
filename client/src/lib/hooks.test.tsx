import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useApi, useDebouncedValue } from "./hooks";

type Payload = { name: string };

function jsonResponse(payload: Payload, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: vi.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

describe("useApi", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads data on mount and clears the loading flag", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ name: "shield" }));

    const { result } = renderHook(() => useApi<Payload>("/api/things"));

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toEqual({ name: "shield" });
    expect(result.current.error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/things",
      expect.objectContaining({
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("surfaces the status when the response is not ok", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ name: "nope" }, false, 500));

    const { result } = renderHook(() => useApi<Payload>("/api/broken"));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe("Request failed: 500");
  });

  it("surfaces the message when the request itself fails", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useApi<Payload>("/api/unreachable"));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe("offline");
  });

  it("waits for refetch when autoFetch is off", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ name: "later" }));

    const { result } = renderHook(() =>
      useApi<Payload>("/api/manual", {}, false),
    );

    expect(result.current.loading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.refetch();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ name: "later" });
    expect(result.current.loading).toBe(false);
  });

  it("fetches again when the url changes", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ name: "first" }))
      .mockResolvedValueOnce(jsonResponse({ name: "second" }));

    const { result, rerender } = renderHook(
      ({ url }: { url: string }) => useApi<Payload>(url),
      { initialProps: { url: "/api/one" } },
    );

    await waitFor(() => expect(result.current.data).toEqual({ name: "first" }));

    rerender({ url: "/api/two" });

    await waitFor(() =>
      expect(result.current.data).toEqual({ name: "second" }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/two",
      expect.anything(),
    );
  });
});

describe("useDebouncedValue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the starting value straight away", () => {
    const { result } = renderHook(() => useDebouncedValue("alpha", 300));

    expect(result.current).toBe("alpha");
  });

  it("holds the old value until the delay runs out", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 300),
      { initialProps: { value: "alpha" } },
    );

    rerender({ value: "beta" });

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(result.current).toBe("alpha");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe("beta");
  });

  it("restarts the wait when the value changes again", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 300),
      { initialProps: { value: "alpha" } },
    );

    rerender({ value: "beta" });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    rerender({ value: "gamma" });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe("alpha");

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe("gamma");
  });

  it("uses a default delay of 300 milliseconds", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value),
      { initialProps: { value: "alpha" } },
    );

    rerender({ value: "beta" });
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current).toBe("beta");
  });

  it("clears the pending timer on unmount", () => {
    const { rerender, unmount } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 300),
      { initialProps: { value: "alpha" } },
    );

    rerender({ value: "beta" });
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
