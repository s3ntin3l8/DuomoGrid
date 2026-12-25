/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../../web/src/ui/Button";
import { mount } from "./ui-mount";

describe("Button", () => {
  it("is a primary, non-submitting button by default and takes a variant", async () => {
    const onClick = vi.fn();
    const host = await mount(
      <>
        <Button onClick={onClick}>Save</Button>
        <Button variant="danger" type="submit">
          Remove
        </Button>
      </>,
    );
    const [save, remove] = host.querySelectorAll("button");
    expect(save!.type).toBe("button");
    expect(save!.classList.contains("ui-button-primary")).toBe(true);
    expect(remove!.type).toBe("submit");
    expect(remove!.classList.contains("ui-button-danger")).toBe(true);
    act(() => save!.click());
    expect(onClick).toHaveBeenCalledOnce();
  });
});
