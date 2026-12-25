/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "../../web/src/Chat";
import { saveLanguage } from "../../web/src/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("the assistant's language", () => {
  afterEach(() => {
    saveLanguage("en");
    vi.restoreAllMocks();
  });

  it("sends the German desk's language with a starter question", async () => {
    saveLanguage("de");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ reply: "Gern.", toolCalls: [] })));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(<ChatPanel token="tok" active={null} aiConfigured onOpenAiSettings={vi.fn()} />),
    );

    const starter = [...host.querySelectorAll("button")].find((item) =>
      item.textContent?.startsWith("Die besten gespeicherten Kaufangebote"),
    );
    await act(async () => starter?.click());

    const body = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(body.language).toBe("de");

    act(() => root.unmount());
    host.remove();
  });
});
